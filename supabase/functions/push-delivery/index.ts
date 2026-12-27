import { timingSafeEqual } from "node:crypto";
import { createClient } from "npm:@supabase/supabase-js@2.108.2";
import { encryptNotification, vapidHeaders } from "npm:@block65/webcrypto-web-push@2.0.0";

const encoder = new TextEncoder();
const json = (status: number) => new Response(null, { status });
// Apple can reject a Topic that uses the base64url alphabet but cannot be decoded.
const testTopic = btoa("pingisligan-push-test");
const applePushReasons = new Set([
  "BadAuthorizationHeader",
  "BadJwtToken",
  "BadPath",
  "BadTtl",
  "BadUrgency",
  "BadVapidPublicKey",
  "BadWebPushRequest",
  "BadWebPushTopic",
  "IdleTimeout",
  "InternalServerError",
  "MethodNotAllowed",
  "PayloadTooLarge",
  "ServiceUnavailable",
  "Shutdown",
  "TooManyRequests",
  "VapidPkHashMismatch",
]);

Deno.serve(async (request) => {
  if (request.method !== "POST") return json(405);
  const expectedSecret = Deno.env.get("PUSH_TEST_WORKER_SECRET") ?? "";
  const suppliedSecret = request.headers.get("X-Push-Worker-Secret") ?? "";
  if (!/^[a-f0-9]{64}$/.test(expectedSecret) || !/^[a-f0-9]{64}$/.test(suppliedSecret) ||
    !timingSafeEqual(encoder.encode(expectedSecret), encoder.encode(suppliedSecret))) return json(401);

  const body = await request.json().catch(() => null);
  const id = body?.id;
  if (typeof id !== "string" || !/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(id)) return json(400);

  const supabaseUrl = Deno.env.get("SUPABASE_URL");
  const adminKey = JSON.parse(Deno.env.get("SUPABASE_SECRET_KEYS") ?? "{}").default ??
    Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  const vapid = {
    subject: Deno.env.get("PUSH_VAPID_SUBJECT"),
    publicKey: Deno.env.get("PUSH_VAPID_PUBLIC_KEY"),
    privateKey: Deno.env.get("PUSH_VAPID_PRIVATE_KEY"),
  };
  if (!supabaseUrl || !adminKey || !vapid.publicKey || !vapid.privateKey || !vapid.subject) return json(503);

  const supabase = createClient(supabaseUrl, adminKey, { auth: { persistSession: false } });
  const { data: claimed, error: claimError } = await supabase.rpc("claim_push_test", { p_id: id }).maybeSingle();
  if (claimError) return json(500);
  if (!claimed) return json(204);
  const row = claimed as { endpoint: string; p256dh: string; auth_key: string };
  let providerStatus: number | null = null;
  let expired = false;

  try {
    const url = new URL(row.endpoint);
    const google = url.hostname === "fcm.googleapis.com" && url.pathname.startsWith("/fcm/send/");
    const apple = url.hostname.endsWith(".push.apple.com");
    if (url.protocol !== "https:" || url.port || url.username || url.password || url.hash || (!google && !apple)) {
      throw new Error("Unsupported push endpoint");
    }

    const subscription = {
      endpoint: row.endpoint, expirationTime: null,
      keys: { p256dh: row.p256dh, auth: row.auth_key },
    };
    const cacheKey = { p_origin: url.origin, p_public_key: vapid.publicKey };
    let { data: authorization, error: cacheError } = await supabase.rpc("get_push_vapid_header", cacheKey);
    if (cacheError) throw new Error("Could not read VAPID header");
    if (!authorization) {
      const signed = await vapidHeaders(subscription, vapid);
      ({ data: authorization, error: cacheError } = await supabase.rpc("get_push_vapid_header", {
        ...cacheKey, p_authorization: signed.headers.authorization,
      }));
      if (cacheError || !authorization) throw new Error("Could not store VAPID header");
    }

    const encrypted = await encryptNotification(subscription, encoder.encode(JSON.stringify({ kind: "test" })));
    const response = await fetch(url, {
      method: "POST",
      headers: {
        Authorization: authorization,
        "Content-Encoding": "aes128gcm",
        "Content-Type": "application/octet-stream",
        TTL: "60",
        Topic: testTopic,
      },
      body: new Uint8Array(encrypted).buffer,
      redirect: "error",
      signal: AbortSignal.timeout(6000),
    });
    providerStatus = response.status;
    expired = providerStatus === 410 || (google && providerStatus === 404);
    if (apple && !response.ok) {
      const { reason } = await response.json().catch(() => null) ?? {};
      console.warn("Apple rejected push test", {
        id,
        status: providerStatus,
        reason: applePushReasons.has(reason) ? reason : "unknown",
      });
    } else {
      await response.body?.cancel();
    }
  } catch {
    // Network, validation, and encryption errors can contain the endpoint or key.
    console.warn("Push test send failed", { id });
  }

  const { error: finishError } = await supabase.rpc("finish_push_test", {
    p_id: id, p_status: providerStatus, p_expired: expired,
  });
  if (finishError) {
    console.warn("Push test outcome could not be recorded", { id });
    return json(500);
  }
  return json(204);
});
