/**
 * Server-only access to the datasets. Pages compute everything here, on the server, and send the
 * browser only what a chart, table or tile shows. The datasets are public, read-only and bundled
 * with the app: there is no database, no connection string and no secret anywhere.
 */
import "server-only";
import { dataset, sourceMeta } from "./core/source";
import { referenceDate } from "./core/calc";
import type { Fact } from "./core/dataset";

export { dataset, sourceMeta };

export interface Bounds { lo: number; hi: number; cities: string[] }

let boundsCache: Bounds | null = null;

/** The closure-date range and delivery cities of the whole dataset (filter limits). */
export function bounds(): Bounds {
  if (!boundsCache) {
    const f = dataset().facts;
    let lo = Infinity, hi = -Infinity;
    for (const r of f) { if (r.closure_date < lo) lo = r.closure_date; if (r.closure_date > hi) hi = r.closure_date; }
    boundsCache = { lo, hi, cities: [...new Set(f.map((r) => r.delivery_city))].sort() };
  }
  return boundsCache;
}

export function allFacts(): Fact[] {
  return dataset().facts;
}

export function refDate(): number {
  return referenceDate(dataset().facts);
}
