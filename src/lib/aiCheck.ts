/**
 * AI kontrola webu — the scoring engine (pure, no network). Used by api/ai-check.ts and the tests.
 *
 * Input: what the API fetched (homepage HTML without running JavaScript, robots.txt, sitemap.xml,
 * llms.txt, timing). Output: a score 0–100 in 8 areas, each with checks and a fix sentence.
 * Weights (návrh poslaný Vítovi 2026-12-03): bots 20, text without JS 20, structured data 15,
 * title/description/headings 15, answer content/FAQ 10, sitemap 7, llms.txt 5, speed 8.
 */

export interface Fetched {
  url: string;                  // final URL after redirects
  status: number;
  html: string;
  ms: number;                   // time to the full HTML
  bytes: number;
  robots: string | null;        // null = no robots.txt (404 or not text)
  sitemap: string | null;       // body of the sitemap that was found
  sitemapInRobots: boolean;
  llms: string | null;
  xRobotsTag?: string | null;
}

export interface Check { ok: boolean; label: string; fix?: string }
export interface Area { id: string; title: string; points: number; max: number; checks: Check[] }
export interface Fix { area: string; text: string; gain: number }
export interface Result {
  url: string; score: number; grade: string; summary: string;
  areas: Area[]; fixes: Fix[]; checkedAt: string;
}

export const AI_BOTS: { ua: string; who: string }[] = [
  { ua: "GPTBot", who: "ChatGPT (učení)" },
  { ua: "OAI-SearchBot", who: "ChatGPT vyhledávání" },
  { ua: "ChatGPT-User", who: "ChatGPT při dotazu" },
  { ua: "PerplexityBot", who: "Perplexity" },
  { ua: "ClaudeBot", who: "Claude" },
  { ua: "Claude-SearchBot", who: "Claude vyhledávání" },
  { ua: "Google-Extended", who: "Gemini" },
  { ua: "Googlebot", who: "Google a AI přehledy" },
  { ua: "Bingbot", who: "Bing a Copilot" },
];

// ------------------------------------------------------------------ robots.txt
interface Group { agents: string[]; rules: { allow: boolean; path: string }[] }

export function parseRobots(txt: string): Group[] {
  const groups: Group[] = [];
  let cur: Group | null = null;
  let lastWasAgent = false;
  for (const raw of txt.split(/\r?\n/)) {
    const line = raw.replace(/#.*$/, "").trim();
    const m = line.match(/^([A-Za-z-]+)\s*:\s*(.*)$/);
    if (!m) continue;
    const key = m[1].toLowerCase(), val = m[2].trim();
    if (key === "user-agent") {
      if (!cur || !lastWasAgent) { cur = { agents: [], rules: [] }; groups.push(cur); }
      cur.agents.push(val.toLowerCase());
      lastWasAgent = true;
    } else if ((key === "allow" || key === "disallow") && cur) {
      lastWasAgent = false;
      if (key === "disallow" && val === "") continue; // "Disallow:" = allow everything
      cur.rules.push({ allow: key === "allow", path: val });
    } else {
      lastWasAgent = false;
    }
  }
  return groups;
}

/** Is "/" allowed for this user agent? Longest-match rule, Allow wins ties (RFC 9309). */
export function botAllowed(groups: Group[], ua: string, path = "/"): boolean {
  const name = ua.toLowerCase();
  let g = groups.filter((x) => x.agents.some((a) => a !== "*" && name.includes(a) || a === name));
  if (!g.length) g = groups.filter((x) => x.agents.includes("*"));
  if (!g.length) return true;
  let best: { allow: boolean; len: number } | null = null;
  for (const r of g.flatMap((x) => x.rules)) {
    const re = new RegExp("^" + r.path.replace(/[.+?^${}()|[\]\\]/g, "\\$&").replace(/\*/g, ".*").replace(/\\\$$/, "$"));
    if (!re.test(path)) continue;
    const len = r.path.length;
    if (!best || len > best.len || (len === best.len && r.allow)) best = { allow: r.allow, len };
  }
  return best ? best.allow : true;
}

// ------------------------------------------------------------------ HTML helpers
const decode = (s: string) => s.replace(/&nbsp;/g, " ").replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">")
  .replace(/&quot;/g, '"').replace(/&#39;|&apos;/g, "'").replace(/&#(\d+);/g, (_, n) => String.fromCharCode(+n));
const strip = (s: string) => decode(s.replace(/<[^>]+>/g, " ")).replace(/\s+/g, " ").trim();

export function visibleText(html: string): string {
  const body = (html.match(/<body[\s\S]*?>([\s\S]*)<\/body>/i)?.[1] ?? html)
    .replace(/<(script|style|noscript|template|svg|iframe)[\s\S]*?<\/\1>/gi, " ")
    .replace(/<!--[\s\S]*?-->/g, " ");
  return strip(body);
}

const tags = (html: string, tag: string) =>
  [...html.matchAll(new RegExp(`<${tag}\\b[^>]*>([\\s\\S]*?)<\\/${tag}>`, "gi"))].map((m) => strip(m[1]));

function meta(html: string, name: string): string | null {
  for (const m of html.matchAll(/<meta\b[^>]*>/gi)) {
    const t = m[0];
    const n = t.match(/\b(?:name|property)\s*=\s*["']([^"']+)["']/i)?.[1]?.toLowerCase();
    if (n === name) return decode(t.match(/\bcontent\s*=\s*["']([^"']*)["']/i)?.[1] ?? "").trim();
  }
  return null;
}

function jsonLdTypes(html: string): { blocks: number; types: string[]; faq: number } {
  const types: string[] = [];
  let blocks = 0, faq = 0;
  const walk = (o: unknown) => {
    if (Array.isArray(o)) return o.forEach(walk);
    if (!o || typeof o !== "object") return;
    const r = o as Record<string, unknown>;
    const t = r["@type"];
    (Array.isArray(t) ? t : t ? [t] : []).forEach((x) => types.push(String(x)));
    if (t === "FAQPage" && Array.isArray(r.mainEntity)) faq += r.mainEntity.length;
    Object.values(r).forEach((v) => typeof v === "object" && walk(v));
  };
  for (const m of html.matchAll(/<script\b[^>]*type\s*=\s*["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi)) {
    blocks++;
    try { walk(JSON.parse(m[1].trim())); } catch { /* broken JSON-LD counts as a block, no types */ }
  }
  for (const m of html.matchAll(/itemtype\s*=\s*["']https?:\/\/schema\.org\/([A-Za-z]+)["']/gi)) types.push(m[1]);
  return { blocks, types: [...new Set(types)], faq };
}

const ORG = ["Organization", "LocalBusiness", "Corporation", "ProfessionalService", "Store", "Restaurant", "Person",
  "MedicalBusiness", "AutomotiveBusiness", "HomeAndConstructionBusiness", "LegalService", "FoodEstablishment",
  "HealthAndBeautyBusiness", "SportsActivityLocation", "EducationalOrganization", "LodgingBusiness", "Dentist", "Physician",
  "AutoRepair", "Hotel", "Attorney", "Plumber", "Electrician", "BeautySalon", "HairSalon", "ExerciseGym", "Bakery", "CafeOrCoffeeShop", "RealEstateAgent", "AccountingService", "TravelAgency", "Optician"];
const isOrg = (t: string) => ORG.includes(t) || /(Business|Organization|Store|Service)$/.test(t);
const EXTRA = ["FAQPage", "Service", "Product", "Offer", "Article", "BlogPosting", "BreadcrumbList", "WebSite", "Review",
  "AggregateRating", "Event", "HowTo", "Course", "OpeningHoursSpecification", "Menu", "ItemList", "VideoObject"];

// ------------------------------------------------------------------ scoring
export function score(f: Fetched, now = new Date()): Result {
  const html = f.html || "";
  const areas: Area[] = [];
  const robotsMeta = (meta(html, "robots") || "") + "," + (f.xRobotsTag || "");
  const noindex = /noindex/i.test(robotsMeta);

  // 1. bots — 20
  {
    const groups = f.robots ? parseRobots(f.robots) : [];
    const blocked = AI_BOTS.filter((b) => !botAllowed(groups, b.ua));
    const checks: Check[] = [];
    let pts = Math.round(20 * (AI_BOTS.length - blocked.length) / AI_BOTS.length);
    checks.push(blocked.length
      ? { ok: false, label: `robots.txt blokuje: ${blocked.map((b) => `${b.ua} (${b.who})`).join(", ")}`,
          fix: `Povolte v robots.txt AI roboty ${blocked.map((b) => b.ua).join(", ")}. Dokud je blokujete, AI asistenti váš web nečtou a nemohou ho doporučit.` }
      : { ok: true, label: "AI roboti (ChatGPT, Perplexity, Claude, Gemini, Google, Bing) mají přístup" });
    if (!f.robots) {
      pts = Math.min(pts, 18);
      checks.push({ ok: false, label: "Web nemá soubor robots.txt", fix: "Přidejte soubor robots.txt, který AI robotům výslovně povolí přístup a uvede adresu sitemap." });
    }
    if (noindex) {
      pts = 0;
      checks.push({ ok: false, label: "Stránka má značku noindex: vyhledávače i AI ji vynechají", fix: "Odstraňte ze stránky značku noindex (meta robots nebo hlavička X-Robots-Tag), jinak ji vyhledávače ani AI nezobrazí." });
    }
    areas.push({ id: "bots", title: "Přístup AI robotů", points: pts, max: 20, checks });
  }

  // 2. text without JavaScript — 20
  const text = visibleText(html);
  const words = text ? text.split(" ").filter((w) => /\p{L}/u.test(w)).length : 0;
  {
    const pts = words >= 300 ? 20 : words >= 150 ? 14 : words >= 50 ? 7 : 0;
    const spa = words < 50 && /<div[^>]+id=["'](root|app|__next|__nuxt)["'][^>]*>\s*<\/div>/i.test(html);
    const checks: Check[] = [{
      ok: pts === 20,
      label: `Bez spuštění JavaScriptu je na stránce ${words} slov textu`,
      ...(pts < 20 ? { fix: spa
        ? "Stránka se skládá až v prohlížeči (JavaScript). AI roboti většinou JavaScript nespouštějí a vidí prázdnou stránku. Řešením je předgenerování (prerender) nebo vykreslení na serveru."
        : "Dejte na úvodní stránku víc skutečného textu přímo do HTML: co děláte, pro koho, kde a za kolik. Aspoň 300 slov." } : {}),
    }];
    areas.push({ id: "text", title: "Text čitelný bez JavaScriptu", points: pts, max: 20, checks });
  }

  // 3. structured data — 15
  const ld = jsonLdTypes(html);
  {
    const org = ld.types.some(isOrg);
    const extra = ld.types.filter((t) => EXTRA.includes(t));
    const checks: Check[] = [
      ld.blocks || ld.types.length ? { ok: true, label: "Strukturovaná data (schema.org) jsou na stránce" }
        : { ok: false, label: "Žádná strukturovaná data (schema.org)", fix: "Doplňte strukturovaná data JSON-LD (schema.org): AI z nich bez dohadů přečte, kdo jste, co nabízíte a kde vás najít." },
      org ? { ok: true, label: "Firma je popsaná (Organization / LocalBusiness)" }
        : { ok: false, label: "Chybí popis firmy (Organization / LocalBusiness)", fix: "Přidejte JSON-LD typu LocalBusiness nebo Organization s názvem, adresou, telefonem, otevírací dobou a odkazy na sociální sítě." },
      extra.length ? { ok: true, label: `Další typy: ${extra.slice(0, 5).join(", ")}` }
        : { ok: false, label: "Chybí popis služeb, produktů nebo FAQ ve strukturovaných datech", fix: "Popište ve strukturovaných datech i služby (Service), produkty (Product) nebo časté otázky (FAQPage)." },
    ];
    const pts = (ld.blocks || ld.types.length ? 5 : 0) + (org ? 5 : 0) + (extra.length ? 5 : 0);
    areas.push({ id: "schema", title: "Strukturovaná data", points: pts, max: 15, checks });
  }

  // 4. title, description, headings — 15
  {
    const title = tags(html, "title")[0] || "";
    const desc = meta(html, "description") || "";
    const h1 = tags(html, "h1").filter(Boolean);
    const h2 = tags(html, "h2").filter(Boolean);
    const lang = /<html\b[^>]*\blang\s*=\s*["'][a-z]{2}/i.test(html);
    const canonical = /<link\b[^>]*rel\s*=\s*["']canonical["']/i.test(html);
    const tOk = title.length >= 10 && title.length <= 65, dOk = desc.length >= 50 && desc.length <= 170;
    const checks: Check[] = [
      tOk ? { ok: true, label: `Titulek stránky: „${title}“` }
        : { ok: false, label: title ? `Titulek má ${title.length} znaků (ideál 10–65)` : "Stránka nemá titulek",
            fix: "Napište titulek stránky o 10–65 znacích: co děláte a kde, například „Autoservis Jaroměř — opravy a pneuservis“." },
      dOk ? { ok: true, label: "Meta popis má vhodnou délku" }
        : { ok: false, label: desc ? `Meta popis má ${desc.length} znaků (ideál 50–170)` : "Chybí meta popis",
            fix: "Doplňte meta popis o 50–170 znacích, který jednou větou odpoví, co nabízíte a komu." },
      h1.length === 1 ? { ok: true, label: `Jeden hlavní nadpis H1: „${h1[0].slice(0, 80)}“` }
        : { ok: false, label: h1.length ? `Stránka má ${h1.length} nadpisů H1 (má být jeden)` : "Stránka nemá hlavní nadpis H1",
            fix: "Použijte na stránce právě jeden nadpis H1, který říká, co firma dělá." },
      h2.length >= 2 ? { ok: true, label: `${h2.length} podnadpisů H2 člení obsah` }
        : { ok: false, label: "Obsah není členěný podnadpisy H2", fix: "Rozdělte obsah podnadpisy H2 (služby, ceník, reference, kontakt), AI podle nich hledá odpovědi." },
      lang ? { ok: true, label: "Jazyk stránky je uvedený" }
        : { ok: false, label: "Chybí jazyk stránky (atribut lang)", fix: "Doplňte do značky <html> jazyk stránky, například lang=\"cs\"." },
      canonical ? { ok: true, label: "Kanonická adresa je uvedená" }
        : { ok: false, label: "Chybí kanonická adresa (canonical)", fix: "Doplňte značku canonical, aby vyhledávače i AI věděly, která adresa je ta hlavní." },
    ];
    const pts = (tOk ? 3 : title ? 1 : 0) + (dOk ? 3 : desc ? 1 : 0) + (h1.length === 1 ? 3 : h1.length ? 1 : 0)
      + (h2.length >= 2 ? 2 : 0) + (lang ? 2 : 0) + (canonical ? 2 : 0);
    areas.push({ id: "meta", title: "Titulek, popis a nadpisy", points: pts, max: 15, checks });
  }

  // 5. answer content and FAQ — 10
  {
    const heads = [...tags(html, "h2"), ...tags(html, "h3"), ...tags(html, "summary"), ...tags(html, "dt")];
    const questions = heads.filter((h) => /\?\s*$/.test(h)).length;
    const faq = ld.faq >= 2 || questions >= 3;
    const lists = /<(ul|ol|table|dl)\b/i.test(html.replace(/<(nav|header|footer)[\s\S]*?<\/\1>/gi, ""));
    const contact = /href=["']tel:/i.test(html) || /\+?420[\s\d]{9,}/.test(text) || /href=["']mailto:/i.test(html) || /[\w.-]+@[\w-]+\.[a-z]{2,}/i.test(text);
    const checks: Check[] = [
      faq ? { ok: true, label: `Časté otázky s odpověďmi (${Math.max(ld.faq, questions)})` }
        : { ok: false, label: "Na stránce nejsou otázky s odpověďmi (FAQ)", fix: "Přidejte sekci Časté otázky: 4–8 otázek, které vám zákazníci opravdu kladou, s krátkou přímou odpovědí. Přesně z takových úseků AI skládá své odpovědi." },
      lists ? { ok: true, label: "Obsah používá seznamy nebo tabulky" }
        : { ok: false, label: "Obsah nemá seznamy ani tabulky", fix: "Vypište služby, ceny nebo postup v seznamu či tabulce, AI je přebírá snáz než souvislý text." },
      contact ? { ok: true, label: "Kontakt je přímo v textu stránky" }
        : { ok: false, label: "Kontakt (telefon, e-mail) není v textu stránky", fix: "Uveďte telefon a e-mail jako text na stránce, ne jen v obrázku nebo formuláři." },
    ];
    const pts = (faq ? 6 : questions >= 1 ? 2 : 0) + (lists ? 2 : 0) + (contact ? 2 : 0);
    areas.push({ id: "answers", title: "Odpovědní obsah a FAQ", points: pts, max: 10, checks });
  }

  // 6. sitemap — 7
  {
    const ok = !!f.sitemap && /<(urlset|sitemapindex)\b/i.test(f.sitemap);
    const checks: Check[] = [
      ok ? { ok: true, label: "Sitemap.xml existuje" }
        : { ok: false, label: "Sitemap.xml nebyla nalezena", fix: "Vytvořte soubor sitemap.xml se seznamem všech stránek, aby je roboti našli všechny." },
      f.sitemapInRobots ? { ok: true, label: "Sitemap je uvedená v robots.txt" }
        : { ok: false, label: "Sitemap není uvedená v robots.txt", fix: "Uveďte adresu sitemap v robots.txt řádkem „Sitemap: https://vas-web.cz/sitemap.xml“." },
    ];
    areas.push({ id: "sitemap", title: "Sitemap", points: (ok ? 5 : 0) + (f.sitemapInRobots ? 2 : 0), max: 7, checks });
  }

  // 7. llms.txt — 5
  {
    const ok = !!f.llms && f.llms.trim().length > 20 && !/<html/i.test(f.llms);
    areas.push({ id: "llms", title: "Soubor llms.txt", points: ok ? 5 : 0, max: 5, checks: [ok
      ? { ok: true, label: "Web má llms.txt (stručná mapa webu pro AI)" }
      : { ok: false, label: "Web nemá llms.txt", fix: "Přidejte soubor /llms.txt: krátký popis firmy a seznam nejdůležitějších stránek s jednou větou ke každé. Je to nový standard, podle kterého se AI na webu rychleji zorientuje." }] });
  }

  // 8. speed and availability — 8
  {
    const https = f.url.startsWith("https://");
    const fast = f.ms < 800 ? 4 : f.ms < 1800 ? 2 : 0;
    const small = f.bytes < 500_000;
    const checks: Check[] = [
      https ? { ok: true, label: "Web běží na HTTPS" } : { ok: false, label: "Web neběží na HTTPS", fix: "Zapněte HTTPS (SSL certifikát). Bez něj web působí nedůvěryhodně lidem i strojům." },
      fast === 4 ? { ok: true, label: `Server odpověděl za ${f.ms} ms` }
        : { ok: false, label: `Server odpověděl za ${f.ms} ms`, fix: "Zrychlete odpověď serveru pod 0,8 s (lepší hosting, cache, CDN). Pomalé stránky AI roboti často nedočtou." },
      small ? { ok: true, label: `HTML má ${Math.round(f.bytes / 1024)} kB` }
        : { ok: false, label: `HTML má ${Math.round(f.bytes / 1024)} kB`, fix: "Zmenšete HTML úvodní stránky pod 500 kB (vložené skripty a styly přesuňte do souborů)." },
    ];
    areas.push({ id: "speed", title: "Rychlost a dostupnost", points: (https ? 2 : 0) + fast + (small ? 2 : 0), max: 8, checks });
  }

  const total = Math.max(0, Math.min(100, areas.reduce((s, a) => s + a.points, 0)));
  const fixes: Fix[] = areas
    .flatMap((a) => a.checks.filter((c) => !c.ok && c.fix).map((c, i, arr) => ({ area: a.title, text: c.fix!, gain: Math.max(1, Math.round((a.max - a.points) / arr.length)) })))
    .sort((x, y) => y.gain - x.gain);
  const grade = total >= 90 ? "Výborně připravený web" : total >= 75 ? "Dobře připravený web" : total >= 50 ? "Částečně připravený web" : "AI váš web téměř nevidí";
  const summary = total >= 90
    ? "Váš web je pro AI asistenty dobře čitelný. Zbývají drobnosti."
    : total >= 75 ? "Základ je dobrý. Pár úprav vás posune mezi weby, které AI cituje."
    : total >= 50 ? "AI z vašeho webu něco přečte, ale důležité informace mu chybí nebo jsou schované."
    : "ChatGPT, Perplexity ani Google AI z vašeho webu skoro nic nevyčtou, a proto vás zákazníkům nedoporučí.";
  return { url: f.url, score: total, grade, summary, areas, fixes, checkedAt: now.toISOString() };
}
