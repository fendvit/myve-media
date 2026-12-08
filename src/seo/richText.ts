// Text of a portfolio entry for the static (prerendered) page that crawlers read.
//
// `detailed_description` comes in two shapes: plain text with blank lines (older entries,
// e.g. GARVYS) or HTML (everything written through the portal MCP or the admin editor since
// 2026-12-04: eAutoškola, Blaze, Učím se řídit). The prerender escaped both as text, so
// Google and AI search saw "&lt;h2&gt;Zadání&lt;/h2&gt;" instead of headings (found 2026-12-08).
// HTML now passes through an allowlist: known tags only, no attributes except a safe href.

const escText = (s: string) => s.replace(/&(?!(?:[a-z]+|#\d+|#x[0-9a-f]+);)/gi, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
const escAttr = (s: string) => escText(s).replace(/"/g, "&quot;");

const ALLOWED = new Set(["h2", "h3", "h4", "p", "ul", "ol", "li", "strong", "em", "b", "i", "br", "a", "blockquote"]);

/** True when the text carries real HTML tags (not just a stray "<" in prose). */
export function looksLikeHtml(t: string): boolean {
  return /<\/?(h[1-6]|p|ul|ol|li|strong|em|b|i|br|a|blockquote|div|span)\b[^>]*>/i.test(t);
}

/** Allowlisted HTML: unknown tags dropped (their text kept), attributes removed, href only http(s)/mailto/relative. */
export function sanitizeHtml(html: string): string {
  const withoutBlocks = html.replace(/<(script|style|iframe|object|embed|template)\b[\s\S]*?<\/\1\s*>/gi, "").replace(/<!--[\s\S]*?-->/g, "");
  let out = "";
  let last = 0;
  const tag = /<\/?([a-z][a-z0-9]*)\b([^>]*)>/gi;
  for (let m: RegExpExecArray | null; (m = tag.exec(withoutBlocks)); ) {
    out += escText(withoutBlocks.slice(last, m.index));
    last = tag.lastIndex;
    let name = m[1].toLowerCase();
    if (name === "h1") name = "h2"; // the page already has its <h1>
    if (!ALLOWED.has(name)) continue;
    const closing = m[0].startsWith("</");
    if (closing) { if (name !== "br") out += `</${name}>`; continue; }
    if (name === "a") {
      const href = /\bhref\s*=\s*("([^"]*)"|'([^']*)')/i.exec(m[2]);
      const url = (href?.[2] ?? href?.[3] ?? "").trim();
      out += /^(https?:|mailto:|\/(?!\/)|#)/i.test(url) ? `<a href="${escAttr(url)}" rel="noopener">` : "<a>";
      continue;
    }
    out += name === "br" ? "<br>" : `<${name}>`;
  }
  return out + escText(withoutBlocks.slice(last));
}

/** Plain text → paragraphs on blank lines (also "\r\n\r\n" from the admin form, which the old split missed). */
export function paragraphs(t?: string): string {
  return t ? t.split(/(?:\r?\n[ \t]*){2,}/).map((x) => x.trim()).filter(Boolean).map((x) => `<p>${escText(x)}</p>`).join("") : "";
}

/** Body text of a project: HTML through the allowlist, plain text as paragraphs. */
export function richText(t?: string): string {
  if (!t) return "";
  return looksLikeHtml(t) ? sanitizeHtml(t) : paragraphs(t);
}
