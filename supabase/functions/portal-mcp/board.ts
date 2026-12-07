// Pure helpers for the content-board (Plánovač obsahu) tools of the MCP server.
//
// No imports on purpose: vitest checks this file against src/portal/lib/board.ts
// (src/test/portal-mcp-board.test.ts), so the stage, kind and stat keys the
// server accepts can never drift from what the portal shows. The database
// check constraints in 20261204154118_portal_board are the third copy.

export class BoardInputError extends Error {}

export const STAGES: { key: string; label: string }[] = [
  { key: "napady", label: "Návrhy na reely" },
  { key: "zabery", label: "Čeká na záběry" },
  { key: "vyroba", label: "Ve výrobě" },
  { key: "schvaleni", label: "Ke schválení" },
  { key: "naplanovano", label: "Naplánováno" },
  { key: "zverejneno", label: "Zveřejněno" },
];

export const KINDS: { key: string; label: string }[] = [
  { key: "video", label: "Video" },
  { key: "carousel", label: "Carousel" },
  { key: "story", label: "Stories" },
  { key: "linkedin", label: "LinkedIn" },
  { key: "jine", label: "Jiné" },
];

export const STAT_KEYS = ["views", "likes", "saves", "shares", "follows"] as const;

const fold = (value: string) =>
  value
    .normalize("NFD")
    .replace(/\p{Mn}/gu, "")
    .toLowerCase()
    .trim();

/** Accepts the key ("vyroba") or the column title the admin sees ("Ve výrobě"). */
export function parseStage(value: unknown): string {
  if (typeof value !== "string" || !value.trim()) throw new BoardInputError("`stage` is empty.");
  const wanted = fold(value);
  const hit = STAGES.find((s) => s.key === wanted || fold(s.label) === wanted);
  if (!hit) {
    throw new BoardInputError(
      `Unknown stage "${value}". Use one of: ${STAGES.map((s) => `${s.key} (${s.label})`).join(", ")}.`,
    );
  }
  return hit.key;
}

export function parseKind(value: unknown): string {
  if (typeof value !== "string" || !value.trim()) throw new BoardInputError("`kind` is empty.");
  const wanted = fold(value);
  const hit = KINDS.find((k) => k.key === wanted || fold(k.label) === wanted);
  if (!hit) {
    throw new BoardInputError(`Unknown kind "${value}". Use one of: ${KINDS.map((k) => k.key).join(", ")}.`);
  }
  return hit.key;
}

/** ISO "2026-12-19" or Czech "19. 12. 2026"; empty string clears the date.
 *  A day that does not exist (31. 2.) is an error, never a silent roll-over. */
export function parseDueDate(value: unknown): string | null {
  if (typeof value !== "string") throw new BoardInputError("`due_date` must be a string.");
  const text = value.trim();
  if (!text) return null;

  let y: number, m: number, d: number;
  const iso = text.match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/);
  const cz = text.match(/^(\d{1,2})\.\s*(\d{1,2})\.\s*(\d{4})$/);
  if (iso) [y, m, d] = [Number(iso[1]), Number(iso[2]), Number(iso[3])];
  else if (cz) [d, m, y] = [Number(cz[1]), Number(cz[2]), Number(cz[3])];
  else throw new BoardInputError(`\`due_date\` "${text}" must be YYYY-MM-DD or D. M. YYYY (with the year).`);

  const date = new Date(Date.UTC(y, m - 1, d));
  if (date.getUTCFullYear() !== y || date.getUTCMonth() !== m - 1 || date.getUTCDate() !== d) {
    throw new BoardInputError(`\`due_date\` "${text}" is not a real day.`);
  }
  return `${y}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
}

export function parseStats(value: unknown): Record<string, number> {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    throw new BoardInputError(`\`stats\` must be an object with: ${STAT_KEYS.join(", ")}.`);
  }
  const out: Record<string, number> = {};
  for (const [key, raw] of Object.entries(value as Record<string, unknown>)) {
    if (!(STAT_KEYS as readonly string[]).includes(key)) {
      throw new BoardInputError(`Unknown stat "${key}". Use: ${STAT_KEYS.join(", ")}.`);
    }
    const n = typeof raw === "string" ? Number(raw.replace(/\s/g, "")) : raw;
    if (typeof n !== "number" || !Number.isInteger(n) || n < 0) {
      throw new BoardInputError(`Stat "${key}" must be a whole number ≥ 0.`);
    }
    out[key] = n;
  }
  return out;
}

/** The fields create_card and update_card share; only keys present in `args`
 *  end up in the patch, so an update touches nothing else. Limits mirror the
 *  table's check constraints so the model gets a readable error first. */
export function cardFields(args: Record<string, unknown>): Record<string, unknown> {
  const patch: Record<string, unknown> = {};

  if (args.title !== undefined) {
    const title = typeof args.title === "string" ? args.title.trim() : "";
    if (!title || title.length > 200) throw new BoardInputError("`title` must be 1–200 characters.");
    patch.title = title;
  }
  if (args.kind !== undefined) patch.kind = parseKind(args.kind);
  if (args.stage !== undefined) patch.stage = parseStage(args.stage);
  if (args.note !== undefined) {
    if (typeof args.note !== "string") throw new BoardInputError("`note` must be a string.");
    const note = args.note.trim();
    if (note.length > 2000) throw new BoardInputError("`note` is longer than 2000 characters.");
    patch.note = note || null;
  }
  if (args.due_date !== undefined) patch.due_date = parseDueDate(args.due_date);
  if (args.link !== undefined) {
    if (typeof args.link !== "string") throw new BoardInputError("`link` must be a string.");
    const link = args.link.trim();
    if (link && (!/^https:\/\//.test(link) || link.length > 500)) {
      throw new BoardInputError("`link` must start with https:// and be at most 500 characters.");
    }
    patch.link = link || null;
  }
  if (args.stats !== undefined) patch.stats = parseStats(args.stats);
  return patch;
}

/** Position for a card dropped at the end of a column (same rule as the admin UI). */
export function endPosition(positions: number[]): number {
  return positions.length ? Math.max(...positions) + 1 : 1;
}
