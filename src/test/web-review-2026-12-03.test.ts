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
    // the background the page has before the app paints = the site's own (paper since 2026-12-04)
    expect(painted).toContain("html,body{background:var(--pre-bg,#f5f4f0)}");
    // dark mode (2026-12-04): the theme script sets --pre-bg before the first paint
    expect(read("index.html")).toMatch(/setProperty\('--pre-bg', bg\)/);
    expect(read("src/site.css")).toContain("--background: 48 17% 95%;      /* #F5F4F0 */");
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

// #4 was measured on the old uppercase Archivo (AUTOMATIZACE = 0.80 em per letter). Since the rehaul
// (2026-12-04) every heading is sentence-case Schibsted Grotesk: measured ~0.56 em per letter for
// „Automatizace“, so 0.62 keeps a margin. A heading fits when its longest word × 0.62 em ≤ its column.
const EM_PER_LETTER = 0.62;
const clampPx = (expr: string, vw: number) => {
  const [min, mid, max] = expr.split(",").map((s) => s.trim());
  const px = (v: string) => (v.endsWith("rem") ? parseFloat(v) * 16 : (parseFloat(v) * vw) / 100);
  return Math.min(Math.max(px(mid), px(min)), px(max));
};
const siteCss = () => read("src/site.css");
const heroSize = (vw: number) => {
  const css = siteCss();
  const base = css.match(/\.t-hero \{[^}]*font-size: clamp\(([^)]+)\)/)![1];
  const desk = css.match(/@media \(min-width: 1024px\) \{ \.t-hero \{ font-size: clamp\(([^)]+)\)/)![1];
  return clampPx(vw >= 1024 ? desk : base, vw);
};
const longestWord = (s: string) => Math.max(...s.split(/[\s—–-]+/).map((w) => w.replace(/[^\p{L}]/gu, "").length));

describe("#4 long titles stay inside the screen", () => {
  it("every service page H1 and the home H1 fit their column at 320–1920 (t-hero)", async () => {
    const { SERVICES } = await import("@/seo/content");
    const home = read("src/components/site/HeroSystem.tsx").match(/<h1 className="t-hero[^"]*">([^<]+)<\/h1>/)![1];
    const titles = [home.replace(/&nbsp;/g, " "), ...SERVICES.map((s) => s.h1)];
    for (const t of titles)
      for (const vw of [320, 390, 768, 1024, 1440, 1920]) {
        const col = vw < 640 ? vw - 32 : Math.min(vw - 48, 1400 - 96) * (vw >= 1024 ? 0.5 : 1);
        expect(longestWord(t) * EM_PER_LETTER * heroSize(vw), `${t} @${vw}`).toBeLessThanOrEqual(col);
      }
  });

  it("ServicePage puts data.h1 on the t-hero scale (no fixed oversized clamp)", () => {
    expect(read("src/pages/ServicePage.tsx")).toMatch(/className="t-hero text-foreground"[^>]*>\{data\.h1\}/);
  });
});

describe("#6 Czech accents on capitals don't touch the line above", () => {
  it(".display-type and the new heading classes use line-height ≥ 1", () => {
    expect(read("src/index.css")).toMatch(/\.display-type \{[^}]*line-height: 1\.04;/);
    const css = siteCss();
    for (const cls of ["t-hero", "t-h2", "t-h3"]) {
      const lh = parseFloat(css.match(new RegExp(`\\.${cls} \\{[^}]*line-height: ([0-9.]+);`))![1]);
      expect(lh, cls).toBeGreaterThanOrEqual(1);
    }
    for (const f of ["src/pages/ServicePage.tsx", "src/pages/Services.tsx", "src/pages/Blog.tsx", "src/pages/AiCheck.tsx"])
      expect(read(f)).not.toMatch(/display-type[^"]*leading-\[0\.9/);
  });
});

describe("#5 Všechny projekty no longer covers a project on a phone", () => {
  it("the link sits in the section header flow, never floating over the pictures", () => {
    const src = read("src/components/site/WorkScatter.tsx");
    expect(src).toMatch(/<h2 id="work-h"[^>]*>Naše práce<\/h2>\s*<Link to="\/projekty" className="link-arrow text-base">\s*Všechny projekty/);
    // only one „Všechny projekty“ on the page: no second, floating copy
    expect(src.match(/Všechny projekty/g)?.length).toBe(1);
  });
});
