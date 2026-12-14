import { useLayoutEffect, useRef, useState } from "react";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import FlowPanel from "@/components/site/FlowPanel";

/**
 * „Jedna poptávka a celá její cesta“, the device beside the steps. ONE device that turns into the
 * part of the system being read (Vít, 2026-12-04 evening, again 2026-12-14: „one device … how I'm
 * scrolling down, it's transferring to another type of devices, and it shows what it represents“;
 * the composed scene of three mockups was ❌ „to se mi nelíbí“):
 *   01 a browser with the eAutoškola web → 02 an app window with the automation running →
 *   03 a phone with the eAutoškola app → 04 the same phone with MYVE Portál.
 * The frame's own outline morphs (clip-path), the screen cross-fades in the middle of the move,
 * every shape stands on the same floor line with a contact shadow (no floating), one frame colour
 * for every device (`--device`), and a caption under it says what you are looking at.
 */
export const SYSTEM_STATES = [
  { key: "web", label: "Web", caption: "eautoskola.app · web, který jsme postavili pro eAutoškolu" },
  { key: "flow", label: "Automatizace", caption: "Ukázka: poptávka se zapíše a zákazník dostane odpověď sám od sebe" },
  { key: "app", label: "Aplikace", caption: "eAutoškola · aplikace pro žáky autoškol (Android a iPhone)" },
  { key: "care", label: "Péče", caption: "MYVE Portál · průběh projektu a chat s námi v telefonu" },
] as const;

type Kind = "browser" | "window" | "phone";
type Box = { x: number; y: number; w: number; h: number; r: number; pad: number; top: number; kind: Kind };

const BAR = 28; // browser + app-window title bar
const FLOOR = 18; // room under the floor line for the contact shadow

/** Where the device is in each state; every shape stands on the same floor line, centred. */
export function boxesFor(W: number, H: number): Box[] {
  const floor = H - FLOOR;
  const at = (w: number, h: number, r: number, pad: number, top: number, kind: Kind): Box => ({
    x: (W - w) / 2, y: floor - h, w, h, r, pad, top, kind,
  });
  // browser: a 16:9 screenshot under the bar, as wide as fits
  const webH = (w: number) => BAR + (w - 2) * 0.5625 + 1;
  let ww = W;
  if (webH(ww) > floor * 0.8) ww = (floor * 0.8 - BAR - 1) / 0.5625 + 2;
  const web = at(ww, webH(ww), 14, 1, BAR, "browser");
  // automation: a smaller app window (same bar, no address)
  const fw = Math.min(W * 0.78, floor * 1.25);
  const flow = at(fw, Math.min(floor * 0.7, fw * 0.74), 16, 1, BAR, "window");
  // phone: screen 640 × 1385, bezel 3.2 % of the width
  // (pw − 2·pad) / (ph − 2·pad) = 0.462 with pad = 0.032·pw  →  pw = 0.462·ph / 0.9656
  const ph = floor;
  const pw = (0.462 * ph) / 0.9656;
  const pad = pw * 0.032;
  const phone = at(pw, ph, Math.round(pw * 0.15), pad, 0, "phone");
  return [web, flow, phone, phone];
}

const clip = (W: number, H: number, b: Box) =>
  `inset(${b.y.toFixed(1)}px ${(W - b.x - b.w).toFixed(1)}px ${(H - b.y - b.h).toFixed(1)}px ${b.x.toFixed(1)}px round ${b.r.toFixed(1)}px)`;

const EASE = [0.65, 0, 0.35, 1] as const;
const MORPH = 0.9;

const SystemScene = ({ active, settled }: { active: number; settled: boolean }) => {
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
  const cur = boxes?.[active];
  const t = { duration: reduced ? 0 : MORPH, ease: EASE };
  const state = SYSTEM_STATES[active];

  return (
    <div className="flex h-full w-full flex-col">
      <div ref={ref} className="relative min-h-0 flex-1">
        {size && boxes && cur && (
          <>
            {/* contact shadow on the floor line: the device stands, it doesn't float */}
            <motion.div
              aria-hidden
              className="absolute rounded-[50%] bg-[rgb(0_0_0/0.28)] blur-[14px]"
              initial={false}
              animate={{ left: cur.x + cur.w * 0.1, width: cur.w * 0.8, top: size.H - FLOOR - 8, height: 16 }}
              transition={t}
            />
            {/* the one device: its outline morphs, the frame colour stays */}
            <motion.div
              className="absolute inset-0 bg-[var(--device)]"
              initial={false}
              animate={{ clipPath: clip(size.W, size.H, cur) }}
              transition={t}
            >
              {/* title bar: traffic lights for the browser and the app window, the address only in the browser */}
              <div
                aria-hidden
                className="absolute flex items-center gap-1.5 px-3 transition-opacity duration-300"
                style={{
                  left: cur.kind === "phone" ? boxes[0].x : cur.x,
                  top: cur.kind === "phone" ? boxes[0].y : cur.y,
                  width: cur.kind === "phone" ? boxes[0].w : cur.w,
                  height: BAR,
                  opacity: cur.kind === "phone" ? 0 : 1,
                  transition: reduced ? "none" : `left ${MORPH}s cubic-bezier(.65,0,.35,1), top ${MORPH}s cubic-bezier(.65,0,.35,1), width ${MORPH}s cubic-bezier(.65,0,.35,1), opacity .3s ease`,
                }}
              >
                <span className="h-2.5 w-2.5 rounded-full bg-[#ff5f57]" />
                <span className="h-2.5 w-2.5 rounded-full bg-[#febc2e]" />
                <span className="h-2.5 w-2.5 rounded-full bg-[#28c840]" />
                <span
                  className="mx-auto -translate-x-6 max-w-[50%] truncate rounded-md bg-[var(--device-bar)] px-3 py-0.5 text-[10px] text-muted-foreground transition-opacity duration-300"
                  style={{ opacity: cur.kind === "browser" ? 1 : 0 }}
                >
                  eautoskola.app
                </span>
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
                      borderRadius: b.kind === "phone" ? Math.max(6, b.r - b.pad) : `0 0 ${b.r - 1}px ${b.r - 1}px`,
                      opacity: on ? 1 : 0,
                      // the old screen rides the moving outline, then cross-fades into the new one: never a blank frame
                      transition: reduced ? "none" : on ? `opacity .4s ease ${MORPH * 0.4}s` : `opacity .35s ease ${MORPH * 0.55}s`,
                    }}
                  >
                    {i === 0 && (
                      <>
                        <img src="/system/eautoskola-web-dark.webp" alt="Web eAutoškoly, který postavilo studio MYVE" width={1440} height={810} className="eco-only-dark h-full w-full object-cover object-top" loading="lazy" decoding="async" />
                        <img src="/system/eautoskola-web-light.webp" alt="Web eAutoškoly, který postavilo studio MYVE" width={1440} height={810} className="eco-only-light h-full w-full object-cover object-top" loading="lazy" decoding="async" />
                      </>
                    )}
                    {i === 1 && <FlowPanel run={on && settled} />}
                    {i === 2 && (
                      <img src="/system/eautoskola-app.webp" alt="Aplikace eAutoškola pro žáky" width={720} height={1558} className="h-full w-full object-cover object-top" loading="lazy" decoding="async" />
                    )}
                    {i === 3 && (
                      <img src="/system/portal-chat.webp" alt="MYVE Portál: chat klienta se studiem" width={640} height={1385} className="h-full w-full object-cover object-top" loading="lazy" decoding="async" />
                    )}
                    {b.kind === "phone" && (
                      <span aria-hidden className="absolute left-1/2 top-[1.4%] h-[2.9%] w-[30%] -translate-x-1/2 rounded-full bg-[#0d0b10]" />
                    )}
                  </div>
                );
              })}
            </motion.div>
          </>
        )}
      </div>

      {/* what you are looking at */}
      <div className="relative mt-4 h-12 text-center" aria-live="polite">
        <AnimatePresence mode="wait" initial={false}>
          <motion.p
            key={state.key}
            initial={reduced ? false : { opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={reduced ? undefined : { opacity: 0, y: -6 }}
            transition={{ duration: 0.3, ease: "easeOut" }}
            className="text-[14px] leading-snug"
          >
            <span className="t-num text-muted-foreground">{String(active + 1).padStart(2, "0")}</span>
            <span className="mx-2 font-semibold text-foreground">{state.label}</span>
            <span className="block text-muted-foreground">{state.caption}</span>
          </motion.p>
        </AnimatePresence>
      </div>
    </div>
  );
};

export default SystemScene;
