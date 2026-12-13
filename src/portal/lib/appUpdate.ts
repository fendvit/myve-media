/**
 * State of the "a new version is available" bar in the store app (Vít,
 * 2026-12-13: the same thing eAutoškola has). Pure, no Capacitor, so it runs
 * in Node tests.
 *
 * The numbers are the enum values of @capawesome/capacitor-app-update:
 * updateAvailability 2 = UPDATE_AVAILABLE; installStatus 1 = PENDING,
 * 2 = DOWNLOADING, 11 = DOWNLOADED (Android Play Core only).
 */
export type UpdatePhase = "none" | "available" | "downloading" | "downloaded";

export const UPDATE_AVAILABLE = 2;
export const INSTALL_PENDING = 1;
export const INSTALL_DOWNLOADING = 2;
export const INSTALL_DOWNLOADED = 11;

export function updatePhase(info: {
  updateAvailability?: number;
  installStatus?: number;
}): UpdatePhase {
  if (info.installStatus === INSTALL_DOWNLOADED) return "downloaded";
  if (info.installStatus === INSTALL_DOWNLOADING || info.installStatus === INSTALL_PENDING)
    return "downloading";
  if (info.updateAvailability === UPDATE_AVAILABLE) return "available";
  return "none";
}

/** Where to switch on automatic updates, per store. */
export function autoUpdateTip(platform: "android" | "ios"): string {
  return platform === "ios"
    ? "Aby se aplikace aktualizovala sama: Nastavení → App Store → Aktualizace aplikací."
    : "Aby se aplikace aktualizovala sama: Google Play → MYVE Portál → ⋮ → Povolit automatické aktualizace.";
}
