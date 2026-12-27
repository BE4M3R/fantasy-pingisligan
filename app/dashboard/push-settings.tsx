"use client";

import { useCallback, useContext, useEffect, useId, useRef, useState } from "react";
import { PwaInstallContext } from "@/app/pwa-install-provider";
import { isStandaloneApp } from "@/lib/pwa";
import { getPushSettings, queuePushTest, savePushSubscription, updatePushPreferences } from "./push-actions";
import { useBodyScrollLock } from "./use-body-scroll-lock";

type Preferences = NonNullable<Awaited<ReturnType<typeof getPushSettings>>["preferences"]>;

const installMessage = "Install Pingisligan Fantasy to receive Gameweek reminders and competition notifications on your phone.";
const testMessages = {
  queued: "Test queued. Check your phone’s notifications.",
  unavailable: "Test delivery is unavailable in this environment.",
  disabled: "Enable notifications on this installation first.",
  rate_limited: "Wait one minute before sending another test.",
};

export function PushSettings() {
  const device = useContext(PwaInstallContext);
  const trigger = useRef<HTMLButtonElement>(null);
  const dialog = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const [isOpen, setIsOpen] = useState(false);
  const [mode, setMode] = useState<"browser" | "insecure" | "unsupported" | "loading" | "unavailable" | "app" | "error">();
  const [permission, setPermission] = useState<NotificationPermission>("default");
  const [preferences, setPreferences] = useState<Preferences | null>(null);
  const [registration, setRegistration] = useState<ServiceWorkerRegistration>();
  const [publicKey, setPublicKey] = useState<string>();
  const [pending, setPending] = useState(false);
  const [feedback, setFeedback] = useState("");
  const busy = useRef(false);

  useBodyScrollLock(isOpen);

  const inspect = useCallback(async () => {
    if (busy.current) return;
    if (!isStandaloneApp()) return setMode("browser");
    if (!window.isSecureContext) return setMode("insecure");
    if (!("Notification" in window) || !("PushManager" in window) || !("serviceWorker" in navigator)) {
      return setMode("unsupported");
    }

    busy.current = true;
    try {
      const settings = await getPushSettings();
      if (!settings.publicKey) return setMode("unavailable");

      const worker = await navigator.serviceWorker.register("/push-worker.js");
      const active = worker.active ? worker : await navigator.serviceWorker.ready;
      setPublicKey(settings.publicKey);
      setRegistration(active);
      setPermission(Notification.permission);

      const subscription = await active.pushManager.getSubscription();
      let saved = settings.preferences;
      if (saved?.enabled && (Notification.permission !== "granted" || !subscription)) {
        if (!await updatePushPreferences({ disable: true })) throw new Error();
        saved = { ...saved, enabled: false, hasSubscription: false };
      } else if (saved?.enabled && subscription) {
        const { endpoint, keys } = subscription.toJSON();
        if (!endpoint || !await savePushSubscription({ endpoint, keys }, false)) throw new Error();
      }
      setPreferences(saved);
      setMode("app");
    } catch {
      setMode("error");
    } finally {
      busy.current = false;
    }
  }, []);

  useEffect(() => {
    function refreshPermission() {
      if (!document.hidden && dialog.current?.open) void inspect();
    }
    document.addEventListener("visibilitychange", refreshPermission);
    return () => document.removeEventListener("visibilitychange", refreshPermission);
  }, [inspect]);

  function openSettings() {
    if (!dialog.current || dialog.current.open) return;
    dialog.current.showModal();
    setIsOpen(true);
    setMode((current) => current ?? "loading");
    void inspect();
  }

  async function change(action: () => Promise<void>) {
    if (busy.current) return;
    busy.current = true;
    setPending(true);
    setFeedback("");
    try {
      await action();
    } catch {
      setFeedback("Could not update notifications. Please try again.");
    } finally {
      setPending(false);
      busy.current = false;
    }
  }

  function enable() {
    if (!registration || !publicKey || busy.current) return;
    // Start the subscription in the tap handler to retain activation on iOS.
    void change(async () => {
      try {
        const applicationServerKey = Uint8Array.from(
          atob(publicKey.replace(/-/g, "+").replace(/_/g, "/")),
          (character) => character.charCodeAt(0),
        );
        const subscription = await registration.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey });
        const { endpoint, keys } = subscription.toJSON();
        if (!endpoint || !await savePushSubscription({ endpoint, keys }, true)) throw new Error();
        setPreferences({
          gameweekReminder: preferences?.gameweekReminder ?? true,
          gameweekStarted: preferences?.gameweekStarted ?? true,
          enabled: true,
          hasSubscription: true,
        });
      } finally {
        setPermission(Notification.permission);
      }
    });
  }

  if (!device?.isPhone) return null;

  const enabled = preferences?.enabled && preferences.hasSubscription && permission === "granted";
  const actionClass = "min-h-11 w-full rounded-md border border-[var(--pf-brand-blue-border)] bg-[var(--pf-navy-elevated)] px-3 text-sm font-semibold text-[var(--pf-text)] hover:border-[var(--pf-brand-blue)] focus-visible:outline-2 focus-visible:outline-[var(--pf-brand-blue)] disabled:opacity-55";

  return (
    <div className="mb-4 mt-2 border-b border-[var(--pf-card-border)] pb-4">
      <button
        aria-haspopup="dialog"
        className="flex min-h-11 w-full items-center gap-2 rounded-md border border-[var(--pf-brand-blue-border)] bg-[var(--pf-navy-elevated)] px-3 text-sm font-semibold text-[var(--pf-text)] hover:border-[var(--pf-brand-blue)] focus-visible:outline-2 focus-visible:outline-[var(--pf-brand-blue)]"
        onClick={openSettings}
        ref={trigger}
        type="button"
      >
        <svg aria-hidden="true" className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
          <path d="M18 8a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9m-8 12a2 2 0 0 0 4 0" />
        </svg>
        Notifications
      </button>

      <dialog
        aria-labelledby={titleId}
        className="m-auto max-h-[calc(100dvh-2rem)] w-[calc(100%-2rem)] max-w-md overflow-y-auto overscroll-contain rounded-xl border border-[var(--pf-card-border)] bg-[var(--pf-navy)] p-0 text-[var(--pf-text)] shadow-2xl backdrop:bg-[var(--pf-navy-deep)]/80"
        onClick={(event) => {
          if (event.target === event.currentTarget) event.currentTarget.close();
        }}
        onClose={() => {
          setIsOpen(false);
          trigger.current?.focus({ preventScroll: true });
        }}
        ref={dialog}
      >
        <div className="p-5 sm:p-6">
          <div className="-mt-2 mb-3 flex items-center justify-between gap-4">
            <h2 className="text-xl font-black" id={titleId}>Notifications</h2>
            <button
              aria-label="Close notifications"
              className="-mr-2 flex size-11 shrink-0 items-center justify-center rounded-md text-2xl leading-none text-[var(--pf-text-muted)] hover:bg-[var(--pf-navy-elevated)] hover:text-[var(--pf-text)] focus-visible:outline-2 focus-visible:outline-[var(--pf-brand-blue)]"
              onClick={() => dialog.current?.close()}
              type="button"
            >
              ×
            </button>
          </div>
          <div className="space-y-3 text-sm">
            {mode === "browser" && <p className="text-[var(--pf-text-muted)]">{installMessage}</p>}
            {mode === "insecure" && <p>Notifications require HTTPS. Install the app from its HTTPS address to enable them.</p>}
            {mode === "unsupported" && <p>Notifications are unavailable on this device.</p>}
            {mode === "unavailable" && <p>Notifications aren’t available in this environment.</p>}
            {mode === "loading" && <p role="status">Loading notification settings…</p>}
            {mode === "error" && (
              <button className={actionClass} onClick={() => void inspect()} type="button">Retry loading notifications</button>
            )}
            {mode === "app" && (
              <>
                {permission === "denied" ? (
                  <p>Allow notifications for Pingisligan Fantasy in your device settings to enable them here.</p>
                ) : enabled ? (
                  <button className={actionClass} disabled={pending} onClick={() => void change(async () => {
                    if (!preferences || !await updatePushPreferences({ disable: true })) throw new Error();
                    setPreferences({ ...preferences, enabled: false, hasSubscription: false });
                  })} type="button">Disable on this device</button>
                ) : (
                  <button className={actionClass} disabled={pending} onClick={enable} type="button">Enable on this device</button>
                )}
                {enabled && preferences && (
                  <>
                    <fieldset className="space-y-1" disabled={pending}>
                      <legend className="sr-only">Gameweek notification categories</legend>
                      {([
                        ["gameweekReminder", "Gameweek reminder"],
                        ["gameweekStarted", "Gameweek started"],
                      ] as const).map(([field, label]) => (
                        <label className="flex min-h-11 cursor-pointer items-center justify-between gap-3 px-1" key={field}>
                          {label}
                          <input checked={preferences[field]} className="h-5 w-5 shrink-0 accent-[var(--pf-brand-blue)]" onChange={(event) => {
                            const checked = event.currentTarget.checked;
                            void change(async () => {
                              if (!await updatePushPreferences({ [field]: checked })) throw new Error();
                              setPreferences({ ...preferences, [field]: checked });
                            });
                          }} type="checkbox" />
                        </label>
                      ))}
                    </fieldset>
                    <button className={actionClass} disabled={pending} onClick={() => void change(async () => {
                      setFeedback(testMessages[await queuePushTest()]);
                    })} type="button">Send test notification</button>
                  </>
                )}
              </>
            )}
            {feedback && <p role="status">{feedback}</p>}
          </div>
        </div>
      </dialog>
    </div>
  );
}
