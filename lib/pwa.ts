export const standaloneDisplayMode = "(display-mode: standalone)";

export function isStandaloneApp() {
  return window.matchMedia(standaloneDisplayMode).matches ||
    (window.navigator as Navigator & { standalone?: boolean }).standalone === true;
}
