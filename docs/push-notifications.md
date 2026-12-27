# PWA push notifications

The first phase supports independent installation settings and a manual test
notification. Both Gameweek categories save preferences. Automatic Gameweek
delivery, winner notifications, and onboarding are future phases.

Settings checks standalone display mode before preparing the Web Push service
worker. A manager must tap **Enable on this device** to subscribe. The app
identifies the installation with an HTTP-only cookie and verifies both the
signed-in account and installation secret before changing preferences. Phone
browser tabs show the installation guidance and retain the existing **Install app**
control. Desktop Settings hides Notifications and shows an inactive **Install
app** control with a phone hint. The worker does not intercept requests or
cache pages.

## Feature flag

Leave `PUSH_NOTIFICATIONS_ENABLED` unset in Vercel Production. Only the exact
value `true` enables the phone Notifications menu and the Next.js push actions.
Install app remains available independently. Sign-out still attempts to
disconnect an existing installation when the feature is off.

For testing, set `PUSH_NOTIFICATIONS_ENABLED=true` only in the desired app
environment and restart the app or redeploy it.

- Use `.env.local` for `npm run dev`.
- Use `.env.staging.local` for `npm run dev:staging`.
- Scope the Vercel variable to the staging deployment for hosted phone tests.

The flag controls Next.js only. It leaves existing subscriptions, authenticated
Supabase RPC grants and the delivery worker unchanged. Keep the production
Vault worker URL and secret unset to prevent new test deliveries. Enabling
the menu alone does not configure delivery. Follow the setup below before
testing enrollment.

## Local Android emulator test

Use an Android emulator with Chrome and Google Play services. Forward the app
and local Supabase ports using the Android SDK's ADB. If Android Studio runs
on Windows and the app runs in WSL, use Windows `adb.exe` and check that
Windows can reach both ports on localhost first.

```sh
adb reverse tcp:3000 tcp:3000
adb reverse tcp:54321 tcp:54321
```

In the emulator, open `http://localhost:3000` in Chrome and install the app.
Chrome treats emulator loopback as a secure context. A LAN HTTP address can
open the app but cannot run its push service worker. Open the installed app,
sign in with a local account, and use **Settings → Notifications** to enable
notifications and send the test.

Run `npm run db:migrate` to apply the forward migration locally, `npm run dev`
for the app, and `npm run push:local` for the sender. The app reads
`PUSH_VAPID_PUBLIC_KEY` from `.env.local`. Generate a local-only VAPID pair
and worker secret using the settings below, and store the sender settings in
the ignored `supabase/functions/.env` file. In local Supabase Vault, set
`push_test_worker_secret` to that same worker secret and
`push_test_worker_url` to
`http://supabase_kong_fantasy-pingisligan:8000/functions/v1/push-delivery`.
This URL is reachable from the default local database's Docker network.

## Manual delivery setup

Use an isolated HTTPS staging origin for physical phone testing. Use the same
staging Supabase project for the app, the migration, and the Edge Function.
An app installed from a local Wi-Fi HTTP address can open from the Home Screen,
but that address cannot register a push service worker on the phone. On an
iPhone running iOS 16.4 or later, install from the HTTPS staging address and
launch the new installation from its Home Screen icon.
After a merge into `develop`, the **Deploy database to staging** GitHub Actions
workflow applies pending migrations and then deploys the `push-delivery` Edge
Function to the staging Supabase project. Check that the workflow and the Vercel
staging deployment both succeed before testing on a phone.

Generate one P-256 VAPID pair for this environment with an established Web Push
key generator. Use its base64url version. Configure `PUSH_VAPID_PUBLIC_KEY` in
the app environment and in the Supabase Edge Function environment. Configure
`PUSH_VAPID_PRIVATE_KEY` and `PUSH_VAPID_SUBJECT` only in Edge Function secrets.
Use a real contact email with the `mailto:` scheme, or an HTTPS contact URL.
The guarded local Next launcher reads the public key from the selected local or
staging dotenv file. A missing public key leaves enrollment unavailable.

Generate a random 32-byte hexadecimal worker secret with `openssl rand -hex 32`.
Store it as
`PUSH_TEST_WORKER_SECRET` in the Edge Function environment and as
`push_test_worker_secret` in Vault. Store the staging project's Edge Function
URL ending in `/functions/v1/push-delivery` as `push_test_worker_url` in Vault.
The job verifies its invocation secret before using its server-side database
client. Never put the worker secret or VAPID private key in a Next environment.
Removing the Vault invocation configuration disables new manual test requests.

In the installed PWA on iPhone and Android Chrome, open Settings and enable
notifications. Grant permission, then choose **Send test notification**.
Confirm the OS displays the notification with the PWA closed and a tap opens
Squad. Repeat with a second installation on the same account and check the
master switch and Gameweek preferences are independent. Verify that opening
Settings from a browser tab never prompts for notification permission.

The operator can inspect `private.push_test_deliveries` for queue status and
provider HTTP status. When Apple rejects a request, `push-delivery` logs the
documented Apple reason code and delivery ID for troubleshooting. Provider
acceptance does not confirm the phone displayed the alert. Tests have a
two-minute claim window and a one-minute per-account
rate limit. A claimed test sends once and can be requested again after the rate
limit. Remove old test data after the proof of concept if no further tests are
planned. Do not copy push endpoints or keys into reports.

Use the Supabase SQL editor as an operator to count active opt-ins:

```sql
select
  count(*) filter (where gameweek_reminder) as reminder_installations,
  count(distinct user_id) filter (where gameweek_reminder) as reminder_managers,
  count(*) filter (where gameweek_started) as started_installations,
  count(distinct user_id) filter (where gameweek_started) as started_managers
from private.push_installations
where enabled and endpoint is not null;
```
