import { readFileSync, readdirSync } from "fs";
import { resolve } from "path";
import { describe, expect, it } from "vitest";
import { ECO_STATES, SAMPLES, T, along, prog, typed } from "@/components/site/eco/ecoData";

// The hero's „one connected system“ (2026-12-04 night). Guards Vít's verdicts on it.
const root = resolve(__dirname, "../..");
const read = (p: string) => readFileSync(resolve(root, p), "utf8");
const ecoDir = "src/components/site/eco";
const heroFiles = [...readdirSync(resolve(root, ecoDir)).map((f) => `${ecoDir}/${f}`), "src/components/site/HeroSystem.tsx"];

describe("Vít 2026-12-04: no gradient in the hero except the logo and the ribbon line behind", () => {
  it("no hero file paints a gradient (the <Ribbon> component is the one allowed)", () => {
    for (const f of heroFiles) {
      const src = read(f);
      expect(src, f).not.toMatch(/var\(--ribbon\)/);
      expect(src, f).not.toMatch(/(linear|radial|conic)-gradient\(/);
      expect(src, f).not.toMatch(/<linearGradient|<radialGradient/);
    }
  });
  it("the hero styles in site.css carry no gradient either", () => {
    const css = read("src/site.css");
    // the automation canvas's dot grid is drawn with a 1 px radial-gradient dot: a pattern, not a colour gradient
    const eco = css.slice(css.indexOf("── Hero: one connected system")).replace(/radial-gradient\(circle at 1px 1px,[^;]*;/, "");
    expect(eco.length).toBeGreaterThan(500);
    expect(eco).not.toMatch(/gradient\(/);
  });
});

describe("Vít 2026-12-04: the web in the hero is eAutoškola, not Blaze", () => {
  it("the window shows the eAutoškola site, both themes, and Blaze is gone from the hero", () => {
    const win = read(`${ecoDir}/EcoWindow.tsx`);
    expect(win).toContain("/system/eautoskola-web-dark.webp");
    expect(win).toContain("/system/eautoskola-web-light.webp");
    expect(win).toContain('web: "eautoskola.app"');
    for (const f of heroFiles) expect(read(f).toLowerCase(), f).not.toContain("blaze");
  });
});

describe("the timeline", () => {
  it("one pass fits its tab: in → work → out → delivered, then the next part", () => {
    expect(T.pulseIn).toBeLessThan(T.work);
    expect(T.work).toBeLessThan(T.done);
    expect(T.done).toBeLessThan(T.pulseOut);
    expect(T.pulseOut).toBeLessThan(T.delivered);
    // the result stays readable for at least two seconds before the next part
    expect(T.dwell - T.delivered).toBeGreaterThanOrEqual(2000);
    // the views' own animations (≤ 2420 ms) end before „done“
    expect(T.done - T.work).toBeGreaterThanOrEqual(2420);
  });
  it("four parts in the selector's order, three inquiries", () => {
    expect(ECO_STATES.map((s) => s.label)).toEqual(["Web", "Automatizace", "Aplikace", "Péče"]);
    expect(SAMPLES).toHaveLength(3);
  });
  it("typing and motion helpers", () => {
    expect(typed("Petra K.", -1, 0, 100)).toBe("");
    expect(typed("Petra K.", Infinity, 0, 100)).toBe("Petra K.");
    expect(prog(50, 0, 100)).toBe(0.5);
    expect(along([[0, 0, 0], [100, 10, 20]], 1000)).toEqual({ x: 10, y: 20 });
  });
});
