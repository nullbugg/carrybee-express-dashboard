/** Page 4 - Order Analysis: searchable, filterable order list with a per-order log timeline (views/order_analysis.py). */
import type { Metadata } from "next";
import { Suspense } from "react";
import { Timeline } from "@/components/charts/charts";
import { ParamSelect } from "@/components/controls";
import { DataTable } from "@/components/data-table";
import { OrderFilters } from "@/components/order-filters";
import { OutcomeSla } from "@/components/panels";
import { Section } from "@/components/section";
import { PageSkeleton } from "@/components/skeleton";
import { Empty, KpiMeter, KpiRow, PageHeader } from "@/components/ui";
import { kpis } from "@/lib/core/calc";
import { ORDER_STATUSES, type Fact } from "@/lib/core/dataset";
import { fixed, fmtDt, fmtHours, fmtInt, fmtPct } from "@/lib/core/format";
import { list, type Params } from "@/lib/core/filters";
import { dateKey, dayStart, HOUR_MS, parseDate } from "@/lib/core/time";
import { allFacts, dataset } from "@/lib/data";

export const metadata: Metadata = { title: "Order Analysis" };

export default function Page(props: PageProps<"/orders">) {
  return (
    <div className="cb-page">
      <PageHeader eyebrow="Investigate" title="Order Analysis" icon="receipt"
        subtitle="Find any order and follow its full log history, from pickup to the final outcome."
        facts={[
          { icon: "clock", text: "**Aging** = `order_delivery_date` − `order_pickup_date`" },
          { icon: "alert", text: "**SLA** = 24 h same city · 48 h outside city" },
        ]} />
      <Suspense fallback={<PageSkeleton cards={2} />}><Orders sp={props.searchParams} /></Suspense>
    </div>
  );
}

function day(v: string | undefined): number | null {
  return v && /^\d{4}-\d{2}-\d{2}$/.test(v) ? parseDate(v) : null;
}

async function Orders({ sp }: { sp: Promise<Params> }) {
  const p = await sp;
  const facts = allFacts();
  const minMax = (k: "order_pickup_date" | "order_delivery_date") => {
    let lo = Infinity, hi = -Infinity;
    for (const r of facts) { const d = dayStart(r[k]); if (d < lo) lo = d; if (d > hi) hi = d; }
    return [lo, hi];
  };
  const [pmin, pmax] = minMax("order_pickup_date"), [dmin, dmax] = minMax("order_delivery_date");
  const uniq = <T,>(rows: T[], key: (r: T) => number) => [...new Map(rows.map((r) => [key(r), r])).values()].sort((a, b) => key(a) - key(b));
  const customers = uniq(facts, (r) => r.customer_id).map((r) => ({ value: String(r.customer_id), label: `${r.customer_id} · ${r.customer_name}` }));
  const riders = uniq(facts, (r) => r.delivery_man_id).map((r) => ({ value: String(r.delivery_man_id), label: `${r.delivery_man_id} · ${r.delivery_man_name}` }));
  const cities = [...new Set([...facts.map((r) => r.pickup_city), ...facts.map((r) => r.delivery_city)])].sort();

  // ---- filters (same order and rules as the original page)
  let f: Fact[] = facts;
  const oid = (list(p, "oid")[0] ?? "").trim();
  if (oid) {
    const digits = oid.replace(/\D/g, "");
    f = digits ? f.filter((r) => String(r.order_id).includes(digits)) : [];
  }
  const ids = (k: string) => list(p, k).map(Number).filter(Number.isFinite);
  const custs = ids("cust"), rids = ids("rider"), stats = list(p, "ostatus"), pcs = list(p, "pc"), dcs = list(p, "dc");
  if (custs.length) f = f.filter((r) => custs.includes(r.customer_id));
  if (rids.length) f = f.filter((r) => rids.includes(r.delivery_man_id));
  if (stats.length) f = f.filter((r) => stats.includes(r.order_status));
  if (pcs.length) f = f.filter((r) => pcs.includes(r.pickup_city));
  if (dcs.length) f = f.filter((r) => dcs.includes(r.delivery_city));
  for (const [k, from, to] of [["order_pickup_date", "pfrom", "pto"], ["order_delivery_date", "dfrom", "dto"]] as const) {
    const a = day(list(p, from)[0]), b = day(list(p, to)[0]);
    if (a !== null || b !== null) {
      const lo = a ?? -Infinity, hi = b ?? Infinity;
      f = f.filter((r) => dayStart(r[k]) >= lo && dayStart(r[k]) <= hi);
    }
  }

  const filters = (
    <Section index={0}>
      <OrderFilters customers={customers} riders={riders} statuses={ORDER_STATUSES} cities={cities}
        bounds={{ pmin: dateKey(pmin), pmax: dateKey(pmax), dmin: dateKey(dmin), dmax: dateKey(dmax) }} />
    </Section>
  );
  if (!f.length) return <>{filters}<div style={{ height: 14 }} /><Empty message="No orders match these filters." /></>;

  const k = kpis(f);
  const n = k.total_orders;
  const table = [...f].sort((a, b) => b.order_delivery_date - a.order_delivery_date || a.order_id - b.order_id);
  const tableIds = table.map((r) => r.order_id);
  const want = Number(list(p, "order")[0]);
  const sel = tableIds.includes(want) ? want : tableIds[0];
  const o = facts.find((r) => r.order_id === sel)!;
  const logs = dataset().logsByOrder.get(sel) ?? [];
  const t0 = logs.length ? logs[0].log_creation_time : 0;
  const breach = o.sla_breached ? "Breached" : "Within SLA";
  const statusColor = o.order_status === "Delivery" ? "var(--cb-delivered)" : o.order_status === "Return" ? "var(--cb-returned)" : "var(--cb-lost)";

  return (
    <>
      {filters}
      <div style={{ height: 14 }} />
      <KpiRow items={[
        { label: "Matching Orders", value: fmtInt(n), icon: "box", foot: `of ${fmtInt(facts.length)}`,
          meter: <KpiMeter num={n} den={facts.length} color="var(--cb-highlight)" what="Orders matching the filters" /> },
        { label: "Success Rate", value: fmtPct(k.success_rate), icon: "check", foot: `${k.delivered} delivered`,
          meter: <KpiMeter num={k.delivered} den={n} color="var(--cb-delivered)" what="Delivered of matching orders" delay={370} /> },
        { label: "Avg Aging", value: fmtHours(k.avg_aging_hours), icon: "clock", foot: "Pickup → final outcome" },
        { label: "SLA Breaches", value: fmtInt(k.sla_breaches), icon: "alert", foot: `${fmtPct(k.sla_breach_rate)} of matching`,
          meter: <KpiMeter num={k.sla_breaches} den={n} color="var(--cb-accent)" what="Matching orders that breached their SLA" delay={510} /> },
      ]} />
      <div style={{ height: 14 }} />
      <Section index={1} expand fit title="Matching orders: outcome mix and SLA breaches"
        sub="Delivered vs Returned vs Lost for the orders that match the filters, and the SLA breach share by route">
        <OutcomeSla facts={f} />
      </Section>
      <div style={{ height: 14 }} />
      <Section index={2} title="Orders" sub="Select a row to see its log history below">
        <DataTable height={420} exportName="filtered_orders" caption={`${fmtInt(table.length)} orders`}
          select={{ param: "order", key: "order_id", value: String(sel) }}
          columns={[
            { key: "order_id", label: "Order ID", kind: "id" }, { key: "order_status", label: "Final status" },
            { key: "customer_name", label: "Customer" }, { key: "delivery_man_name", label: "Delivery man" },
            { key: "pickup_city", label: "Pickup city" }, { key: "delivery_city", label: "Delivery city" },
            { key: "order_pickup_date", label: "Pickup time", kind: "dt" }, { key: "order_delivery_date", label: "Delivery time", kind: "dt" },
            { key: "aging_hours", label: "Aging hours", kind: "hours" }, { key: "sla_hours", label: "SLA (h)", kind: "int" },
            { key: "sla_status", label: "SLA status" }, { key: "has_city_change", label: "City Change", kind: "bool" },
          ]}
          rows={table.map((r) => ({
            order_id: r.order_id, order_status: r.order_status, customer_name: r.customer_name, delivery_man_name: r.delivery_man_name,
            pickup_city: r.pickup_city, delivery_city: r.delivery_city, order_pickup_date: r.order_pickup_date,
            order_delivery_date: r.order_delivery_date, aging_hours: r.aging_hours, sla_hours: r.sla_hours,
            sla_status: r.sla_breached ? "Breached" : "Within SLA", has_city_change: r.has_city_change,
          }))} />
      </Section>
      <div style={{ height: 16 }} />
      <div style={{ maxWidth: 320 }}>
        <ParamSelect label="Order detail" param="order" value={String(sel)}
          options={tableIds.map((id) => ({ value: String(id), label: `Order ${id}` }))} />
      </div>
      <div style={{ height: 10 }} />
      <div className="cb-note" style={{ lineHeight: 1.7 }}>
        <b>Order {o.order_id}</b> · <span className="cb-badge"><span className="cb-swatch" style={{ background: statusColor }} />{o.order_status}</span>
        {" · "}{o.customer_name} (customer {o.customer_id}) · rider {o.delivery_man_name} ({o.delivery_man_id}) · {o.pickup_city} → {o.delivery_city} ({o.route_type})
        {" · "}picked {fmtDt(o.order_pickup_date)} · closed {fmtDt(o.order_delivery_date)} · aging <b>{fixed(o.aging_hours, 1)} h</b> vs SLA {o.sla_hours} h · <b>{breach}</b>
        {o.has_city_change && <> · City Change: {o.original_delivery_city} → {o.delivery_city} ({o.city_change_reason})</>}
      </div>
      <div style={{ height: 14 }} />
      <div className="grid gap-3 lg:grid-cols-[1.1fr_1fr]">
        <Section index={3} expand title="Log timeline" sub="Every log event in chronological order">
          <Timeline logs={logs.map((l) => ({ t: l.log_creation_time, status: l.current_status, description: l.description, city: l.city }))} />
        </Section>
        <Section index={4} title="Order logs">
          <DataTable exportName={`order_${sel}_logs`} columns={[
            { key: "log_creation_time", label: "Created", kind: "dt" }, { key: "current_status", label: "Status" },
            { key: "description", label: "Description", wrap: true }, { key: "city", label: "City" },
            { key: "hours_since_created", label: "+ hours", kind: "hours" },
          ]} rows={logs.map((l) => ({
            log_creation_time: l.log_creation_time, current_status: l.current_status, description: l.description, city: l.city,
            hours_since_created: (l.log_creation_time - t0) / HOUR_MS,
          }))} />
        </Section>
      </div>
    </>
  );
}
