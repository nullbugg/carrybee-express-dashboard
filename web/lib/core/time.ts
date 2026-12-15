/**
 * Timestamps in the datasets are naive local times ("YYYY-MM-DD HH:MM:SS", as in the Excel files).
 * They are handled as UTC milliseconds everywhere, so no time zone ever shifts a value or a date:
 * a "day" is the calendar date written in the source, exactly as PostgreSQL's ::date gave it.
 */
export const MONTHS_SHORT = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
export const HOUR_MS = 3_600_000;
export const DAY_MS = 86_400_000;

/** "2026-04-16 03:06:15" -> epoch ms (UTC). */
export function parseTs(s: string): number {
  const m = /^(\d{4})-(\d{2})-(\d{2})[ T](\d{2}):(\d{2}):(\d{2})$/.exec(s);
  if (!m) throw new Error(`Bad timestamp: ${s}`);
  return Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4], +m[5], +m[6]);
}

/** "2026-04-16" -> epoch ms of that midnight (UTC). */
export function parseDate(s: string): number {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s);
  if (!m) throw new Error(`Bad date: ${s}`);
  return Date.UTC(+m[1], +m[2] - 1, +m[3]);
}

/** Midnight of the day containing ms. */
export function dayStart(ms: number): number {
  return Math.floor(ms / DAY_MS) * DAY_MS;
}

/** epoch ms -> "YYYY-MM-DD". */
export function dateKey(ms: number): string {
  return new Date(ms).toISOString().slice(0, 10);
}

/** epoch ms -> "YYYY-MM-DD HH:MM:SS" (the source format). */
export function tsText(ms: number): string {
  return new Date(ms).toISOString().slice(0, 19).replace("T", " ");
}

/** Monday of the week containing the day (pandas Period "W-SUN" start). */
export function weekStart(dayMs: number): number {
  const dow = new Date(dayMs).getUTCDay(); // 0 = Sunday
  return dayMs - ((dow + 6) % 7) * DAY_MS;
}
