import { readFileSync } from "fs";
import { resolve } from "path";
import { describe, expect, it } from "vitest";
import { boxesFor, SYSTEM_STATES } from "@/components/site/SystemScene";
import { ribbonBox } from "@/components/site/SystemSection";

// „Jedna poptávka a celá její cesta“ (Vít 2026-12-04 evening, again 2026-12-14). Guards his two verdicts.
const read = (p: string) => readFileSync(resolve(__dirname, "../..", p), "utf8");

describe("Vít: one device that turns into each step, not three mockups at once", () => {
  it("the scene is one morphing frame, not the separate browser / window / phone frames", () => {
    const src = read("src/components/site/SystemScene.tsx");
    expect(src).not.toMatch(/from "@\/components\/site\/Devices"/);
    expect(src).toMatch(/clipPath/);
  });

  it("four states: browser → app window → phone → the same phone, all standing on one floor line", () => {
    expect(SYSTEM_STATES.map((s) => s.key)).toEqual(["web", "flow", "app", "care"]);
    for (const [W, H] of [[560, 640], [620, 700], [480, 560]]) {
      const b = boxesFor(W, H);
      expect(b.map((x) => x.kind)).toEqual(["browser", "window", "phone", "phone"]);
      const floors = b.map((x) => Math.round(x.y + x.h));
      expect(new Set(floors).size).toBe(1);
      for (const x of b) {
        expect(x.x).toBeGreaterThanOrEqual(-0.5);
        expect(x.x + x.w).toBeLessThanOrEqual(W + 0.5);
        expect(x.y).toBeGreaterThanOrEqual(0);
      }
      // the phone's screen keeps the screenshots' ratio (640 × 1385)
      const p = b[2];
      expect((p.w - 2 * p.pad) / (p.h - 2 * p.pad)).toBeCloseTo(640 / 1385, 2);
    }
  });
});

describe("Vít: the light band is never cut off at the sides", () => {
  it("the ribbon box reaches both edges of the window", () => {
    for (const [colLeft, colRight, vw, textEnd] of [[780, 1392, 1440, 700], [600, 1080, 1120, 540], [1000, 1800, 1920, 920]]) {
      const s = ribbonBox(colLeft, colRight, vw, textEnd);
      expect(colLeft + (s.left as number)).toBe(0); // box starts at the window's left edge
      expect(colRight - (s.right as number)).toBe(vw); // and ends at its right edge
      // it fades in over the text (readable) and is fully lit before the device starts
      const m = String(s.maskImage).match(/transparent (\d+(?:\.\d+)?)px, #000 (\d+(?:\.\d+)?)px/);
      expect(m).not.toBeNull();
      expect(Number(m![2]) - Number(m![1])).toBeGreaterThanOrEqual(120); // a soft ramp, not an edge
      expect(Number(m![2])).toBeLessThanOrEqual(colLeft + 24 + 120);
    }
  });

  it("the section places the ribbon with the measured box", () => {
    const src = read("src/components/site/SystemSection.tsx");
    expect(src).toMatch(/<Ribbon[^>]*style=\{beam/);
  });
});
