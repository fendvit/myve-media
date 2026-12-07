import { readdirSync, readFileSync, statSync } from "fs";
import { join, relative, resolve } from "path";
import { describe, expect, it } from "vitest";

// 2026-12-07: the controls check found two native <select> lists (ProjectForm category,
// ClientChanges project pick) that opened as the browser's grey system list instead of our
// designed Select. Every dropdown uses @/components/ui/select; this fails on a new native one.

const src = resolve(__dirname, "..");
const allowed = new Set(["components/ui/select.tsx"]);

function files(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return files(path);
    return /\.(tsx|jsx)$/.test(name) ? [path] : [];
  });
}

describe("no native <select>", () => {
  it("every dropdown is the designed Select", () => {
    const offenders = files(src)
      .map((path) => relative(src, path).replace(/\\/g, "/"))
      .filter((rel) => !allowed.has(rel))
      .filter((rel) => /<select[\s>]/.test(readFileSync(join(src, rel), "utf8")));
    expect(offenders).toEqual([]);
  });
});
