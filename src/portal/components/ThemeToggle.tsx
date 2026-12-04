import { Moon, Sun } from "lucide-react";
import { Switch } from "@/components/ui/switch";
import { usePortalTheme } from "../lib/theme";

interface ThemeToggleProps {
  /** `icon` is a bare button for the mobile header; `switch` is a labelled row. */
  variant?: "icon" | "switch";
  className?: string;
}

export default function ThemeToggle({ variant = "icon", className }: ThemeToggleProps) {
  const { theme, toggle } = usePortalTheme();
  const isDark = theme === "dark";
  const label = isDark ? "Přepnout na světlý režim" : "Přepnout na tmavý režim";

  if (variant === "icon") {
    return (
      <button
        type="button"
        onClick={toggle}
        aria-label={label}
        title={label}
        className={[
          "relative h-9 w-9 shrink-0 grid place-items-center rounded-xl",
          "text-muted-foreground hover:text-foreground hover:bg-secondary transition-colors",
          className ?? "",
        ].join(" ")}
      >
        {/* Both icons stay mounted and cross-fade, so the button never reflows. */}
        <Sun
          className={`absolute h-[18px] w-[18px] transition-all duration-300 ${
            isDark ? "opacity-0 -rotate-90 scale-50" : "opacity-100 rotate-0 scale-100"
          }`}
        />
        <Moon
          className={`absolute h-[18px] w-[18px] transition-all duration-300 ${
            isDark ? "opacity-100 rotate-0 scale-100" : "opacity-0 rotate-90 scale-50"
          }`}
        />
      </button>
    );
  }

  // The shared <Switch> (the same one as the notifications row), never a hand-made
  // one: the old thumb had no `left`, sat 18 px in, looked "on" in light mode and
  // flew out of the track in dark mode (CHYBY.md #7). The label never changes, so
  // the switch means one thing: on = dark.
  return (
    <label
      htmlFor="portal-theme-switch"
      className={[
        "w-full flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium cursor-pointer",
        "text-muted-foreground hover:text-foreground hover:bg-secondary transition-colors",
        className ?? "",
      ].join(" ")}
    >
      <Moon className="h-[18px] w-[18px]" />
      <span className="flex-1 text-left">Tmavý režim</span>
      <Switch id="portal-theme-switch" checked={isDark} onCheckedChange={toggle} />
    </label>
  );
}
