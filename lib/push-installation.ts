import "server-only";
import { randomBytes, randomUUID } from "node:crypto";
import { cookies } from "next/headers";

export function pushNotificationsEnabled() {
  return process.env.PUSH_NOTIFICATIONS_ENABLED === "true";
}

const cookieName = "pf-push-installation";

export async function getPushInstallation(create = false) {
  const store = await cookies();
  const existing = store.get(cookieName)?.value;
  const [id, secret, ...rest] = existing?.split(".") ?? [];
  if (id && secret && rest.length === 0 && /^[\da-f-]{36}$/.test(id) && /^[\da-f]{64}$/.test(secret)) {
    return { p_id: id, p_secret: secret };
  }
  if (!create) return null;

  const installation = { p_id: randomUUID(), p_secret: randomBytes(32).toString("hex") };
  store.set(cookieName, installation.p_id + "." + installation.p_secret, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: 60 * 60 * 24 * 400,
  });
  return installation;
}
