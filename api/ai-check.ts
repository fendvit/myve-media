/**
 * AI kontrola webu — public endpoint behind myve.media/ai-kontrola-webu (Vercel Edge Function).
 *
 * POST { action: "check",  url }            → the score (src/lib/aiCheck.ts), nothing stored
 * POST { action: "report", url, email, name? } → re-runs the check on the server (the client's
 *      numbers are never trusted), e-mails the visitor the report + MYVE a lead notice (Resend),
 *      and stores the lead in Supabase `ai_check_leads` when SUPABASE_SERVICE_ROLE_KEY is set.
 *
 * Safety: http/https only, no IP literals / localhost / internal names / odd ports, every redirect
 * hop re-checked (max 5), 8 s per request, 2 MB per body. A honeypot field `website` drops bots.
 *
 * Env (Vercel): RESEND_API_KEY, CONTACT_TO_EMAIL, CONTACT_FROM_EMAIL (shared with api/contact.ts),
 *               SUPABASE_URL (or VITE_SUPABASE_URL) + SUPABASE_SERVICE_ROLE_KEY (optional).
 */
import { score, type Fetched, type Result } from "../src/lib/aiCheck";

export const config = { runtime: "edge" };

const TO_EMAIL = "fendvit.bis@gmail.com";
const FROM_EMAIL = "MYVE <konzultace@myve.media>";
// tracked links (projekty/moje/reel-insights/links.py, project myve, campaign ai-kontrola)
const CTA_URL = "https://go.tnextlvl.com/myve-ai-kontrola-konzultace";
const TOOL_URL = "https://go.tnextlvl.com/myve-ai-kontrola-mail";
const UA = "Mozilla/5.0 (compatible; MYVE-AI-Check/1.0; +https://myve.media/ai-kontrola-webu)";
const TIMEOUT = 8000, MAX_BYTES = 2_000_000;

const json = (data: unknown, status = 200) =>
  new Response(JSON.stringify(data), { status, headers: { "content-type": "application/json", "cache-control": "no-store" } });
const esc = (s: string) => s.replace(/[<>&"]/g, (c) => ({ "<": "&lt;", ">": "&gt;", "&": "&amp;", '"': "&quot;" }[c] as string));
const isEmail = (s: string) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(s);

/** Normalise what the visitor typed into a safe public URL, or explain why not. */
export function safeUrl(input: string): URL | string {
  let s = (input || "").trim();
  if (!s) return "Zadejte prosím adresu webu.";
  if (!/^[a-z]+:\/\//i.test(s)) s = "https://" + s;
  let u: URL;
  try { u = new URL(s); } catch { return "Tohle nevypadá jako adresa webu."; }
  if (u.protocol !== "http:" && u.protocol !== "https:") return "Kontrolujeme jen weby na http nebo https.";
  if (u.username || u.password) return "Adresa nesmí obsahovat přihlašovací údaje.";
  if (u.port && u.port !== "80" && u.port !== "443") return "Kontrolujeme jen weby na standardním portu.";
  const h = u.hostname.toLowerCase().replace(/\.$/, "");
  if (/^[\d.]+$/.test(h) || h.includes(":") || h.startsWith("[")) return "Zadejte prosím doménu webu, ne IP adresu.";
  if (!h.includes(".") || /(^|\.)(localhost|local|internal|intranet|lan|home|corp|localdomain|arpa)$/.test(h))
    return "Tohle nevypadá jako veřejná adresa webu.";
  u.hash = "";
  return u;
}

async function readCapped(res: Response): Promise<string> {
  if (!res.body) return "";
  const reader = res.body.getReader();
  const chunks: Uint8Array[] = [];
  let n = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    n += value.length;
    if (n > MAX_BYTES) { chunks.push(value.slice(0, value.length - (n - MAX_BYTES))); await reader.cancel(); break; }
    chunks.push(value);
  }
  const all = new Uint8Array(chunks.reduce((s, c) => s + c.length, 0));
  let o = 0;
  for (const c of chunks) { all.set(c, o); o += c.length; }
  return new TextDecoder("utf-8", { fatal: false }).decode(all);
}

/** GET with manual redirects, each hop checked by safeUrl. */
async function get(start: URL): Promise<{ url: URL; res: Response; body: string; ms: number } | null> {
  let url = start;
  const t0 = Date.now();
  for (let hop = 0; hop < 6; hop++) {
    const ctl = new AbortController();
    const timer = setTimeout(() => ctl.abort(), TIMEOUT);
    try {
      const res = await fetch(url.toString(), { redirect: "manual", signal: ctl.signal,
        headers: { "user-agent": UA, accept: "text/html,application/xhtml+xml,text/plain,application/xml;q=0.9,*/*;q=0.5", "accept-language": "cs,en;q=0.8" } });
      if (res.status >= 300 && res.status < 400 && res.headers.get("location")) {
        const next = safeUrl(new URL(res.headers.get("location")!, url).toString());
        if (typeof next === "string") return null;
        url = next;
        continue;
      }
      const body = await readCapped(res);
      return { url, res, body, ms: Date.now() - t0 };
    } catch {
      return null;
    } finally {
      clearTimeout(timer);
    }
  }
  return null;
}

const textOk = (r: { res: Response; body: string } | null) =>
  !!r && r.res.status === 200 && !/<html|<!doctype/i.test(r.body.slice(0, 500));

export async function runCheck(u: URL): Promise<Result | string> {
  const page = (await get(u)) ?? (await get(u)); // one retry: small hosts often time out once
  if (!page) return "Web se nepodařilo načíst. Zkontrolujte adresu a zkuste to znovu.";
  if (page.res.status >= 400) return `Web odpověděl chybou ${page.res.status}. Zkontrolujte prosím adresu.`;
  const origin = page.url.origin;
  const [robots, llms] = await Promise.all([get(new URL("/robots.txt", origin)), get(new URL("/llms.txt", origin))]);
  const robotsTxt = textOk(robots) ? robots!.body : null;
  const declared = robotsTxt ? [...robotsTxt.matchAll(/^\s*sitemap\s*:\s*(\S+)/gim)].map((m) => m[1]) : [];
  let sitemap: string | null = null;
  for (const cand of [...declared.slice(0, 2), new URL("/sitemap.xml", origin).toString(), new URL("/sitemap_index.xml", origin).toString()]) {
    const su = safeUrl(cand);
    if (typeof su === "string") continue;
    const r = await get(su);
    if (r && r.res.status === 200 && /<(urlset|sitemapindex)\b/i.test(r.body)) { sitemap = r.body.slice(0, 5000); break; }
  }
  const f: Fetched = {
    url: page.url.origin + page.url.pathname, status: page.res.status, html: page.body, ms: page.ms,
    bytes: new TextEncoder().encode(page.body).length, robots: robotsTxt, sitemap,
    sitemapInRobots: declared.length > 0, llms: textOk(llms) ? llms!.body : null,
    xRobotsTag: page.res.headers.get("x-robots-tag"),
  };
  return score(f);
}

// ------------------------------------------------------------------ e-mails
async function sendEmail(apiKey: string, payload: Record<string, unknown>) {
  const res = await fetch("https://api.resend.com/emails", {
    method: "POST", headers: { Authorization: `Bearer ${apiKey}`, "content-type": "application/json" }, body: JSON.stringify(payload),
  });
  if (!res.ok) throw new Error(`Resend ${res.status}: ${await res.text()}`);
}

export function reportHtml(r: Result): string {
  const bar = (p: number, m: number) => `<div style="background:#eee;border-radius:4px;height:6px;margin-top:4px"><div style="background:#ff5d42;border-radius:4px;height:6px;width:${Math.round((p / m) * 100)}%"></div></div>`;
  return `<div style="font-family:Inter,Arial,sans-serif;max-width:560px;margin:0 auto;color:#111">
  <p style="color:#8a8a8a;font-size:13px;margin:0 0 6px">AI kontrola webu · ${esc(r.url)}</p>
  <h2 style="margin:0 0 4px;font-size:28px">${r.score} / 100 · ${esc(r.grade)}</h2>
  <p style="font-size:15px;line-height:1.6;color:#333;margin:0 0 20px">${esc(r.summary)}</p>
  <h3 style="font-size:17px;margin:0 0 8px">Co opravit nejdřív</h3>
  <ol style="font-size:15px;line-height:1.6;color:#333;padding-left:20px;margin:0 0 22px">${r.fixes.slice(0, 8).map((x) =>
    `<li style="margin-bottom:8px">${esc(x.text)} <span style="color:#8a8a8a">(+${x.gain} b.)</span></li>`).join("")}</ol>
  <h3 style="font-size:17px;margin:0 0 8px">Výsledek po oblastech</h3>
  <table style="border-collapse:collapse;width:100%;margin-bottom:24px">${r.areas.map((a) =>
    `<tr><td style="padding:8px 0;font-size:14px">${esc(a.title)}${bar(a.points, a.max)}</td><td style="padding:8px 0 8px 14px;font-size:14px;font-weight:700;text-align:right;white-space:nowrap">${a.points} / ${a.max}</td></tr>`).join("")}</table>
  <div style="background:#f6f3ec;border-radius:12px;padding:18px 20px;margin-bottom:20px">
    <p style="font-size:15px;line-height:1.6;margin:0 0 12px"><strong>Chcete, abychom to opravili za vás?</strong> Projdeme výsledek s vámi a řekneme, co z toho dává smysl udělat, kolik by to stálo a jak dlouho by to trvalo. Zdarma a nezávazně.</p>
    <a href="${CTA_URL}" style="display:inline-block;background:#ff5d42;color:#fff;text-decoration:none;font-weight:600;padding:12px 20px;border-radius:999px">Domluvit konzultaci</a>
  </div>
  <p style="color:#8a8a8a;font-size:13px;line-height:1.6;margin:0">Kontrolu můžete kdykoli zopakovat na <a href="${TOOL_URL}" style="color:#ff5d42">myve.media/ai-kontrola-webu</a>.<br/>MYVE · Making You Visible Everywhere · Vít Fendrych</p>
</div>`;
}

async function storeLead(row: Record<string, unknown>) {
  const url = process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL, key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) return;
  try {
    await fetch(`${url}/rest/v1/ai_check_leads`, {
      method: "POST", headers: { apikey: key, Authorization: `Bearer ${key}`, "content-type": "application/json", prefer: "return=minimal" },
      body: JSON.stringify(row),
    });
  } catch (e) { console.error("ai-check: lead not stored", e); }
}

// ------------------------------------------------------------------ handler
export default async function handler(req: Request): Promise<Response> {
  if (req.method !== "POST") return json({ error: "Method not allowed" }, 405);
  let body: Record<string, unknown>;
  try { body = await req.json(); } catch { return json({ error: "Neplatný požadavek." }, 400); }
  if (typeof body.website === "string" && body.website.trim()) return json({ ok: true });

  const u = safeUrl(typeof body.url === "string" ? body.url.slice(0, 500) : "");
  if (typeof u === "string") return json({ error: u }, 400);

  if (body.action !== "report") {
    const r = await runCheck(u);
    return typeof r === "string" ? json({ error: r }, 422) : json(r);
  }

  const email = typeof body.email === "string" ? body.email.trim().slice(0, 320) : "";
  const name = typeof body.name === "string" ? body.name.trim().slice(0, 200) : "";
  if (!isEmail(email)) return json({ error: "Zadejte prosím platný e-mail." }, 400);
  const apiKey = process.env.RESEND_API_KEY;
  if (!apiKey) return json({ error: "Odeslání e-mailu teď není k dispozici." }, 500);
  const r = await runCheck(u);
  if (typeof r === "string") return json({ error: r }, 422);
  const from = process.env.CONTACT_FROM_EMAIL || FROM_EMAIL, to = process.env.CONTACT_TO_EMAIL || TO_EMAIL;

  try {
    await sendEmail(apiKey, { from, to: [email], reply_to: to, subject: `AI kontrola webu: ${r.score}/100 · co opravit`, html: reportHtml(r) });
  } catch (e) {
    console.error("ai-check report failed", e);
    return json({ error: "E-mail se nepodařilo odeslat. Zkuste to prosím znovu." }, 502);
  }
  try {
    await sendEmail(apiKey, { from, to: [to], reply_to: email, subject: `Nový lead z AI kontroly: ${r.url} (${r.score}/100)`,
      html: `<div style="font-family:Inter,Arial,sans-serif;font-size:14px;line-height:1.6"><p><strong>${esc(name || email)}</strong> si nechal(a) poslat výsledek AI kontroly.</p>
<p>Web: <a href="${esc(r.url)}">${esc(r.url)}</a><br/>E-mail: ${esc(email)}<br/>Skóre: <strong>${r.score}/100</strong> (${esc(r.grade)})</p>
<p>Největší mezery: ${[...new Set(r.fixes.map((x) => x.area))].slice(0, 3).map(esc).join(", ") || "žádné"}</p></div>` });
  } catch (e) { console.error("ai-check notify failed", e); }
  await storeLead({ email, name: name || null, url: r.url, score: r.score, result: r });
  return json({ ok: true });
}
