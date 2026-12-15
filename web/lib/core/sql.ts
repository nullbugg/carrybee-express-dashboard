/**
 * The six SQL assessment questions (services/sql_service.py): wording, assumptions, and the
 * interpretation sentences, which are built from the query results (nothing is hardcoded).
 * Results come from data/sql_results.json (the query files run on PostgreSQL by scripts/run_sql.ts).
 */
import { comma, fixed } from "./format";

export type Cell = string | number | boolean | null;
export interface Result { columns: string[]; rows: Cell[][] }
export interface Part { key: string; title: string; sql: string; result: Result }
export interface QuestionResult { file: string; header: string; parts: Part[] }
type Row = Record<string, Cell>;
type Res = Record<string, Row[]>;

export function rowsOf(r: Result): Row[] {
  return r.rows.map((x) => Object.fromEntries(r.columns.map((c, i) => [c, x[i]])));
}

const pct = (v: Cell) => (v === null || v === undefined ? "–" : `${fixed(Number(v), 2)}%`);
const n = (v: Cell) => comma(Number(v));

/** Stable sort by a numeric key, descending (pandas sort on a small frame). */
function desc<T>(rows: T[], key: (r: T) => number): T[] {
  return rows.map((r, i) => [r, i] as const).sort((a, b) => key(b[0]) - key(a[0]) || a[1] - b[1]).map((p) => p[0]);
}

/** groupby(col).size() as [value, count], in key order. */
function sizes(rows: Row[], col: string): [string, number][] {
  const m = new Map<string, number>();
  for (const r of rows) m.set(String(r[col]), (m.get(String(r[col])) ?? 0) + 1);
  return [...m.entries()].sort((a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0));
}

function i1(r: Res): string[] {
  const out: string[] = [];
  const a = r.q1a?.[0], b = r.q1b?.[0], c = r.q1c, d = r.q1d;
  if (a) out.push(`${n(a.delivered_orders)} of ${n(a.total_orders)} orders were delivered: an overall delivery success rate of **${pct(a.delivery_success_rate_pct)}**.`);
  if (b) out.push(`Across ${b.days_with_orders} closure days (${b.first_day} to ${b.last_day}) the daily average return ratio is **${pct(b.daily_avg_return_ratio_pct)}**, versus a pooled return rate of ${pct(b.overall_return_rate_pct)}; the difference comes from low-volume days weighing as much as busy ones in the daily average.`);
  if (c?.length) {
    const tot = c.find((x) => x.route_type === "All orders")!;
    const rest = c.filter((x) => x.route_type !== "All orders").map((x) => `${x.route_type}: ${n(x.sla_breached)} of ${n(x.orders)}`).join("; ");
    out.push(`**${n(tot.sla_breached)} orders breached their SLA** (${pct(tot.sla_breach_rate_pct)} of all orders). ${rest}.`);
  }
  const dl = d?.find((x) => x.final_status === "Delivery");
  if (dl) out.push(`Counting delivered orders only, ${n(dl.sla_breached)} breaches remain; the rest are Return/Lost closures that took longer than the SLA.`);
  return out;
}

function i2(r: Res): string[] {
  const x = r.q2a?.[0];
  if (!x) return [];
  const out = [
    `In the 7 days ending ${x.window_end_inclusive}, **${x.customers_gt1_delivered} distinct customers** received more than one delivered order (${x.customers_gt1_any_outcome} if returned and lost orders also count).`,
    `Sensitivity: with a calendar-day window (the last 7 dates inclusive) the count is ${x.calendar_window_gt1_delivered} delivered / ${x.calendar_window_gt1_any_outcome} any outcome.`,
  ];
  const top = r.q2b?.[0];
  if (top) out.push(`The most frequent recipient is customer ${top.customer_id} (${top.customer_name}) with ${top.delivered_orders_last_7_days} delivered orders in the window.`);
  return out;
}

function i3(r: Res): string[] {
  const out: string[] = [];
  const x = r.q3a?.[0];
  if (x) out.push(`**${x.customers_mismatch_delivered} distinct customers** received at least one delivered order in a city other than their registered city (${x.mismatched_delivered_orders} orders). Including returned and lost orders the count is ${x.customers_mismatch_any_outcome}.`);
  if (r.q3b?.length) {
    const top = desc(sizes(r.q3b, "delivery_city"), (s) => s[1])[0];
    out.push(`The most common delivery city for these orders is ${top[0]} (${top[1]} orders).`);
  }
  if (r.q3c) out.push(r.q3c.length === 0 ? "No malformed addresses were found." : `${r.q3c.length} malformed address(es) were excluded and are listed separately.`);
  return out;
}

function i4(r: Res): string[] {
  const a = r.q4;
  if (!a?.length) return [];
  const per = sizes(a, "delivery_city");
  const leader = desc(a, (x) => Number(x.delivered_order_count))[0];
  const out = [`${a.length} rider rows across ${per.length} delivery cities. The highest single count is ${leader.delivery_man_name} (ID ${leader.delivery_man_id}) with ${leader.delivered_order_count} deliveries in ${leader.delivery_city}.`];
  const tied = per.filter((p) => p[1] > 3).map((p) => p[0]);
  out.push(tied.length ? `Ties share a rank, so ${tied.join(", ")} return more than three riders.` : "No ties pushed a city beyond three riders.");
  const short = per.filter((p) => p[1] < 3).map((p) => p[0]);
  if (short.length) out.push(`${short.join(", ")} have fewer than three riders with deliveries.`);
  return out;
}

function i5(r: Res): string[] {
  const a = r.q5;
  if (!a) return [];
  if (!a.length) return ["No delivery man meets both conditions."];
  const w = a[0];
  return [`**${a.length} delivery men** have tenure above 30 days and a return ratio above 20%.`,
    `The highest return ratio is ${fixed(Number(w.return_ratio) * 100, 2)}% (${w.delivery_man_name}, ${w.working_area}: ${w.returned_orders} of ${w.total_orders} orders returned).`];
}

function i6(r: Res): string[] {
  const out: string[] = [];
  const x = r.q6b?.[0];
  if (x) out.push(`**${x.city_change_orders} distinct orders** had a City Change (${x.city_change_log_rows} log rows). **${x.returned_orders} were ultimately returned**, ${x.delivered_orders} delivered and ${x.lost_orders} lost.`);
  const a = r.q6a;
  if (a?.length) {
    const top = desc(sizes(a, "city_change_reason"), (s) => s[1])[0];
    const breached = a.filter((y) => y.sla_breached === true).length;
    const meanAging = a.reduce((s, y) => s + Number(y.aging_hours), 0) / a.length;
    out.push(`Most common reason: '${top[0]}' (${top[1]} orders). ${breached} of ${a.length} City Change orders breached the SLA (mean aging ${fixed(meanAging, 1)} h).`);
  }
  return out;
}

export interface QuestionMeta { qid: string; short: string; title: string; question: string; assumptions: string[]; interpret: (r: Res) => string[] }

export const QUESTIONS: QuestionMeta[] = [
  { qid: "Q1", short: "Success & SLA", title: "Delivery Success Rate and SLA Breach",
    question: "Find the overall delivery success rate, the daily average return ratio, and the number of orders that breached SLA (same city: 24 hours; outside city: 48 hours).",
    assumptions: ["Delivery is the only successful final status; the denominator is all 700 closed orders.",
      "Orders are dated by `order_delivery_date` (their closure day). Daily return ratio = returns ÷ orders closed that day; the daily average is the simple mean across days with at least one order.",
      "Aging = `order_delivery_date − order_pickup_date`. Same city means `pickup_city = delivery_city` (final city).",
      "Breach = aging strictly greater than the SLA. The SLA is applied to Return and Lost orders too, treating their final timestamp as the closure time; Q1d shows the split by status."],
    interpret: i1 },
  { qid: "Q2", short: "Repeat customers", title: "Multiple Deliveries to the Same Customer",
    question: "Find the number of distinct customers who received more than one order in the last seven days.",
    assumptions: ["Reference = the latest `order_delivery_date` in the data (the data is historical).",
      "Window = (reference − 7 days, reference]: lower bound exclusive, upper bound inclusive.",
      "\"Received\" = delivered (`order_status = 'Delivery'`); the any-outcome count is shown too.",
      "A calendar-day variant is reported as a sensitivity check."],
    interpret: i2 },
  { qid: "Q3", short: "City mismatch", title: "Registered City vs. Delivery City Mismatch",
    question: "Find the number of distinct customers who received at least one order in a delivery city different from their registered address city.",
    assumptions: ["Registered city = third comma-separated part of `address` (`area, zone, city`), trimmed.",
      "Malformed addresses are excluded from the comparison and listed separately.",
      "\"Received\" = delivered; the any-outcome count is shown too."],
    interpret: i3 },
  { qid: "Q4", short: "Top 3 riders", title: "Top 3 Delivery Men per Delivery City",
    question: "Find the top three delivery men in each delivery city based on delivered order count.",
    assumptions: ["Delivered order count = orders with `order_status = 'Delivery'` in that `delivery_city`.",
      "`DENSE_RANK()`: tied riders share a rank and all riders with rank ≤ 3 are returned, so a city can show more than three rows. No arbitrary tie-breaker is applied."],
    interpret: i4 },
  { qid: "Q5", short: "Tenure & returns", title: "Delivery Men with Tenure > 30 Days and Return Ratio > 20%",
    question: "Identify delivery men whose tenure is greater than 30 days and whose return ratio is greater than 20%.",
    assumptions: ["Tenure = max `order_delivery_date` (as a date) − `joining_date`, in whole days.",
      "Return ratio denominator = all orders assigned to the rider (Delivery + Return + Lost).",
      "Both thresholds are strict (> 30 days, > 20%).",
      "Data note: 22 orders were picked up before their rider's `joining_date`; the data is used unchanged."],
    interpret: i5 },
  { qid: "Q6", short: "City Change", title: "City Change Cases from Order Logs",
    question: "Identify orders where a City Change occurred, with reason, final status, aging and SLA breach, and count how many City Change orders were ultimately returned.",
    assumptions: ["City Change = log description containing \"City Change\"; a Hold status alone is not used.",
      "Reason = text after \"Reason:\" in the description.",
      "One row per order (`DISTINCT ON`), so several City Change logs cannot inflate counts.",
      "Final status from `orders`; aging and SLA as in Q1, using the final delivery city."],
    interpret: i6 },
];

export function resultMap(q: QuestionResult): Res {
  return Object.fromEntries(q.parts.map((p) => [p.key, rowsOf(p.result)]));
}

/** SQL syntax tokens for the code view: keywords, strings, comments, numbers. */
const KW = /^(select|from|where|and|or|not|group|by|order|having|with|as|join|left|on|case|when|then|else|end|distinct|count|filter|sum|avg|min|max|round|nullif|coalesce|rollup|grouping|interval|cross|lateral|union|all|is|null|in|exists|limit|desc|asc|over|partition|dense_rank|array_length|string_to_array|split_part|btrim|substring|extract|epoch|numeric|date|true|false|distinct on)$/i;
export type Token = { t: "k" | "s" | "c" | "n" | "x"; v: string };

export function tokenize(sql: string): Token[] {
  const out: Token[] = [];
  const re = /(--[^\n]*)|('(?:[^']|'')*')|(\b\d+(?:\.\d+)?\b)|([A-Za-z_][A-Za-z_0-9]*)|(\s+|.)/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(sql))) {
    if (m[1]) out.push({ t: "c", v: m[1] });
    else if (m[2]) out.push({ t: "s", v: m[2] });
    else if (m[3]) out.push({ t: "n", v: m[3] });
    else if (m[4]) out.push({ t: KW.test(m[4]) ? "k" : "x", v: m[4] });
    else out.push({ t: "x", v: m[5] });
  }
  return out;
}
