/**
 * Guards the two Android settings Google Play Console asked for on 1.5.1
 * (11. 12. 2026, CHYBY #12): R8 shrinking in the release build, and
 * edge-to-edge called by the activity on every Android version.
 * Both fail on the code before the fix.
 */
import { readFileSync } from "fs";
import path from "path";
import { describe, expect, it } from "vitest";

const root = path.resolve(__dirname, "../..");
const read = (p: string) => readFileSync(path.join(root, p), "utf8");

describe("Android release quality (Play Console)", () => {
  const gradle = read("android/app/build.gradle");
  const release = gradle.slice(gradle.indexOf("release {", gradle.indexOf("buildTypes")));

  it("release build runs R8 with resource shrinking", () => {
    expect(release).toMatch(/minifyEnabled\s+true/);
    expect(release).toMatch(/shrinkResources\s+true/);
    expect(release).toContain("proguard-android-optimize.txt");
  });

  it("MainActivity enables edge-to-edge after the bridge has set its theme (CHYBY #15)", () => {
    const activity = read("android/app/src/main/java/media/myve/portal/MainActivity.java");
    const enable = activity.indexOf("EdgeToEdge.enable(this)");
    expect(enable).toBeGreaterThan(-1);
    // Before super.onCreate it built the window under the launch theme and
    // 1.7 showed a black "MYVE Portál" title bar with the splash on top.
    expect(enable).toBeGreaterThan(activity.indexOf("super.onCreate"));
  });

  it("no theme of the app can show the system title bar (CHYBY #15)", () => {
    const styles = read("android/app/src/main/res/values/styles.xml");
    expect(styles).not.toMatch(/DarkActionBar/);
    const launch = styles.slice(styles.indexOf('name="AppTheme.NoActionBarLaunch"'));
    expect(launch).toMatch(/android:windowNoTitle">true/);
    expect(launch).toMatch(/android:windowActionBar">false/);
  });

  it("the portal page lets content run under the system bars", () => {
    expect(read("portal.html")).toMatch(/viewport-fit=cover/);
  });
});
