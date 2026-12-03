import { readFileSync } from "fs";
import { resolve } from "path";
import { afterEach, describe, expect, it, vi } from "vitest";

// Guards for the bugs Vít found on 2026-12-03 (CHYBY.md #2–#5). Each fails on the code before the fix.
const root = resolve(__dirname, "../..");
const read = (p: string) => readFileSync(resolve(root, p), "utf8");

describe("#2 no unstyled text flash before the app starts", () => {
  it("the prerendered page text is in the HTML but not painted (only for <noscript>)", () => {
    const pre = read("scripts/prerender.ts");
    const style = pre.match(/const SEO_STATIC_STYLE = `([^`]*)`/)?.[1] ?? "";
    const painted = style.split("<noscript>")[0];
    expect(painted).toContain(".seo-static{position:absolute;width:1px;height:1px");
    expect(painted).toContain("clip:rect(0 0 0 0)");
    expect(painted).toContain("html,body{background:#09090b}");
    expect(style).toContain("<noscript><style>.seo-static{position:static");
  });
});

describe("#3 a new page opens at its top", () => {
  afterEach(() => {
    delete (window as { __lenis?: unknown }).__lenis;
    vi.resetModules();
  });

  it("every change of page jumps Lenis and the window to 0 at once (not a smooth scroll Lenis overrides)", async () => {
    const lenisScroll = vi.fn();
    (window as { __lenis?: unknown }).__lenis = { scrollTo: lenisScroll };
    const winScroll = vi.spyOn(window, "scrollTo").mockImplementation(() => {});
    const { history } = await import("@/lib/pageTransition");
    const seen: string[] = [];
    const stop = history.listen((u) => seen.push(u.location.pathname));
    history.push("/sluzby");
    history.push("/");
    stop();
    expect(seen).toEqual(["/sluzby", "/"]);
    expect(lenisScroll).toHaveBeenCalledWith(0, { immediate: true, force: true });
    expect(winScroll).toHaveBeenCalledWith(0, 0);
    // jsdom has no scrollRestoration, so the line itself is checked
    expect(read("src/lib/pageTransition.ts")).toContain('window.history.scrollRestoration = "manual"');
  });

  it("a #section link on the same page is not treated as a change of page", async () => {
    const lenisScroll = vi.fn();
    (window as { __lenis?: unknown }).__lenis = { scrollTo: lenisScroll };
    const { history } = await import("@/lib/pageTransition");
    history.push("/");
    const stop = history.listen(() => {});
    history.push("/#portfolio");
    stop();
    expect(lenisScroll).not.toHaveBeenCalled();
  });

  it("ScrollToTop no longer smooth-scrolls the window behind Lenis' back", () => {
    expect(read("src/components/ScrollToTop.tsx")).not.toMatch(/behavior:\s*"smooth"/);
  });
});

// Measured on the live site 2026-12-03: AUTOMATIZACE in .display-type is 367 px wide at 38.4 px,
// i.e. 0.80 em per letter. A title fits when 12 letters × 0.8 em ≤ its column.
const EM_PER_LETTER = 0.8;
const clampPx = (expr: string, vw: number) => {
  const [min, mid, max] = expr.split(",").map((s) => s.trim());
  const px = (v: string) => (v.endsWith("rem") ? parseFloat(v) * 16 : (parseFloat(v) * vw) / 100);
  return Math.min(Math.max(px(mid), px(min)), px(max));
};

describe("#4 long titles stay inside the screen", () => {
  it("pillar title AUTOMATIZACE fits its column on phones (320, 390) and desktop (768–1920)", () => {
    const src = read("src/components/PillarsSection.tsx");
    const phone = src.match(/<h3 className="display-type[^"]*?text-\[clamp\(([^)]+)\)\]/)![1];
    const desk = src.match(/md:text-\[clamp\(([^)]+)\)\][^"]*leading-\[1\.04\] mt-3/)![1];
    for (const vw of [320, 390]) expect(12 * EM_PER_LETTER * clampPx(phone, vw)).toBeLessThanOrEqual(vw - 88); // left-16 right-6
    for (const vw of [768, 1024, 1440, 1920])
      expect(12 * EM_PER_LETTER * clampPx(desk, vw)).toBeLessThanOrEqual(Math.min(44 * 16, 0.46 * vw));
  });

  it("service page H1 (… AUTOMATIZACE) fits the container at 320–1920", () => {
    const src = read("src/pages/ServicePage.tsx");
    const h1 = src.match(/display-type text-foreground text-\[clamp\(([^)]+)\)\] leading-\[1\.04\]">\{data\.h1\}/)![1];
    // tailwind container: 2rem padding below lg, max 1400 px; the H1 column is max-w-5xl (64rem)
    for (const vw of [320, 390, 768, 1440, 1920]) {
      const col = Math.min(vw - 48, 1400 - 96, 64 * 16);
      expect(12 * EM_PER_LETTER * clampPx(h1, vw)).toBeLessThanOrEqual(col);
    }
  });
});

describe("#6 Czech accents on capitals don't touch the line above", () => {
  it(".display-type and its multi-line headings use line-height ≥ 1", () => {
    expect(read("src/index.css")).toMatch(/\.display-type \{[^}]*line-height: 1\.04;/);
    for (const f of ["src/pages/ServicePage.tsx", "src/pages/Services.tsx", "src/pages/Blog.tsx", "src/pages/AiCheck.tsx", "src/components/PortalSection.tsx"])
      expect(read(f)).not.toMatch(/display-type[^"]*leading-\[0\.9/);
  });
});

describe("#5 Všechny projekty no longer covers the last project on a phone", () => {
  it("the floating button is desktop-only; phones get the link next to the heading", () => {
    const src = read("src/components/WorkSection.tsx");
    expect(src).toContain('className="absolute bottom-8 inset-x-0 z-20 hidden md:flex justify-center"');
    expect(src).toMatch(/md:hidden pointer-events-auto[^"]*"\s*>\s*Všechny projekty/);
  });
});
