import { developmentEnvironment } from "./environment.mjs";
import { assertLocalNextFiles } from "./run-next.mjs";
import assert from "node:assert/strict";
import { randomBytes, randomInt } from "node:crypto";
import { spawn } from "node:child_process";
import { cp, mkdtemp, mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { createServer } from "node:net";
import os from "node:os";
import path from "node:path";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";

const projectRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const supabaseCli = path.join(projectRoot, "node_modules", "supabase", "dist", "supabase.js");
const npmCli = process.env.npm_execpath;
const playwrightVersion = createRequire(import.meta.url)("@playwright/test/package.json").version;
const image = `mcr.microsoft.com/playwright:v${playwrightVersion}-noble`;
let activeChild;
let interrupted = false;

function run(command, args, { cwd = projectRoot, env = developmentEnvironment(), capture = false, allowInterrupted = false } = {}) {
  if (command === "npm" || command === supabaseCli) {
    const entry = command === "npm" ? npmCli : supabaseCli;
    if (!entry) throw new Error("Run this harness through its npm script.");
    args = [entry, ...args];
    command = process.execPath;
  }
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, {
      cwd, env, stdio: capture ? ["ignore", "pipe", "pipe"] : "inherit",
    });
    activeChild = child;
    let output = "";
    if (capture) {
      child.stdout.on("data", (chunk) => { output += chunk; });
      child.stderr.on("data", (chunk) => { output += chunk; });
    }
    child.on("error", reject);
    child.on("close", (code) => {
      if (activeChild === child) activeChild = undefined;
      if (code === 0 && (!interrupted || allowInterrupted)) return resolve(output);
      const safeLines = output.split(/\r?\n/)
        .filter((line) => line && !/KEY|SECRET|TOKEN|PASSWORD|postgresql:\/\//i.test(line))
        .slice(-12).join("\n");
      reject(new Error(`${command} ${args.join(" ")} failed${safeLines ? `:\n${safeLines}` : "."}`));
    });
  });
}

function freePort(port) {
  return new Promise((resolve) => {
    const server = createServer();
    server.once("error", () => resolve(false));
    server.listen(port, "127.0.0.1", () => server.close(() => resolve(true)));
  });
}

async function choosePortBase() {
  for (let attempt = 0; attempt < 40; attempt++) {
    // Keep listeners below common ephemeral client ranges: functional requests
    // can otherwise consume the future browser-server port before it starts.
    const base = randomInt(15000, 30000);
    const offsets = [0, 1, 2, 3, 4, 7, 9, 10];
    if ((await Promise.all(offsets.map((offset) => freePort(base + offset)))).every(Boolean)) return base;
  }
  throw new Error("Could not find free ports for the temporary test stack.");
}

function statusValues(output) {
  return Object.fromEntries(output.split(/\r?\n/).flatMap((line) => {
    const match = line.match(/^([A-Z_]+)=(.*)$/);
    return match ? [[match[1], match[2].replace(/^(['"])(.*)\1$/, "$2")]] : [];
  }));
}

async function prepareProject(tempRoot, portBase) {
  const target = path.join(tempRoot, "supabase");
  await mkdir(target);
  await cp(path.join(projectRoot, "supabase", "migrations"), path.join(target, "migrations"), { recursive: true });
  await cp(path.join(projectRoot, "supabase", "functions"), path.join(target, "functions"), { recursive: true,
    filter: (entry) => !path.basename(entry).startsWith(".env"),
  });
  let config = await readFile(path.join(projectRoot, "supabase", "config.toml"), "utf8");
  const projectId = `fpl-test-${randomBytes(5).toString("hex")}`;
  assert.match(config, /project_id = "fantasy-pingisligan"/);
  config = config.replace('project_id = "fantasy-pingisligan"', `project_id = "${projectId}"`);
  for (const [original, offset] of [[54320, 0], [54321, 1], [54322, 2], [54323, 3], [54324, 4], [54327, 7], [54329, 9]]) {
    config = config.replaceAll(String(original), String(portBase + offset));
  }
  await writeFile(path.join(target, "config.toml"), config);
}

export function localEnvironment(values, portBase, inherited = process.env) {
  const url = `http://127.0.0.1:${portBase + 1}`;
  assert.equal(values.API_URL, url, "Temporary Supabase started on an unexpected API URL.");
  assert.ok(values.ANON_KEY && values.SERVICE_ROLE_KEY, "Temporary Supabase keys are missing.");
  return {
    ...developmentEnvironment(inherited),
    FUNCTIONAL_TEST_SUPABASE_URL: url,
    FUNCTIONAL_TEST_ANON_KEY: values.ANON_KEY,
    FUNCTIONAL_TEST_SERVICE_ROLE_KEY: values.SERVICE_ROLE_KEY,
    NEXT_PUBLIC_SUPABASE_URL: url,
    NEXT_PUBLIC_SUPABASE_ANON_KEY: values.ANON_KEY,
    SUPABASE_URL: url,
    SUPABASE_SERVICE_ROLE_KEY: values.SERVICE_ROLE_KEY,
    NEXT_PUBLIC_SITE_URL: `http://127.0.0.1:${portBase + 10}`,
    TEST_APP_PORT: String(portBase + 10),
    TEST_APP_DIST_DIR: `.next-test-${portBase + 10}`,
    TEST_APP_TSCONFIG: `tsconfig.test-${portBase + 10}.json`,
    PLAYWRIGHT_TEST_ISOLATED: "1",
    TEST_PUSH_NOTIFICATIONS_ENABLED: inherited.TEST_PUSH_NOTIFICATIONS_ENABLED === "true" ? "true" : "false",
  };
}

function browserArgs(environment) {
  const args = ["run", "--rm", "--network", "host"];
  if (process.getuid && process.getgid) args.push("--user", `${process.getuid()}:${process.getgid()}`);
  args.push("-v", `${projectRoot}:/work`, "-w", "/work");
  for (const key of [
    "FUNCTIONAL_TEST_SUPABASE_URL", "FUNCTIONAL_TEST_ANON_KEY", "FUNCTIONAL_TEST_SERVICE_ROLE_KEY",
    "NEXT_PUBLIC_SUPABASE_URL", "NEXT_PUBLIC_SUPABASE_ANON_KEY", "SUPABASE_URL",
    "SUPABASE_SERVICE_ROLE_KEY", "NEXT_PUBLIC_SITE_URL", "TEST_APP_PORT", "TEST_APP_DIST_DIR",
    "TEST_APP_TSCONFIG",
    "PLAYWRIGHT_TEST_ISOLATED", "TEST_PUSH_NOTIFICATIONS_ENABLED",
  ]) {
    assert.ok(environment[key], `Missing browser test environment variable: ${key}`);
    args.push("-e", key);
  }
  args.push(image, "npm", "run", "test:e2e");
  return args;
}

async function main() {
  const args = process.argv.slice(2);
  const functionalOnly = args[0] === "functional";
  const comprehensive = args[0] === "check";
  if (args.length > 1 || (args.length && !functionalOnly && !comprehensive)) {
    throw new Error("Use 'check', 'functional' or no argument. Test targets cannot be overridden.");
  }
  if (!functionalOnly) await assertLocalNextFiles(projectRoot);
  for (const signal of ["SIGINT", "SIGTERM"]) {
    process.on(signal, () => {
      interrupted = true;
      activeChild?.kill(signal);
    });
  }
  let tempRoot;
  let testDistDir;
  let testTsconfig;
  let originalNextEnv;
  const nextEnvPath = path.join(projectRoot, "next-env.d.ts");
  let startAttempted = false;
  let stopSucceeded = false;
  const cliEnv = developmentEnvironment();
  try {
    if (!functionalOnly) await run("npm", ["run", comprehensive ? "check" : "test:unit"]);
    const portBase = await choosePortBase();
    tempRoot = await mkdtemp(path.join(os.tmpdir(), "fpl-tests-"));
    await prepareProject(tempRoot, portBase);
    console.log("Starting a disposable local Supabase stack from repository migrations...");
    startAttempted = true;
    await run(supabaseCli, ["start"], { cwd: tempRoot, env: cliEnv, capture: true });
    const values = statusValues(await run(supabaseCli, ["status", "-o", "env"], {
      cwd: tempRoot, env: cliEnv, capture: true,
    }));
    const environment = localEnvironment(values, portBase);
    console.log("Checking populated legacy schema upgrades on the disposable stack...");
    await run(process.execPath, ["scripts/check-schema-upgrade.mjs", tempRoot]);
    if (!functionalOnly) {
      testDistDir = environment.TEST_APP_DIST_DIR;
      testTsconfig = environment.TEST_APP_TSCONFIG;
      originalNextEnv = await readFile(nextEnvPath, "utf8").catch((error) => {
        if (error.code !== "ENOENT") throw error;
        return undefined;
      });
      await writeFile(path.join(projectRoot, testTsconfig), JSON.stringify({
        extends: "./tsconfig.json",
        compilerOptions: { incremental: false },
        include: ["next-env.d.ts", "**/*.ts", "**/*.tsx", "**/*.mts",
          `${testDistDir}/types/**/*.ts`, `${testDistDir}/dev/types/**/*.ts`],
        exclude: ["node_modules", ".next", "supabase/functions"],
      }));
    }
    if (comprehensive) {
      console.log("Linting the disposable database...");
      await run(supabaseCli, ["db", "lint", "--local", "--level", "error", "--fail-on", "error"], {
        cwd: tempRoot, env: cliEnv,
      });
      console.log("Building the production application against the disposable stack...");
      await run("npm", ["run", "build"], { env: environment });
    }
    console.log("Running database scenarios against the disposable stack...");
    await run("npm", ["run", "test:functional:db"], { env: environment });
    if (!functionalOnly) {
      const browserMode = process.env.LOCAL_TEST_BROWSER ?? (process.platform === "win32" ? "host" : "container");
      if (!["host", "container"].includes(browserMode)) throw new Error("LOCAL_TEST_BROWSER must be host or container.");
      console.log(`Running Chromium smoke tests (${browserMode})...`);
      if (browserMode === "host") await run("npm", ["run", "test:e2e"], { env: environment });
      else await run("docker", browserArgs(environment), { env: environment });
    }
    console.log(functionalOnly ? "Functional tests passed." : "All local tests passed.");
  } finally {
    if (tempRoot && startAttempted) {
      console.log("Stopping disposable Supabase stack...");
      try {
        await run(supabaseCli, ["stop", "--no-backup"], { cwd: tempRoot, env: cliEnv, capture: true, allowInterrupted: true });
        stopSucceeded = true;
      } catch (error) {
        console.error(`Could not stop the temporary test stack. Configuration remains at ${tempRoot}.`);
        console.error(error.message);
        process.exitCode = 1;
      }
    }
    if (tempRoot && (!startAttempted || stopSucceeded)) await rm(tempRoot, { recursive: true, force: true });
    if (testDistDir) await rm(path.join(projectRoot, testDistDir), { recursive: true, force: true });
    if (testTsconfig) await rm(path.join(projectRoot, testTsconfig), { force: true });
    // Next writes this shared file even when distDir/tsconfigPath are isolated.
    // Preserve a concurrent dev server's update if it has already replaced ours.
    if (testDistDir && (await readFile(nextEnvPath, "utf8").catch(() => "")).includes(`./${testDistDir}/`)) {
      if (originalNextEnv === undefined) await rm(nextEnvPath, { force: true });
      else await writeFile(nextEnvPath, originalNextEnv);
    }
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch((error) => {
    console.error(error.message);
    process.exitCode = interrupted ? 130 : 1;
  });
}
