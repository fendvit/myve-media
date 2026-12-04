import { useEffect, useState } from "react";

/**
 * The hero's „one connected system“ (Vít's brief, 2026-12-04 night): one inquiry goes from the
 * customer, through the part of the system the visitor picked, to a phone. Everything here is an
 * illustration of the kind of work MYVE builds: generic first names, no client named in the
 * app views, no numbers beyond the site's allowed ones (92/100) and clock times.
 */
export type Part = "web" | "flow" | "app" | "care";

export const ECO_STATES: { key: Part; label: string; caption: string }[] = [
  { key: "web", label: "Web", caption: "Web eAutoškoly, který jsme postavili: zájemce na něm rovnou vyplní poptávku" },
  { key: "flow", label: "Automatizace", caption: "Poptávka se sama zapíše a zákazník hned dostane odpověď" },
  { key: "app", label: "Aplikace", caption: "Všechny zakázky na jednom místě, v počítači i v telefonu" },
  { key: "care", label: "Péče", caption: "Po spuštění hlídáme provoz, aktualizace i zabezpečení" },
];

export type Sample = { name: string; initials: string; need: string; webNeed: string; time: string };

/**
 * One inquiry per pass; the next tab brings the next one, so the system visibly keeps working.
 * `webNeed` is what the visitor writes on the eAutoškola site (Vít, 2026-12-04: the web in the
 * hero is eAutoškola, „I'm one of the proudest man for the autoškola“).
 */
export const SAMPLES: Sample[] = [
  { name: "Petra K.", initials: "PK", need: "Rezervační systém pro salon", webNeed: "Systém pro naši autoškolu", time: "14:32" },
  { name: "Tomáš V.", initials: "TV", need: "Nový web s online objednávkou", webNeed: "Aplikaci pro naše žáky", time: "15:08" },
  { name: "Jana M.", initials: "JM", need: "Aplikace pro členy klubu", webNeed: "Online přihlášky do kurzu", time: "16:21" },
];

/**
 * One pass through the system, in ms from the moment a part is shown.
 * Steps: 0 the trigger appears · 1 it travels into the window · 2 the window works ·
 * 3 done · 4 the result travels out · 5 the phone has it.
 */
export const T = { pulseIn: 700, work: 1600, done: 4300, pulseOut: 4500, delivered: 5400, dwell: 7800 } as const;

/**
 * Elapsed ms inside the „working“ step for the view that is on screen: -1 before it, Infinity after.
 * A view that is not shown reports Infinity, so it fades out holding its finished state.
 */
export function useWorkClock(step: number, on: boolean) {
  const [t, setT] = useState(-1);
  useEffect(() => {
    if (!on) return;
    if (step < 2) return setT(-1);
    if (step > 2) return setT(Infinity);
    let raf = 0;
    const start = performance.now();
    const loop = (now: number) => {
      setT(now - start);
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, [step, on]);
  return on ? t : Infinity;
}

/** The part of `text` typed by time `t`, given when typing starts and how long it takes. */
export const typed = (text: string, t: number, start: number, dur: number) => {
  if (t < start) return "";
  if (t >= start + dur) return text;
  return text.slice(0, Math.round(((t - start) / dur) * text.length));
};

export const isTyping = (t: number, start: number, dur: number) => t >= start && t < start + dur;

/** 0 → 1 between `a` and `b`. */
export const prog = (t: number, a: number, b: number) => (t <= a ? 0 : t >= b ? 1 : (t - a) / (b - a));

const ease = (x: number) => (x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2);

/** Position along waypoints [ms, x, y] (eased between them). */
export const along = (pts: [number, number, number][], t: number) => {
  if (t <= pts[0][0]) return { x: pts[0][1], y: pts[0][2] };
  for (let i = 1; i < pts.length; i++) {
    const [t1, x1, y1] = pts[i];
    const [t0, x0, y0] = pts[i - 1];
    if (t <= t1) {
      const k = ease((t - t0) / Math.max(1, t1 - t0));
      return { x: x0 + (x1 - x0) * k, y: y0 + (y1 - y0) * k };
    }
  }
  const last = pts[pts.length - 1];
  return { x: last[1], y: last[2] };
};
