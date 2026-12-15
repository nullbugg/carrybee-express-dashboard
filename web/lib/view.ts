/** Server helpers shared by the pages: the filtered order set for the current URL. */
import "server-only";
import { allFacts, bounds } from "./data";
import { applyFilter, describe, readFilter, type OrderFilter, type Params } from "./core/filters";
import { ORDER_STATUSES, type Fact } from "./core/dataset";
import { dateKey } from "./core/time";

export interface GlobalView {
  filter: OrderFilter; view: Fact[]; facts: Fact[]; description: string;
  bar: { lo: string; hi: string; from: string; to: string; cities?: string[]; selectedCities?: string[];
         statuses?: string[]; selectedStatuses?: string[] };
}

export function globalView(p: Params, opts: { city?: boolean; status?: boolean } = {}): GlobalView {
  const b = bounds();
  const filter = readFilter(p, b, opts);
  const facts = allFacts();
  const view = applyFilter(facts, filter);
  return {
    filter, view, facts, description: describe(filter, b),
    bar: {
      lo: dateKey(b.lo), hi: dateKey(b.hi), from: dateKey(filter.start ?? b.lo), to: dateKey(filter.end ?? b.hi),
      ...(opts.city === false ? {} : { cities: b.cities, selectedCities: filter.cities }),
      ...(opts.status === false ? {} : { statuses: ORDER_STATUSES, selectedStatuses: filter.statuses }),
    },
  };
}
