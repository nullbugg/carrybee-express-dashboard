/**
 * Business rules and KPI calculations: a line-by-line port of utils/calculations.py and the
 * services (city_service, rider_service) of the original app. Rules (docs/ASSUMPTIONS.md):
 * * Successful order   = order_status 'Delivery'. Return and Lost are not successes.
 * * Aging hours        = order_delivery_date - order_pickup_date.
 * * SLA                = 24 h when pickup_city = delivery_city (final city), else 48 h.
 * * SLA breach         = aging strictly greater than the SLA, for every order.
 * * Reporting date     = order_delivery_date (closure day).
 * * Daily return ratio = returns closed that day / orders closed that day; the daily average is the
 *                        mean over days with at least one order.
 * Sorting follows pandas exactly (stable sorts, groups ordered by key), so ties land in the same order.
 */
import { DAY_MS, dayStart, weekStart } from "./time";
import type { Fact, Rider, RouteType, Status } from "./dataset";

export const NaN_ = Number.NaN;

export function safeDiv(num: number, den: number): number {
  return !den ? Number.NaN : num / den;
}

export function mean(values: number[]): number {
  if (!values.length) return Number.NaN;
  // numpy pairwise summation is within 1 ulp of this for the sizes here; tests use a tolerance.
  let s = 0;
  for (const v of values) s += v;
  return s / values.length;
}

export function median(values: number[]): number {
  if (!values.length) return Number.NaN;
  const v = [...values].sort((a, b) => a - b);
  const m = v.length >> 1;
  return v.length % 2 ? v[m] : (v[m - 1] + v[m]) / 2;
}

/** Stable sort by several keys (pandas sort_values with several columns, or one column on <= 16 rows). */
export function sortBy<T>(rows: T[], keys: { key: (r: T) => number | string; desc?: boolean }[]): T[] {
  return rows.map((r, i) => [r, i] as const).sort((a, b) => {
    for (const k of keys) {
      const x = k.key(a[0]), y = k.key(b[0]);
      const xn = typeof x === "number" && Number.isNaN(x), yn = typeof y === "number" && Number.isNaN(y);
      if (xn || yn) {                       // pandas puts NaN last in either direction
        if (xn && yn) continue;
        return xn ? 1 : -1;
      }
      if (x < y) return k.desc ? 1 : -1;
      if (x > y) return k.desc ? -1 : 1;
    }
    return a[1] - b[1];
  }).map((p) => p[0]);
}

function cmpKey(a: string | number, b: string | number): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

/** groupby(key) with groups in sorted key order (pandas default sort=True). */
export function groupBy<T, K extends string | number>(rows: T[], key: (r: T) => K): [K, T[]][] {
  const m = new Map<K, T[]>();
  for (const r of rows) {
    const k = key(r);
    const g = m.get(k);
    if (g) g.push(r); else m.set(k, [r]);
  }
  return [...m.entries()].sort((a, b) => cmpKey(a[0], b[0]));
}

// ---------------------------------------------------------------- KPIs
export interface Kpis {
  total_orders: number; delivered: number; returned: number; lost: number;
  success_rate: number; return_rate: number; lost_rate: number;
  sla_breaches: number; sla_breach_rate: number; avg_aging_hours: number; daily_avg_return_ratio: number;
}

function count(f: Fact[], s: Status): number {
  let n = 0;
  for (const r of f) if (r.order_status === s) n++;
  return n;
}

export function kpis(facts: Fact[]): Kpis {
  const total = facts.length;
  const delivered = count(facts, "Delivery"), returned = count(facts, "Return"), lost = count(facts, "Lost");
  const breaches = facts.filter((r) => r.sla_breached).length;
  return {
    total_orders: total, delivered, returned, lost,
    success_rate: safeDiv(delivered, total), return_rate: safeDiv(returned, total), lost_rate: safeDiv(lost, total),
    sla_breaches: breaches, sla_breach_rate: safeDiv(breaches, total),
    avg_aging_hours: total ? mean(facts.map((r) => r.aging_hours)) : Number.NaN,
    daily_avg_return_ratio: dailyAvgReturnRatio(facts),
  };
}

export interface DailyRow {
  closure_date: number; orders: number; delivered: number; returned: number; lost: number;
  sla_breaches: number; return_ratio: number; success_rate: number;
}

export function dailySummary(facts: Fact[]): DailyRow[] {
  return groupBy(facts, (r) => r.closure_date).map(([day, g]) => {
    const delivered = count(g, "Delivery"), returned = count(g, "Return");
    return {
      closure_date: day, orders: g.length, delivered, returned, lost: count(g, "Lost"),
      sla_breaches: g.filter((r) => r.sla_breached).length,
      return_ratio: returned / g.length, success_rate: delivered / g.length,
    };
  });
}

export function dailyAvgReturnRatio(facts: Fact[]): number {
  const d = dailySummary(facts);
  return d.length ? mean(d.map((r) => r.return_ratio)) : Number.NaN;
}

export interface GroupPerf {
  key: string | number; orders: number; delivered: number; returned: number; lost: number;
  sla_breaches: number; avg_aging_hours: number; success_rate: number; return_rate: number; sla_breach_rate: number;
}

export function groupPerformance<K extends string | number>(facts: Fact[], key: (r: Fact) => K): (GroupPerf & { key: K })[] {
  return groupBy(facts, key).map(([k, g]) => {
    const delivered = count(g, "Delivery"), returned = count(g, "Return");
    const breaches = g.filter((r) => r.sla_breached).length;
    return {
      key: k, orders: g.length, delivered, returned, lost: count(g, "Lost"), sla_breaches: breaches,
      avg_aging_hours: mean(g.map((r) => r.aging_hours)),
      success_rate: delivered / g.length, return_rate: returned / g.length, sla_breach_rate: breaches / g.length,
    };
  });
}

// ---------------------------------------------------------------- cities (services/city_service.py)
export interface CityPerf extends GroupPerf { rank: number; delivery_city: string }

/** Per delivery city, ranked by success rate (ties: more orders first). */
export function cityPerformance(facts: Fact[]): CityPerf[] {
  const perf = groupPerformance(facts, (r) => r.delivery_city);
  return sortBy(perf, [{ key: (r) => r.success_rate, desc: true }, { key: (r) => r.orders, desc: true }])
    .map((r, i) => ({ ...r, rank: i + 1, delivery_city: r.key as string }));
}

export interface RouteMatrix { pickup: string[]; delivery: string[]; z: number[][] }

/** Order counts for each pickup city x delivery city pair (pivot_table, fill 0). */
export function routeMatrix(facts: Fact[]): RouteMatrix {
  const pickup = [...new Set(facts.map((r) => r.pickup_city))].sort();
  const delivery = [...new Set(facts.map((r) => r.delivery_city))].sort();
  const pi = new Map(pickup.map((c, i) => [c, i])), di = new Map(delivery.map((c, i) => [c, i]));
  const z = pickup.map(() => delivery.map(() => 0));
  for (const r of facts) z[pi.get(r.pickup_city)!][di.get(r.delivery_city)!]++;
  return { pickup, delivery, z };
}

export interface RouteShare { route_type: RouteType; orders: number; sla_breaches: number }

export function routeBreaches(facts: Fact[]): RouteShare[] {
  return groupPerformance(facts, (r) => r.route_type).map((g) => ({
    route_type: g.key as RouteType, orders: g.orders, sla_breaches: g.sla_breaches,
  }));
}

// ---------------------------------------------------------------- weekly trend (components/charts.py)
export interface WeekRow { week: number; orders: number; delivered: number; breaches: number; success_rate: number; breach_rate: number }

/** Weekly success and SLA breach rates; weeks (starting Monday) with fewer than minOrders are left out. */
export function weeklyPerformance(facts: Fact[], minOrders = 10): WeekRow[] {
  return groupBy(facts, (r) => weekStart(r.closure_date)).map(([week, g]) => {
    const delivered = count(g, "Delivery"), breaches = g.filter((r) => r.sla_breached).length;
    return { week, orders: g.length, delivered, breaches, success_rate: delivered / g.length, breach_rate: breaches / g.length };
  }).filter((w) => w.orders >= minOrders);
}

// ---------------------------------------------------------------- delivery men (rider_service.py)
export interface RiderRow {
  delivery_man_id: number; delivery_man_name: string; working_area: string; joining_date: number;
  orders: number; delivered: number; returned: number; lost: number; sla_breaches: number; avg_aging_hours: number;
  tenure_days: number; return_ratio: number; success_rate: number; q5_flag: boolean; rank: number;
  return_rate: number; sla_breach_rate: number;     // group_performance columns (NaN without orders)
}

/** Whole calendar days from the joining date to the reference date. */
export function tenureDays(joining: number, reference: number): number {
  return Math.round((dayStart(reference) - dayStart(joining)) / DAY_MS);
}

/** Q5 reference: the latest order_delivery_date in the whole dataset (filters never move it). */
export function referenceDate(allFacts: Fact[]): number {
  let m = -Infinity;
  for (const r of allFacts) if (r.order_delivery_date > m) m = r.order_delivery_date;
  return m;
}

/** Per delivery man, every rider on the roster (no orders: zero counts, NaN ratios). */
export function riderPerformance(facts: Fact[], riders: Rider[], reference: number): RiderRow[] {
  const perf = new Map(groupPerformance(facts, (r) => r.delivery_man_id).map((g) => [g.key, g]));
  const roster = [...riders].sort((a, b) => a.id - b.id);
  return roster.map((r) => {
    const p = perf.get(r.id);
    const orders = p?.orders ?? 0, delivered = p?.delivered ?? 0, returned = p?.returned ?? 0;
    const tenure = tenureDays(r.joining_date, reference);
    const returnRatio = safeDiv(returned, orders);
    return {
      delivery_man_id: r.id, delivery_man_name: r.name, working_area: r.working_area, joining_date: r.joining_date,
      orders, delivered, returned, lost: p?.lost ?? 0, sla_breaches: p?.sla_breaches ?? 0,
      avg_aging_hours: p ? p.avg_aging_hours : Number.NaN, tenure_days: tenure,
      return_ratio: returnRatio, success_rate: safeDiv(delivered, orders),
      q5_flag: tenure > 30 && returnRatio > 0.2, rank: 0,
      return_rate: p ? p.return_rate : Number.NaN, sla_breach_rate: p ? p.sla_breach_rate : Number.NaN,
    };
  });
}

/** Ranked by delivered orders, then success rate; ties share the lower rank (rank method "min"). */
export function riderTable(facts: Fact[], riders: Rider[], reference: number): RiderRow[] {
  const t = riderPerformance(facts, riders, reference);
  const key = (r: RiderRow) => r.delivered + (Number.isNaN(r.success_rate) ? 0 : r.success_rate) * 0.999;
  const keys = t.map(key);
  for (let i = 0; i < t.length; i++) {
    let above = 0;
    for (let j = 0; j < t.length; j++) if (keys[j] > keys[i]) above++;
    t[i].rank = above + 1;
  }
  return sortBy(t, [{ key: (r) => r.rank }, { key: (r) => r.delivery_man_id }]);
}

/** Q5 condition on ALL orders (as sql/q5): page filters never change who is flagged. */
export function q5Flags(allFacts: Fact[], riders: Rider[]): Map<number, boolean> {
  const t = riderPerformance(allFacts, riders, referenceDate(allFacts));
  return new Map(t.map((r) => [r.delivery_man_id, r.q5_flag]));
}

/** Pearson correlation (pandas DataFrame.corr). */
export function correlation(x: number[], y: number[]): number {
  const n = x.length;
  if (n < 2) return Number.NaN;
  const mx = mean(x), my = mean(y);
  let sxy = 0, sxx = 0, syy = 0;
  for (let i = 0; i < n; i++) {
    const dx = x[i] - mx, dy = y[i] - my;
    sxy += dx * dy; sxx += dx * dx; syy += dy * dy;
  }
  return sxy / Math.sqrt(sxx * syy);
}
