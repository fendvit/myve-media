import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { autoUpdateTip, updatePhase } from "@/portal/lib/appUpdate";

describe("portal update bar (2026-12-13, same as eAutoškola)", () => {
  it("maps store state to the bar's phase", () => {
    expect(updatePhase({ updateAvailability: 1 })).toBe("none");
    expect(updatePhase({})).toBe("none");
    expect(updatePhase({ updateAvailability: 2 })).toBe("available");
    expect(updatePhase({ updateAvailability: 2, installStatus: 2 })).toBe("downloading");
    expect(updatePhase({ installStatus: 1 })).toBe("downloading");
    expect(updatePhase({ updateAvailability: 2, installStatus: 11 })).toBe("downloaded");
  });

  it("tells each store where automatic updates are", () => {
    expect(autoUpdateTip("android")).toContain("Google Play");
    expect(autoUpdateTip("ios")).toContain("App Store");
  });

  it("is mounted in the portal and the native plugin is wired into Android", () => {
    expect(readFileSync("src/portal/PortalApp.tsx", "utf8")).toContain("<UpdateBanner />");
    const pkg = JSON.parse(readFileSync("package.json", "utf8"));
    expect(pkg.dependencies["@capawesome/capacitor-app-update"]).toMatch(/^\^7\./);
    expect(readFileSync("android/capacitor.settings.gradle", "utf8")).toContain("capawesome-capacitor-app-update");
  });
});
