/**
 * The global filter shared by the pages (services/analytics_service.OrderFilter and
 * components/filters.py). It lives in the URL, so it survives reloads and carries across pages:
 *   ?from=YYYY-MM-DD&to=YYYY-MM-DD   closure date (order_delivery_date), inclusive
 *   &city=Dhaka&city=Sylhet          delivery_city (any of)
 *   &status=Return                   order_status (any of)
 */
import { ORDER_STATUSES, type Fact, type Status } from "./dataset";
import { MONTHS_SHORT, parseDate } from "./time";

export type Params = Record<string, string | string[] | undefined>;

export interface OrderFilter {
  start: number | null;          // day ms, inclusive
  end: number | null;            // day ms, inclusive
  cities: string[];
  statuses: Status[];
}

export const GLOBAL_KEYS = ["from", "to", "city", "status"] as const;

export function list(p: Params, key: string): string[] {
  const v = p[key];
  return v === undefined ? [] : Array.isArray(v) ? v : [v];
}

function day(v: string | undefined): number | null {
  if (!v || !/^\d{4}-\d{2}-\d{2}$/.test(v)) return null;
  try { return parseDate(v); } catch { return null; }
}

/** Read the filter from the URL, clamped to the data's closure-date range. Unknown values are ignored. */
export function readFilter(p: Params, bounds: { lo: number; hi: number; cities: string[] },
                           opts: { city?: boolean; status?: boolean } = {}): OrderFilter {
  let start = day(list(p, "from")[0]) ?? bounds.lo;
  let end = day(list(p, "to")[0]) ?? bounds.hi;
  start = Math.min(Math.max(start, bounds.lo), bounds.hi);
  end = Math.min(Math.max(end, bounds.lo), bounds.hi);
  if (end < start) [start, end] = [end, start];
  const cities = opts.city === false ? [] : list(p, "city").filter((c) => bounds.cities.includes(c));
  const statuses = opts.status === false ? [] :
    list(p, "status").filter((s): s is Status => (ORDER_STATUSES as string[]).includes(s));
  return { start, end, cities: [...new Set(cities)], statuses: [...new Set(statuses)] };
}

export function applyFilter(facts: Fact[], f: OrderFilter): Fact[] {
  return facts.filter((r) =>
    (f.start === null || r.closure_date >= f.start) &&
    (f.end === null || r.closure_date <= f.end) &&
    (!f.cities.length || f.cities.includes(r.delivery_city)) &&
    (!f.statuses.length || f.statuses.includes(r.order_status)));
}

/** "Showing ... · <this>" text (components/filters.describe): "01 Mar – 21 Apr 2026 · Dhaka · Return". */
export function describe(f: OrderFilter, bounds: { lo: number; hi: number }): string {
  const parts: string[] = [];
  if (f.start !== null && (f.start > bounds.lo || (f.end !== null && f.end < bounds.hi))) {
    const a = new Date(f.start), b = new Date(f.end ?? f.start);
    const dd = (d: Date) => String(d.getUTCDate()).padStart(2, "0");
    parts.push(`${dd(a)} ${MONTHS_SHORT[a.getUTCMonth()]} – ${dd(b)} ${MONTHS_SHORT[b.getUTCMonth()]} ${b.getUTCFullYear()}`);
  }
  if (f.cities.length) parts.push(f.cities.join(", "));
  if (f.statuses.length) parts.push(f.statuses.join(", "));
  return parts.length ? parts.join(" · ") : "All orders";
}
