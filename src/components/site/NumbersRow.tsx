import { useEffect, useRef, useState } from "react";
import { useInView, useReducedMotion } from "framer-motion";

/**
 * A quiet row of the only numbers MYVE may state (brief 2026-12-04). They count up once,
 * calmly (Vít's pick on Blaze), and sit after the loud work section.
 */
const NUMBERS = [
  { value: 7, suffix: "+", label: "projektů spuštěných pro české firmy" },
  { value: 14, suffix: " dní", label: "od zadání ke spuštění běžného webu" },
  { value: 2, suffix: "", label: "obchody s našimi aplikacemi: Google Play a App Store" },
  { value: 1, suffix: " den", label: "do jednoho pracovního dne odpovíme na každou zprávu" },
];

const Count = ({ to, run }: { to: number; run: boolean }) => {
  const [n, setN] = useState(run ? 0 : to);
  const reduced = useReducedMotion();
  useEffect(() => {
    if (!run || reduced) {
      setN(to);
      return;
    }
    let raf = 0;
    const t0 = performance.now();
    const dur = 900 + to * 40;
    const tick = (t: number) => {
      const k = Math.min(1, (t - t0) / dur);
      setN(Math.round(to * (1 - Math.pow(1 - k, 3))));
      if (k < 1) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    // the pane / a background tab can hold rAF back: land on the value regardless
    const done = window.setTimeout(() => setN(to), dur + 400);
    return () => {
      cancelAnimationFrame(raf);
      window.clearTimeout(done);
    };
  }, [run, to, reduced]);
  return <>{n}</>;
};

const NumbersRow = () => {
  const ref = useRef<HTMLDListElement>(null);
  const inView = useInView(ref, { once: true, margin: "-15% 0px" });
  return (
    <section id="about" aria-label="MYVE v číslech" className="pb-[var(--sec)]">
      <div className="container mx-auto px-4 sm:px-6 lg:px-12">
        <dl ref={ref} className="grid grid-cols-2 lg:grid-cols-4 gap-x-6 gap-y-10 border-t border-border pt-10">
          {NUMBERS.map((x) => (
            <div key={x.label}>
              <dt className="sr-only">{x.label}</dt>
              <dd>
                <span className="t-num block text-[clamp(2.6rem,9vw,4.4rem)] text-foreground">
                  <Count to={x.value} run={inView} />
                  <span className="text-[0.55em] tracking-tight">{x.suffix}</span>
                </span>
                <span aria-hidden className="block mt-2 text-[15px] leading-snug text-muted-foreground max-w-[22ch]">
                  {x.label}
                </span>
              </dd>
            </div>
          ))}
        </dl>
      </div>
    </section>
  );
};

export default NumbersRow;
