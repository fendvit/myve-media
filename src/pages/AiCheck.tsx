import { useEffect, useRef, useState, type FormEvent } from "react";
import ScanPanel from "@/components/site/ScanPanel";
import { Link, useSearchParams } from "react-router-dom";
import { motion } from "framer-motion";
import { ArrowRight, Check, ChevronDown, X, Loader2, Mail } from "lucide-react";
import Navbar from "@/components/Navbar";
import Footer from "@/components/Footer";
import Seo from "@/components/Seo";
import ConsultationDialog from "@/components/ConsultationDialog";
import GradientRimButton from "@/components/ui/GradientRimButton";
import { AI_CHECK, breadcrumbLd } from "@/seo/content";
import { FUNNEL_EVENTS, track } from "@/lib/track";
import type { Result } from "@/lib/aiCheck";

// /ai-kontrola-webu — public lead magnet: URL → score 0–100 (api/ai-check.ts, engine src/lib/aiCheck.ts)
// → e-mail only after the result is shown. Words in src/seo/content.ts (AI_CHECK), shared with the
// static HTML from scripts/prerender.ts. Formal company tone (OS rule 12).
const H2 = "t-h2 text-foreground mb-8";
const fade = { initial: { opacity: 0, y: 24 }, whileInView: { opacity: 1, y: 0 }, viewport: { once: true, margin: "-80px" }, transition: { duration: 0.5 } };
const field = "w-full h-14 rounded-xl border border-border bg-card px-4 text-base text-foreground placeholder:text-muted-foreground/70 focus:outline-none focus:ring-2 focus:ring-primary/60 focus:border-primary/60";

const STEPS = ["Načítáme úvodní stránku…", "Čteme robots.txt a sitemap…", "Hledáme llms.txt a strukturovaná data…", "Počítáme skóre…"];

const tone = (s: number) => (s >= 75 ? "text-emerald-400" : s >= 50 ? "text-amber-400" : "text-primary");

function Ring({ score }: { score: number }) {
  const r = 54, c = 2 * Math.PI * r;
  return (
    <div className="relative w-40 h-40 shrink-0" role="img" aria-label={`Skóre ${score} ze 100`}>
      <svg viewBox="0 0 128 128" className="w-full h-full -rotate-90">
        <circle cx="64" cy="64" r={r} fill="none" stroke="hsl(var(--border))" strokeWidth="10" />
        <motion.circle cx="64" cy="64" r={r} fill="none" stroke="currentColor" strokeWidth="10" strokeLinecap="round"
          className={tone(score)} strokeDasharray={c} initial={{ strokeDashoffset: c }}
          animate={{ strokeDashoffset: c * (1 - score / 100) }} transition={{ duration: 1.1, ease: "easeOut" }} />
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center">
        <span className="display-type text-5xl text-foreground">{score}</span>
        <span className="text-xs text-muted-foreground">ze 100</span>
      </div>
    </div>
  );
}

function ReportForm({ url, score }: { url: string; score: number }) {
  const [email, setEmail] = useState("");
  const [name, setName] = useState("");
  const [hp, setHp] = useState("");
  const [state, setState] = useState<"idle" | "sending" | "sent">("idle");
  const [error, setError] = useState("");

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setError("");
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) { setError("Zadejte prosím platný e-mail."); return; }
    setState("sending");
    try {
      const res = await fetch("/api/ai-check", { method: "POST", headers: { "content-type": "application/json" },
        body: JSON.stringify({ action: "report", url, email: email.trim(), name: name.trim(), website: hp }) });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || "E-mail se nepodařilo odeslat.");
      track(FUNNEL_EVENTS.aiCheckReport, { source: "ai-kontrola", score });
      setState("sent");
    } catch (err) {
      setError((err as Error).message);
      setState("idle");
    }
  };

  if (state === "sent") {
    return (
      <p className="flex items-center gap-3 rounded-xl border border-primary/30 bg-primary/10 px-5 py-4 text-foreground" data-testid="ai-report-sent">
        <Check className="w-5 h-5 text-primary shrink-0" /> Výsledek s postupem je na cestě do vaší schránky.
      </p>
    );
  }
  return (
    <form onSubmit={submit} noValidate className="space-y-4" data-testid="ai-report-form">
      <div className="grid sm:grid-cols-2 gap-4">
        <div className="space-y-1.5">
          <label htmlFor="ai-email" className="text-sm font-medium text-foreground/90">E-mail</label>
          <input id="ai-email" type="email" inputMode="email" autoComplete="email" required value={email}
            onChange={(e) => setEmail(e.target.value)} placeholder="vas@email.cz" className={field} />
        </div>
        <div className="space-y-1.5">
          <label htmlFor="ai-name" className="text-sm font-medium text-foreground/90">Jméno <span className="text-muted-foreground">(nepovinné)</span></label>
          <input id="ai-name" type="text" autoComplete="name" value={name} onChange={(e) => setName(e.target.value)} placeholder="Jan Novák" className={field} />
        </div>
      </div>
      <input type="text" name="website" value={hp} onChange={(e) => setHp(e.target.value)} tabIndex={-1} autoComplete="off" aria-hidden="true" className="hidden" />
      {error && <p className="text-sm text-primary" role="alert">{error}</p>}
      <div className="flex flex-col sm:flex-row sm:items-center gap-4">
        <GradientRimButton as="button" variant="filled" type="submit" disabled={state === "sending"}>
          {state === "sending" ? <Loader2 className="w-5 h-5 animate-spin" /> : <Mail className="w-5 h-5" />}
          <span>Poslat výsledek na e-mail</span>
        </GradientRimButton>
        <p className="text-xs text-muted-foreground leading-relaxed sm:max-w-xs">
          E-mail použijeme jen k odeslání výsledku a k jedné navazující zprávě. <Link to="/zasady-ochrany-osobnich-udaju" className="underline underline-offset-2 hover:text-foreground">Ochrana osobních údajů</Link>
        </p>
      </div>
    </form>
  );
}

function ResultView({ r }: { r: Result }) {
  return (
    <motion.div initial={false} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.5 }} className="space-y-8" data-testid="ai-result">
      <div className="rounded-3xl border border-border bg-card p-6 sm:p-8 flex flex-col sm:flex-row items-center sm:items-start gap-6 sm:gap-8">
        <Ring score={r.score} />
        <div className="text-center sm:text-left min-w-0">
          <p className="text-sm text-muted-foreground break-all">{r.url}</p>
          <h2 className={`font-display font-semibold text-2xl sm:text-3xl mt-2 ${tone(r.score)}`}>{r.grade}</h2>
          <p className="text-muted-foreground text-lg leading-relaxed mt-3">{r.summary}</p>
        </div>
      </div>

      {r.fixes.length > 0 && (
        <div className="rounded-3xl border border-border bg-card p-6 sm:p-8">
          <h3 className="font-display font-semibold text-foreground text-xl mb-5">Co opravit nejdřív</h3>
          <ol className="space-y-4">
            {r.fixes.slice(0, 6).map((f, i) => (
              <li key={i} className="flex gap-4">
                <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-primary/15 font-display text-sm font-semibold text-primary">{i + 1}</span>
                <div className="min-w-0">
                  <p className="text-foreground leading-relaxed">{f.text}</p>
                  <p className="text-xs text-muted-foreground mt-1">{f.area} · až +{f.gain} {f.gain === 1 ? "bod" : f.gain < 5 ? "body" : "bodů"}</p>
                </div>
              </li>
            ))}
          </ol>
        </div>
      )}

      <div>
        <h3 className="font-display font-semibold text-foreground text-xl mb-4">Výsledek po oblastech</h3>
        <div className="divide-y divide-border border-y border-border">
          {r.areas.map((a) => (
            <details key={a.id} className="group py-4">
              <summary className="flex cursor-pointer list-none items-center gap-4 min-h-[44px]">
                <span className="flex-1 min-w-0">
                  <span className="block font-medium text-foreground">{a.title}</span>
                  <span className="mt-2 block h-1.5 rounded-full bg-border overflow-hidden">
                    <span className="block h-full rounded-full" style={{ width: `${(a.points / a.max) * 100}%`, background: "var(--gradient-primary)" }} />
                  </span>
                </span>
                <span className="font-display font-semibold text-foreground tabular-nums w-14 text-right">{a.points}/{a.max}</span>
                <ChevronDown className="w-5 h-5 text-muted-foreground shrink-0 transition-transform group-open:rotate-180" aria-hidden />
              </summary>
              <ul className="mt-4 space-y-2 pl-1">
                {a.checks.map((c, i) => (
                  <li key={i} className="flex gap-3 text-sm leading-relaxed">
                    {c.ok ? <Check className="w-4 h-4 mt-0.5 shrink-0 text-emerald-400" aria-label="v pořádku" />
                      : <X className="w-4 h-4 mt-0.5 shrink-0 text-primary" aria-label="k opravě" />}
                    <span className="text-muted-foreground break-words min-w-0">{c.label}</span>
                  </li>
                ))}
              </ul>
            </details>
          ))}
        </div>
      </div>

      <div className="rounded-3xl border border-border bg-card p-6 sm:p-8">
        <h3 className="font-display font-semibold text-foreground text-xl">Chcete výsledek i s postupem do e-mailu?</h3>
        <p className="text-muted-foreground leading-relaxed mt-2 mb-6">Pošleme vám přehled všech zjištění a kroků k opravě, abyste ho mohli předat svému správci webu.</p>
        <ReportForm url={r.url} score={r.score} />
      </div>

      <div className="rounded-3xl p-6 sm:p-8 border border-primary/30" style={{ background: "linear-gradient(135deg, hsl(var(--primary) / 0.12), transparent 70%)" }}>
        <h3 className="font-display font-semibold text-foreground text-2xl">Opravíme to za vás</h3>
        <p className="text-muted-foreground text-lg leading-relaxed mt-3 mb-6">
          Stavíme weby, které jsou čitelné pro lidi, vyhledávače i umělou inteligenci. Projdeme s vámi výsledek a řekneme na rovinu, co má smysl upravit, kolik by to stálo a jak dlouho by to trvalo. Zdarma a nezávazně.
        </p>
        <div className="flex flex-col sm:flex-row gap-4 sm:items-center">
          <ConsultationDialog source="ai-kontrola" defaultGoal="Chci víc poptávek z webu">
            <GradientRimButton as="button" variant="filled">
              <span>Domluvit konzultaci</span>
              <ArrowRight className="w-5 h-5 transition-transform group-hover:translate-x-1" />
            </GradientRimButton>
          </ConsultationDialog>
          <Link to="/tvorba-webu" className="inline-flex items-center gap-2 text-primary font-display font-medium min-h-[44px] group">
            Jak stavíme weby <ArrowRight className="w-4 h-4 transition-transform group-hover:translate-x-1" />
          </Link>
        </div>
      </div>
    </motion.div>
  );
}

const AiCheck = () => {
  const [url, setUrl] = useState("");
  const [busy, setBusy] = useState(false);
  const [step, setStep] = useState(0);
  const [error, setError] = useState("");
  const [result, setResult] = useState<Result | null>(null);
  // the finished result waits until the scan panel has ticked off every area (Vít, 2026-12-04:
  // „teď se načetly 2 body a už to celé bylo hotové“)
  const [pending, setPending] = useState<Result | null>(null);
  const reveal = () => {
    if (!pending) return;
    setResult(pending);
    setPending(null);
    setBusy(false);
    window.setTimeout(() => document.getElementById("vysledek")?.scrollIntoView({ behavior: "smooth", block: "start" }), 80);
  };

  const [params] = useSearchParams();
  const started = useRef(false);
  useEffect(() => {
    const q = params.get("url");
    if (q && !started.current) { started.current = true; setUrl(q); void check(q); }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const run = (e: FormEvent) => {
    e.preventDefault();
    void check(url);
  };

  const check = async (target: string) => {
    if (!target.trim()) { setError("Zadejte prosím adresu webu."); return; }
    setError(""); setResult(null); setPending(null); setBusy(true); setStep(0);
    const timer = window.setInterval(() => setStep((s) => Math.min(s + 1, STEPS.length - 1)), 1600);
    try {
      const res = await fetch("/api/ai-check", { method: "POST", headers: { "content-type": "application/json" },
        body: JSON.stringify({ action: "check", url: target.trim() }) });
      const data = await res.json().catch(() => ({ error: "Kontrola se nepovedla. Zkuste to prosím znovu." }));
      if (!res.ok || data.error) throw new Error(data.error || "Kontrola se nepovedla. Zkuste to prosím znovu.");
      track(FUNNEL_EVENTS.aiCheckRun, { source: "ai-kontrola", score: (data as Result).score });
      setPending(data as Result); // shown by reveal() once the panel has finished
    } catch (err) {
      setError((err as Error).message);
      setBusy(false);
    } finally {
      window.clearInterval(timer);
    }
  };

  return (
    <div className="min-h-screen bg-background">
      <Seo title={AI_CHECK.title} description={AI_CHECK.description} path={AI_CHECK.path}
        jsonLd={[breadcrumbLd([{ name: "MYVE", path: "/" }, { name: "AI kontrola webu", path: AI_CHECK.path }])]} />
      <Navbar />
      <main>
        <section className="relative pt-32 pb-12 lg:pt-44 lg:pb-16 overflow-hidden">
          <div className="container mx-auto px-6 lg:px-12 max-w-4xl">
            <motion.h1 initial={false} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.6, delay: 0.1 }}
              className="t-hero text-foreground">{AI_CHECK.h1}</motion.h1>
            <motion.p initial={false} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.6, delay: 0.2 }}
              className="text-muted-foreground text-lg md:text-xl leading-relaxed mt-6 max-w-3xl">{AI_CHECK.lead}</motion.p>
            <motion.form onSubmit={run} noValidate initial={false} animate={{ opacity: 1 }} transition={{ duration: 0.6, delay: 0.3 }}
              className="mt-10 flex flex-col sm:flex-row gap-3" data-testid="ai-check-form">
              <label htmlFor="ai-url" className="sr-only">Adresa webu</label>
              <input id="ai-url" type="text" inputMode="url" autoComplete="url" autoCapitalize="none" spellCheck={false}
                value={url} onChange={(e) => setUrl(e.target.value)} placeholder="vasweb.cz" className={`${field} sm:flex-1`} disabled={busy} />
              <GradientRimButton as="button" variant="filled" type="submit" disabled={busy} className="justify-center">
                {busy ? <Loader2 className="w-5 h-5 animate-spin" /> : null}
                <span>{busy ? "Kontrolujeme…" : "Zkontrolovat web"}</span>
                {!busy && <ArrowRight className="w-5 h-5 transition-transform group-hover:translate-x-1" />}
              </GradientRimButton>
            </motion.form>
            <p className="mt-3 text-sm text-muted-foreground min-h-[1.5rem]" aria-live="polite">
              {busy ? STEPS[step] : error ? <span className="text-destructive" role="alert">{error}</span> : "Zdarma, bez registrace, výsledek do 20 sekund."}
            </p>
            {busy && <ScanPanel url={url} complete={!!pending} onComplete={reveal} />}
          </div>
        </section>

        {result && (
          <section id="vysledek" className="pb-16 lg:pb-24 scroll-mt-24">
            <div className="container mx-auto px-6 lg:px-12 max-w-4xl"><ResultView r={result} /></div>
          </section>
        )}

        <section className="py-14 lg:py-20 border-t border-border">
          <motion.div {...fade} className="container mx-auto px-6 lg:px-12 max-w-6xl">
            <h2 className={H2}>Co kontrolujeme</h2>
            <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-5">
              {AI_CHECK.areas.map((a) => (
                <div key={a.title} className="rounded-2xl bg-card border border-border p-6">
                  <span className="display-type text-primary text-3xl">{a.max}</span>
                  <span className="text-xs text-muted-foreground ml-1">bodů</span>
                  <h3 className="font-display font-semibold text-foreground text-lg mt-3 mb-2">{a.title}</h3>
                  <p className="text-muted-foreground text-sm leading-relaxed">{a.text}</p>
                </div>
              ))}
            </div>
          </motion.div>
        </section>

        <section className="py-14 lg:py-20 border-t border-border">
          <motion.div {...fade} className="container mx-auto px-6 lg:px-12 max-w-3xl">
            <h2 className={H2}>Časté otázky</h2>
            <div className="divide-y divide-border border-y border-border">
              {AI_CHECK.faq.map((f) => (
                <div key={f.q} className="py-6">
                  <h3 className="font-display font-semibold text-foreground text-lg">{f.q}</h3>
                  <p className="text-muted-foreground leading-relaxed mt-2">{f.a}</p>
                </div>
              ))}
            </div>
          </motion.div>
        </section>
      </main>
      <Footer />
    </div>
  );
};

export default AiCheck;
