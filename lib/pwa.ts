export const standaloneDisplayMode = "(display-mode: standalone)";
export const installGuideParam = "install";

export function isInstallGuideRequest(pathname: string, params: Pick<URLSearchParams, "get">) {
  return pathname === "/dashboard/overview" && params.get(installGuideParam) === "1";
}

export function isStandaloneApp() {
  return window.matchMedia(standaloneDisplayMode).matches ||
    (window.navigator as Navigator & { standalone?: boolean }).standalone === true;
}
