import type { BoardKind, BoardStage, BoardStats, PortalBoardCard, SenderRole } from "./types";

/** Module key in portal_clients.modules that switches the board on. */
export const PLANNER_MODULE = "planner";

export const BOARD_STAGES: { key: BoardStage; label: string; hint: string }[] = [
  { key: "napady", label: "Návrhy na reely", hint: "Nápady, ze kterých může být příspěvek" },
  { key: "zabery", label: "Čeká na záběry", hint: "Vybráno, potřebujeme natočit" },
  { key: "vyroba", label: "Ve výrobě", hint: "Stříháme a připravujeme" },
  { key: "schvaleni", label: "Ke schválení", hint: "Čeká na vaše schválení" },
  { key: "naplanovano", label: "Naplánováno", hint: "Schváleno, vyjde v daný den" },
  { key: "zverejneno", label: "Zveřejněno", hint: "Venku, s čísly po týdnu" },
];

export const BOARD_KINDS: { key: BoardKind; label: string }[] = [
  { key: "video", label: "Video" },
  { key: "carousel", label: "Carousel" },
  { key: "story", label: "Stories" },
  { key: "linkedin", label: "LinkedIn" },
  { key: "jine", label: "Jiné" },
];

export const BOARD_STATS: { key: keyof BoardStats; label: string }[] = [
  { key: "views", label: "Zhlédnutí" },
  { key: "likes", label: "Líbí se" },
  { key: "saves", label: "Uložení" },
  { key: "shares", label: "Sdílení" },
  { key: "follows", label: "Nová sledování" },
];

/** Columns where the client may add and shape their own cards (mirrors the RLS policies). */
export const CLIENT_STAGES: BoardStage[] = ["napady", "zabery"];

export const stageLabel = (stage: BoardStage) =>
  BOARD_STAGES.find((item) => item.key === stage)?.label ?? stage;

export const kindLabel = (kind: BoardKind) =>
  BOARD_KINDS.find((item) => item.key === kind)?.label ?? kind;

/** Can this viewer change this card? Same rule as the database, so the UI never offers a write it would refuse. */
export function canEditCard(card: PortalBoardCard, as: SenderRole, userId: string | null): boolean {
  if (as === "admin") return true;
  return card.created_role === "client" && card.created_by === userId && CLIENT_STAGES.includes(card.stage);
}

/** Cards of one column in their order. */
export function columnCards(cards: PortalBoardCard[], stage: BoardStage): PortalBoardCard[] {
  return cards
    .filter((card) => card.stage === stage)
    .sort((a, b) => a.position - b.position || a.created_at.localeCompare(b.created_at));
}

/** A position after every card in the column — new and moved cards go to the bottom. */
export function nextPosition(cards: PortalBoardCard[], stage: BoardStage): number {
  const column = columnCards(cards, stage);
  return column.length ? column[column.length - 1].position + 1 : 1;
}

const DAYS = ["ne", "po", "út", "st", "čt", "pá", "so"];

/** "so 12. 12." — the weekday matters here: video on Saturday, carousel on Tuesday. */
export function formatDue(date: string | null): string | null {
  if (!date) return null;
  const [y, m, d] = date.split("-").map(Number);
  if (!y || !m || !d) return null;
  const day = new Date(y, m - 1, d);
  return `${DAYS[day.getDay()]} ${d}. ${m}.`;
}

/** Client-side mirror of the subdomain rule: tupy.myve.media → "tupy"; portal / www / apex → null. */
export function hostSubdomain(hostname: string): string | null {
  const match = /^([a-z0-9-]+)\.myve\.media$/.exec(hostname.toLowerCase());
  if (!match) return null;
  return ["portal", "www"].includes(match[1]) ? null : match[1];
}

const iso = (d: Date) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;

export type WeekPlan = {
  /** Monday and Sunday of the current week, "YYYY-MM-DD". */
  start: string;
  end: string;
  /** Posts that go out this week (by due date), in date order. */
  out: PortalBoardCard[];
  /** Posts still waiting for footage that go out this week or next: film these now. */
  film: PortalBoardCard[];
  /** Posts waiting for the client's approval. */
  waiting: PortalBoardCard[];
};

const byDue = (a: PortalBoardCard, b: PortalBoardCard) =>
  (a.due_date ?? "9999").localeCompare(b.due_date ?? "9999") || a.position - b.position;

/**
 * The "Tento týden" block above the board, computed from the cards alone.
 * Footage is filmed about a week ahead (filmed from Sunday, posted the next
 * Saturday), so "film" reaches one week past this Sunday.
 */
export function weekPlan(cards: PortalBoardCard[], today: Date): WeekPlan {
  const monday = new Date(today.getFullYear(), today.getMonth(), today.getDate());
  monday.setDate(monday.getDate() - ((monday.getDay() + 6) % 7));
  const sunday = new Date(monday);
  sunday.setDate(monday.getDate() + 6);
  const nextSunday = new Date(monday);
  nextSunday.setDate(monday.getDate() + 13);
  const start = iso(monday);
  const end = iso(sunday);
  const filmEnd = iso(nextSunday);
  const inRange = (d: string | null, from: string, to: string) => !!d && d >= from && d <= to;

  return {
    start,
    end,
    out: cards.filter((c) => inRange(c.due_date, start, end)).sort(byDue),
    film: cards
      .filter((c) => CLIENT_STAGES.includes(c.stage) && c.kind !== "linkedin" && inRange(c.due_date, start, filmEnd))
      .sort(byDue),
    waiting: cards.filter((c) => c.stage === "schvaleni").sort(byDue),
  };
}
