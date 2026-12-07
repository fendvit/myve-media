import { describe, expect, it } from "vitest";
import { weekPlan } from "@/portal/lib/board";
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
  created_role: "admin",
  created_at: "2026-12-04T10:00:00Z",
  updated_at: "2026-12-04T10:00:00Z",
  ...over,
});

describe("weekPlan (Tento týden)", () => {
  const cards = [
    card({ id: "carousel-wed", stage: "vyroba", kind: "carousel", due_date: "2026-12-10" }),
    card({ id: "video-sat", stage: "zabery", due_date: "2026-12-12" }),
    card({ id: "carousel-next-tue", stage: "napady", kind: "carousel", due_date: "2026-12-15" }),
    card({ id: "video-next-sat", stage: "napady", due_date: "2026-12-19" }),
    card({ id: "far", stage: "napady", due_date: "2026-12-26" }),
    card({ id: "li", stage: "napady", kind: "linkedin", due_date: "2026-12-11" }),
    card({ id: "approve", stage: "schvaleni", due_date: "2026-12-09" }),
    card({ id: "undated", stage: "napady" }),
    card({ id: "last-week", stage: "zverejneno", due_date: "2026-12-05" }),
  ];

  it("takes Monday–Sunday of the week containing today, whatever the weekday", () => {
    for (const day of ["2026-12-07", "2026-12-10", "2026-12-13"]) {
      const p = weekPlan(cards, new Date(`${day}T12:00:00`));
      expect([p.start, p.end]).toEqual(["2026-12-07", "2026-12-13"]);
    }
  });

  it("lists what goes out this week in date order, never last week or undated", () => {
    const p = weekPlan(cards, new Date("2026-12-08T09:00:00"));
    expect(p.out.map((c) => c.id)).toEqual(["approve", "carousel-wed", "li", "video-sat"]);
  });

  it("asks to film posts without footage due this week or next, not LinkedIn, not further out", () => {
    const p = weekPlan(cards, new Date("2026-12-08T09:00:00"));
    expect(p.film.map((c) => c.id)).toEqual(["video-sat", "carousel-next-tue", "video-next-sat"]);
  });

  it("collects what waits for the client's approval", () => {
    expect(weekPlan(cards, new Date("2026-12-08T09:00:00")).waiting.map((c) => c.id)).toEqual(["approve"]);
  });
});
