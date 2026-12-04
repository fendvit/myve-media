import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { canEditCard, columnCards, formatDue, hostSubdomain, nextPosition } from "@/portal/lib/board";
import type { PortalBoardCard } from "@/portal/lib/types";

const card = (over: Partial<PortalBoardCard>): PortalBoardCard => ({
  id: "c",
  client_id: "k",
  stage: "napady",
  position: 1,
  title: "t",
  kind: "video",
  note: null,
  due_date: null,
  link: null,
  stats: {},
  approved_at: null,
  created_by: "u1",
  created_role: "client",
  created_at: "2026-12-04T10:00:00Z",
  updated_at: "2026-12-04T10:00:00Z",
  ...over,
});

describe("portal board", () => {
  it("lets a client edit only their own cards in the first two columns (mirrors RLS)", () => {
    expect(canEditCard(card({}), "client", "u1")).toBe(true);
    expect(canEditCard(card({ stage: "zabery" }), "client", "u1")).toBe(true);
    expect(canEditCard(card({ stage: "vyroba" }), "client", "u1")).toBe(false);
    expect(canEditCard(card({ created_by: "u2" }), "client", "u1")).toBe(false);
    expect(canEditCard(card({ created_role: "admin", created_by: "u1" }), "client", "u1")).toBe(false);
    expect(canEditCard(card({ stage: "zverejneno", created_role: "admin" }), "admin", "x")).toBe(true);
  });

  it("orders a column by position and appends new cards at the bottom", () => {
    const cards = [card({ id: "b", position: 2 }), card({ id: "a", position: 0.5 }), card({ id: "z", stage: "vyroba", position: 9 })];
    expect(columnCards(cards, "napady").map((c) => c.id)).toEqual(["a", "b"]);
    expect(nextPosition(cards, "napady")).toBe(3);
    expect(nextPosition(cards, "schvaleni")).toBe(1);
  });

  it("shows the weekday with the date (video Saturday, carousel Tuesday)", () => {
    expect(formatDue("2026-12-12")).toBe("so 12. 12.");
    expect(formatDue("2026-12-15")).toBe("út 15. 12.");
    expect(formatDue(null)).toBeNull();
  });

  it("reads the client subdomain from the host and ignores the portal and the main site", () => {
    expect(hostSubdomain("tupy.myve.media")).toBe("tupy");
    expect(hostSubdomain("portal.myve.media")).toBeNull();
    expect(hostSubdomain("www.myve.media")).toBeNull();
    expect(hostSubdomain("myve.media")).toBeNull();
    expect(hostSubdomain("localhost")).toBeNull();
  });

  it("routes every client subdomain to the portal exactly like portal.myve.media", () => {
    const routes = JSON.parse(readFileSync("vercel.json", "utf-8")).routes as {
      src?: string;
      has?: { type: string; value: string }[];
      dest?: string;
    }[];
    const forHost = (host: string) =>
      routes
        .filter((r) => r.has?.some((h) => h.type === "host" && h.value === host))
        .map((r) => `${r.src} -> ${r.dest}`);
    const portal = forHost("portal.myve.media");
    expect(portal.length).toBeGreaterThan(0);
    expect(forHost("tupy.myve.media")).toEqual(portal);
  });
});
