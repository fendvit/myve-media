import { describe, expect, it } from "vitest";
import { botAllowed, parseRobots, score, type Fetched } from "@/lib/aiCheck";
import { safeUrl } from "../../api/ai-check";

const good = `<!doctype html><html lang="cs"><head><title>Autoservis Jaroměř — opravy a pneuservis</title>
<meta name="description" content="Autoservis v Jaroměři: opravy osobních aut, pneuservis a STK bez čekání. Objednání telefonem do druhého dne.">
<link rel="canonical" href="https://servis.cz/">
<script type="application/ld+json">{"@context":"https://schema.org","@type":"AutoRepair","name":"Servis"}</script>
<script type="application/ld+json">{"@context":"https://schema.org","@type":"FAQPage","mainEntity":[{"@type":"Question","name":"a"},{"@type":"Question","name":"b"}]}</script>
</head><body><h1>Autoservis Jaroměř</h1><h2>Služby</h2><h2>Ceník</h2><ul><li>Opravy</li></ul>
<p>${"Opravujeme auta všech značek rychle a za férovou cenu. ".repeat(40)}</p><a href="tel:+420602000000">Zavolat</a></body></html>`;

const base: Fetched = { url: "https://servis.cz/", status: 200, html: good, ms: 200, bytes: 9000,
  robots: "User-agent: *\nAllow: /\nSitemap: https://servis.cz/sitemap.xml", sitemap: "<urlset></urlset>",
  sitemapInRobots: true, llms: "# Servis\n\n- [Ceník](https://servis.cz/cenik): ceny oprav" };

describe("AI kontrola webu — robots.txt", () => {
  it("a named group wins over *", () => {
    const g = parseRobots("User-agent: GPTBot\nDisallow: /\n\nUser-agent: *\nAllow: /");
    expect(botAllowed(g, "GPTBot")).toBe(false);
    expect(botAllowed(g, "ClaudeBot")).toBe(true);
  });
  it("empty Disallow allows everything; grouped agents share rules", () => {
    const g = parseRobots("User-agent: PerplexityBot\nUser-agent: ClaudeBot\nDisallow: /\nUser-agent: *\nDisallow:");
    expect(botAllowed(g, "ClaudeBot")).toBe(false);
    expect(botAllowed(g, "Bingbot")).toBe(true);
  });
  it("Claude-SearchBot is not caught by a ClaudeBot rule", () => {
    const g = parseRobots("User-agent: ClaudeBot\nDisallow: /");
    expect(botAllowed(g, "Claude-SearchBot")).toBe(true);
  });
});

describe("AI kontrola webu — score", () => {
  it("a well-prepared page scores 100 and has no fixes", () => {
    const r = score(base);
    expect(r.score).toBe(100);
    expect(r.fixes).toEqual([]);
    expect(r.areas.reduce((s, a) => s + a.max, 0)).toBe(100);
  });
  it("an empty SPA shell gets 0 for text and a prerender fix", () => {
    const r = score({ ...base, html: '<html lang="cs"><head><title>Firma Novák s.r.o. — web</title></head><body><div id="root"></div><script src="/a.js"></script></body></html>' });
    const text = r.areas.find((a) => a.id === "text")!;
    expect(text.points).toBe(0);
    expect(r.fixes.some((f) => /předgenerování/.test(f.text))).toBe(true);
    expect(r.score).toBeLessThan(50);
  });
  it("noindex zeroes the bots area", () => {
    const html = good.replace("<head>", '<head><meta name="robots" content="noindex">');
    expect(score({ ...base, html }).areas.find((a) => a.id === "bots")!.points).toBe(0);
  });
  it("blocking GPTBot costs points and names the bot in the fix", () => {
    const r = score({ ...base, robots: "User-agent: GPTBot\nDisallow: /\nUser-agent: *\nAllow: /" });
    expect(r.score).toBeLessThan(100);
    expect(r.fixes[0].text).toMatch(/GPTBot/);
  });
});

describe("AI kontrola webu — URL guard", () => {
  it.each(["localhost", "http://127.0.0.1", "192.168.1.1", "http://[::1]/", "intranet", "ftp://x.cz", "http://a.cz:8080", "http://u:p@a.cz", "server.local"])(
    "refuses %s", (u) => expect(typeof safeUrl(u)).toBe("string"));
  it("adds https:// to a bare domain", () => {
    const u = safeUrl("myve.media");
    expect(typeof u).not.toBe("string");
    expect((u as URL).toString()).toBe("https://myve.media/");
  });
});
