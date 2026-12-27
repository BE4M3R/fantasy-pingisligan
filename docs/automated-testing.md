# Automated tests

Test source lives in `tests/unit/`, `tests/functional/`, and `tests/browser/`.
`tests/unit/development-commands.test.mjs` covers local/staging command selection,
file-over-shell credential precedence, target override rejection and child failure
propagation using temporary synthetic configuration and stub processes only.
Generated reports and failure artifacts live in the matching folders under
`test-results/`, which Git ignores:

| Suite | Results after running |
| --- | --- |
| Unit | `test-results/unit/results.xml` |
| Functional | `test-results/functional/results.xml` |
| Browser | `test-results/browser/results.xml`, `report/`, and `artifacts/` |

Each command also prints named passing and failing cases in the terminal.
Open `test-results/browser/report/index.html` for the browser report.

## Choose checks by change

Use the affected behavior to select checks; `package.json` defines the commands.
For code changes, use `npm run check` by default and select additional coverage
from the table. When comprehensive coverage is needed, run `npm run check:all`
instead: it includes `check`. Focused commands speed up iteration; they do not
replace the full suites when several areas are affected. Reuse successful checks
for unchanged code; rerun when new changes, failures or unresolved concerns justify it.

| Change | Additional validation |
| --- | --- |
| Docs / instruction-only skills | Check links, paths, commands and final diff; validate skill frontmatter with the skill-creator validator when available. Skip `check`, `check:all` and app build/database/browser execution unless executable code or behavior also changes. |
| Validation scripts/config, CI workflows | `npm run check` for lint/typecheck/unit configuration; `npm run check:all` when the disposable runner, build, functional/browser setup or CI integration pipeline changes. |
| Components, styling, responsive layout | Render affected routes using the [UI inspection procedure](#rendered-ui-inspection) and `$verify-ui`; run `npm run build` for code changes. |
| Routes, Server Actions, auth, API responses | `npm run check:all`; inspect `tests/functional/security.test.mjs` for authorization regressions. |
| Squad eligibility, club limits | `npm run test:squad`, then `npm run test:functional`; include browser journeys if editing/saving behavior changes. |
| Scoring, snapshots, chips, transfer lock/unlock | `npm run test:scoring`, `npm run test:gameweek-refresh` during iteration, then `npm run check:all`; use [local state controls](staging-testing.md#local-state-controls) for timing/UI inspection. |
| STUPA schedule, polling cadence, Stockholm dates | `npm run test:results-schedule`, `npm run test:gameweek-refresh`; `npm run test:functional` for SQL/lifecycle integration. Use synthetic fixtures; dry imports can still contact upstream services. |
| Player catalogue, identity, price or migration generator | `npm run test:imports`; new data migrations also need the migration procedure below. |
| Database schema, RLS, SQL functions/triggers | Follow [database migrations](database-migrations.md): new forward migration and local apply; `npm run check:all` rebuilds/lints a disposable stack and checks affected database and browser behavior. Never reset a populated stack without authorization. |
| Query size, caching, leaderboard performance | `npm run test:performance`, `npm run build`; affected functional/browser journeys plus the [performance inventory](performance-inventory.md). |
| Home fixtures/streams | Unit suite includes match-summary tests; `npm run test:functional` and the `home-matches.spec.mjs` browser journey; inspect loading, refresh-failure and live states. |

Add regression coverage when behavior changes. Do not add tests that only check
documentation wording or repeat implementation details. Report the commands
actually run, their results, and any coverage that remains unverified.

Codex follows these defaults through `AGENTS.md` during development and
`prepare-pr` selects coverage from this table for the intended PR diff. Commands
are run by the agent or developer, not by a file watcher or commit hook. PR CI
runs automatically as described [below](#ci-and-reports); documentation-only
PRs report the required gate while skipping expensive tests.

## Local suites and isolation

Run fast validation after any code change (no Docker or database needed):

```bash
npm run check
```

`check` runs ESLint, TypeScript and the unit suite once, stopping on the first
failure. `npm run lint`, `npm run typecheck` and `npm run test:unit` remain
available for focused iteration. ESLint ignores only generated Next output
(`.next/` and `.next-test-*/`) in addition to its existing build ignores; app,
script and test sources remain checked.

`typecheck` uses `tsconfig.typecheck.json`, inheriting the app's compiler options
and checking source without a build or generated output. It supplies Next's
ambient types directly, so it works on a clean checkout and ignores a stale
`next-env.d.ts` left by a browser run. Next's generated route/entrypoint checks
still run during the production build in `check:all` and CI.

Run comprehensive local validation before handing off changes spanning app,
auth, database or lifecycle behavior:

```bash
npm run check:all
```

`check:all` runs `check`, starts **one** disposable Supabase stack, lints that
database with `--local`, builds the production application against its local
credentials, then runs functional and browser tests using that same stack.
It uses the existing runner and cleanup, without rerunning unit tests or
starting a second test database. The build and browser server use temporary
Next output and TypeScript configuration; the usual `.next/` and `tsconfig.json`
are untouched. The runner restores `next-env.d.ts` when it still points at its
temporary output. Browser journeys continue to use the existing dev server;
the production build is a separate compile/type validation step.
Disposable listener ports are selected below common ephemeral client ranges,
with availability checks retained, so functional requests are less likely to
consume the browser server's selected port before it starts.

Before lint/build and functional scenarios, the runner also executes
`scripts/check-schema-upgrade.mjs` against that disposable stack. Its populated
legacy fixtures test reconciliation from the reported staging and production
schemas, data preservation and failure rollback. Every case rolls back its
fixtures and schema changes. The command accepts only the runner's temporary
project ID or the isolated CI project with `CI=true`; it refuses the ordinary
local project outside CI. Both database and application PR jobs run these checks.

For the backwards-compatible unit/functional/browser pipeline:

```bash
npm run test:all
```

`test:all` runs the unit suite, starts a disposable Supabase stack from the
committed migrations on free local ports, runs authenticated database flows,
then runs the Chromium journeys in a Playwright Docker container. It stops and
removes the temporary stack afterward, even if a test fails. Docker must be
running; the first run may download the Playwright image. Your usual local
Supabase stack and `.env.local` are left untouched. The browser run uses a
separate temporary Next build directory, so an existing `npm run dev` session
can keep running.

`test:all` does not run ESLint, standalone typechecking, a production build or
database lint; prefer `check:all` when all of these are needed. Do not run both
full commands for the same change. The standalone `npm run db:lint` command
targets your usual local stack, so apply new migrations there first according
to the migration guide. A populated local
reset is destructive and needs authorization; use disposable tests for ordinary
regression checks.

The aggregate validation commands never select a hosted database. Disposable
runners replace inherited Supabase URLs/keys, filter unrelated provider/DB/CLI
credentials and verify their exact loopback API URL. Before starting the full
pipeline, a filename-only preflight rejects `.env.production` and other automatic
Next env files; local Next commands use the same guard. Only `.env.local` is
supported for everyday app configuration. This intentionally blocks old mixed
operator/developer checkouts until manual isolation; no credential file is moved
by tests. `npm run build` is also guarded, and Vercel's existing platform build
configuration is preserved. See [loading behavior and isolation](local-development-security.md).

Native Windows defaults to host Chromium; other platforms retain the matching
Playwright container. Set `LOCAL_TEST_BROWSER=host` in your shell to use installed
host Chromium elsewhere, including Docker Desktop without host networking.
The full runner still requires local containers for Supabase. See the
[portable setup](local-development-security.md#new-contributor-setup) for commands.

`npm run test:functional` starts and removes its own clean disposable Supabase
stack, without changing your usual local database. CI uses
`test:functional:db` against the clean stack it has already started; that
internal command refuses to run when teams or gameweeks already exist.
For direct `test:e2e` runs on the host, install Chromium and its dependencies with
`npx playwright install --with-deps chromium`. CI does this automatically.

The suite runner uses Node's `--experimental-test-isolation=none`; use Node 24
as in CI. Prefer the wrapper commands over invoking functional test files
directly. Never point test configuration at a hosted Supabase project.
The schema-status workflow's Bash execution regression runs on POSIX and Linux
CI; native Windows skips that single case. Its JavaScript workflow-guard tests
still run on every platform, so Windows fast checks do not require Bash or WSL.

The unit suite includes `gameweek-steps.test.mjs` for individual event ordering,
multi-day/DST timing and local-only CLI guards. The functional suite's matching
file runs kickoff and incremental singles/doubles against real local Postgres,
checks partial points, golden doubles, failure/retry, delayed results and normal
unlock, and verifies that locked selections, prices and budgets remain unchanged. Both
files are discovered by the existing local and PR CI suite runners; production
results polling and deployment configuration do not need changes for these
synthetic time controls.

The functional tests create unique synthetic clubs, players, gameweeks, and an
Auth user, then remove only those records. They call the same save, snapshot,
scoring, and completion functions as the app and results job. The browser suite
uses the same fixture helper and checks sign-in, squad transfers and swaps,
captain and chip actions, results, private league creation and joining, and
navigation through a team's locked gameweek lineups, chip status and scores. No hosted Supabase project or STUPA
request is used.
The functional suite also completes two consecutive gameweeks for two managers,
including a transfer between weeks, and checks player scores, per-week team
scores, preserved first-week scores, and cumulative private league standings.

`tests/functional/security.test.mjs` exercises ordinary authenticated requests:
budget updates and invalid starting budgets are rejected, including during a
lock; default team creation, renaming, onboarding, and trusted budget adjustments
still work. Invalid captaincy preserves the previous squad and chip state, and
private save functions remain inaccessible. Run it with the functional suite:
`npm run test:functional`. Existing scoring cases cover historical snapshots
and automatic captain substitution.
The security suite also denies anonymous and authenticated calls to
administrative RPCs, including a player merge that would otherwise replace an
affordable owned player with an unaffordable one. Trusted merges remain usable.

The browser league journey checks per-week lineups, chip status, scores, player points breakdowns and cumulative standings.
The isolated stack is necessary because the production snapshot function
processes every team in an active gameweek. No local database reset is needed.

Competition regression coverage reuses existing journeys to limit setup time.
The publication suite checks account-specific pre-reveal content/artwork access,
default-off permissions, denied self-elevation, withdrawal and unchanged public
reads. Existing promotion cases cover next-enterable-round selection, deadlines,
disabled rounds and embargoed teaser/reveal dates. Announcement journeys retain
one fixture while checking save-before-animation, badge fading and reduced motion.
The Home journey also checks winner publication/withdrawal, the 48-hour entry
window, all future teasers and mobile/desktop banner layouts. It shares its
fixture and sign-in with the Competitions tab checks for sponsor artwork,
reveal popups, Hall of Fame navigation and access to Rules through Settings.
The publication cases also cover the tab's disabled and selected-round states.
The Leagues journey covers top-five/own-position display, panel-only switching
without navigation or scroll movement, Back/Forward, cancellation and failure/retry;
its response mocks exercise presentation only, while database tests retain the
real scoring and permission checks. Fast unit cases cover exact time boundaries,
prize-link eligibility and endpoint authentication/validation. A single populated
teaser-upgrade case verifies custom/cleared text and existing prize/publication
data survive the column move, using the same disposable stack and rollback.
The player-statistics journey refreshes its newly installed synthetic catalogue
once with a normal hard-refresh request, then checks ordinary cached reads;
this isolates fixtures without a long shared-cache revalidation wait or changes
to application caching/scoring rules.

Player statistics tests cover singles/doubles classification, walkovers, multiple
fixtures, form including missed gameweeks, publication only after successful
unlock despite stored live scores, inactive history and public-data boundaries.
Ownership tests cover starters and benches across several locked squads,
incomplete/late teams, no snapshots, rounding, stable history across transfers
and live gameweeks, completion gating and private squad protection.
The browser journey covers authenticated endpoints, transfer sorting,
detail and squad-preview loading/retry, read-only statistics and selection from the transfer window,
clickable identity/price fields in the outgoing card and all available-player statistics,
fixed search/filters while the outgoing card scrolls, club and affordability filters,
preserved filters/focus/drafts, nested Escape behavior, dismissible info popovers,
one-row phone summaries, compact recent form and three upcoming opponents on
one row with logos and gameweek/home/away labels. Recent form checks show missed
weeks as `-` and retain played weeks with zero points. Singles set splits cover wins,
losses, walkovers and doubles exclusion. Ownership is consistent between the
detail endpoint, four summary cards and the compact transfer table, including
sorting and unowned players. Squad popup coverage checks the three main actions in
one row and a bottom footer with a larger statistics action beside removal, compact shared statistics without scrolling down to 320 × 568,
info-popover Escape behavior, swap options and reuse of the loaded preview
when opening full statistics. It captures mobile and desktop
review screenshots in the ignored browser artifacts directory; screenshots still
require visual inspection.

## Rendered UI inspection

The repository skill `$verify-ui` uses this procedure and the
[design system](design-system.md#responsive-layout-and-interaction).
Passing browser assertions alone does not establish that a layout looks correct.

### In-place refresh

The `page-refresh.spec.mjs` journey covers touch direction, distance and scroll
position, the 30-second return threshold, overlapping refreshes, route and
client-side data, and preserving an unsaved Squad captain selection. The Home
match and announcement journeys cover their existing timer and delivery flows.
Home matches and Fixtures keep the shared 60-second revalidation interval.
Next.js can serve the cached snapshot while revalidating, so these views may
take another refresh to show a recent import. The player catalogue and details
also keep their shared server cache.

On iPhone Safari, the installed iOS web app and Android Chrome (browser and
installed), check the following on a test deployment.

- [ ] Start at the top of Home and Fixtures. Pull a little and release, then
  pull past the threshold and release. Check the indicator, in-place update and
  absence of native browser reload or a second refresh.
- [ ] Try a horizontal carousel swipe, a downward swipe from a scrolled page,
  and swipes within an open dialog. Check that the bottom navigation remains
  reachable and clear of the safe area.
- [ ] Background the app for under 30 seconds, then for over 30 seconds. On the
  longer return, verify one refresh and retention of the view and scroll, also
  with an unsaved Squad change and an open picker or results dialog.
- [ ] Interrupt the connection during a manual refresh. Check that current
  content stays visible, the feedback is brief, and retry works once online.

### Installed web app

Use the same HTTPS test origin for installation, sign-in and navigation. Before
installing, confirm the landing page links to `/manifest.webmanifest` and that it
responds with `application/manifest+json`, root scope and standalone display.
Use the deployment that will be promoted for the remaining manual checks.

- [ ] **iPhone Safari.** Open Settings → Install app and follow the guide. Use
  Share → Add to Home Screen and enable Open as Web App when offered. Check the
  icon, then launch from it on a fresh install to check the blue startup image
  with the Fantasy mark. Confirm the Settings row is hidden after launch.
  Home → Squad and home indicator clearance passed on the reported iPhone.
  Recheck on the release candidate in portrait and landscape, including with
  the keyboard open.
- [ ] **Installed navigation and announcements.** Visit Home, Squad, Leagues,
  Fixtures, Competitions and Settings. Open an announcement popup and follow
  an internal CTA. Confirm dismissal persists on relaunch and the bell and
  inbox still work. Open an inbox link and check that it stays in the app.
  When both production hostnames are available, also try an absolute app link
  using the alternate hostname. If a first-party link opens a browser view,
  capture its resolved URL, redirects and final origin in Safari Web Inspector.
- [ ] **Installed account flows.** Test both installing while signed in and
  signing in after installation. Force-quit and relaunch, check that refresh
  preserves the session after access-token expiry, then sign out. Test signup
  confirmation and password recovery with the test deployment's actual
  emails, including returning from Mail to the installed app.
- [ ] **Android Chrome.** Open Settings → Install app and verify Chrome prompts
  for confirmation. Dismiss it once and confirm the next tap shows the Chrome
  menu steps. Install, check the launcher mask and confirm the Settings row is
  hidden in standalone mode. Check system Back and bottom tabs with gesture
  navigation.
- [ ] **Desktop Chrome.** Confirm Settings hides Notifications and shows an inactive
  Install app control. Check its phone-install hint on hover and keyboard focus.
  Inspect the icon mask in DevTools → Application → Manifest, install from
  Chrome's menu and launch from the app icon. Compare the dashboard and account
  flows with a normal browser tab.

### Choose the local target

- `playwright.config.ts` uses Chromium, one worker and
  `http://127.0.0.1:3100` by default (`TEST_APP_PORT` overrides the port). It starts
  Next with webpack automatically; do not start a second server on that port.
- For database-backed journeys, prefer `npm run test:all`. Its disposable stack,
  local credentials, matching Playwright Docker image and separate Next output
  directory avoid touching your normal local data or dev session. Do not run
  fixture-backed suites concurrently against the same stack.
- The phone Settings journey checks that Notifications is hidden by default.
  Set `TEST_PUSH_NOTIFICATIONS_ENABLED=true` when running `npm run test:all`
  to exercise the enabled menu and dialog on the disposable stack. The test
  does not send notifications or use the developer’s VAPID key.
- A direct `npm run test:e2e` uses the host browser and current local environment.
  Before launching, verify the effective Supabase URL (including shell overrides)
  matches the local stack shown by `npx supabase status`. Check only the URL;
  do not print keys or dump env files. Do not reuse a server with an unknown target.
- The existing authenticated browser journeys call `createFixture()` from
  `tests/functional/fixture.mjs`. It requires a clean local database with no
  teams or gameweeks, even though cleanup removes only its own records. Use the
  disposable runner instead of resetting a populated stack. For read-only
  inspection of a populated local app, use an existing local test account;
  keep fixture-backed specs out of that run.

### Capture and inspect

Adapt an existing journey or temporarily add a focused `*.spec.mjs` in
`tests/browser/`, which the current config discovers. Use existing login,
fixture and cleanup helpers; preserve `try/finally` or `afterAll` cleanup.
Keep review-only instrumentation out of the final diff unless it provides
useful regression coverage. A minimal public-page capture looks like this:

```js
import { expect, test } from "@playwright/test";

test("login visual review", async ({ page }, testInfo) => {
  for (const viewport of [
    { width: 320, height: 800 },
    { width: 390, height: 844 },
    { width: 768, height: 1024 },
    { width: 1440, height: 900 },
  ]) {
    await page.setViewportSize(viewport);
    await page.goto("/login");
    await expect(page.getByRole("button", { name: "Log in", exact: true })).toBeVisible();
    await page.evaluate(() => document.fonts.ready);
    const screenshot = testInfo.outputPath(`login-ready-${viewport.width}.png`);
    await page.screenshot({ path: screenshot, fullPage: true });
    await testInfo.attach(`login-ready-${viewport.width}`, {
      path: screenshot, contentType: "image/png",
    });
    expect(await page.evaluate(() =>
      document.documentElement.scrollWidth <= window.innerWidth
    )).toBe(true);
  }
});
```

For a review spec named `ui-review.spec.mjs`, a direct, already verified local
target can run just that file with `npm run test:e2e -- ui-review.spec.mjs`.
For authenticated fixture-backed reviews, the disposable `npm run test:all`
discovers it automatically. The guarded `npm run test:e2e` launcher validates a
complete local credential set
and filters inherited credentials; Playwright always starts a fresh guarded
server and fails if its port is already occupied.
`npm run test:e2e -- --list` lists tests without loading environment files,
requiring database credentials, starting the app or connecting to a database.

Capture the affected page and interactive states at mobile and desktop sizes;
add the narrowest supported width and widths around affected breakpoints.
Use a viewport screenshot as well as full-page capture when fixed navigation,
sticky content or dialogs are involved. Wait for specific UI readiness and
fonts/images, rather than arbitrary sleeps or `networkidle` on polling pages.
To see loading states reliably, delay the affected local API with Playwright
routing, capture while the request is held, then release it and check the loaded
state. Fulfill an error/empty response separately when relevant; restore routes
afterward. These mocks exercise presentation, not scoring or lifecycle rules.

Open every screenshot used as evidence with Codex's image-viewing tool (or an
available image viewer). Inspect text clipping/wrapping, spacing, token roles,
cards, touch targets, overlays, scrollable regions and navigation. A screenshot
file's existence, DOM snapshot or overflow assertion is insufficient. A page
can have no document overflow and still clip a child or hide a dialog action.
If images cannot be viewed, report visual review as incomplete.

Store images under `test-results/browser/` (ignored), preferably with
`testInfo.outputPath()` and attachments as above. Include route, state and
viewport in names. Inspect/copy evidence before another run overwrites the
artifacts directory. Never capture secrets, tokens or real user data. Report
routes/states, viewport sizes, commands, screenshot paths, observed defects
and any untested cases. Recheck affected states after a fix. The current config
only auto-captures failures and traces on first retry; successful visual review
requires explicit screenshots. Viewport resizing covers layout, not all mobile
browser/touch behavior; use a Playwright mobile device context when that matters.

## Prepare a pull request

Use `$prepare-pr` for a local review and a draft title/body. Compare both branch
commits (`git diff develop...HEAD`) and uncommitted work (`git diff` and
`git diff --cached`); inspect untracked files explicitly. Check that local
`develop` is the intended base; if it is missing or stale, report that limitation
instead of silently fetching or switching branches. Feature PRs target
`develop`; only the human operator may approve/confirm and merge them. Codex may
prepare a tested `develop` → `main` release PR only when explicitly requested
and must never merge any PR. Follow the [mandatory Git workflow and authentication
rules](../AGENTS.md#mandatory-git-workflow).

Select tests from the table above and inspect the complete intended diff for
migration edits, authorization changes, credentials and unrelated artifacts.
Never print a suspected secret in the review; identify the file/location and
remediate it within the authorized scope. `.gitignore` does not protect secrets
added to tracked source, SQL, fixtures or screenshots. New migrations must be
forward-only and locally validated according to the migration guide; hosted
access is unnecessary for preparation.

Draft a concise title and body covering the problem, resulting behavior,
validation (including checks not run), migrations and required manual Vercel
variables. Keep draft files outside the tracked tree. Codex may commit/push its
feature branch and create a PR into `develop` under the standing Git permissions;
honor narrower requests such as local preparation only. Deployment still requires
separate authorization. Preparation remains useful offline; report missing tools
or failed checks without claiming readiness.

After pushing and creating the PR, follow [pull request CI verification](../AGENTS.md#pull-request-ci-verification)
before reporting readiness for human review. Passing CI never authorizes Codex to merge.

## CI and reports

Every PR runs `Validate pull request`, including PRs into `main`, `develop` and
feature branches, including when a PR's base branch is edited. There are no
workflow-level path or base-branch filters. `Detect changes`
checks the PR merge commit against its base using a NUL-delimited Git diff;
deleted/renamed paths are included and there is no GitHub API file-list limit.

| Changes | Selected validation |
| --- | --- |
| Markdown (`*.md`, including README, AGENTS and skill instructions); static images/PDF/text under `docs/` | No unit, functional, browser or migration jobs. |
| Any other files, including app, scripts, dependencies, tests and new/unknown configuration | `code-and-unit` and `functional-and-browser`. |
| Non-documentation changes under `supabase/` or `.github/`, schema-upgrade fixtures, `scripts/check-schema-upgrade.mjs`, `scripts/results-refresh-dispatch.local.sql`, or `scripts/ci-validation.mjs` | Both normal jobs plus the existing migration validation workflow. |
| Manual `Validate pull request` run | All validation jobs. |

Require the exact GitHub Actions check name **`CI gate`** in the `main` ruleset
(and `develop` if it has required checks). The workflow UI groups it under
`Validate pull request`. This single check evaluates every selected job,
including reusable migration validation. Detection must succeed, both selection
outputs must be valid, selected jobs must be `success`, and unselected jobs must
be `skipped`. Failed, cancelled, missing or unexpectedly skipped jobs fail the
gate. A cancelled gate itself cannot satisfy the required check.

After this workflow has appeared in a PR run, replace the old required
`code-and-unit`, `functional-and-browser`, and any standalone migration check
with `CI gate`, selecting GitHub Actions as its source when offered. Retain the
existing requirements until the new check is available; this repository change
does not edit rulesets or branch protection settings.

The normal jobs retain their coverage: `code-and-unit` runs `npm run check`;
`functional-and-browser` starts a fresh local Supabase stack, checks populated
schema upgrades, lints the database, builds the app, and runs functional/browser
tests. This job pins `ubuntu-24.04` to keep browser dependency installation stable
during the `ubuntu-latest` rollout to 26.04. The full Playwright system dependency
installation remains required; runner DNS/download failures still fail CI.
Logs, JUnit summaries and Playwright artifacts remain available for jobs
that run. Documentation-only runs perform no dependency installation or database
startup. `tests/unit/ci-validation.test.mjs` covers selection, real Git diffs,
renames/deletions, gate failure/cancellation/skip cases and workflow wiring offline.

`check:all` covers both jobs locally. Keep the CI jobs split so fast feedback
arrives independently and the existing CI stack is reused: do not add
`check:all` or `test:all` to `functional-and-browser`, since either would start
another database and repeat unit tests. CI uses the host Chromium installation;
the local runner defaults to the matching Playwright container except on native
Windows, and also supports explicit host-browser mode. Both use Node 24, the
same suites, migration history, database lint flags and production build.

`database-migrations-ci.yml` is now called conditionally by the PR workflow and
retains its separate manual trigger. Its rebuild, transaction-wrapped
`results-refresh-dispatch.local.sql` cadence check, schema-upgrade checks, lint
and local migration listing are unchanged. There is no duplicate standalone PR
trigger. Both workflows use `contents: read`, no hosted environments or secrets;
PR code is never run through `pull_request_target` or a privileged follow-up.
Hosted deployment, migration-status and results-import workflows serve separate
explicit staging/production operations and are not local validation gates.

For manual local scenarios use the
[local state controls](staging-testing.md#local-state-controls), including kickoff
and one-result stepping. The same guide documents separately authorized staging
verification; those commands are not used as the pull request gate.

## Gameweek bucket regressions

`tests/unit/schedule-import.test.mjs` uses the metadata-only 2026/27 STUPA
snapshot in `tests/fixtures/stupa-bucket-schedule.json` to cover dominant weeks,
medians, Stockholm/DST boundaries and all four agreed fixture assignments.
`tests/functional/gameweek-buckets.test.mjs` exercises real transactional moves,
locked selections, finished guards, source completion, undated/cancelled
fixtures, empty weeks and repeated imports on disposable infrastructure.
The fixtures browser journey captures Fantasy grouping on mobile and desktop.
See [the populated local migration demo](gameweek-buckets.md#local-migration-demonstration).
