import { useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { motion, useReducedMotion, useScroll, useSpring } from "framer-motion";
import { cn } from "@/lib/utils";

/**
 * Numbered steps on the ribbon: a line in the logo's colours that runs exactly from the first
 * dot to the last and fills as you read. Used for every „how it runs“ list, so an odd number
 * of steps never ends as a lonely card in a grid (Vít, 2026-12-04: five blocks 3 + 2 „nevypadá
 * to dobře“).
 */
const DOTS = ["var(--rb-coral)", "var(--rb-rose)", "var(--rb-magenta)", "var(--rb-violet)"];

export type RibbonStep = { title: ReactNode; text?: ReactNode; extra?: ReactNode };

const RibbonSteps = ({
  steps,
  className,
  titleClass = "t-h3",
  gap = "pb-12 lg:pb-16",
}: {
  steps: RibbonStep[];
  className?: string;
  titleClass?: string;
  gap?: string;
}) => {
  const reduced = useReducedMotion();
  const ref = useRef<HTMLOListElement>(null);
  const dots = useRef<(HTMLSpanElement | null)[]>([]);
  const [line, setLine] = useState<{ top: number; height: number } | null>(null);
  const { scrollYProgress } = useScroll({ target: ref, offset: ["start 75%", "end 60%"] });
  const fill = useSpring(scrollYProgress, { stiffness: 120, damping: 30, restDelta: 0.001 });

  useLayoutEffect(() => {
    const ol = ref.current;
    if (!ol) return;
    const measure = () => {
      const ds = dots.current.filter(Boolean) as HTMLSpanElement[];
      if (ds.length < 2) return setLine(null);
      const o = ol.getBoundingClientRect().top;
      const c = (d: HTMLSpanElement) => {
        const r = d.getBoundingClientRect();
        return r.top - o + r.height / 2;
      };
      setLine({ top: c(ds[0]), height: c(ds[ds.length - 1]) - c(ds[0]) });
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(ol);
    return () => ro.disconnect();
  }, [steps.length]);

  return (
    <ol ref={ref} className={cn("relative pl-10 sm:pl-14", className)}>
      {line && (
        <span
          aria-hidden
          className="absolute left-[9px] sm:left-[13px] w-[3px] rounded-full bg-[rgb(var(--ink-rgb)/0.08)] overflow-hidden"
          style={{ top: line.top, height: line.height }}
        >
          <motion.span
            className="absolute inset-0 origin-top"
            style={{
              scaleY: reduced ? 1 : fill,
              background: "linear-gradient(180deg, var(--rb-coral), var(--rb-rose) 35%, var(--rb-magenta) 65%, var(--rb-violet))",
            }}
          />
        </span>
      )}
      {steps.map((s, i) => (
        <li key={i} className={cn("relative last:pb-0", gap)}>
          <span
            ref={(el) => (dots.current[i] = el)}
            aria-hidden
            className="z-10 absolute -left-10 sm:-left-14 top-[2px] w-[21px] sm:w-[29px] h-[21px] sm:h-[29px] rounded-full border-[3px] border-background"
            style={{ background: DOTS[Math.round((i / Math.max(1, steps.length - 1)) * 3)] }}
          />
          <p className="t-num text-sm text-muted-foreground">{String(i + 1).padStart(2, "0")}</p>
          <h3 className={cn(titleClass, "text-foreground mt-1.5 max-w-[30ch]")}>{s.title}</h3>
          {s.text && <div className="text-muted-foreground text-base sm:text-[1.075rem] leading-relaxed mt-3 max-w-[56ch]">{s.text}</div>}
          {s.extra}
        </li>
      ))}
    </ol>
  );
};

export default RibbonSteps;
