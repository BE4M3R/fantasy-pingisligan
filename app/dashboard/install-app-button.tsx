"use client";

import Image from "next/image";
import { usePathname, useSearchParams } from "next/navigation";
import { useCallback, useContext, useEffect, useId, useRef, useState } from "react";
import { PwaInstallContext } from "@/app/pwa-install-provider";
import { trackAnalyticsEvent } from "@/lib/analytics";
import { installGuideParam, isInstallGuideRequest } from "@/lib/pwa";
import { useBodyScrollLock } from "./use-body-scroll-lock";

const deviceOptionClassName =
  "min-h-11 rounded-md border border-[var(--pf-brand-blue-border)] px-3 text-sm font-semibold aria-pressed:bg-[var(--pf-brand-blue-soft)] focus-visible:outline-2 focus-visible:outline-[var(--pf-brand-blue)]";
const guideActionClassName =
  "min-h-11 w-full rounded-md px-4 text-sm font-bold focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--pf-brand-blue)]";

export function InstallAppButton({ canOpenFromLink }: { canOpenFromLink: boolean }) {
  const install = useContext(PwaInstallContext);
  const pathname = usePathname();
  const params = useSearchParams();
  const installHintId = useId();
  const openFromLink = Boolean(install?.platform) && canOpenFromLink && isInstallGuideRequest(pathname, params);
  const dialogRef = useRef<HTMLDialogElement>(null);
  const titleRef = useRef<HTMLHeadingElement>(null);
  const prompting = useRef(false);
  const [isOpen, setIsOpen] = useState(false);
  const [selectedPlatform, setSelectedPlatform] = useState<"ios" | "android">();
  useBodyScrollLock(Boolean(install?.platform) && isOpen);

  const openGuide = useCallback(() => {
    const dialog = dialogRef.current;
    if (!dialog || dialog.open) return;
    dialog.showModal();
    titleRef.current?.focus({ preventScroll: true });
    dialog.scrollTop = 0;
    setIsOpen(true);
  }, []);

  useEffect(() => {
    if (!openFromLink) return;
    let active = true;

    function openLinkedGuide() {
      if (!active) return;
      const url = new URL(window.location.href);
      const dialog = dialogRef.current;
      if (!dialog || !isInstallGuideRequest(url.pathname, url.searchParams)) return;
      if (!dialog.open) {
        if (document.querySelector("dialog[open]")) return;
        const settings = dialog.closest("details");
        if (settings) {
          settings.open = true;
          settings.querySelector("summary")?.focus({ preventScroll: true });
        }
        openGuide();
      }
      // Consume this visit's request and preserve other parameters and the fragment.
      url.searchParams.delete(installGuideParam);
      window.history.replaceState(null, "", url);
    }

    queueMicrotask(openLinkedGuide);
    document.addEventListener("close", openLinkedGuide, true);
    return () => {
      active = false;
      document.removeEventListener("close", openLinkedGuide, true);
    };
  }, [openFromLink, openGuide]);

  if (!install || (!install.platform && !install.isDesktop)) return null;
  const { platform, canPrompt, isDesktop, takeInstallPrompt } = install;
  const guide = platform === "other-mobile" ? selectedPlatform : platform;

  async function installApp() {
    if (prompting.current) return;
    trackAnalyticsEvent("Install App Clicked");
    const prompt = takeInstallPrompt();
    if (!prompt) {
      openGuide();
      return;
    }

    prompting.current = true;
    if (dialogRef.current?.open) titleRef.current?.focus({ preventScroll: true });
    try {
      await prompt.prompt();
      await prompt.userChoice;
      // A dismissed prompt is single-use. Leave the guide for the next tap.
    } catch {
      openGuide();
    } finally {
      prompting.current = false;
    }
  }

  return (
    <>
      <section aria-label="App installation" className="mt-4 border-b border-[var(--pf-card-border)] pb-4">
        <div className="group/install relative">
          <button
            aria-describedby={isDesktop ? installHintId : undefined}
            aria-disabled={isDesktop || undefined}
            aria-haspopup={platform ? "dialog" : undefined}
            className={`flex min-h-11 w-full items-center justify-between gap-3 rounded-md border-2 px-3 text-sm font-semibold focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--pf-brand-blue-hover)] ${isDesktop
              ? "cursor-not-allowed border-[var(--pf-card-border)] bg-[var(--pf-navy-elevated)] text-[var(--pf-text-muted)]"
              : "border-[var(--pf-brand-blue)] bg-[var(--pf-brand-blue-soft)] text-[var(--pf-text)] transition hover:border-[var(--pf-brand-blue-hover)]"}`}
            onClick={platform ? installApp : undefined}
            type="button"
          >
            <span className="flex items-center gap-2">
              <svg
                aria-hidden="true"
                className={isDesktop ? "h-4 w-4" : "h-4 w-4 text-[var(--pf-brand-blue-hover)]"}
                fill="none"
                stroke="currentColor"
                strokeLinecap="round"
                strokeLinejoin="round"
                strokeWidth="1.8"
                viewBox="0 0 24 24"
              >
                <path d="M12 3v12m-4-4 4 4 4-4M5 15v5h14v-5" />
              </svg>
              Install app
            </span>
            {platform && <span aria-hidden="true" className="text-[var(--pf-brand-blue-hover)]">→</span>}
          </button>
          {isDesktop && (
            <div
              className="invisible absolute left-0 top-full z-10 pt-1 group-hover/install:visible group-focus-within/install:visible"
              id={installHintId}
              role="tooltip"
            >
              <p className="rounded-md border border-[var(--pf-card-border)] bg-[var(--pf-navy-deep)] px-2 py-1 text-xs text-[var(--pf-text)] shadow-lg">
                App can be installed on phone
              </p>
            </div>
          )}
        </div>
      </section>

      {platform && <dialog
        aria-labelledby="install-app-title"
        className="m-auto max-h-[calc(100dvh-2rem)] w-[calc(100%-2rem)] max-w-md overflow-y-auto overscroll-contain rounded-xl border border-[var(--pf-card-border)] bg-[var(--pf-navy)] p-0 text-[var(--pf-text)] shadow-2xl backdrop:bg-[var(--pf-navy-deep)]/80"
        onClick={(event) => {
          if (event.target === dialogRef.current) dialogRef.current.close();
        }}
        onClose={() => setIsOpen(false)}
        ref={dialogRef}
      >
        <div className="p-5 sm:p-6">
          <div className="flex items-center gap-3">
            <Image
              alt=""
              className="shrink-0 rounded-lg"
              height={44}
              src="/branding/apple-touch-icon.png"
              width={44}
            />
            <h2 className="text-xl font-black outline-none" id="install-app-title" ref={titleRef} tabIndex={-1}>
              Install app
            </h2>
          </div>

          {platform === "other-mobile" && (
            <div aria-label="Choose your device" className="mt-4 grid grid-cols-2 gap-2" role="group">
              <button
                aria-pressed={guide === "ios"}
                className={deviceOptionClassName}
                onClick={() => setSelectedPlatform("ios")}
                type="button"
              >
                iPhone or iPad
              </button>
              <button
                aria-pressed={guide === "android"}
                className={deviceOptionClassName}
                onClick={() => setSelectedPlatform("android")}
                type="button"
              >
                Android
              </button>
            </div>
          )}

          {guide && (
            <div className="mt-4 rounded-lg border border-[var(--pf-card-border)] bg-[var(--pf-navy-elevated)] p-4 text-sm leading-5">
              <h3 className="font-bold">{guide === "ios" ? "On iPhone or iPad" : "On Android"}</h3>
              {guide === "ios" ? (
                <ol className="mt-2 list-decimal space-y-2 pl-5">
                  <li>Open the website in <strong>Safari</strong>.</li>
                  <li>
                    Tap the{" "}
                    <svg
                      aria-label="Three-dot menu"
                      className="inline size-4 align-text-bottom text-[var(--pf-text)]"
                      fill="none"
                      role="img"
                      stroke="currentColor"
                      strokeWidth="1.8"
                      viewBox="0 0 24 24"
                    >
                      <circle cx="12" cy="12" r="10" />
                      <g fill="currentColor" stroke="none">
                        <circle cx="7" cy="12" r="1.4" />
                        <circle cx="12" cy="12" r="1.4" />
                        <circle cx="17" cy="12" r="1.4" />
                      </g>
                    </svg>{" "}
                    →{" "}
                    <strong className="whitespace-nowrap">
                      <svg
                        aria-hidden="true"
                        className="inline size-4 align-text-bottom"
                        fill="none"
                        stroke="currentColor"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        strokeWidth="1.8"
                        viewBox="0 0 24 24"
                      >
                        <path d="M12 15V3m-4 4 4-4 4 4M7 10H5v11h14V10h-2" />
                      </svg>{" "}
                      Share
                    </strong>.
                  </li>
                  <li>
                    Scroll down and tap{" "}
                    <strong className="whitespace-nowrap">
                      <svg
                        aria-hidden="true"
                        className="inline size-4 align-text-bottom"
                        fill="none"
                        stroke="currentColor"
                        strokeLinecap="round"
                        strokeWidth="1.8"
                        viewBox="0 0 24 24"
                      >
                        <rect height="18" rx="2" width="18" x="3" y="3" />
                        <path d="M12 8v8M8 12h8" />
                      </svg>{" "}
                      Add to Home Screen
                    </strong>.
                  </li>
                  <li>Turn on <strong>Open as Web App</strong>, then tap <strong>Add</strong>.</li>
                </ol>
              ) : (
                <ol className="mt-2 list-decimal space-y-2 pl-5">
                  <li>Open Pingisligan Fantasy in <strong>Chrome</strong>.</li>
                  <li>
                    Tap Chrome’s menu{" "}
                    <span aria-hidden="true" className="font-bold text-[var(--pf-brand-blue-hover)]">⋮</span>{" "}
                    and choose <strong>Add to Home screen</strong>.
                  </li>
                  <li>Tap <strong>Install app</strong>, then confirm.</li>
                </ol>
              )}
            </div>
          )}

          <div className={canPrompt ? "mt-4 grid grid-cols-2 gap-2" : "mt-4"}>
            <button
              className={`${guideActionClassName} ${canPrompt
                ? "border border-[var(--pf-brand-blue-border)] text-[var(--pf-text)] hover:bg-[var(--pf-brand-blue-soft)]"
                : "bg-[var(--pf-brand-blue)] text-[var(--pf-navy-deep)] hover:bg-[var(--pf-brand-blue-hover)]"}`}
              onClick={() => dialogRef.current?.close()}
              type="button"
            >
              Done
            </button>
            {canPrompt && (
              <button
                className={`${guideActionClassName} bg-[var(--pf-brand-blue)] text-[var(--pf-navy-deep)] hover:bg-[var(--pf-brand-blue-hover)]`}
                onClick={installApp}
                type="button"
              >
                Install app
              </button>
            )}
          </div>
        </div>
      </dialog>}
    </>
  );
}
