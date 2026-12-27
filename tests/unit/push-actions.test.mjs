import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import vm from "node:vm";
import ts from "typescript";

test("disabled push actions stop before authentication, cookies or RPCs even with a public key", async () => {
  const env = { PUSH_VAPID_PUBLIC_KEY: "test-key" };
  async function load(path, imports) {
    const source = await readFile(new URL(path, import.meta.url), "utf8");
    const code = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS } }).outputText;
    const exports = {};
    vm.runInNewContext(code, { exports, process: { env }, require: (name) => imports[name] });
    return exports;
  }
  const installation = await load("../../lib/push-installation.ts", {});
  const actions = await load("../../app/dashboard/push-actions.ts", {
    "@/lib/push-installation": installation,
    "@/lib/supabase/server": {},
  });
  for (const value of [undefined, "false", "TRUE", "1"]) {
    env.PUSH_NOTIFICATIONS_ENABLED = value;
    assert.equal(installation.pushNotificationsEnabled(), false);
    assert.deepEqual({ ...await actions.getPushSettings() }, { publicKey: null, preferences: null });
    assert.equal(await actions.savePushSubscription({}, true), false);
    assert.equal(await actions.updatePushPreferences({ gameweekStarted: true }), false);
    assert.equal(await actions.queuePushTest(), "unavailable");
  }
  env.PUSH_NOTIFICATIONS_ENABLED = "true";
  assert.equal(installation.pushNotificationsEnabled(), true);
});
