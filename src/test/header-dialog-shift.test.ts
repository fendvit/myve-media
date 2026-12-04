import { readFileSync } from "fs";
import { resolve } from "path";
import { describe, expect, it } from "vitest";

// CHYBY #7 (2026-12-04, Vít): opening „Konzultace zdarma“ / „Zjistit, co by to stálo“ moved the whole
// header ~5 px to the right. The dialog's scroll lock (react-remove-scroll) hides the scrollbar and
// gives <body> a margin of the scrollbar's width, but a fixed full-width element ignores the body and
// spans the now wider window. The library's answer is the class `right-scroll-bar-position`, which
// gives the element `right: <scrollbar width>` while the lock is on. Measured with real scrollbars
// in Chromium: logo 63 → 68 px before the fix, 63 → 63 after.
const root = resolve(__dirname, "../..");

describe("#7 the header stays put when a dialog opens", () => {
  it("the fixed header carries right-scroll-bar-position", () => {
    const nav = readFileSync(resolve(root, "src/components/Navbar.tsx"), "utf8");
    expect(nav).toMatch(/className=\{cn\(\s*"vt-nav right-scroll-bar-position fixed inset-x-0/);
  });

  it("the class name still exists in the scroll-lock library we rely on", async () => {
    const lib = await import("react-remove-scroll-bar/constants");
    expect(lib.zeroRightClassName).toBe("right-scroll-bar-position");
  });
});
