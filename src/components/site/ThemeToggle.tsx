import { useEffect, useState } from "react";
import { cn } from "@/lib/utils";

/**
 * One light ↔ dark switch (2026-12-04, Vít: „try to do a dark mode“). Follows the system until
 * the visitor picks; the pick is remembered. The theme is set before the first paint by the
 * script in index.html, so a dark-mode visitor never sees the paper flash. The icon swaps
 * sun ↔ moon with a turn; the page fades its colours for 0.45 s (.theme-fade in site.css).
 */
const KEY = "myve-theme";
type Theme = "light" | "dark";

const current = (): Theme =>
  typeof document !== "undefined" && document.documentElement.dataset.theme === "dark" ? "dark" : "light";

export const applyTheme = (t: Theme) => {
  const d = document.documentElement;
  d.dataset.theme = t;
  d.style.setProperty("--pre-bg", t === "dark" ? "#0e0c12" : "#f5f4f0");
  document.querySelector('meta[name="theme-color"]')?.setAttribute("content", t === "dark" ? "#0e0c12" : "#f5f4f0");
};

const ThemeToggle = ({ className }: { className?: string }) => {
  const [theme, setTheme] = useState<Theme>(current);

  // no pick yet → keep following the system while the page is open
  useEffect(() => {
    let picked: string | null = null;
    try {
      picked = localStorage.getItem(KEY);
    } catch {
      /* storage blocked: follow the system */
    }
    if (picked) return;
    const mq = window.matchMedia("(prefers-color-scheme: dark)");
    const on = () => {
      const t: Theme = mq.matches ? "dark" : "light";
      applyTheme(t);
      setTheme(t);
    };
    mq.addEventListener("change", on);
    return () => mq.removeEventListener("change", on);
  }, []);

  const toggle = () => {
    const next: Theme = theme === "dark" ? "light" : "dark";
    const root = document.documentElement;
    root.classList.add("theme-fade");
    applyTheme(next);
    setTheme(next);
    try {
      localStorage.setItem(KEY, next);
    } catch {
      /* the switch still works for this visit */
    }
    window.setTimeout(() => root.classList.remove("theme-fade"), 450);
  };

  const dark = theme === "dark";
  return (
    <button
      type="button"
      onClick={toggle}
      aria-label={dark ? "Přepnout na světlý vzhled" : "Přepnout na tmavý vzhled"}
      title={dark ? "Světlý vzhled" : "Tmavý vzhled"}
      className={cn("relative inline-flex h-11 w-11 items-center justify-center rounded-full text-foreground", className)}
    >
      {/* sun */}
      <svg
        viewBox="0 0 24 24"
        aria-hidden
        className="absolute w-[19px] h-[19px] transition-[transform,opacity] duration-500 ease-[cubic-bezier(.65,0,.35,1)]"
        style={{ opacity: dark ? 1 : 0, transform: dark ? "rotate(0deg) scale(1)" : "rotate(-90deg) scale(.5)" }}
        fill="none"
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinecap="round"
      >
        <circle cx="12" cy="12" r="4.2" />
        <path d="M12 2.5v2M12 19.5v2M4.6 4.6l1.4 1.4M18 18l1.4 1.4M2.5 12h2M19.5 12h2M4.6 19.4 6 18M18 6l1.4-1.4" />
      </svg>
      {/* moon */}
      <svg
        viewBox="0 0 24 24"
        aria-hidden
        className="absolute w-[18px] h-[18px] transition-[transform,opacity] duration-500 ease-[cubic-bezier(.65,0,.35,1)]"
        style={{ opacity: dark ? 0 : 1, transform: dark ? "rotate(90deg) scale(.5)" : "rotate(0deg) scale(1)" }}
        fill="none"
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinejoin="round"
      >
        <path d="M20.5 14.6A8.5 8.5 0 0 1 9.4 3.5a8.5 8.5 0 1 0 11.1 11.1Z" />
      </svg>
    </button>
  );
};

export default ThemeToggle;
