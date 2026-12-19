import assert from "node:assert/strict";
import { randomBytes, randomUUID } from "node:crypto";
import test from "node:test";
import { checked, cleanupFixture, createFixture } from "./fixture.mjs";

test("push subscriptions and choices are isolated to the authenticated installation", async (t) => {
  const fixture = await createFixture();
  t.after(() => cleanupFixture(fixture));

  const newInstallation = () => ({ p_id: randomUUID(), p_secret: randomBytes(32).toString("hex") });
  const first = newInstallation();
  const second = newInstallation();
  const subscription = (installation, endpoint = `https://fcm.googleapis.com/fcm/send/${randomUUID()}`) => ({
    ...installation,
    p_endpoint: endpoint,
    p_p256dh: "B" + "A".repeat(86),
    p_auth: "A".repeat(22),
    p_enroll: true,
  });
  const rpc = async (name, args) => checked(await fixture.user.rpc(name, args), name);

  const firstSubscription = subscription(first);
  assert.equal(await rpc("save_push_subscription", firstSubscription), true);
  assert.equal(await rpc("save_push_subscription", subscription(second)), true);
  assert.deepEqual(await rpc("get_push_installation", first), {
    enabled: true, hasSubscription: true, gameweekReminder: true, gameweekStarted: true,
  });

  // Even the same account needs proof of the particular installation.
  const wrongProof = { ...first, p_secret: second.p_secret };
  assert.equal(await rpc("get_push_installation", wrongProof), null);
  assert.equal(await rpc("update_push_preferences", { ...wrongProof, p_disable: true }), false);
  assert.equal(await rpc("save_push_subscription", subscription(wrongProof)), false);
  assert.equal(await rpc("save_push_subscription", subscription(second, firstSubscription.p_endpoint)), false);
  assert.equal(await rpc("save_push_subscription", subscription(second, "https://fcm.googleapis.com.example.invalid/fcm/send/test")), false);
  assert.equal(await rpc("queue_push_test", wrongProof), "disabled");
  assert.ok((await fixture.user.rpc("claim_push_test", { p_id: randomUUID() })).error);
  assert.equal(await rpc("queue_push_test", first), "unavailable");

  assert.equal(await rpc("update_push_preferences", { ...first, p_gameweek_started: false }), true);
  assert.equal(await rpc("save_push_subscription", { ...subscription(first), p_enroll: false }), true);
  assert.equal(await rpc("update_push_preferences", { ...first, p_disable: true }), true);
  assert.equal(await rpc("save_push_subscription", { ...subscription(first), p_enroll: false }), false);
  assert.deepEqual(await rpc("get_push_installation", first), {
    enabled: false, hasSubscription: false, gameweekReminder: true, gameweekStarted: false,
  });
  assert.deepEqual(await rpc("get_push_installation", second), {
    enabled: true, hasSubscription: true, gameweekReminder: true, gameweekStarted: true,
  });
  assert.equal(await rpc("save_push_subscription", subscription(first)), true);
  assert.equal((await rpc("get_push_installation", first)).gameweekStarted, false);
});
