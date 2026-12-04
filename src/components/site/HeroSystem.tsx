import { useEffect, useRef, useState } from "react";
import { useReducedMotion } from "framer-motion";
import { ArrowRight } from "lucide-react";
import ConsultationDialog from "@/components/ConsultationDialog";
import CallLink from "@/components/CallLink";
import GradientRimButton from "@/components/ui/GradientRimButton";
import SystemScene, { SYSTEM_STATES } from "@/components/site/SystemScene";
import Ribbon from "@/components/site/Ribbon";
import { cn } from "@/lib/utils";

const DWELL = 3800; // ms each part of the system stays on the frame

/**
 * First screen. In 8 seconds on a phone: what MYVE does (the whole system, in one sentence),
 * the two ways to reach them, and the frame already turning from a web into an automation.
 * No intro, no preloader: the text is there at once, motion runs while it is readable.
 */
const HeroSystem = () => {
  const reduced = useReducedMotion();
  const [active, setActive] = useState(0);
  const [settled, setSettled] = useState(true);
  const [visible, setVisible] = useState(true);
  const [cycle, setCycle] = useState(0); // restarts the progress bar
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

  useEffect(() => {
    if (reduced || !visible) return;
    const id = window.setTimeout(() => go((active + 1) % SYSTEM_STATES.length), DWELL);
    return () => window.clearTimeout(id);
  }, [active, visible, reduced, cycle]); // eslint-disable-line react-hooks/exhaustive-deps

  const go = (i: number) => {
    setActive(i);
    setCycle((c) => c + 1);
    setSettled(false);
    window.setTimeout(() => setSettled(true), reduced ? 0 : 950);
  };

  return (
    <section ref={ref} id="hero" className="relative overflow-hidden">
      {/* the ribbon runs level behind the device and out on the right (calmer angle since 2026-12-04 evening) */}
      <Ribbon className="inset-x-0 top-[50%] bottom-0 lg:top-0 lg:left-[40%] ribbon--fade-left" angle={-6} top={60} />

      <div className="relative container mx-auto px-4 sm:px-6 lg:px-12 pt-[5.5rem] sm:pt-28 lg:pt-28 pb-14 lg:pb-16 lg:min-h-[min(100svh,980px)] lg:flex lg:flex-col lg:justify-center">
        <div className="grid lg:grid-cols-[minmax(0,1.02fr)_minmax(0,1fr)] gap-8 lg:gap-14 items-center">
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

          <div>
            <div className="relative mx-auto w-full max-w-[36rem] aspect-[1.02] sm:aspect-[1.25] lg:aspect-[1.08]">
              <SystemScene active={active} settled={settled} />
            </div>

            {/* the four parts; the bar under the current one shows when the frame moves on */}
            <div className="mx-auto max-w-[36rem] mt-5 lg:mt-7">
              {/* columns sized to the words, so „Automatizace“ never runs into „Aplikace“ on a 320 px phone */}
              <div role="tablist" aria-label="Části systému" className="grid grid-cols-[0.75fr_1.55fr_1.1fr_0.75fr] gap-2 sm:gap-3">
                {SYSTEM_STATES.map((s, i) => (
                  <button
                    key={s.key}
                    role="tab"
                    aria-selected={i === active}
                    onClick={() => go(i)}
                    className={cn(
                      "group text-left min-h-11 pt-2.5 font-display text-[13px] sm:text-[15px] font-semibold tracking-tight transition-colors",
                      i === active ? "text-foreground" : "text-muted-foreground",
                    )}
                  >
                    <span className="block h-[3px] rounded-full bg-[rgb(var(--ink-rgb)/0.1)] overflow-hidden">
                      <span
                        key={i === active ? `on-${cycle}` : "off"}
                        className="block h-full origin-left"
                        style={{
                          background: "var(--ribbon)",
                          transform: `scaleX(${i === active ? (reduced || !visible ? 1 : 0) : i < active ? 1 : 0})`,
                          opacity: i < active ? 0.35 : 1,
                          animation: i === active && !reduced && visible ? `hero-bar ${DWELL}ms linear forwards` : undefined,
                        }}
                      />
                    </span>
                    <span className="block mt-2">{s.label}</span>
                  </button>
                ))}
              </div>
              <p className="mt-2 text-[13px] sm:text-sm text-muted-foreground min-h-[2.6em] sm:min-h-0" aria-live="polite">
                {SYSTEM_STATES[active].caption}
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
