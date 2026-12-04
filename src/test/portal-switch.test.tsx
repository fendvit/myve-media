import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

const theme = { theme: "light" as "light" | "dark", toggle: vi.fn() };
vi.mock("@/portal/lib/theme", () => ({ usePortalTheme: () => theme }));

import ThemeToggle from "@/portal/components/ThemeToggle";

function files(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    return statSync(path).isDirectory() ? files(path) : /\.tsx?$/.test(name) ? [path] : [];
  });
}

describe("switches (CHYBY.md #7)", () => {
  it("are only ever the shared <Switch>, never a hand-made role=switch", () => {
    // The hand-made theme switch had a thumb without `left`: it sat 18 px in,
    // looked "on" in light mode and flew out of the track in dark mode.
    const handMade = files("src")
      .filter((path) => !path.replace(/\\/g, "/").endsWith("components/ui/switch.tsx"))
      .filter((path) => /role=["']switch["']/.test(readFileSync(path, "utf-8")));
    expect(handMade).toEqual([]);
  });

  it("theme switch: one fixed label, off in light mode, on in dark mode", () => {
    theme.theme = "light";
    const { rerender } = render(<ThemeToggle variant="switch" />);
    const control = screen.getByRole("switch", { name: "Tmavý režim" });
    expect(control.getAttribute("aria-checked")).toBe("false");

    fireEvent.click(control);
    expect(theme.toggle).toHaveBeenCalledTimes(1);

    theme.theme = "dark";
    rerender(<ThemeToggle variant="switch" />);
    expect(screen.getByRole("switch", { name: "Tmavý režim" }).getAttribute("aria-checked")).toBe("true");
  });

  it("the shared thumb is white in both themes, so it never disappears on the dark track", () => {
    const source = readFileSync("src/components/ui/switch.tsx", "utf-8");
    expect(source).toMatch(/Thumb[\s\S]*bg-white/);
    expect(source).not.toMatch(/Thumb[\s\S]*bg-background/);
  });
});
