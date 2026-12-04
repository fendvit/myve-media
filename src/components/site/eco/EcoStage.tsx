import { useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { Bell, Inbox, Mail, ShieldCheck, Smartphone, UserRound, Zap } from "lucide-react";
import EcoWindow from "./EcoWindow";
import { ECO_STATES, type Part, type Sample } from "./ecoData";

/**
 * The right side of the hero: one dominant window, the inquiry coming in above it, the phone
 * that hears about it below, and the two wires that carry it (a comet and a bright packet run
 * along them when something moves; afterwards the wire stays lit). Positions are in % of the
 * stage; the wires are measured from the real boxes, so they meet the cards at every width.
 */
type Box = { l: number; t: number; r: number; b: number; w: number; h: number };
type Geo = { W: number; H: number; inD: string; outD: string; inEnds: number[]; outEnds: number[]; s: number };

const rel = (el: HTMLElement, root: DOMRect): Box => {
  const r = el.getBoundingClientRect();
  return { l: r.left - root.left, t: r.top - root.top, r: r.right - root.left, b: r.bottom - root.top, w: r.width, h: r.height };
};

const geometry = (stage: HTMLElement, inp: HTMLElement, win: HTMLElement, out: HTMLElement): Geo => {
  const root = stage.getBoundingClientRect();
  const a = rel(inp, root);
  const w = rel(win, root);
  const o = rel(out, root);
  // in: from the card's right side, along and down into the window's top edge
  const sx = a.r, sy = a.t + a.h / 2;
  const ex = Math.min(w.r - 28, Math.max(sx + 56, w.l + w.w * 0.62)), ey = w.t;
  const inD = `M${sx} ${sy} C${ex} ${sy}, ${ex} ${sy}, ${ex} ${ey}`;
  // out: from the window's bottom edge, down and along into the phone card's left side
  const ox = Math.max(w.l + 18, Math.min(w.l + w.w * 0.32, o.l - 40)), oy = w.b;
  const tx = o.l, ty = o.t + o.h / 2;
  const outD = `M${ox} ${oy} C${ox} ${ty}, ${ox} ${ty}, ${tx} ${ty}`;
  return { W: root.width, H: root.height, inD, outD, inEnds: [sx, sy, ex, ey], outEnds: [ox, oy, tx, ty], s: w.w / 640 };
};

/* what the two small cards say, per part */
const INPUT: Record<Part, { icon: typeof Zap; eyebrow: string; title: (s: Sample) => string; body: (s: Sample) => string; pill: (step: number) => [string, "neutral" | "new" | "ok"] }> = {
  web: { icon: UserRound, eyebrow: "Zákazník na webu", title: (s) => s.name, body: (s) => `Hledá: ${s.webNeed.toLowerCase()}`, pill: (st) => (st < 2 ? ["Na webu", "neutral"] : st < 3 ? ["Vyplňuje", "new"] : ["Odesláno", "ok"]) },
  flow: { icon: Zap, eyebrow: "Spouštěč · formulář na webu", title: (s) => s.name, body: (s) => s.need, pill: (st) => (st < 1 ? ["Přišla", "new"] : ["Předáno", "ok"]) },
  app: { icon: Inbox, eyebrow: "Nová poptávka z webu", title: (s) => s.name, body: (s) => s.need, pill: (st) => (st < 2 ? ["Nová", "new"] : ["Zapsáno", "ok"]) },
  care: { icon: ShieldCheck, eyebrow: "Pravidelná kontrola", title: () => "Kontrola systému", body: () => "Web, automatizace, aplikace a zabezpečení", pill: (st) => (st < 2 ? ["Plánovaná", "neutral"] : st < 3 ? ["Probíhá", "new"] : ["Hotovo", "ok"]) },
};

const OUTPUT: Record<Part, { icon: typeof Bell; label: string; title: string; body: (s: Sample) => string; waiting: string }> = {
  web: { icon: Bell, label: "Váš telefon", title: "Nová poptávka z webu", body: (s) => `${s.name}: ${s.webNeed}`, waiting: "Čeká na odeslání formuláře" },
  flow: { icon: Mail, label: "E-mail zákazníkovi", title: "Děkujeme za poptávku", body: () => "Dobrý den, poptávku jsme přijali a ozveme se vám ještě dnes.", waiting: "Odpověď se připravuje" },
  app: { icon: Smartphone, label: "Aplikace v telefonu", title: "Zakázka zapsána", body: (s) => `${s.name} · ${s.need}`, waiting: "Synchronizuje se" },
  care: { icon: ShieldCheck, label: "Zpráva od MYVE", title: "Všechno běží", body: () => "Kontrola proběhla bez chyb a aktualizace jsou nainstalované.", waiting: "Kontrola probíhá" },
};

const PILL = {
  neutral: { color: "var(--app-muted)", background: "var(--app-soft)" },
  new: { color: "var(--app-new)", background: "var(--app-new-soft)" },
  ok: { color: "var(--app-ok)", background: "var(--app-ok-soft)" },
};

const Tile = ({ children, muted }: { children: ReactNode; muted?: boolean }) => (
  <span
    className="grid place-items-center h-8 w-8 sm:h-9 sm:w-9 rounded-[10px] shrink-0 transition-colors duration-500"
    style={{ background: muted ? "var(--app-soft)" : "var(--app-fg)", color: muted ? "var(--app-muted)" : "var(--app-bg)" }}
  >
    {children}
  </span>
);

const Wait = () => (
  <span className="eco-wait inline-flex gap-[3px] ml-1 align-middle" aria-hidden>
    <span className="h-1 w-1 rounded-full bg-current" />
    <span className="h-1 w-1 rounded-full bg-current" />
    <span className="h-1 w-1 rounded-full bg-current" />
  </span>
);

const Wire = ({ d, ends, id, go, lit, reduced }: { d: string; ends: number[]; id: string; go: boolean; lit: boolean; reduced: boolean }) => (
  <g>
    <path d={d} className="eco-wire eco-wire--base" />
    <path d={d} className="eco-wire eco-wire--lit" stroke="var(--rb-rose)" data-lit={lit || reduced} />
    {go && !reduced && <path d={d} className="eco-wire eco-wire--comet" stroke="var(--rb-rose)" pathLength={100} data-go="true" />}
    {[0, 2].map((k) => (
      <circle key={k} cx={ends[k]} cy={ends[k + 1]} r={lit ? 4 : 3} className="eco-port" fill="var(--app-bg)" stroke={lit ? "var(--rb-rose)" : "var(--app-line-strong)"} strokeWidth="1.75" />
    ))}
  </g>
);

const EcoStage = ({ active, step, sample, sweepKey, reduced }: { active: number; step: number; sample: Sample; sweepKey: number; reduced: boolean }) => {
  const stageRef = useRef<HTMLDivElement>(null);
  const inRef = useRef<HTMLDivElement>(null);
  const winRef = useRef<HTMLDivElement>(null);
  const outRef = useRef<HTMLDivElement>(null);
  const [geo, setGeo] = useState<Geo | null>(null);

  useLayoutEffect(() => {
    const els = [stageRef.current, inRef.current, winRef.current, outRef.current];
    if (els.some((e) => !e)) return;
    const measure = () => setGeo(geometry(els[0]!, els[1]!, els[2]!, els[3]!));
    measure();
    const ro = new ResizeObserver(measure);
    els.forEach((e) => ro.observe(e!));
    return () => ro.disconnect();
  }, []);

  const part = ECO_STATES[active].key;
  const inp = INPUT[part];
  const out = OUTPUT[part];
  const [pillText, pillKind] = inp.pill(step);
  const delivered = step >= 5;
  const InIcon = inp.icon;
  const OutIcon = out.icon;

  return (
    <div ref={stageRef} className="relative w-full flex flex-col" aria-hidden>

      {/* the wires */}
      {geo && (
        <svg className="absolute inset-0 z-[15] overflow-visible pointer-events-none" width={geo.W} height={geo.H} viewBox={`0 0 ${geo.W} ${geo.H}`}>
          <Wire d={geo.inD} ends={geo.inEnds} id="eco-in" go={step === 1} lit={step >= 2} reduced={reduced} />
          <Wire d={geo.outD} ends={geo.outEnds} id="eco-out" go={step === 4} lit={step >= 5} reduced={reduced} />
        </svg>
      )}
      {geo && !reduced && (step === 1 || step === 4) && (
        <span
          key={`${sweepKey}-${step}`}
          className="eco-packet"
          style={{ offsetPath: `path('${step === 1 ? geo.inD : geo.outD}')` }}
        />
      )}

      {/* where it comes from */}
      <div ref={inRef} className="eco-card z-20 self-start w-[80%] sm:w-[46%] lg:w-[44%] p-3 sm:p-3.5">
        <div key={`${active}-${sample.name}`} className="eco-card--bump">
          <div className="flex items-center gap-2.5">
            <Tile>
              <InIcon className="w-4 h-4" aria-hidden />
            </Tile>
            <div className="min-w-0 flex-1">
              <div className="text-[11px] leading-none text-[var(--app-muted)] truncate">{inp.eyebrow}</div>
              <div className="text-[13.5px] sm:text-[14px] font-semibold leading-tight mt-1 truncate">{inp.title(sample)}</div>
            </div>
            <span className="eco-pill" style={PILL[pillKind]}>
              {pillKind === "ok" && <span className="h-[6px] w-[6px] rounded-full bg-current" />}
              {pillText}
            </span>
          </div>
          <div className="mt-2 text-[12.5px] leading-snug text-[var(--app-muted)] truncate">{inp.body(sample)}</div>
        </div>
      </div>

      {/* the dominant product */}
      <div className="relative z-10 mt-6 sm:mt-7 sm:ml-[8%]">
                <div
          ref={winRef}
          className="eco-window w-full aspect-[640/410] transition-opacity duration-300"
          style={{ ["--s" as string]: geo?.s ?? 1, opacity: geo ? 1 : 0 }}
        >
          <EcoWindow active={active} step={step} sample={sample} sweepKey={sweepKey} />
        </div>
      </div>

      {/* where it ends up: a phone notification */}
      <div ref={outRef} className="eco-card z-20 self-end mt-5 sm:mt-6 w-[88%] sm:w-[54%] lg:w-[50%] p-3 sm:p-3.5 !rounded-[20px]">
        <div className="flex items-center gap-1.5 text-[11px] leading-none text-[var(--app-muted)] mb-2.5">
          <Smartphone className="w-3 h-3" aria-hidden />
          {out.label}
        </div>
        <div key={delivered ? `${active}-${sample.name}-on` : `${active}-off`} className={delivered && !reduced ? "eco-card--bump" : undefined}>
          <div className="flex items-start gap-2.5">
            <Tile muted={!delivered}>
              <OutIcon className="w-4 h-4" aria-hidden />
            </Tile>
            <div className="min-w-0 flex-1">
              <div className="flex items-baseline justify-between gap-2">
                <span className="text-[13.5px] font-semibold leading-tight truncate" style={{ color: delivered ? "var(--app-fg)" : "var(--app-muted)" }}>
                  {delivered ? out.title : out.waiting}
                  {!delivered && <Wait />}
                </span>
                {delivered && <span className="text-[11px] text-[var(--app-muted)] shrink-0">teď</span>}
              </div>
              <div className="mt-1 text-[12.5px] leading-snug text-[var(--app-muted)] truncate min-h-[1.4em]">
                {delivered ? (
                  out.body(sample)
                ) : (
                  <span className="block pt-1.5" aria-hidden>
                    <span className="eco-skel w-[88%]" />
                  </span>
                )}
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

export default EcoStage;
