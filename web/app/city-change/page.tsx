/**
 * Page 5 - City Change Analysis: orders whose delivery city changed in transit (views/city_change_analysis.py).
 * Counts are of distinct orders: the facts have one row per order, and City Change attributes come from
 * the one-event-per-order view.
 */
import type { Metadata } from "next";
import { Suspense } from "react";
import { AgingBox, GroupedBars, HBar, type BoxGroup } from "@/components/charts/charts";
import { FilterBar, ParamSelect } from "@/components/controls";
import { DataTable } from "@/components/data-table";
import { OutcomeSla } from "@/components/panels";
import { Section } from "@/components/section";
import { PageSkeleton } from "@/components/skeleton";
import { Empty, Insight, KpiMeter, KpiRow, PageHeader } from "@/components/ui";
import { groupBy, kpis, mean, median, sortBy } from "@/lib/core/calc";
import { ORDER_STATUSES, STATUS_LABEL, type Fact } from "@/lib/core/dataset";
import { fixed, fmtHours, fmtInt, fmtPct } from "@/lib/core/format";
import { list, type Params } from "@/lib/core/filters";
import { HOUR_MS } from "@/lib/core/time";
import { dataset } from "@/lib/data";
import { globalView } from "@/lib/view";

export const metadata: Metadata = { title: "City Change Analysis" };

export default function Page(props: PageProps<"/city-change">) {
  return (
    <div className="cb-page">
      <PageHeader eyebrow="Exceptions" title="City Change Analysis" icon="swap"
        subtitle="Orders that went through a City Change: how often it happens, why, and how those orders finally ended."
        facts={[
          { icon: "swap", text: "City Change = a log that reads **“City Change processed”**" },
          { icon: "info", text: "“Customer Unreachable” hold logs are not City Changes" },
          { icon: "check", text: "Final status comes from the `orders` table" },
        ]} />
      <Suspense fallback={<PageSkeleton tiles={5} cards={4} />}><CityChange sp={props.searchParams} /></Suspense>
    </div>
  );
}

/** numpy.percentile(..., method="linear") on sorted values. */
function quantile(sorted: number[], q: number): number {
  const pos = (sorted.length - 1) * q, lo = Math.floor(pos), hi = Math.ceil(pos);
  return sorted[lo] + (sorted[hi] - sorted[lo]) * (pos - lo);
}

/** Box statistics as Plotly draws them: linear quartiles, whiskers at the last points within 1.5 IQR. */
function boxStats(values: number[]): [number, number, number, number, number] {
  const v = [...values].sort((a, b) => a - b);
  const q1 = quantile(v, 0.25), q2 = quantile(v, 0.5), q3 = quantile(v, 0.75), iqr = q3 - q1;
  const lo = v.find((x) => x >= q1 - 1.5 * iqr) ?? v[0];
  const hi = [...v].reverse().find((x) => x <= q3 + 1.5 * iqr) ?? v[v.length - 1];
  return [lo, q1, q2, q3, hi];
}

/** Deterministic horizontal jitter (-0.2 .. 0.2) per order, so every render places each dot the same way. */
function jitter(id: number): number {
  const x = Math.sin(id * 12.9898) * 43758.5453;
  return ((x - Math.floor(x)) - 0.5) * 0.4;
}

async function CityChange({ sp }: { sp: Promise<Params> }) {
  const p = await sp;
  const g = globalView(p);
  const { view } = g;
  const events = new Map(dataset().events.map((e) => [e.order_id, e]));
  const cc = view.filter((r) => r.has_city_change);
  const header = (
    <>
      <FilterBar {...g.bar} />
      <p className="cb-caption"><b>{fmtInt(cc.length)}</b> City Change orders in the current filter · {g.description}</p>
    </>
  );
  if (!cc.length) return <>{header}<Empty message="No City Change orders match the current filters." /></>;

  const k = kpis(cc), kv = kpis(view);
  const n = k.total_orders;
  const share = view.length ? cc.length / view.length : Number.NaN;
  const reasons = groupBy(cc, (r) => r.city_change_reason ?? "").map(([reason, rows]) => ({ reason, orders: new Set(rows.map((r) => r.order_id)).size }));
  const byReason = groupBy(cc, (r) => r.city_change_reason ?? "").map(([reason, rows]) => ({
    reason, counts: ORDER_STATUSES.map((s) => new Set(rows.filter((r) => r.order_status === s).map((r) => r.order_id)).size),
  }));
  const reasonOrder = sortBy(byReason, [{ key: (r) => r.counts.reduce((a, b) => a + b, 0), desc: true }]);
  const boxes: BoxGroup[] = ORDER_STATUSES.map((s) => ({ s, rows: cc.filter((r) => r.order_status === s) }))
    .filter((x) => x.rows.length)
    .map(({ s, rows }) => ({ status: s, stats: boxStats(rows.map((r) => r.aging_hours)),
      points: rows.map((r) => ({ id: r.order_id, v: r.aging_hours, j: jitter(r.order_id) })) }));
  const other = view.filter((r) => !r.has_city_change);
  const cmp = ([["City Change", cc], ["No City Change", other]] as [string, Fact[]][]).map(([group, d]) => ({
    group, orders: d.length, mean_aging: mean(d.map((r) => r.aging_hours)), median_aging: median(d.map((r) => r.aging_hours)),
    breach_rate: d.length ? d.filter((r) => r.sla_breached).length / d.length : Number.NaN,
  }));
  const flows = sortBy(groupBy(cc, (r) => `${events.get(r.order_id)?.from_city}\u0000${events.get(r.order_id)?.to_city}`)
    .map(([key, rows]) => ({ key, n: rows.length })), [{ key: (r) => r.n, desc: true }]);
  const table = [...cc].sort((a, b) => a.order_id - b.order_id);
  const ids = table.map((r) => r.order_id);
  const want = Number(list(p, "ccorder")[0]);
  const sel = ids.includes(want) ? want : ids[0];
  const logs = dataset().logsByOrder.get(sel) ?? [];
  const t0 = logs.length ? logs[0].log_creation_time : 0;

  return (
    <>
      {header}
      <KpiRow items={[
        { label: "City Change Orders", value: fmtInt(n), icon: "swap",
          meter: <KpiMeter num={n} den={view.length} color="var(--cb-highlight)" what="City Change orders of all filtered orders" />,
          foot: <><b>{fmtPct(share)}</b> of filtered orders (distinct)</> },
        { label: "Delivered after Change", value: fmtInt(k.delivered), icon: "check", swatch: "var(--cb-delivered)",
          meter: <KpiMeter num={k.delivered} den={n} color="var(--cb-delivered)" what="Delivered of City Change orders" delay={370} />,
          foot: `${fmtPct(k.success_rate)} · network ${fmtPct(kv.success_rate)}` },
        { label: "Returned after Change", value: fmtInt(k.returned), icon: "undo", swatch: "var(--cb-returned)",
          meter: <KpiMeter num={k.returned} den={n} color="var(--cb-returned)" what="Returned of City Change orders" delay={440} />,
          foot: `${fmtPct(k.return_rate)} · network ${fmtPct(kv.return_rate)}` },
        { label: "Lost after Change", value: fmtInt(k.lost), icon: "lost", swatch: "var(--cb-lost)",
          meter: <KpiMeter num={k.lost} den={n} color="var(--cb-lost)" what="Lost of City Change orders" delay={510} />,
          foot: `${fmtPct(k.lost_rate)} of City Change orders` },
        { label: "City Change SLA Breaches", value: fmtInt(k.sla_breaches), icon: "alert",
          meter: <KpiMeter num={k.sla_breaches} den={n} color="var(--cb-accent)" what="City Change orders that breached their SLA" delay={580} />,
          foot: `${fmtPct(k.sla_breach_rate)} · network ${fmtPct(kv.sla_breach_rate)}` },
      ]} />
      <div style={{ height: 14 }} />
      <Section index={0} expand fit title="City Change orders: final status and SLA breaches"
        sub="Delivered vs Returned vs Lost after the change, and the SLA breach share by route (new delivery city)">
        <OutcomeSla facts={cc} statusLabel="Final status of City Change orders" />
      </Section>
      <div className="mt-3 grid gap-3 lg:grid-cols-2">
        <Section index={1} expand title="City Change reason distribution" sub="Distinct orders per reason (text after “Reason:”)">
          <HBar height={300} hover="orders" ariaLabel="City Change reason distribution"
            rows={sortBy(reasons, [{ key: (r) => r.orders }]).map((r) => ({
              cat: r.reason, value: r.orders, text: `${r.orders} · ${fixed(r.orders / cc.length * 100, 0)}%` }))} />
        </Section>
        <Section index={2} expand title="Final status by reason" sub="Outcome of City Change orders, grouped by reason">
          <GroupedBars height={300} yTitle="Orders" ariaLabel="Final status by reason" cats={reasonOrder.map((r) => r.reason)}
            series={ORDER_STATUSES.map((s, i) => ({ name: STATUS_LABEL[s], status: s, values: reasonOrder.map((r) => r.counts[i]) }))} />
        </Section>
      </div>
      <div className="mt-3 grid gap-3 lg:grid-cols-[1.2fr_1fr]">
        <Section index={3} expand title="Aging hours by final status" sub="Each dot is an order; reference lines mark the two SLAs">
          <AgingBox groups={boxes} />
        </Section>
        <Section index={4} title="Aging: City Change vs other orders" sub="Same filters; pickup → final outcome">
          <DataTable columns={[
            { key: "group", label: "Group" }, { key: "orders", label: "Orders", kind: "int" },
            { key: "mean_aging", label: "Mean aging (h)", kind: "hours" }, { key: "median_aging", label: "Median aging (h)", kind: "hours" },
            { key: "breach_rate", label: "SLA breach rate", kind: "pct", decimals: 2 },
          ]} rows={cmp} />
          {other.length > 0 && <Insight text={`City Change orders take **${fmtHours(cmp[0].mean_aging)}** on average versus ${fmtHours(cmp[1].mean_aging)} for other orders.`} />}
          {flows.length > 0 && <Insight text={`Most frequent change: **${flows[0].key.replace("\u0000", " → ")}** (${flows[0].n} orders).`} />}
        </Section>
      </div>
      <div style={{ height: 12 }} />
      <Section index={5} title="City Change orders" sub="One row per order (the first City Change log if there were several)">
        <DataTable search exportName="city_change_orders" height={480} columns={[
          { key: "order_id", label: "Order ID", kind: "id" }, { key: "city_change_reason", label: "Reason" },
          { key: "from_city", label: "Original city" }, { key: "to_city", label: "New city" }, { key: "pickup_city", label: "Pickup city" },
          { key: "order_status", label: "Final status" }, { key: "aging_hours", label: "Aging (h)", kind: "hours" },
          { key: "sla_hours", label: "SLA (h)", kind: "int" }, { key: "sla_breached", label: "SLA breached", kind: "bool" },
          { key: "city_change_time", label: "Changed at", kind: "dt" }, { key: "order_pickup_date", label: "Picked up", kind: "dt" },
          { key: "order_delivery_date", label: "Closed", kind: "dt" },
        ]} rows={table.map((r) => {
          const e = events.get(r.order_id);
          return {
            order_id: r.order_id, city_change_reason: r.city_change_reason, from_city: e?.from_city ?? null, to_city: e?.to_city ?? null,
            pickup_city: r.pickup_city, order_status: r.order_status, aging_hours: r.aging_hours, sla_hours: r.sla_hours,
            sla_breached: r.sla_breached, city_change_time: e?.city_change_time ?? null, order_pickup_date: r.order_pickup_date,
            order_delivery_date: r.order_delivery_date,
          };
        })} />
      </Section>
      <div style={{ height: 16 }} />
      <div style={{ maxWidth: 320 }}>
        <ParamSelect label="Order detail (type to search)" param="ccorder" value={String(sel)}
          options={ids.map((id) => ({ value: String(id), label: `Order ${id}` }))} />
      </div>
      <div style={{ height: 12 }} />
      <Section index={6} title={`Order ${sel}: log history`} sub="Chronological; the City Change log is the Hold row naming both cities">
        <DataTable columns={[
          { key: "log_creation_time", label: "Created", kind: "dt" }, { key: "current_status", label: "Status" },
          { key: "description", label: "Description", wrap: true }, { key: "city", label: "City" },
          { key: "hours_since_created", label: "+ hours", kind: "hours" },
        ]} rows={logs.map((l) => ({
          log_creation_time: l.log_creation_time, current_status: l.current_status, description: l.description, city: l.city,
          hours_since_created: (l.log_creation_time - t0) / HOUR_MS,
        }))} />
      </Section>
    </>
  );
}
