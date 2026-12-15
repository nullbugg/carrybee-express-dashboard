/**
 * The web app's data and calculations against the ORIGINAL Streamlit app.
 * tests/reference/*.json were written by scripts/export_reference.py from the original code
 * (utils/calculations.py, services/*) running on the original PostgreSQL views. Every order fact,
 * every City Change event, and every KPI/table of five filter scenarios must match.
 */
import { describe, expect, it } from "vitest";
import facts0 from "./reference/facts.json";
import events0 from "./reference/events.json";
import scenarios0 from "./reference/scenarios.json";
import { dataset } from "@/lib/core/source";
import { cityPerformance, dailySummary, kpis, q5Flags, referenceDate, riderTable, routeMatrix, weeklyPerformance } from "@/lib/core/calc";
import { applyFilter, type OrderFilter } from "@/lib/core/filters";
import { parseDate, parseTs, tsText } from "@/lib/core/time";
import type { Status } from "@/lib/core/dataset";

type Row = Record<string, unknown>;
const ds = dataset();

function close(a: unknown, b: unknown, path: string) {
  if (typeof b === "number" && typeof a === "number") {
    expect(Math.abs(a - b), `${path}: ${a} vs ${b}`).toBeLessThanOrEqual(1e-9 * Math.max(1, Math.abs(b)));
  } else if ((a === null || (typeof a === "number" && Number.isNaN(a))) && b === null) {
    // NaN (zero denominator) is exported as null
  } else {
    expect(a, path).toEqual(b);
  }
}

function sameRow(actual: Row, expected: Row, path: string) {
  for (const [k, v] of Object.entries(expected)) close(actual[k], v, `${path}.${k}`);
}

const asTs = (ms: number) => tsText(ms);

describe("order facts (vw_order_facts)", () => {
  it("has the same 700 orders with identical fields", () => {
    const ref = facts0 as Row[];
    expect(ds.facts.length).toBe(ref.length);
    ds.facts.forEach((f, i) => {
      const e = ref[i];
      const actual: Row = {
        ...f, order_pickup_date: asTs(f.order_pickup_date), order_delivery_date: asTs(f.order_delivery_date),
        closure_date: asTs(f.closure_date),
      };
      sameRow(actual, e, `facts[${f.order_id}]`);
    });
  });
});

describe("City Change events (vw_city_change_events)", () => {
  it("has one identical event per order", () => {
    const ref = events0 as Row[];
    expect(ds.events.length).toBe(ref.length);
    ds.events.forEach((ev, i) => sameRow({ ...ev, city_change_time: asTs(ev.city_change_time) }, ref[i], `events[${ev.order_id}]`));
  });
});

describe("KPIs and tables for each filter scenario", () => {
  const all = ds.facts;
  const ref = referenceDate(all);
  const flags = q5Flags(all, ds.riders);
  for (const [name, sc] of Object.entries(scenarios0 as Record<string, Row>)) {
    const fr = sc.filter as { start: string | null; end: string | null; cities: string[]; statuses: Status[] };
    const flt: OrderFilter = {
      start: fr.start ? parseTs(fr.start) : null, end: fr.end ? parseTs(fr.end) : null,
      cities: fr.cities, statuses: fr.statuses,
    };
    const view = applyFilter(all, flt);

    it(`${name}: same orders`, () => {
      expect(view.map((r) => r.order_id)).toEqual(sc.orders);
    });
    it(`${name}: kpis`, () => sameRow(kpis(view) as unknown as Row, sc.kpis as Row, `${name}.kpis`));
    it(`${name}: daily summary`, () => {
      const d = dailySummary(view), e = sc.daily as Row[];
      expect(d.length).toBe(e.length);
      d.forEach((r, i) => sameRow({ ...r, closure_date: asTs(r.closure_date) }, e[i], `${name}.daily[${i}]`));
    });
    it(`${name}: city performance (order and values)`, () => {
      const d = cityPerformance(view), e = sc.cities as Row[];
      expect(d.map((r) => r.delivery_city)).toEqual(e.map((r) => r.delivery_city));
      d.forEach((r, i) => sameRow(r as unknown as Row, e[i], `${name}.cities[${i}]`));
    });
    it(`${name}: route matrix`, () => {
      expect(routeMatrix(view)).toEqual(sc.routes);
    });
    it(`${name}: delivery man ranking and Q5 flags`, () => {
      const d = riderTable(view, ds.riders, ref), e = sc.riders as Row[];
      expect(d.map((r) => r.delivery_man_id)).toEqual(e.map((r) => r.delivery_man_id));
      d.forEach((r, i) => {
        const { q5_all, ...rest } = e[i];
        sameRow({ ...r, joining_date: asTs(r.joining_date) } as unknown as Row, rest, `${name}.riders[${i}]`);
        expect(flags.get(r.delivery_man_id), `${name}.riders[${i}].q5_all`).toBe(q5_all);
      });
    });
    it(`${name}: weekly trend`, () => {
      const d = weeklyPerformance(view), e = sc.weekly as Row[];
      expect(d.length).toBe(e.length);
      d.forEach((r, i) => sameRow({ ...r, week: asTs(r.week) }, e[i], `${name}.weekly[${i}]`));
    });
  }
  it("date parsing is calendar-exact", () => {
    expect(tsText(parseDate("2026-04-21"))).toBe("2026-04-21 00:00:00");
  });
});
