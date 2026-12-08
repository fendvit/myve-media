// CHYBY.md #7 (2026-12-08): the prerendered project pages escaped HTML descriptions,
// so crawlers read "&lt;h2&gt;Zadání&lt;/h2&gt;" on eAutoškola, Blaze and Učím se řídit.
import { readFileSync } from "fs";
import { resolve } from "path";
import { describe, expect, it } from "vitest";
import { looksLikeHtml, richText, sanitizeHtml } from "../seo/richText";

const PORTAL_HTML =
  "<h2>Zadání</h2><p>Učím se řídit je autoškola v Jaroměři.</p><ul><li><strong>Nový web:</strong> kurzy &amp; ceník.</li></ul>";

describe("project text in the prerendered page", () => {
  it("keeps the HTML structure of portal entries instead of escaping it", () => {
    const out = richText(PORTAL_HTML);
    expect(out).toContain("<h2>Zadání</h2>");
    expect(out).toContain("<li><strong>Nový web:</strong> kurzy &amp; ceník.</li>");
    expect(out).not.toContain("&lt;h2");
    expect(out).not.toContain("&amp;amp;");
  });

  it("keeps plain-text entries as paragraphs (GARVYS shape)", () => {
    const plain = "Pro klienta GARVYS jsme navrhli web.\r\n\r\nKlíčové aspekty: rychlost < 1 s.";
    expect(looksLikeHtml(plain)).toBe(false);
    expect(richText(plain)).toBe("<p>Pro klienta GARVYS jsme navrhli web.</p><p>Klíčové aspekty: rychlost &lt; 1 s.</p>");
  });

  it("drops scripts, handlers, unknown tags and unsafe links", () => {
    const out = sanitizeHtml(
      '<p onclick="x()">A<script>alert(1)</script><img src=x onerror=y><a href="javascript:z()">b</a><a href="https://garvys.cz" target="_blank">c</a></p><h1>T</h1>',
    );
    expect(out).toBe('<p>A<a>b</a><a href="https://garvys.cz" rel="noopener">c</a></p><h2>T</h2>');
  });

  it("prerender.ts renders detailed_description through richText, not the escaping para()", () => {
    const src = readFileSync(resolve(__dirname, "../../scripts/prerender.ts"), "utf8");
    expect(src).toContain("richText(p.detailed_description)");
    expect(src).not.toContain("para(p.detailed_description)");
  });
});
