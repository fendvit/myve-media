import { useLayoutEffect, useRef, useState } from "react";
import { motion, useReducedMotion } from "framer-motion";
import FlowPanel from "@/components/site/FlowPanel";

/**
 * The morph stage: one frosted frame that becomes each part of the system in turn —
 * a browser with a real website, an automation running, a phone with a real app,
 * the MYVE Portál. The frame's own shape morphs (clip-path), the ribbon behind it
 * shows blurred through its glass rim. Real work only; every state is labelled.
 */
export const SYSTEM_STATES = [
  { key: "web", label: "Web", caption: "GARVYS · firemní web pro vrata a stínicí techniku" },
  { key: "flow", label: "Automatizace", caption: "Poptávka se zapíše a zákazník dostane odpověď sám od sebe" },
  { key: "app", label: "Aplikace", caption: "eAutoškola · aplikace pro žáky autoškol (Android a iPhone)" },
  { key: "care", label: "Péče", caption: "MYVE Portál · průběh projektu a chat s námi v telefonu" },
] as const;

type Box = { x: number; y: number; w: number; h: number; r: number; pad: number };

const BAR = 26; // browser chrome bar

function boxesFor(W: number, H: number): Box[] {
  const centre = (w: number, h: number, r: number, pad: number): Box => ({ x: (W - w) / 2, y: (H - h) / 2, w, h, r, pad });
  // web: 16:9 screenshot under a small browser bar, as wide as fits
  let ww = W;
  const webH = (w: number) => 16 + BAR + (w - 16) * 0.5625;
  if (webH(ww) > H * 0.94) ww = (H * 0.94 - 16 - BAR) / 0.5625 + 16;
  const web = centre(ww, webH(ww), 14, 8);
  // automation: a landscape card
  const fw = Math.min(W * 0.86, H * 1.3);
  const flow = centre(fw, Math.min(H * 0.78, fw * 0.74), 22, 8);
  // app: a phone (screen 720 × 1558)
  const ph = H;
  const app = centre(0.462 * (ph - 18) + 18, ph, Math.round(ph * 0.085), 9);
  // care: a portrait card with the portal, wider than the phone
  const ch = H * 0.9;
  const care = centre(Math.min(W * 0.7, ch * 0.74), ch, 24, 8);
  return [web, flow, app, care];
}

const clip = (W: number, H: number, b: Box, grow = 0) =>
  `inset(${(b.y - grow).toFixed(1)}px ${(W - b.x - b.w - grow).toFixed(1)}px ${(H - b.y - b.h - grow).toFixed(1)}px ${(b.x - grow).toFixed(1)}px round ${(b.r + grow).toFixed(1)}px)`;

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

  return (
    <div ref={ref} className="relative w-full h-full">
      {size && boxes && (
        <>
          {/* hairline edge: the same shape, 1 px larger, in ink at 10 % */}
          <motion.div
            aria-hidden
            className="absolute inset-0 bg-[rgb(var(--ink-rgb)/0.12)]"
            initial={false}
            animate={{ clipPath: clip(size.W, size.H, boxes[active], 1) }}
            transition={t}
          />
          <motion.div
            className="absolute inset-0 glass"
            initial={false}
            animate={{ clipPath: clip(size.W, size.H, boxes[active]) }}
            transition={t}
          >
            {boxes.map((b, i) => {
              const on = i === active;
              const inner = { left: b.x + b.pad, top: b.y + b.pad, width: b.w - b.pad * 2, height: b.h - b.pad * 2 };
              return (
                <div
                  key={SYSTEM_STATES[i].key}
                  aria-hidden={!on}
                  className="absolute overflow-hidden bg-white"
                  style={{
                    ...inner,
                    borderRadius: Math.max(4, b.r - b.pad),
                    opacity: on ? 1 : 0,
                    transition: reduced ? "none" : on ? "opacity .45s ease .38s" : "opacity .3s ease",
                  }}
                >
                  {i === 0 && (
                    <div className="flex h-full flex-col">
                      <div className="flex items-center gap-1.5 px-3 shrink-0 border-b border-[#ece9f0]" style={{ height: BAR }}>
                        <span className="w-2 h-2 rounded-full bg-[#e4e0ea]" />
                        <span className="w-2 h-2 rounded-full bg-[#e4e0ea]" />
                        <span className="w-2 h-2 rounded-full bg-[#e4e0ea]" />
                        <span className="ml-2 text-[10px] text-[#8a8494] truncate">garvys.cz</span>
                      </div>
                      <img src="/system/garvys-web.webp" alt="Web GARVYS, který postavilo studio MYVE" width={1280} height={720} className="w-full flex-1 object-cover object-top" decoding="async" {...{ fetchpriority: "high" }} />
                    </div>
                  )}
                  {i === 1 && <FlowPanel run={on && settled} />}
                  {i === 2 && (
                    <img src="/system/eautoskola-app.webp" alt="Aplikace eAutoškola pro žáky" width={720} height={1558} className="w-full h-full object-cover object-top" loading="lazy" decoding="async" />
                  )}
                  {i === 3 && (
                    <img src="/system/portal-chat.webp" alt="MYVE Portál: chat klienta se studiem" width={640} height={1385} className="w-full h-full object-cover object-top" loading="lazy" decoding="async" />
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
