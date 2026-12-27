"use server";

import { getPushInstallation, pushNotificationsEnabled } from "@/lib/push-installation";
import { createClient, getClaims } from "@/lib/supabase/server";

type Preferences = {
  enabled: boolean;
  hasSubscription: boolean;
  gameweekReminder: boolean;
  gameweekStarted: boolean;
};

type Subscription = { endpoint: string; keys?: Record<string, string> };

function pushPublicKey() {
  return pushNotificationsEnabled() ? process.env.PUSH_VAPID_PUBLIC_KEY?.trim() : null;
}

export async function getPushSettings() {
  const publicKey = pushPublicKey();
  if (!publicKey) return { publicKey: null, preferences: null };
  if (!(await getClaims()).data?.claims.sub) throw new Error("Sign in to manage notifications.");

  const installation = await getPushInstallation();
  if (!installation) return { publicKey, preferences: null };

  const supabase = await createClient();
  const { data, error } = await supabase.rpc("get_push_installation", installation);
  if (error) throw new Error("Could not load notification preferences.");
  return { publicKey, preferences: data as Preferences | null };
}

export async function savePushSubscription(subscription: Subscription, enroll: boolean) {
  if (!pushPublicKey() || !(await getClaims()).data?.claims.sub) return false;
  const installation = await getPushInstallation(enroll);
  if (!installation || !subscription?.keys) return false;

  const supabase = await createClient();
  const { data, error } = await supabase.rpc("save_push_subscription", {
    ...installation,
    p_endpoint: subscription.endpoint,
    p_p256dh: subscription.keys.p256dh,
    p_auth: subscription.keys.auth,
    p_enroll: enroll,
  });
  return !error && data === true;
}

export async function updatePushPreferences(request: {
  disable?: boolean;
  gameweekReminder?: boolean;
  gameweekStarted?: boolean;
}) {
  if (!pushNotificationsEnabled()) return false;
  const installation = await getPushInstallation();
  if (!installation) return false;

  const supabase = await createClient();
  const { data, error } = await supabase.rpc("update_push_preferences", {
    ...installation,
    p_disable: request.disable ?? false,
    p_gameweek_reminder: request.gameweekReminder,
    p_gameweek_started: request.gameweekStarted,
  });
  return !error && data === true;
}

export async function queuePushTest() {
  if (!pushPublicKey()) return "unavailable";
  const installation = await getPushInstallation();
  if (!installation) return "disabled";

  const supabase = await createClient();
  const { data, error } = await supabase.rpc("queue_push_test", installation);
  if (error) throw new Error("Could not queue the test notification.");
  return data as "queued" | "unavailable" | "disabled" | "rate_limited";
}
