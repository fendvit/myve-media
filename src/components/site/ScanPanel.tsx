import { useEffect, useState } from "react";
import { Check } from "lucide-react";
import { useReducedMotion } from "framer-motion";
import { AI_CHECK } from "@/seo/content";
import { cn } from "@/lib/utils";

/**
 * What the visitor sees while the AI check runs (Vít, 2026-12-04: the loading should be „víc
 * wow“). Their address in a browser bar, a scan line in the ribbon's colours running over a sketch
 * of their page, and the eight areas we really check lighting up one by one. The pace is a
 * steady walk (~1.4 s per area); the last area stays „čteme“ until the real result arrives,
 * so it never claims to be done before it is.
 */
const host = (u: string) => {
  try {
    return new URL(/^https?:\/\//i.test(u) ? u : `https://${u}`).hostname.replace(/^www\./, "");
  } catch {
    return u;
  }
};

const ScanPanel = ({ url }: { url: string }) => {
  const reduced = useReducedMotion();
  const areas = AI_CHECK.areas;
  const [n, setN] = useState(0); // areas finished

  useEffect(() => {
    const id = window.setInterval(() => setN((v) => Math.min(v + 1, areas.length - 1)), 1400);
    return () => window.clearInterval(id);
  }, [areas.length]);

  return (
    <div className="mt-8 overflow-hidden rounded-2xl border border-border bg-card" aria-live="polite" data-testid="ai-check-scan">
      <div className="flex items-center gap-1.5 border-b border-border bg-secondary/60 px-4 h-10">
        <span className="w-2.5 h-2.5 rounded-full bg-[#ff5f57]" />
        <span className="w-2.5 h-2.5 rounded-full bg-[#febc2e]" />
        <span className="w-2.5 h-2.5 rounded-full bg-[#28c840]" />
        <span className="ml-3 truncate rounded-md bg-background px-3 py-0.5 text-xs text-muted-foreground">{host(url)}</span>
      </div>

      <div className="grid sm:grid-cols-[minmax(0,0.9fr)_minmax(0,1.1fr)]">
        {/* the page being read: a sketch of a site with the scan line moving over it */}
        <div aria-hidden className="relative h-44 sm:h-auto overflow-hidden border-b sm:border-b-0 sm:border-r border-border p-5">
          <div className="space-y-3">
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
          {!reduced && (
            <div className="scan-sweep absolute inset-x-0 top-0 h-16">
              <div className="h-full w-full bg-[linear-gradient(180deg,transparent,rgb(207_87_157/0.16))]" />
              <div className="h-[2px] w-full" style={{ background: "var(--ribbon)" }} />
            </div>
          )}
        </div>

        {/* the eight areas, as the engine checks them */}
        <ol className="p-5 space-y-2.5">
          {areas.map((a, i) => {
            const done = i < n;
            const now = i === n;
            return (
              <li
                key={a.title}
                className={cn(
                  "flex items-center gap-3 text-sm transition-colors duration-300",
                  done ? "text-foreground" : now ? "text-foreground font-semibold" : "text-muted-foreground/70",
                )}
              >
                <span
                  className={cn(
                    "relative grid place-items-center w-5 h-5 shrink-0 rounded-full border transition-colors duration-300",
                    done ? "border-transparent bg-foreground text-background" : now ? "border-[rgb(var(--ink-rgb)/0.25)]" : "border-[rgb(var(--ink-rgb)/0.15)]",
                  )}
                >
                  {done && <Check className="w-3 h-3" aria-hidden />}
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
