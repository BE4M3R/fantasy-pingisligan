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
  isPhone: boolean;
  isDesktop: boolean;
  canPrompt: boolean;
  takeInstallPrompt: () => NativeInstallPrompt | null;
} | null>(null);

const devices = {
  desktop: { platform: null, isPhone: false },
  iphone: { platform: "ios", isPhone: true },
  ipad: { platform: "ios", isPhone: false },
  androidPhone: { platform: "android", isPhone: true },
  androidTablet: { platform: "android", isPhone: false },
  otherPhone: { platform: "other-mobile", isPhone: true },
  otherTablet: { platform: "other-mobile", isPhone: false },
} as const;

function getDevice() {
  const { userAgent, maxTouchPoints, userAgentData } = window.navigator as Navigator & {
    userAgentData?: { platform: string; mobile: boolean };
  };
  if (/iPhone|iPod/.test(userAgent)) return devices.iphone;
  // iPad Safari can identify itself as macOS when requesting desktop sites.
  if (/iPad/.test(userAgent) || (/Macintosh/.test(userAgent) && maxTouchPoints > 1)) return devices.ipad;

  const isPhone = !/\bTablet\b/i.test(userAgent) && (/\bMobile\b/i.test(userAgent) || userAgentData?.mobile);
  if (/Android/.test(userAgent) || userAgentData?.platform === "Android") {
    return isPhone ? devices.androidPhone : devices.androidTablet;
  }
  if (isPhone) return devices.otherPhone;
  if (/\bTablet\b/i.test(userAgent)) return devices.otherTablet;
  return devices.desktop;
}

function subscribeToDisplayMode(update: () => void) {
  const displayMode = window.matchMedia(standaloneDisplayMode);
  displayMode.addEventListener("change", update);
  return () => displayMode.removeEventListener("change", update);
}

export function PwaInstallProvider({ children }: { children: ReactNode }) {
  const device = useSyncExternalStore(subscribeToDisplayMode, getDevice, () => null);
  const standalone = useSyncExternalStore(subscribeToDisplayMode, isStandaloneApp, () => false);
  const platform = standalone ? null : device?.platform ?? null;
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
      isPhone: device?.isPhone ?? false,
      isDesktop: device === devices.desktop,
      canPrompt: !installed && platform === "android" && hasInstallPrompt,
      takeInstallPrompt,
    }}>
      {children}
    </PwaInstallContext.Provider>
  );
}
