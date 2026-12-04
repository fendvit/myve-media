import type { CSSProperties, ReactNode } from "react";
import { Check, Globe, LayoutList, Lock, Mail, Search, ShieldCheck, Smartphone, TableProperties, Workflow } from "lucide-react";
import { cn } from "@/lib/utils";
import { ECO_STATES, along, isTyping, prog, typed, useWorkClock, type Part, type Sample } from "./ecoData";

/**
 * The one dominant product: a desktop app window, drawn at 640 × 410 and scaled by the stage.
 * Its sidebar mirrors the selector under the hero; picking a part changes what the window is:
 * the website itself (sidebar folds away, the address bar appears), the automation running,
 * the company's app with the new order arriving, the health of the whole system.
 */
const NAV: { key: Part; label: string; icon: typeof Globe }[] = [
  { key: "web", label: "Web", icon: Globe },
  { key: "flow", label: "Automatizace", icon: Workflow },
  { key: "app", label: "Zakázky", icon: LayoutList },
  { key: "care", label: "Péče", icon: ShieldCheck },
];

const TITLE: Record<Part, string> = {
  web: "eautoskola.app",
  flow: "Automatizace poptávek",
  app: "Zakázky",
  care: "Stav systému",
};

const Spinner = ({ size = 14 }: { size?: number }) => (
  <span
    className="eco-spin inline-block rounded-full shrink-0"
    style={{ width: size, height: size, border: "2px solid var(--app-line-strong)", borderTopColor: "var(--rb-magenta)" }}
  />
);

const Ok = ({ size = 16 }: { size?: number }) => (
  <span className="grid place-items-center rounded-full shrink-0" style={{ width: size, height: size, background: "var(--app-ok)", color: "#fff" }}>
    <Check style={{ width: size * 0.62, height: size * 0.62 }} strokeWidth={3} aria-hidden />
  </span>
);

const EcoWindow = ({ active, step, sample, sweepKey }: { active: number; step: number; sample: Sample; sweepKey: number }) => {
  const part = ECO_STATES[active].key;
  const web = part === "web";
  return (
    <div className="eco-canvas">
      {/* window chrome */}
      <div className="absolute inset-x-0 top-0 h-[34px] flex items-center gap-3 px-3.5 bg-[var(--app-chrome)] border-b border-[var(--app-line)]">
        <span className="flex gap-[6px]">
          <span className="h-[10px] w-[10px] rounded-full bg-[#ff5f57]" />
          <span className="h-[10px] w-[10px] rounded-full bg-[#febc2e]" />
          <span className="h-[10px] w-[10px] rounded-full bg-[#28c840]" />
        </span>
        <div className="relative flex-1 h-[22px]">
          {(Object.keys(TITLE) as Part[]).map((k) => (
            <span
              key={k}
              className={cn(
                "absolute left-1/2 top-0 h-[22px] -translate-x-1/2 inline-flex items-center gap-1.5 whitespace-nowrap rounded-[7px] text-[11.5px] font-medium transition-[opacity,transform] duration-500",
                k === "web" ? "px-3 bg-[var(--app-bg)] text-[var(--app-muted)] shadow-[0_0_0_1px_var(--app-line)] min-w-[220px] justify-center" : "text-[var(--app-fg)] font-semibold",
              )}
              style={{ opacity: k === part ? 1 : 0, transform: `translate(-50%, ${k === part ? 0 : 4}px)` }}
            >
              {k === "web" && <Lock className="w-[10px] h-[10px]" aria-hidden />}
              {TITLE[k]}
            </span>
          ))}
        </div>
        <span className="inline-flex items-center gap-1.5 text-[11px] text-[var(--app-muted)]">
          <span className="h-[7px] w-[7px] rounded-full bg-[var(--app-ok)]" style={{ animation: "eco-live 2s ease-in-out infinite" }} />
          Živě
        </span>
      </div>

      <div className="absolute inset-x-0 bottom-0 top-[34px] flex">
        {/* sidebar: folds away while the window is the website */}
        <aside
          className="shrink-0 overflow-hidden bg-[var(--app-side)] transition-[width] duration-700 ease-[cubic-bezier(.2,.7,.2,1)]"
          style={{ width: web ? 0 : 150, boxShadow: web ? "none" : "inset -1px 0 0 var(--app-line)" }}
        >
          <div className="w-[150px] h-full flex flex-col px-2.5 py-3">
            <div className="flex items-center gap-2 px-1.5 mb-4">
              <span className="h-[22px] w-[22px] rounded-[7px]" style={{ background: "var(--app-fg)" }} />
              <span className="text-[12.5px] font-bold tracking-tight">Vaše firma</span>
            </div>
            <div className="flex flex-col gap-0.5">
              {NAV.map(({ key, label, icon: Icon }) => {
                const on = key === part;
                return (
                  <span
                    key={key}
                    className="relative flex items-center gap-2.5 h-[30px] px-2 rounded-[8px] text-[12px] transition-colors duration-300"
                    style={{ background: on ? "var(--app-soft)" : "transparent", color: on ? "var(--app-fg)" : "var(--app-muted)", fontWeight: on ? 600 : 500 }}
                  >
                    <span className="absolute left-0 top-[7px] bottom-[7px] w-[2.5px] rounded-full transition-opacity duration-300" style={{ background: "var(--app-fg)", opacity: on ? 1 : 0 }} />
                    <Icon className="w-[14px] h-[14px]" aria-hidden />
                    {label}
                  </span>
                );
              })}
            </div>
            <div className="mt-auto flex items-center gap-2 px-2 text-[11px] text-[var(--app-muted)]">
              <span className="h-[6px] w-[6px] rounded-full bg-[var(--app-ok)]" />
              Vše běží
            </div>
          </div>
        </aside>

        <div className="relative flex-1 overflow-hidden">
          <WebView on={part === "web"} step={step} s={sample} />
          <FlowView on={part === "flow"} step={step} s={sample} />
          <AppView on={part === "app"} step={step} s={sample} />
          <CareView on={part === "care"} step={step} />
        </div>
      </div>
          </div>
  );
};

/* ── Web: the real eAutoškola site, a visitor sending an inquiry ──────────── */
// pane 640 × 376; the site's „Vyzkoušet zdarma“ sits at ≈ (592, 19)
const CURSOR: [number, number, number][] = [
  [0, 330, 150],
  [450, 586, 20],
  [640, 586, 20],
  [900, 300, 150],
  [1500, 300, 150],
  [1650, 312, 216],
  [2150, 312, 216],
  [2290, 340, 266],
];

const Field = ({ label, value, focus, tall }: { label: string; value: string; focus: boolean; tall?: boolean }) => (
  <div className="mt-2.5">
    <div className="text-[10.5px] font-medium text-[#6b6576] mb-1">{label}</div>
    <div
      className={cn("rounded-[8px] px-2.5 text-[12px] text-[#16121d] transition-shadow duration-200", tall ? "h-[44px] pt-[7px] leading-snug" : "h-[30px] flex items-center")}
      style={{ boxShadow: focus ? "0 0 0 1.5px #cf579d, 0 0 0 4px rgb(207 87 157 / 0.15)" : "0 0 0 1px #e2dee8", background: "#fbfafc" }}
    >
      <span className={focus ? "eco-typing" : undefined}>{value}</span>
    </div>
  </div>
);

const WebView = ({ on, step, s }: { on: boolean; step: number; s: Sample }) => {
  const t = useWorkClock(step, on);
  const ctaPress = t >= 450 && t < 640;
  const open = t >= 600; // the form opens after the click (and stays open when finished)
  const name = typed(s.name, t, 950, 480);
  const need = typed(s.webNeed, t, 1680, 440);
  const pressing = t >= 2290 && t < 2420;
  const sent = t >= 2420;
  const cur = along(CURSOR, t);
  const showCursor = t >= 0 && t !== Infinity && !sent;
  return (
    <div className="eco-view" data-on={on}>
      {/* the real site, in the visitor's theme */}
      <img src="/system/eautoskola-web-dark.webp" alt="Web eAutoškoly, který postavilo studio MYVE" width={1440} height={810} className="eco-only-dark absolute inset-0 h-full w-full object-cover object-top" decoding="async" {...{ fetchpriority: "high" }} />
      <img src="/system/eautoskola-web-light.webp" alt="Web eAutoškoly, který postavilo studio MYVE" width={1440} height={810} className="eco-only-light absolute inset-0 h-full w-full object-cover object-top" decoding="async" />

      {/* the click on „Vyzkoušet zdarma“ */}
      <span
        aria-hidden
        className="absolute rounded-[7px] transition-opacity duration-200"
        style={{ left: 551, top: 8, width: 82, height: 22, boxShadow: "0 0 0 2px var(--rb-rose)", opacity: ctaPress ? 1 : 0 }}
      />

      {/* the inquiry form, opened over the site */}
      <div className="absolute inset-0 transition-opacity duration-300" style={{ background: "rgb(10 8 14 / 0.5)", opacity: open ? 1 : 0 }} />
      <div
        className="absolute left-[188px] top-[64px] w-[264px] rounded-[14px] bg-white p-4 text-[#16121d] transition-[opacity,transform] duration-300"
        style={{ boxShadow: "0 30px 60px -20px rgb(0 0 0 / 0.6)", opacity: open ? 1 : 0, transform: open ? "none" : "translateY(8px) scale(.98)" }}
      >
        <div className="text-[13.5px] font-bold tracking-tight">Nezávazná poptávka</div>
        <div className="text-[10.5px] text-[#6b6576] mt-0.5">Ozveme se ještě dnes</div>
        <Field label="Jméno" value={name} focus={isTyping(t, 900, 560)} />
        <Field label="Co potřebujete" value={need} focus={isTyping(t, 1640, 500)} tall />
        <div
          className="mt-3 h-[32px] rounded-[8px] text-[12px] font-semibold grid place-items-center transition-[background-color,transform] duration-200"
          style={{ background: sent ? "var(--app-ok)" : "#16121d", color: "#fff", transform: pressing ? "scale(0.96)" : "none" }}
        >
          {sent ? (
            <span className="inline-flex items-center gap-1.5"><Check className="w-3.5 h-3.5" strokeWidth={3} aria-hidden /> Odesláno</span>
          ) : (
            "Odeslat poptávku"
          )}
        </div>
      </div>

      {/* the visitor's pointer */}
      <svg
        aria-hidden
        width="18"
        height="22"
        viewBox="0 0 18 22"
        className="absolute pointer-events-none transition-opacity duration-200"
        style={{ left: cur.x, top: cur.y, opacity: showCursor ? 1 : 0, transform: pressing || ctaPress ? "scale(0.85)" : "none", filter: "drop-shadow(0 2px 3px rgb(0 0 0 / 0.4))" }}
      >
        <path d="M1.5 1.5v16.2l4.3-4.1 2.9 6.6 2.7-1.2-2.9-6.5h6z" fill="#fff" stroke="#16121d" strokeWidth="1.4" strokeLinejoin="round" />
      </svg>
    </div>
  );
};

/* ── Automatizace: the workflow actually running ──────────────────────────── */
type NodeDef = { x: number; y: number; icon: typeof Globe; title: string; sub: string; run: [number, number] };
const NODES: NodeDef[] = [
  { x: 16, y: 132, icon: Globe, title: "Formulář na webu", sub: "Spouštěč", run: [0, 480] },
  { x: 178, y: 132, icon: TableProperties, title: "Zápis do přehledu", sub: "Zakázky", run: [820, 1380] },
  { x: 340, y: 62, icon: Mail, title: "E-mail zákazníkovi", sub: "Odpověď hned", run: [1720, 2380] },
  { x: 340, y: 202, icon: Smartphone, title: "Upozornění", sub: "Do telefonu", run: [1720, 2380] },
];
const NW = 134;
const NH = 54;
const EDGES: { d: string; run: [number, number] }[] = [
  { d: `M${16 + NW} ${132 + NH / 2} L178 ${132 + NH / 2}`, run: [480, 820] },
  { d: `M${178 + NW} ${132 + NH / 2} C${178 + NW + 18} ${132 + NH / 2}, ${340 - 18} ${62 + NH / 2}, 340 ${62 + NH / 2}`, run: [1380, 1720] },
  { d: `M${178 + NW} ${132 + NH / 2} C${178 + NW + 18} ${132 + NH / 2}, ${340 - 18} ${202 + NH / 2}, 340 ${202 + NH / 2}`, run: [1380, 1720] },
];

const FlowView = ({ on, step, s }: { on: boolean; step: number; s: Sample }) => {
  const t = useWorkClock(step, on);
  const doneAll = t >= 2380;
  const running = t >= 0 && !doneAll;
  return (
    <div className="eco-view flex flex-col" data-on={on}>
      <div className="h-[46px] shrink-0 flex items-center justify-between px-4 border-b border-[var(--app-line)]">
        <div>
          <div className="text-[13px] font-semibold leading-none">Poptávka z webu → odpověď</div>
          <div className="text-[10.5px] text-[var(--app-muted)] mt-1">4 kroky · běží samo</div>
        </div>
        <span className="inline-flex items-center gap-2 text-[11px] font-medium text-[var(--app-muted)]">
          Zapnuto
          <span className="relative h-[16px] w-[28px] rounded-full bg-[var(--app-ok)]">
            <span className="absolute right-[2px] top-[2px] h-[12px] w-[12px] rounded-full bg-white" />
          </span>
        </span>
      </div>

      <div className="relative flex-1 eco-dots">
        <svg className="absolute inset-0 overflow-visible" width="490" height="286" aria-hidden>
          {EDGES.map((e, i) => {
            const p = prog(t, e.run[0], e.run[1]);
            return (
              <g key={i}>
                <path d={e.d} fill="none" stroke="var(--app-line-strong)" strokeWidth="1.5" strokeDasharray="3 4" />
                <path d={e.d} fill="none" stroke="var(--rb-rose)" strokeWidth="2" pathLength={100} strokeDasharray="100 100" strokeDashoffset={100 - p * 100} strokeLinecap="round" />
              </g>
            );
          })}
        </svg>
        {NODES.map((n) => {
          const state = t < n.run[0] ? "idle" : t < n.run[1] ? "run" : "done";
          const Icon = n.icon;
          return (
            <div
              key={n.title}
              className="absolute rounded-[12px] bg-[var(--app-bg)] flex items-center gap-2.5 px-2.5 transition-shadow duration-300"
              style={{
                left: n.x,
                top: n.y,
                width: NW,
                height: NH,
                boxShadow:
                  state === "run"
                    ? "0 0 0 1.5px var(--rb-magenta), 0 10px 26px -8px rgb(207 87 157 / 0.55)"
                    : "0 0 0 1px var(--app-line-strong), 0 8px 18px -12px rgb(0 0 0 / 0.35)",
              }}
            >
              <span
                className="grid place-items-center h-[28px] w-[28px] rounded-[8px] shrink-0 transition-colors duration-300"
                style={{ background: state === "idle" ? "var(--app-soft)" : "var(--app-fg)", color: state === "idle" ? "var(--app-muted)" : "var(--app-bg)" }}
              >
                <Icon className="w-[14px] h-[14px]" aria-hidden />
              </span>
              <span className="min-w-0 flex-1">
                <span className="block text-[11.5px] font-semibold leading-tight">{n.title}</span>
                <span className="block text-[10px] text-[var(--app-muted)] mt-0.5 leading-tight">{n.sub}</span>
              </span>
              <span className="absolute -top-[6px] -right-[6px]">
                {state === "run" ? (
                  <span className="grid place-items-center h-[16px] w-[16px] rounded-full bg-[var(--app-bg)]"><Spinner size={12} /></span>
                ) : state === "done" ? (
                  <Ok size={16} />
                ) : null}
              </span>
            </div>
          );
        })}
      </div>

      <div className="h-[44px] shrink-0 flex items-center justify-between gap-3 px-4 border-t border-[var(--app-line)] bg-[var(--app-side)]">
        <span className="inline-flex items-center gap-2 text-[11.5px] min-w-0">
          {running ? <Spinner size={12} /> : doneAll ? <Ok size={14} /> : <span className="h-[7px] w-[7px] rounded-full bg-[var(--app-line-strong)]" />}
          <span className="truncate">
            {t < 0 ? (
              <span className="text-[var(--app-muted)]">Čeká na další poptávku</span>
            ) : doneAll ? (
              <>Hotovo · <span className="text-[var(--app-muted)]">{s.time} · {s.name}</span></>
            ) : (
              <>Běží · <span className="text-[var(--app-muted)]">{s.name}</span></>
            )}
          </span>
        </span>
        <span className="flex gap-1">
          {[480, 1380, 2380, 2380].map((end, i) => (
            <span key={i} className="h-[5px] w-[22px] rounded-full transition-colors duration-300" style={{ background: t >= end ? "var(--app-ok)" : "var(--app-line-strong)" }} />
          ))}
        </span>
      </div>
    </div>
  );
};

/* ── Aplikace: the company's app, the new order arriving ──────────────────── */
type Status = "new" | "work" | "done" | "replied";
const STATUS: Record<Status, { label: string; fg: string; bg: string }> = {
  new: { label: "Nová", fg: "var(--app-new)", bg: "var(--app-new-soft)" },
  work: { label: "Rozpracováno", fg: "var(--app-warn)", bg: "var(--app-warn-soft)" },
  done: { label: "Hotovo", fg: "var(--app-ok)", bg: "var(--app-ok-soft)" },
  replied: { label: "Odpověď odeslána", fg: "var(--app-ok)", bg: "var(--app-ok-soft)" },
};
const ROWS: { name: string; i: string; need: string; st: Status; when: string }[] = [
  { name: "Martin S.", i: "MS", need: "Úprava e-shopu", st: "work", when: "včera" },
  { name: "Lucie D.", i: "LD", need: "Firemní web", st: "done", when: "úterý" },
  { name: "Karel B.", i: "KB", need: "Napojení na účetnictví", st: "work", when: "pondělí" },
  { name: "Eva H.", i: "EH", need: "Objednávkový formulář", st: "done", when: "minulý týden" },
];
const COLS = "grid grid-cols-[132px_1fr_118px_70px] items-center gap-2";

const Chip = ({ st, children }: { st: Status; children?: ReactNode }) => (
  <span className="eco-pill !h-[20px] !text-[10.5px] !px-2 justify-self-start" style={{ color: STATUS[st].fg, background: STATUS[st].bg }}>
    {children}
    {STATUS[st].label}
  </span>
);

const Avatar = ({ i, style }: { i: string; style?: CSSProperties }) => (
  <span className="grid place-items-center h-[24px] w-[24px] rounded-full text-[9.5px] font-bold shrink-0 bg-[var(--app-soft)] text-[var(--app-muted)]" style={style}>
    {i}
  </span>
);

const AppView = ({ on, step, s }: { on: boolean; step: number; s: Sample }) => {
  const t = useWorkClock(step, on);
  const shown = t >= 200;
  const st: Status = t < 1300 ? "new" : "replied";
  return (
    <div className="eco-view px-4 pt-3.5" data-on={on}>
      <div className="flex items-center justify-between">
        <div className="text-[16px] font-bold tracking-tight">Zakázky</div>
        <div className="flex items-center gap-2">
          <span className="h-[26px] w-[140px] rounded-[8px] bg-[var(--app-soft)] flex items-center gap-1.5 px-2 text-[11px] text-[var(--app-muted)]">
            <Search className="w-[12px] h-[12px]" aria-hidden /> Hledat
          </span>
          <span className="h-[26px] px-2.5 rounded-[8px] grid place-items-center text-[11px] font-semibold" style={{ background: "var(--app-fg)", color: "var(--app-bg)" }}>
            + Nová
          </span>
        </div>
      </div>
      <div className="flex gap-1.5 mt-3">
        {["Vše", "Nové", "Rozpracované", "Hotové"].map((f, i) => (
          <span key={f} className="h-[24px] px-2.5 rounded-full grid place-items-center text-[11px] font-medium" style={{ background: i === 0 ? "var(--app-soft)" : "transparent", color: i === 0 ? "var(--app-fg)" : "var(--app-muted)", boxShadow: i === 0 ? "none" : "inset 0 0 0 1px var(--app-line)" }}>
            {f}
          </span>
        ))}
      </div>
      <div className={cn(COLS, "mt-3 h-[26px] text-[10.5px] text-[var(--app-muted)] border-b border-[var(--app-line)]")}>
        <span>Zákazník</span>
        <span>Poptávka</span>
        <span>Stav</span>
        <span>Kdy</span>
      </div>

      {/* the new order slides in on top */}
      <div className="overflow-hidden transition-[height] duration-500 ease-[cubic-bezier(.2,.7,.2,1)]" style={{ height: shown ? 46 : 0 }}>
        <div
          className={cn(COLS, "relative h-[46px] border-b border-[var(--app-line)] rounded-[8px] -mx-2 px-2")}
          style={{ background: "var(--app-new-soft)", animation: shown && t !== Infinity ? "eco-row-in .5s cubic-bezier(.2,.7,.2,1)" : undefined }}
        >
          <span className="absolute left-0 top-[9px] bottom-[9px] w-[2.5px] rounded-full" style={{ background: "var(--rb-rose)" }} />
          <span className="flex items-center gap-2 min-w-0">
            <Avatar i={s.initials} style={{ background: "var(--app-fg)", color: "var(--app-bg)" }} />
            <span className="text-[12px] font-semibold truncate">{s.name}</span>
          </span>
          <span className="min-w-0">
            <span className="block text-[12px] truncate">{s.need}</span>
            <span className="block text-[10px] text-[var(--app-muted)] mt-0.5">z webu · zapsáno samo</span>
          </span>
          <Chip st={st}>{st === "replied" && <Check className="w-[10px] h-[10px]" strokeWidth={3} aria-hidden />}</Chip>
          <span className="text-[11px] text-[var(--app-muted)]">{s.time}</span>
        </div>
      </div>

      {ROWS.map((r) => (
        <div key={r.name} className={cn(COLS, "h-[40px] border-b border-[var(--app-line)]")}>
          <span className="flex items-center gap-2 min-w-0">
            <Avatar i={r.i} />
            <span className="text-[12px] font-medium truncate">{r.name}</span>
          </span>
          <span className="text-[12px] text-[var(--app-muted)] truncate">{r.need}</span>
          <Chip st={r.st} />
          <span className="text-[11px] text-[var(--app-muted)] truncate">{r.when}</span>
        </div>
      ))}
    </div>
  );
};

/* ── Péče: the health of the whole system ─────────────────────────────────── */
const CHECKS = [
  { label: "Web", ok: "Dostupný" },
  { label: "Automatizace", ok: "Běží" },
  { label: "Aplikace", ok: "V pořádku" },
  { label: "Zabezpečení", ok: "HTTPS aktivní" },
  { label: "Aktualizace", ok: "Nainstalované" },
];
const FEED = [
  { what: "Aktualizace nainstalovány", when: "09:12" },
  { what: "Zabezpečení zkontrolováno", when: "včera" },
  { what: "Dotaz vyřešen", when: "pondělí" },
];

const CareView = ({ on, step }: { on: boolean; step: number }) => {
  const t = useWorkClock(step, on);
  const checking = t >= 0 && t < 2400;
  const allOk = t >= 2400;
  return (
    <div className="eco-view px-4 pt-3.5" data-on={on}>
      <div className="flex items-center justify-between">
        <div className="text-[16px] font-bold tracking-tight">Stav systému</div>
        <span className="text-[11px] text-[var(--app-muted)]">Poslední kontrola: {t < 0 ? "dnes ráno" : checking ? "probíhá" : "teď"}</span>
      </div>

      <div className="mt-3 flex items-center gap-3 rounded-[12px] px-3.5 h-[62px]" style={{ background: "var(--app-soft)" }}>
        <span className="grid place-items-center h-[36px] w-[36px] rounded-[10px] text-white shrink-0" style={{ background: checking ? "var(--app-fg)" : "var(--app-ok)", color: checking ? "var(--app-bg)" : "#fff" }}>
          <ShieldCheck className="w-[18px] h-[18px]" aria-hidden />
        </span>
        <span className="flex-1 min-w-0">
          <span className="block text-[14px] font-bold tracking-tight">{checking ? "Probíhá kontrola…" : "Všechno běží"}</span>
          <span className="block text-[11px] text-[var(--app-muted)] mt-0.5">Web, automatizace i aplikace</span>
        </span>
        {/* page speed: one of the site's allowed numbers */}
        <span className="flex items-center gap-2">
          <svg width="40" height="40" viewBox="0 0 40 40" aria-hidden>
            <circle cx="20" cy="20" r="16" fill="none" stroke="var(--app-line-strong)" strokeWidth="4" />
            <circle cx="20" cy="20" r="16" fill="none" stroke="var(--app-ok)" strokeWidth="4" strokeLinecap="round" pathLength={100} strokeDasharray={`${92} 100`} transform="rotate(-90 20 20)" />
            <text x="20" y="24" textAnchor="middle" fontSize="11" fontWeight="700" fill="var(--app-fg)">92</text>
          </svg>
          <span className="text-[10.5px] leading-tight text-[var(--app-muted)]">Rychlost<br />webu</span>
        </span>
      </div>

      <div className="mt-3 grid grid-cols-[1fr_158px] gap-4">
        <div className="relative overflow-hidden">
          {CHECKS.map((c, i) => {
            const at = 250 + i * 430;
            const state = t < 0 ? "ok" : t < at ? "wait" : "ok";
            return (
              <div key={c.label} className="flex items-center justify-between h-[31px] border-b border-[var(--app-line)] text-[12px]">
                <span className="font-medium">{c.label}</span>
                {state === "wait" ? (
                  <span className="inline-flex items-center gap-1.5 text-[11px] text-[var(--app-muted)]"><Spinner size={11} /> kontroluji</span>
                ) : (
                  <span className="inline-flex items-center gap-1.5 text-[11px]" style={{ color: "var(--app-ok)" }}><Ok size={13} /> {c.ok}</span>
                )}
              </div>
            );
          })}
          {checking && (
            <span aria-hidden className="absolute inset-x-0 top-0 h-[2px] pointer-events-none" style={{ background: "var(--rb-rose)", opacity: 0.7, animation: "eco-scan-line 2.4s linear forwards" }} />
          )}
        </div>
        <div>
          <div className="text-[10.5px] text-[var(--app-muted)] mb-1.5">Poslední činnost</div>
          {(allOk ? [{ what: "Kontrola bez chyb", when: "teď" }, ...FEED.slice(0, 2)] : FEED).map((f) => (
            <div key={f.what} className="flex gap-2 py-1.5" style={{ animation: f.when === "teď" && t !== Infinity ? "eco-row-in .45s ease" : undefined }}>
              <span className="mt-[5px] h-[6px] w-[6px] rounded-full shrink-0" style={{ background: f.when === "teď" ? "var(--rb-magenta)" : "var(--app-line-strong)" }} />
              <span className="min-w-0">
                <span className="block text-[11.5px] font-medium leading-tight">{f.what}</span>
                <span className="block text-[10px] text-[var(--app-muted)]">{f.when}</span>
              </span>
            </div>
          ))}
        </div>
      </div>

      <div className="mt-3">
        <div className="text-[10.5px] text-[var(--app-muted)] mb-1.5">Dostupnost</div>
        <div className="flex gap-[3px] h-[18px]">
          {Array.from({ length: 52 }, (_, i) => (
            <span key={i} className="flex-1 rounded-[2px]" style={{ background: "var(--app-ok)", opacity: i === 51 ? 1 : 0.55 + ((i * 7) % 5) * 0.06, animation: i === 51 ? "eco-live 1.6s ease-in-out infinite" : undefined }} />
          ))}
        </div>
      </div>
    </div>
  );
};

export default EcoWindow;
