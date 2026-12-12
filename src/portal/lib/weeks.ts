/**
 * Files grouped by the week they arrived in (Monday to Sunday, local time).
 *
 * Why: a client who uploads every week saw one ever-growing list and could not
 * tell what was new and where this week's footage goes (Ondřej Tupý, WhatsApp
 * 12. 12. 2026: „promazat to co už je staré, aby mě to nepletlo kam uložit“).
 * Nothing is deleted: this week stays open, older weeks fold away.
 */

export type WeekGroup<T> = {
  /** Monday of the week, YYYY-MM-DD (local). */
  key: string;
  /** "Tento týden", "Minulý týden" or "7.–13. 12." */
  label: string;
  /** The dates of the week, e.g. "7.–13. 12.", for under a "Tento týden" title. */
  range: string;
  current: boolean;
  items: T[];
};

/** "1 soubor", "3 soubory", "5 souborů". */
export function fileCount(n: number): string {
  if (n === 1) return "1 soubor";
  if (n >= 2 && n <= 4) return `${n} soubory`;
  return `${n} souborů`;
}

/**
 * One upload = files that one side sent in one go (Vít, 12. 12. 2026: „najednou nahraje 5 souborů,
 * tak se to tam udělá jako složka“). The database has no batch id, so a batch is read from time:
 * same sender, each file within 30 minutes of the next (big videos go up one after another and can
 * take a while each). Input newest first; output batches newest first, files inside newest first.
 */
export const BATCH_GAP_MS = 30 * 60 * 1000;
export function groupUploads<T extends { created_at: string; sender_role: string }>(files: T[]): T[][] {
  const batches: T[][] = [];
  for (const file of files) {
    const last = batches[batches.length - 1];
    const prev = last?.[last.length - 1];
    if (
      prev &&
      prev.sender_role === file.sender_role &&
      new Date(prev.created_at).getTime() - new Date(file.created_at).getTime() <= BATCH_GAP_MS
    ) {
      last.push(file);
    } else {
      batches.push([file]);
    }
  }
  return batches;
}

/** "po 14. 12. v 8:10" — when an upload started. */
export function uploadLabel(iso: string): string {
  const date = new Date(iso);
  const day = date.toLocaleDateString("cs-CZ", { weekday: "short" });
  return `${day} ${date.getDate()}. ${date.getMonth() + 1}. v ${date.getHours()}:${String(date.getMinutes()).padStart(2, "0")}`;
}

/** Monday 00:00 (local) of the week that holds `date`. */
export function weekStart(date: Date): Date {
  const start = new Date(date.getFullYear(), date.getMonth(), date.getDate());
  const offset = (start.getDay() + 6) % 7; // Monday = 0 … Sunday = 6
  start.setDate(start.getDate() - offset);
  return start;
}

const ymd = (date: Date) =>
  `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;

/** "7.–13. 12." or across a month "28. 12. – 3. 1." */
export function weekRange(monday: Date): string {
  const sunday = new Date(monday);
  sunday.setDate(monday.getDate() + 6);
  const sameMonth = monday.getMonth() === sunday.getMonth();
  return sameMonth
    ? `${monday.getDate()}.–${sunday.getDate()}. ${sunday.getMonth() + 1}.`
    : `${monday.getDate()}. ${monday.getMonth() + 1}. – ${sunday.getDate()}. ${sunday.getMonth() + 1}.`;
}

/**
 * Groups items by week, newest week first, items inside newest first.
 * The current week is always the first group, even when it is empty, so the
 * screen can say „tento týden zatím nic“ instead of showing last week on top.
 */
export function groupByWeek<T>(items: T[], dateOf: (item: T) => string, today: Date = new Date()): WeekGroup<T>[] {
  const thisMonday = weekStart(today);
  const lastMonday = new Date(thisMonday);
  lastMonday.setDate(thisMonday.getDate() - 7);

  const byKey = new Map<string, { monday: Date; items: T[] }>();
  byKey.set(ymd(thisMonday), { monday: thisMonday, items: [] });
  for (const item of items) {
    const date = new Date(dateOf(item));
    if (Number.isNaN(date.getTime())) continue;
    // Anything dated after this week (a clock off by a day) still counts as now.
    const own = weekStart(date);
    const monday = own > thisMonday ? thisMonday : own;
    const key = ymd(monday);
    const group = byKey.get(key) ?? { monday, items: [] };
    group.items.push(item);
    byKey.set(key, group);
  }

  return [...byKey.entries()]
    .sort(([a], [b]) => (a < b ? 1 : -1))
    .map(([key, { monday, items: list }]) => {
      const current = key === ymd(thisMonday);
      const range = weekRange(monday);
      return {
        key,
        range,
        current,
        label: current ? "Tento týden" : key === ymd(lastMonday) ? "Minulý týden" : range,
        items: [...list].sort((a, b) => new Date(dateOf(b)).getTime() - new Date(dateOf(a)).getTime()),
      };
    });
}
