import { useEffect, useRef, useState } from "react";
import { Check } from "lucide-react";
import { useReducedMotion } from "framer-motion";
import { AI_CHECK } from "@/seo/content";
import { cn } from "@/lib/utils";

/**
 * What the visitor sees while the AI check runs (Vít, 2026-12-04: „víc wow“). Their address in a
 * browser bar, a screenshot of THEIR site's first screen (his idea, same day) with a scan line in
 * the ribbon's colours running over it, and the eight areas we really check lighting up quickly.
 * When the real result is in, the rest tick off fast and only then does the result appear
 * (`complete` → `onComplete`), so it never looks done after two points.
 *
 * The screenshot comes from WordPress.com's public mShots service (only the web address is sent).
 * Its first answer is a placeholder; we ask again until the real 1200 px shot arrives and show the
 * sketch until then.
 */
const host = (u: string) => {
  try {
    return new URL(/^https?:\/\//i.test(u) ? u : `https://${u}`).hostname.replace(/^www\./, "");
  } catch {
    return u;
  }
};
const fullUrl = (u: string) => (/^https?:\/\//i.test(u.trim()) ? u.trim() : `https://${u.trim()}`);
const SHOT_W = 1200;
const shotSrc = (u: string, n: number) => `https://s.wordpress.com/mshots/v1/${encodeURIComponent(fullUrl(u))}?w=${SHOT_W}&r=${n}`;

const TICK = 320; // ms per area while the check runs
const FLUSH = 110; // ms per area once the result is in

const ScanPanel = ({ url, complete = false, onComplete }: { url: string; complete?: boolean; onComplete?: () => void }) => {
  const reduced = useReducedMotion();
  const areas = AI_CHECK.areas;
  const [n, setN] = useState(0); // areas finished
  const [shot, setShot] = useState<string | null>(null);
  const tries = useRef(0);
  const done = useRef(false);

  // walk through the areas; the last one waits for the real result
  useEffect(() => {
    if (complete) return;
    const id = window.setInterval(() => setN((v) => Math.min(v + 1, areas.length - 1)), TICK);
    return () => window.clearInterval(id);
  }, [areas.length, complete]);

  // result in → tick the rest quickly, hold the full list a moment, then hand over
  useEffect(() => {
    if (!complete) return;
    if (n < areas.length) {
      const id = window.setTimeout(() => setN((v) => v + 1), reduced ? 0 : FLUSH);
      return () => window.clearTimeout(id);
    }
    if (!done.current) {
      done.current = true;
      const id = window.setTimeout(() => onComplete?.(), reduced ? 0 : 450);
      return () => window.clearTimeout(id);
    }
  }, [complete, n, areas.length, onComplete, reduced]);

  // their site's first screen: retry until the real shot replaces the placeholder
  useEffect(() => {
    let alive = true;
    let timer = 0;
    const load = () => {
      const img = new Image();
      img.onload = () => {
        if (!alive) return;
        if (img.naturalWidth >= SHOT_W - 2) setShot(img.src);
        else if (tries.current++ < 8) timer = window.setTimeout(load, 2200);
      };
      img.onerror = () => {
        if (alive && tries.current++ < 4) timer = window.setTimeout(load, 2500);
      };
      img.src = shotSrc(url, tries.current);
    };
    load();
    return () => {
      alive = false;
      window.clearTimeout(timer);
    };
  }, [url]);

  return (
    <div className="mt-8 overflow-hidden rounded-2xl border border-border bg-card" aria-live="polite" data-testid="ai-check-scan">
      <div className="flex items-center gap-1.5 border-b border-border bg-secondary/60 px-4 h-10">
        <span className="w-2.5 h-2.5 rounded-full bg-[#ff5f57]" />
        <span className="w-2.5 h-2.5 rounded-full bg-[#febc2e]" />
        <span className="w-2.5 h-2.5 rounded-full bg-[#28c840]" />
        <span className="ml-3 truncate rounded-md bg-background px-3 py-0.5 text-xs text-muted-foreground">{host(url)}</span>
      </div>

      <div className="grid sm:grid-cols-[minmax(0,1.05fr)_minmax(0,0.95fr)]">
        {/* their page: a sketch first, their real first screen as soon as it exists; the scan runs over it */}
        <div className="relative aspect-[4/3] sm:aspect-auto overflow-hidden border-b sm:border-b-0 sm:border-r border-border">
          <div aria-hidden className="absolute inset-0 p-5 space-y-3">
            <div className="h-3 w-1/3 rounded bg-[rgb(var(--ink-rgb)/0.1)]" />
            <div className="h-6 w-4/5 rounded bg-[rgb(var(--ink-rgb)/0.14)]" />
            <div className="h-2.5 w-11/12 rounded bg-[rgb(var(--ink-rgb)/0.08)]" />
            <div className="h-2.5 w-3/4 rounded bg-[rgb(var(--ink-rgb)/0.08)]" />
            <div className="flex gap-2 pt-1">
              <div className="h-7 w-24 rounded-md bg-[rgb(var(--ink-rgb)/0.14)]" />
              <div className="h-7 w-20 rounded-md bg-[rgb(var(--ink-rgb)/0.08)]" />
            </div>
            <div className="grid grid-cols-3 gap-2 pt-2">
              <div className="h-14 rounded bg-[rgb(var(--ink-rgb)/0.06)]" />
              <div className="h-14 rounded bg-[rgb(var(--ink-rgb)/0.06)]" />
              <div className="h-14 rounded bg-[rgb(var(--ink-rgb)/0.06)]" />
            </div>
          </div>
          <img
            src={shot ?? undefined}
            alt={shot ? `Úvodní obrazovka webu ${host(url)}` : ""}
            className="absolute inset-0 h-full w-full object-cover object-top transition-opacity duration-700"
            style={{ opacity: shot ? 1 : 0 }}
          />
          {!reduced && (
            <div aria-hidden className="scan-sweep absolute inset-x-0 top-0 h-20">
              <div className="h-full w-full bg-[linear-gradient(180deg,transparent,rgb(207_87_157/0.22))]" />
              <div className="h-[2px] w-full" style={{ background: "var(--ribbon)" }} />
            </div>
          )}
        </div>

        {/* the eight areas, as the engine checks them */}
        <ol className="p-5 space-y-2.5">
          {areas.map((a, i) => {
            const ok = i < n;
            const now = i === n;
            return (
              <li
                key={a.title}
                className={cn(
                  "flex items-center gap-3 text-sm transition-colors duration-200",
                  ok ? "text-foreground" : now ? "text-foreground font-semibold" : "text-muted-foreground/70",
                )}
              >
                <span
                  className={cn(
                    "relative grid place-items-center w-5 h-5 shrink-0 rounded-full border transition-all duration-200",
                    ok ? "border-transparent bg-foreground text-background scale-100" : now ? "border-[rgb(var(--ink-rgb)/0.25)]" : "border-[rgb(var(--ink-rgb)/0.15)]",
                  )}
                >
                  {ok && <Check className="w-3 h-3" aria-hidden />}
                  {now && !reduced && <span className="absolute inset-[-1px] rounded-full border-2 border-transparent border-t-[var(--rb-magenta)] animate-spin" />}
                </span>
                <span className="truncate">{a.title}</span>
                {now && <span className="ml-auto text-xs font-normal text-muted-foreground">čteme…</span>}
              </li>
            );
          })}
        </ol>
      </div>
    </div>
  );
};

export default ScanPanel;
