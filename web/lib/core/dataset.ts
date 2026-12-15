/**
 * The four source tables and the two derived views of the original app, built in memory from the
 * JSON datasets (no database). The views are ports of database/schema.sql:
 *   vw_city_change_events: one parsed City Change log per order (the first one);
 *   vw_order_facts:        one row per order with aging, SLA and City Change fields.
 * tests/parity.test.ts checks every row against the same views read from the original PostgreSQL.
 */
import { DAY_MS, HOUR_MS, dayStart, parseTs } from "./time";

export type Status = "Delivery" | "Return" | "Lost";
export const ORDER_STATUSES: Status[] = ["Delivery", "Return", "Lost"];
export const STATUS_LABEL: Record<Status, string> = { Delivery: "Delivered", Return: "Returned", Lost: "Lost" };
export const SAME_CITY_SLA_HOURS = 24;
export const OUTSIDE_CITY_SLA_HOURS = 48;

export interface Table { columns: string[]; rows: (string | number)[][] }

export interface Customer { id: number; name: string; address: string }
export interface Rider { id: number; name: string; working_area: string; joining_date: number }
export interface Order {
  order_id: number; order_status: Status; customer_id: number; delivery_man_id: number;
  pickup_city: string; delivery_city: string; order_pickup_date: number; order_delivery_date: number;
}
export interface Log {
  id: number; order_id: number; current_status: string; description: string; city: string;
  log_creation_time: number; log_update_time: number;
}
export interface CityChangeEvent {
  order_id: number; log_id: number; city_change_time: number;
  from_city: string | null; to_city: string | null; city_change_reason: string | null; description: string;
}
export type RouteType = "Same City" | "Outside City";
export interface Fact {
  order_id: number; order_status: Status; customer_id: number; customer_name: string;
  registered_city: string | null; delivery_man_id: number; delivery_man_name: string; working_area: string;
  pickup_city: string; delivery_city: string; order_pickup_date: number; order_delivery_date: number;
  closure_date: number; route_type: RouteType; sla_hours: number; aging_hours: number; sla_breached: boolean;
  has_city_change: boolean; city_change_reason: string | null; original_delivery_city: string | null;
}
export interface Dataset {
  customers: Customer[]; riders: Rider[]; orders: Order[]; logs: Log[];
  events: CityChangeEvent[]; facts: Fact[];
  logsByOrder: Map<number, Log[]>;
}

function records<T>(t: Table): T[] {
  return t.rows.map((r) => Object.fromEntries(t.columns.map((c, i) => [c, r[i]])) as T);
}

// PostgreSQL: regexp_match(description, 'Delivery City:\s*(.+?)\s*->\s*(.+?)\.\s*Reason:\s*(.+?)\s*$')
const CC_PATTERN = /Delivery City:\s*(.+?)\s*->\s*(.+?)\.\s*Reason:\s*(.+?)\s*$/;

/** description ILIKE '%city change%' */
export function isCityChange(description: string): boolean {
  return description.toLowerCase().includes("city change");
}

/** NULLIF(btrim(split_part(address, ',', 3)), '') */
export function registeredCity(address: string): string | null {
  const part = address.split(",")[2];
  const v = part === undefined ? "" : part.trim();
  return v === "" ? null : v;
}

/** ROUND(x, 4) as PostgreSQL rounds numerics (half away from zero); aging is never negative here. */
function round4(x: number): number {
  return Math.round(x * 10_000 + 1e-9) / 10_000;
}

export function buildDataset(raw: {
  customers: Table; delivery_men: Table; orders: Table; order_logs: Table;
}): Dataset {
  const customers = records<{ id: number; name: string; address: string }>(raw.customers);
  const riders = records<{ id: number; name: string; working_area: string; joining_date: string }>(raw.delivery_men)
    .map((r) => ({ ...r, joining_date: parseTs(r.joining_date) }));
  const orders = records<Record<string, string | number>>(raw.orders).map((o) => ({
    order_id: o.order_id as number, order_status: o.order_status as Status, customer_id: o.customer_id as number,
    delivery_man_id: o.delivery_man_id as number, pickup_city: o.pickup_city as string,
    delivery_city: o.delivery_city as string, order_pickup_date: parseTs(o.order_pickup_date as string),
    order_delivery_date: parseTs(o.order_delivery_date as string),
  }));
  const logs = records<Record<string, string | number>>(raw.order_logs).map((l) => ({
    id: l.id as number, order_id: l.order_id as number, current_status: l.current_status as string,
    description: l.description as string, city: l.city as string,
    log_creation_time: parseTs(l.log_creation_time as string), log_update_time: parseTs(l.log_update_time as string),
  }));

  // vw_city_change_events: DISTINCT ON (order_id) ... ORDER BY order_id, log_creation_time, id
  const ccLogs = logs.filter((l) => isCityChange(l.description))
    .sort((a, b) => a.order_id - b.order_id || a.log_creation_time - b.log_creation_time || a.id - b.id);
  const events: CityChangeEvent[] = [];
  for (const l of ccLogs) {
    if (events.length && events[events.length - 1].order_id === l.order_id) continue;
    const m = CC_PATTERN.exec(l.description);
    events.push({
      order_id: l.order_id, log_id: l.id, city_change_time: l.log_creation_time,
      from_city: m ? m[1] : null, to_city: m ? m[2] : null, city_change_reason: m ? m[3] : null,
      description: l.description,
    });
  }
  const eventByOrder = new Map(events.map((e) => [e.order_id, e]));
  const customerById = new Map(customers.map((c) => [c.id, c]));
  const riderById = new Map(riders.map((r) => [r.id, r]));

  const facts: Fact[] = orders.map((o): Fact => {
    const c = customerById.get(o.customer_id);
    const d = riderById.get(o.delivery_man_id);
    if (!c || !d) throw new Error(`Order ${o.order_id}: missing customer or delivery man`);   // FK, as in SQL
    const same = o.pickup_city === o.delivery_city;
    const sla = same ? SAME_CITY_SLA_HOURS : OUTSIDE_CITY_SLA_HOURS;
    const ms = o.order_delivery_date - o.order_pickup_date;
    const cc = eventByOrder.get(o.order_id);
    return {
      order_id: o.order_id, order_status: o.order_status, customer_id: o.customer_id, customer_name: c.name,
      registered_city: registeredCity(c.address), delivery_man_id: o.delivery_man_id, delivery_man_name: d.name,
      working_area: d.working_area, pickup_city: o.pickup_city, delivery_city: o.delivery_city,
      order_pickup_date: o.order_pickup_date, order_delivery_date: o.order_delivery_date,
      closure_date: dayStart(o.order_delivery_date), route_type: same ? "Same City" : "Outside City",
      sla_hours: sla, aging_hours: round4(ms / HOUR_MS), sla_breached: ms > sla * HOUR_MS,
      has_city_change: !!cc, city_change_reason: cc ? cc.city_change_reason : null,
      original_delivery_city: cc ? cc.from_city : null,
    };
  }).sort((a, b) => a.order_id - b.order_id);       // SELECT * FROM vw_order_facts ORDER BY order_id

  const logsByOrder = new Map<number, Log[]>();
  for (const l of logs) {
    const list = logsByOrder.get(l.order_id);
    if (list) list.push(l); else logsByOrder.set(l.order_id, [l]);
  }
  for (const list of logsByOrder.values()) {
    list.sort((a, b) => a.log_creation_time - b.log_creation_time || a.id - b.id);   // ORDER BY creation, id
  }
  return { customers, riders, orders, logs, events, facts, logsByOrder };
}

export { DAY_MS };
