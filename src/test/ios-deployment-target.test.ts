import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

// CHYBY #8: Codemagic's Xcode 27 builds only for iOS 15.0+. With 14.0 in the project or the
// Podfile, the archive fails ("deployment target 14.0 … supported 15.0 to 27.2").
describe("iOS deployment target", () => {
  it("is at least 15.0 in the Xcode project", () => {
    const pbx = readFileSync("ios/App/App.xcodeproj/project.pbxproj", "utf8");
    const targets = [...pbx.matchAll(/IPHONEOS_DEPLOYMENT_TARGET = ([\d.]+);/g)].map((m) => Number(m[1]));
    expect(targets.length).toBeGreaterThan(0);
    for (const t of targets) expect(t).toBeGreaterThanOrEqual(15);
  });

  it("is at least 15.0 in the Podfile, and every pod is lifted to it", () => {
    const podfile = readFileSync("ios/App/Podfile", "utf8");
    const platform = Number(/platform :ios, '([\d.]+)'/.exec(podfile)?.[1]);
    expect(platform).toBeGreaterThanOrEqual(15);
    expect(podfile).toMatch(/IPHONEOS_DEPLOYMENT_TARGET'\] = '15\.0'/);
  });
});
