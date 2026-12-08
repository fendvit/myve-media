import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

// CHYBY #11: App Review crashed 1.5 (11) and 1.5.1 (12) on launch (iPadOS 27.2.1):
// EXC_BREAKPOINT in _UIApplicationEvaluateRuntimeIssueForNoSceneLifecycleAdoption.
// An app built with the iOS 27 SDK must declare a scene manifest and a scene delegate.
describe("iOS scene lifecycle", () => {
  const plist = readFileSync("ios/App/App/Info.plist", "utf8");
  const swift = readFileSync("ios/App/App/AppDelegate.swift", "utf8");

  it("declares UIApplicationSceneManifest with the SceneDelegate and the Main storyboard", () => {
    expect(plist).toContain("<key>UIApplicationSceneManifest</key>");
    expect(plist).toContain("<string>$(PRODUCT_MODULE_NAME).SceneDelegate</string>");
    expect(plist).toMatch(/<key>UISceneStoryboardFile<\/key>\s*<string>Main<\/string>/);
  });

  it("has a SceneDelegate class that forwards URL opens to Capacitor", () => {
    expect(swift).toMatch(/class SceneDelegate: UIResponder, UIWindowSceneDelegate/);
    expect(swift).toContain("openURLContexts");
  });
});
