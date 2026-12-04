import { useEffect, useRef, useState } from "react";
import { useReducedMotion } from "framer-motion";
import { ArrowRight } from "lucide-react";
import ConsultationDialog from "@/components/ConsultationDialog";
import CallLink from "@/components/CallLink";
import GradientRimButton from "@/components/ui/GradientRimButton";
import EcoStage from "@/components/site/eco/EcoStage";
import { ECO_STATES, SAMPLES, T } from "@/components/site/eco/ecoData";
import Ribbon from "@/components/site/Ribbon";
import { cn } from "@/lib/utils";

/**
 * First screen. Left: what MYVE does (the whole system, in one sentence), care after launch,
 * Konzultace + Zavolat — the words are there at once. Right (rebuilt 2026-12-04 night from
 * Vít's „One Connected Digital Ecosystem“ brief): one dominant app window with one inquiry
 * travelling through it — from the customer, through the part picked below, to a phone.
 */
const HeroSystem = () => {
  const reduced = !!useReducedMotion();
  const [active, setActive] = useState(0);
  const [step, setStep] = useState(reduced ? 5 : 0);
  const [pass, setPass] = useState(0); // one inquiry per pass; also restarts the progress bar
  const [visible, setVisible] = useState(true);
  const ref = useRef<HTMLElement>(null);

  // pause when the hero is off screen or the tab is hidden
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const io = new IntersectionObserver(([e]) => setVisible(e.isIntersecting), { threshold: 0.15 });
    io.observe(el);
    const onVis = () => setVisible(!document.hidden);
    document.addEventListener("visibilitychange", onVis);
    return () => {
      io.disconnect();
      document.removeEventListener("visibilitychange", onVis);
    };
  }, []);

  // one pass: trigger → into the window → the window works → out to the phone → next part
  useEffect(() => {
    if (reduced) return setStep(5);
    if (!visible) return;
    setStep(0);
    const at = (ms: number, fn: () => void) => window.setTimeout(fn, ms);
    const ids = [
      at(T.pulseIn, () => setStep(1)),
      at(T.work, () => setStep(2)),
      at(T.done, () => setStep(3)),
      at(T.pulseOut, () => setStep(4)),
      at(T.delivered, () => setStep(5)),
      at(T.dwell, () => go((active + 1) % ECO_STATES.length)),
    ];
    return () => ids.forEach(clearTimeout);
  }, [active, pass, visible, reduced]); // eslint-disable-line react-hooks/exhaustive-deps

  const go = (i: number) => {
    setActive(i);
    setStep(reduced ? 5 : 0);
    setPass((p) => p + 1);
  };

  const sample = SAMPLES[pass % SAMPLES.length];
  const running = !reduced && visible;

  return (
    <section ref={ref} id="hero" className="relative overflow-hidden">
      {/* the ribbon runs level behind the system and out on the right */}
      <Ribbon className="inset-x-0 top-[50%] bottom-0 lg:top-0 lg:left-[40%] ribbon--fade-left" angle={-6} top={60} />

      <div className="relative container mx-auto px-4 sm:px-6 lg:px-12 pt-[5.5rem] sm:pt-28 lg:pt-24 pb-14 lg:pb-12 lg:min-h-[min(100svh,980px)] lg:flex lg:flex-col lg:justify-center">
        <div className="grid lg:grid-cols-[minmax(0,0.9fr)_minmax(0,1.1fr)] gap-10 lg:gap-12 items-center">
          <div className="max-w-[40rem]">
            <h1 className="t-hero text-foreground">
              Postavíme vaší firmě web, automatizace i&nbsp;aplikace jako jeden propojený systém
            </h1>
            <p className="t-lead text-muted-foreground mt-5 max-w-[34rem]">
              A po spuštění se o něj staráme: údržba, zabezpečení a odpověď do jednoho pracovního dne.
            </p>
            <div className="mt-7 flex flex-col min-[420px]:flex-row gap-3">
              <ConsultationDialog source="hero">
                <GradientRimButton as="button" variant="filled" size="lg">
                  Konzultace zdarma
                  <ArrowRight className="btn__arrow w-[18px] h-[18px]" aria-hidden />
                </GradientRimButton>
              </ConsultationDialog>
              <CallLink source="hero" variant="outline" size="lg" />
            </div>
          </div>

          <div className="mx-auto w-full max-w-[40rem] lg:max-w-none">
            <EcoStage active={active} step={step} sample={sample} sweepKey={pass} reduced={reduced} />

            {/* the four parts; picking one changes what the system shows */}
            <div className="mt-6 lg:mt-7">
              {/* columns sized to the words, so „Automatizace“ never runs into „Aplikace“ on a 320 px phone */}
              <div role="tablist" aria-label="Části systému" className="grid grid-cols-[0.75fr_1.55fr_1.1fr_0.75fr] gap-2 sm:gap-3">
                {ECO_STATES.map((s, i) => (
                  <button
                    key={s.key}
                    role="tab"
                    aria-selected={i === active}
                    onClick={() => go(i)}
                    className={cn(
                      "group text-left min-h-11 pt-2.5 font-display text-[13px] sm:text-[15px] font-semibold tracking-tight transition-colors",
                      i === active ? "text-foreground" : "text-muted-foreground hover:text-foreground",
                    )}
                  >
                    <span className="block h-[3px] rounded-full bg-[rgb(var(--ink-rgb)/0.1)] overflow-hidden">
                      <span
                        key={i === active ? `on-${pass}` : "off"}
                        className="block h-full origin-left"
                        style={{
                          background: "var(--ink)",
                          transform: `scaleX(${i === active ? (running ? 0 : 1) : i < active ? 1 : 0})`,
                          opacity: i < active ? 0.35 : 1,
                          animation: i === active && running ? `hero-bar ${T.dwell}ms linear forwards` : undefined,
                        }}
                      />
                    </span>
                    <span className="block mt-2">{s.label}</span>
                  </button>
                ))}
              </div>
              <p className="mt-2 text-[13px] sm:text-sm text-muted-foreground min-h-[2.6em] sm:min-h-0" aria-live="polite">
                {ECO_STATES[active].caption}
              </p>
            </div>
          </div>
        </div>
      </div>
      <style>{`@keyframes hero-bar { from { transform: scaleX(0) } to { transform: scaleX(1) } }`}</style>
    </section>
  );
};

export default HeroSystem;
