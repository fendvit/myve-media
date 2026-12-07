import { describe, expect, it } from "vitest";
import {
  cardFields,
  endPosition,
  KINDS,
  parseDueDate,
  parseStage,
  parseStats,
  STAGES,
  STAT_KEYS,
} from "../../supabase/functions/portal-mcp/board";
import { BOARD_KINDS, BOARD_STAGES, BOARD_STATS } from "@/portal/lib/board";

// The MCP server and the portal UI keep their own copy of the board vocabulary
// (Deno can't import from src/). These tests fail the moment the two drift.
describe("portal-mcp board vocabulary matches the portal", () => {
  it("stages", () => {
    expect(STAGES).toEqual(BOARD_STAGES.map(({ key, label }) => ({ key, label })));
  });
  it("kinds", () => {
    expect(KINDS).toEqual(BOARD_KINDS);
  });
  it("stats", () => {
    expect([...STAT_KEYS]).toEqual(BOARD_STATS.map((s) => s.key));
  });
});

describe("portal-mcp board input", () => {
  it("takes a column by key or by the Czech title, with or without accents", () => {
    expect(parseStage("vyroba")).toBe("vyroba");
    expect(parseStage("Ve výrobě")).toBe("vyroba");
    expect(parseStage("navrhy na reely")).toBe("napady");
    expect(() => parseStage("Hotovo")).toThrow(/Unknown stage/);
  });

  it("takes ISO and Czech dates, refuses impossible days and missing years", () => {
    expect(parseDueDate("2026-12-19")).toBe("2026-12-19");
    expect(parseDueDate("19. 12. 2026")).toBe("2026-12-19");
    expect(parseDueDate("2. 1. 2027")).toBe("2027-01-02");
    expect(parseDueDate("")).toBeNull();
    expect(() => parseDueDate("31. 2. 2027")).toThrow(/not a real day/);
    expect(() => parseDueDate("19. 12.")).toThrow(/with the year/);
  });

  it("accepts only the five stats as whole numbers", () => {
    expect(parseStats({ views: 1200, likes: "1 050" })).toEqual({ views: 1200, likes: 1050 });
    expect(() => parseStats({ reach: 5 })).toThrow(/Unknown stat/);
    expect(() => parseStats({ views: -1 })).toThrow(/whole number/);
  });

  it("builds a patch only from the keys passed", () => {
    expect(cardFields({ title: "  Díl 4: Plán na rok 2027 " })).toEqual({ title: "Díl 4: Plán na rok 2027" });
    expect(cardFields({ note: "", link: "" })).toEqual({ note: null, link: null });
    expect(() => cardFields({ link: "http://x.cz" })).toThrow(/https/);
    expect(() => cardFields({ title: "" })).toThrow(/1–200/);
  });

  it("puts a moved card at the end of its new column", () => {
    expect(endPosition([])).toBe(1);
    expect(endPosition([1, 4.5, 2])).toBe(5.5);
  });
});
