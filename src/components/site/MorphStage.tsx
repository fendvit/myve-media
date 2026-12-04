import { useLayoutEffect, useRef, useState } from "react";
import { motion, useReducedMotion } from "framer-motion";
import FlowPanel from "@/components/site/FlowPanel";

/**
 * The morph stage: one device that becomes each part of the system in turn — a browser window
 * with a real website, an automation running, a phone with a real app, the MYVE Portál on the
 * same phone. The device's own shape morphs (clip-path); the chrome is a real device's
 * (browser bar with traffic lights, phone bezel with the island), and a contact shadow under it
 * keeps it standing on the page instead of floating (Vít, 2026-12-04: „vypadá to AI generated,
 * random floatuje“). Real work only; every state is labelled.
 *
 * Back in the „Jedna poptávka a celá její cesta“ section on 2026-12-04 night (Vít: the one frame
 * that turns into something else was nicer there than three mockups at once); the web state
 * shows the eAutoškola site (his pick for the web, the GARVYS shot is gone).
 */
export const SYSTEM_STATES = [
  { key: "web", label: "Web", caption: "eAutoškola · web pro autoškoly a jejich žáky" },
  { key: "flow", label: "Automatizace", caption: "Poptávka se zapíše a zákazník dostane odpověď sám od sebe" },
  { key: "app", label: "Aplikace", caption: "eAutoškola · aplikace pro žáky autoškol (Android a iPhone)" },
  { key: "care", label: "Péče", caption: "MYVE Portál · průběh projektu a chat s námi v telefonu" },
] as const;

type Kind = "browser" | "card" | "phone";
type Box = { x: number; y: number; w: number; h: number; r: number; pad: number; top: number; kind: Kind };

const BAR = 30; // browser chrome bar

function boxesFor(W: number, H: number): Box[] {
  const at = (w: number, h: number, r: number, pad: number, top: number, kind: Kind): Box => ({
    x: (W - w) / 2, y: H - h, w, h, r, pad, top, kind, // every device stands on the same floor line
  });
  // browser: 16:9 screenshot under a real browser bar, as wide as fits
  let ww = W;
  const webH = (w: number) => BAR + (w - 2) * 0.5625 + 2;
  if (webH(ww) > H * 0.86) ww = (H * 0.86 - BAR - 2) / 0.5625 + 2;
  const web = at(ww, webH(ww), 12, 1, BAR, "browser");
  // automation: an app window
  const fw = Math.min(W * 0.86, H * 1.3);
  const flow = at(fw, Math.min(H * 0.74, fw * 0.72), 16, 1, 0, "card");
  // phone (screen 720 × 1558) with a 10 px bezel
  const ph = H;
  const pw = 0.462 * (ph - 20) + 20;
  const phone = at(pw, ph, Math.round(pw * 0.17), 10, 0, "phone");
  return [web, flow, phone, phone];
}

const clip = (W: number, H: number, b: Box) =>
  `inset(${b.y.toFixed(1)}px ${(W - b.x - b.w).toFixed(1)}px ${(H - b.y - b.h).toFixed(1)}px ${b.x.toFixed(1)}px round ${b.r.toFixed(1)}px)`;

const EASE = [0.65, 0, 0.35, 1] as const;

const MorphStage = ({ active, settled }: { active: number; settled: boolean }) => {
  const ref = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState<{ W: number; H: number } | null>(null);
  const reduced = useReducedMotion();

  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const measure = () => setSize({ W: el.clientWidth, H: el.clientHeight });
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const boxes = size ? boxesFor(size.W, size.H) : null;
  const t = { duration: reduced ? 0 : 0.95, ease: EASE };
  const cur = boxes?.[active];

  return (
    <div ref={ref} className="relative w-full h-full">
      {size && boxes && cur && (
        <>
          {/* contact shadow on the floor line: the device stands, it doesn't float */}
          <motion.div
            aria-hidden
            className="absolute rounded-[50%] bg-[rgb(0_0_0/0.22)] blur-[14px]"
            initial={false}
            animate={{ left: cur.x + cur.w * 0.08, width: cur.w * 0.84, top: size.H - 10, height: 16 }}
            transition={t}
          />
          <motion.div
            className="absolute inset-0 bg-[var(--device)]"
            initial={false}
            animate={{ clipPath: clip(size.W, size.H, cur) }}
            transition={t}
          >
            {/* browser bar: traffic lights + address */}
            <div
              aria-hidden
              className="absolute flex items-center gap-1.5 px-3 transition-opacity duration-300"
              style={{ left: boxes[0].x, top: boxes[0].y, width: boxes[0].w, height: BAR, opacity: cur.kind === "browser" ? 1 : 0 }}
            >
              <span className="w-2.5 h-2.5 rounded-full bg-[#ff5f57]" />
              <span className="w-2.5 h-2.5 rounded-full bg-[#febc2e]" />
              <span className="w-2.5 h-2.5 rounded-full bg-[#28c840]" />
              <span className="mx-auto -translate-x-6 rounded-md bg-[var(--device-bar)] px-3 py-0.5 text-[10px] text-muted-foreground max-w-[50%] truncate">eautoskola.app</span>
            </div>

            {boxes.map((b, i) => {
              const on = i === active;
              const inner = { left: b.x + b.pad, top: b.y + b.pad + b.top, width: b.w - b.pad * 2, height: b.h - b.pad * 2 - b.top };
              return (
                <div
                  key={SYSTEM_STATES[i].key}
                  aria-hidden={!on}
                  className="absolute overflow-hidden bg-white"
                  style={{
                    ...inner,
                    borderRadius: b.kind === "browser" ? "0 0 11px 11px" : Math.max(4, b.r - b.pad),
                    opacity: on ? 1 : 0,
                    transition: reduced ? "none" : on ? "opacity .45s ease .38s" : "opacity .3s ease",
                  }}
                >
                  {i === 0 && (
                    <>
                      <img src="/system/eautoskola-web-dark.webp" alt="Web eAutoškoly, který postavilo studio MYVE" width={1440} height={810} className="eco-only-dark w-full h-full object-cover object-top" loading="lazy" decoding="async" />
                      <img src="/system/eautoskola-web-light.webp" alt="Web eAutoškoly, který postavilo studio MYVE" width={1440} height={810} className="eco-only-light w-full h-full object-cover object-top" loading="lazy" decoding="async" />
                    </>
                  )}
                  {i === 1 && <FlowPanel run={on && settled} />}
                  {i === 2 && (
                    <img src="/system/eautoskola-app.webp" alt="Aplikace eAutoškola pro žáky" width={720} height={1558} className="w-full h-full object-cover object-top" loading="lazy" decoding="async" />
                  )}
                  {i === 3 && (
                    <img src="/system/portal-chat.webp" alt="MYVE Portál: chat klienta se studiem" width={640} height={1385} className="w-full h-full object-cover object-top" loading="lazy" decoding="async" />
                  )}
                  {b.kind === "phone" && (
                    <span aria-hidden className="absolute left-1/2 top-[1.6%] h-[3.2%] w-[30%] -translate-x-1/2 rounded-full bg-[#0d0b10]" />
                  )}
                </div>
              );
            })}
          </motion.div>
        </>
      )}
    </div>
  );
};

export default MorphStage;
