import { CheckIcon, Globe, Send, Smartphone, TableProperties } from "lucide-react";
import { cn } from "@/lib/utils";

/**
 * What an automation does, drawn as the thing itself: one inquiry going through four steps
 * by itself. An illustration of the kind of work MYVE automates (no client, no number).
 * `run` restarts the sequence each time the morph stage lands on this state.
 */
const STEPS = [
  { icon: Globe, title: "Poptávka přišla z webu" },
  { icon: TableProperties, title: "Zapsala se do přehledu zakázek" },
  { icon: Send, title: "Zákazník dostal odpověď" },
  { icon: Smartphone, title: "Vám přišlo upozornění" },
];

const FlowPanel = ({ run, compact = false }: { run: boolean; compact?: boolean }) => (
  <div className="h-full w-full bg-white flex flex-col">
    <div className={cn("flex items-center justify-between gap-2 border-b border-[#ece9f0]", compact ? "px-3 h-8 sm:px-4 sm:h-10" : "px-4 sm:px-5 h-10 sm:h-12")}>
      <span className={cn("font-display font-semibold text-[#16121d] whitespace-nowrap", compact ? "text-[10px] sm:text-[13px]" : "text-[13px] sm:text-sm")}>Automatizace poptávek</span>
      <span className={cn("inline-flex items-center gap-1.5 text-[#57525f] whitespace-nowrap", compact ? "text-[9px] sm:text-[11px]" : "text-[11px] sm:text-xs")}>
        <span className="relative flex h-2 w-2">
          <span className={cn("absolute inline-flex h-full w-full rounded-full bg-emerald-500/50", run && "motion-safe:animate-ping")} />
          <span className="relative inline-flex h-2 w-2 rounded-full bg-emerald-500" />
        </span>
        <span className={compact ? "max-[379px]:sr-only" : undefined}>běží samo</span>
      </span>
    </div>
    <ol className={cn("relative flex-1 flex flex-col justify-center", compact ? "gap-[clamp(3px,1vw,10px)] px-3 sm:px-4 py-2" : "gap-[clamp(6px,1.6vw,14px)] px-4 sm:px-5 py-3")}>
      {/* the line the inquiry travels along, filled in the ribbon's colours step by step */}
      <span aria-hidden className={cn("absolute top-[18%] bottom-[18%] w-[2px] bg-[#ece9f0]", compact ? "left-[calc(0.75rem+11px)] sm:left-[calc(1rem+13px)]" : "left-[calc(1rem+15px)] sm:left-[calc(1.25rem+17px)]")}>
        <span
          className="absolute inset-0 origin-top"
          style={{
            background: "linear-gradient(180deg, var(--rb-coral), var(--rb-magenta), var(--rb-violet))",
            transform: `scaleY(${run ? 1 : 0})`,
            transition: run ? "transform 2.2s cubic-bezier(.65,0,.35,1) .35s" : "none",
          }}
        />
      </span>
      {STEPS.map(({ icon: Icon, title }, i) => (
        <li key={title} className="relative flex items-center gap-3">
          <span
            className={cn("relative z-10 grid place-items-center rounded-full border bg-white shrink-0", compact ? "w-6 h-6 sm:w-7 sm:h-7" : "w-8 h-8 sm:w-9 sm:h-9")}
            style={{
              borderColor: run ? "transparent" : "#e4e0ea",
              background: run ? "#16121d" : "#fff",
              color: run ? "#fff" : "#57525f",
              transition: run ? `background .3s ease ${0.35 + i * 0.62}s, color .3s ease ${0.35 + i * 0.62}s, border-color .3s ease ${0.35 + i * 0.62}s` : "none",
            }}
          >
            <Icon className={compact ? "w-3 h-3 sm:w-3.5 sm:h-3.5" : "w-4 h-4"} aria-hidden />
          </span>
          <span className={cn("leading-tight text-[#16121d] font-medium", compact ? "text-[10px] sm:text-[13px]" : "text-[13px] sm:text-[15px]")}>{title}</span>
          <CheckIcon
            aria-hidden
            className="ml-auto w-4 h-4 text-emerald-600 shrink-0"
            style={{
              opacity: run ? 1 : 0,
              transform: run ? "none" : "translateY(4px)",
              transition: run ? `opacity .3s ease ${0.55 + i * 0.62}s, transform .3s ease ${0.55 + i * 0.62}s` : "none",
            }}
          />
        </li>
      ))}
    </ol>
  </div>
);

export default FlowPanel;
