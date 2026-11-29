"use client";

import { createContext, useEffect, useRef, useState, useSyncExternalStore, type ReactNode } from "react";
import { isStandaloneApp, standaloneDisplayMode } from "@/lib/pwa";

type MobilePlatform = "ios" | "android" | "other-mobile";

type NativeInstallPrompt = Event & {
  prompt: () => Promise<unknown>;
  userChoice: Promise<unknown>;
};

export const PwaInstallContext = createContext<{
  platform: MobilePlatform | null;
  canPrompt: boolean;
  takeInstallPrompt: () => NativeInstallPrompt | null;
} | null>(null);

function getInstallPlatform(): MobilePlatform | null {
  if (isStandaloneApp()) return null;

  const { userAgent, maxTouchPoints, userAgentData } = window.navigator as Navigator & {
    userAgentData?: { platform: string };
  };
  // iPad Safari can identify itself as macOS when requesting desktop sites.
  if (/iPhone|iPad|iPod/.test(userAgent) || (/Macintosh/.test(userAgent) && maxTouchPoints > 1)) {
    return "ios";
  }
  if (/Android/.test(userAgent) || userAgentData?.platform === "Android") return "android";
  if (/\b(Mobile|Tablet)\b/i.test(userAgent)) return "other-mobile";
  return null;
}

function subscribeToDisplayMode(update: () => void) {
  const displayMode = window.matchMedia(standaloneDisplayMode);
  displayMode.addEventListener("change", update);
  return () => displayMode.removeEventListener("change", update);
}

export function PwaInstallProvider({ children }: { children: ReactNode }) {
  const platform = useSyncExternalStore(subscribeToDisplayMode, getInstallPlatform, () => null);
  const [installed, setInstalled] = useState(false);
  const [hasInstallPrompt, setHasInstallPrompt] = useState(false);
  const pendingPrompt = useRef<NativeInstallPrompt | null>(null);

  useEffect(() => {
    if (platform !== "android" || installed) return;

    function savePrompt(event: Event) {
      const prompt = event as NativeInstallPrompt;
      event.preventDefault();
      pendingPrompt.current = prompt;
      setHasInstallPrompt(true);
    }

    function markInstalled() {
      setInstalled(true);
      pendingPrompt.current = null;
    }

    window.addEventListener("beforeinstallprompt", savePrompt);
    window.addEventListener("appinstalled", markInstalled);
    return () => {
      window.removeEventListener("beforeinstallprompt", savePrompt);
      window.removeEventListener("appinstalled", markInstalled);
      pendingPrompt.current = null;
      setHasInstallPrompt(false);
    };
  }, [platform, installed]);

  function takeInstallPrompt() {
    const prompt = pendingPrompt.current;
    pendingPrompt.current = null;
    setHasInstallPrompt(false);
    return prompt;
  }

  return (
    <PwaInstallContext.Provider value={{
      platform: installed ? null : platform,
      canPrompt: !installed && platform === "android" && hasInstallPrompt,
      takeInstallPrompt,
    }}>
      {children}
    </PwaInstallContext.Provider>
  );
}
