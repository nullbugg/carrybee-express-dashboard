/** Page 1 - Overview: headline KPIs, trends and recent orders for the filtered order set (views/overview.py). */
import { Suspense } from "react";
import { DailyOrders, DailyOutcomes, ReturnRatio, RouteHeatmap, StatusBars, WeeklyPerformance } from "@/components/charts/charts";
import { FilterBar } from "@/components/controls";
import { DataTable } from "@/components/data-table";
import { OutcomeSla } from "@/components/panels";
import { Section } from "@/components/section";
import { PageSkeleton } from "@/components/skeleton";
import { Caption, Empty, Insight, KpiMeter, KpiRow, PageHeader } from "@/components/ui";
import { dailySummary, kpis, routeMatrix, weeklyPerformance } from "@/lib/core/calc";
import { ORDER_STATUSES } from "@/lib/core/dataset";
import { fmtDt, fmtHours, fmtInt, fmtPct } from "@/lib/core/format";
import type { Params } from "@/lib/core/filters";
import { globalView } from "@/lib/view";

export default function Page(props: PageProps<"/">) {
  return (
    <div className="cb-page">
      <PageHeader eyebrow="Operations" title="Delivery Operations Overview" icon="overview"
        subtitle="Delivery outcomes, SLA compliance and daily order trends across the CarryBee network, at a glance."
        facts={[
          { icon: "calendar", text: "Orders are dated by their **closure date** · `order_delivery_date`" },
          { icon: "check", text: "Closure date = the day the final outcome happened" },
        ]} />
      <Suspense fallback={<PageSkeleton cards={4} />}><Overview sp={props.searchParams} /></Suspense>
    </div>
  );
}

async function Overview({ sp }: { sp: Promise<Params> }) {
  const g = globalView(await sp);
  const { view, facts } = g;
  const header = (
    <>
      <FilterBar {...g.bar} />
      <Caption shown={view.length} total={facts.length} description={g.description} />
    </>
  );
  if (!view.length) return <>{header}<Empty /></>;

  const k = kpis(view);
  const n = k.total_orders;
  const daily = dailySummary(view);
  const days = daily.map((d) => ({ day: d.closure_date, orders: d.orders, delivered: d.delivered, returned: d.returned, ratio: d.return_ratio }));
  const busy = daily.filter((d) => d.orders >= 5);
  const best = busy.reduce<(typeof busy)[number] | null>((m, d) => (m === null || d.return_ratio > m.return_ratio ? d : m), null);
  const recent = [...view].sort((a, b) => b.order_delivery_date - a.order_delivery_date || a.order_id - b.order_id).slice(0, 15);

  return (
    <>
      {header}
      <KpiRow items={[
        { label: "Total Orders", value: fmtInt(k.total_orders), icon: "box", foot: <>Avg aging <b>{fmtHours(k.avg_aging_hours)}</b></> },
        { label: "Delivered Orders", value: fmtInt(k.delivered), icon: "check", swatch: "var(--cb-delivered)", foot: "order_status = Delivery" },
        { label: "Delivery Success Rate", value: fmtPct(k.success_rate), icon: "percent", foot: "Delivered ÷ all orders",
          meter: <KpiMeter num={k.delivered} den={n} color="var(--cb-delivered)" what="Delivered orders" delay={260} /> },
        { label: "Returned Orders", value: fmtInt(k.returned), icon: "undo", swatch: "var(--cb-returned)", foot: "order_status = Return" },
      ]} />
      <div style={{ height: 12 }} />
      <KpiRow start={4} items={[
        { label: "Return Rate", value: fmtPct(k.return_rate), icon: "percent",
          meter: <KpiMeter num={k.returned} den={n} color="var(--cb-returned)" what="Returned orders" delay={400} />,
          foot: <>Daily average ratio <b>{fmtPct(k.daily_avg_return_ratio)}</b></> },
        { label: "Lost Orders", value: fmtInt(k.lost), icon: "lost", swatch: "var(--cb-lost)", foot: <><b>{fmtPct(k.lost_rate)}</b> of orders</> },
        { label: "SLA Breach Count", value: fmtInt(k.sla_breaches), icon: "alert", foot: "Aging > 24 h same city / 48 h outside" },
        { label: "SLA Breach Rate", value: fmtPct(k.sla_breach_rate), icon: "clock",
          meter: <KpiMeter num={k.sla_breaches} den={n} color="var(--cb-accent)" what="Orders that breached their SLA" delay={610} />,
          foot: "Breaches ÷ all orders (every outcome)" },
      ]} />
      <div style={{ height: 14 }} />

      <Section index={0} expand fit title="Outcome mix and SLA breaches"
        sub="Shares of the orders in the current filter. A breach is aging above the SLA (24 h same city, 48 h outside city); lower is better. Hover a bar for the counts.">
        <OutcomeSla facts={view} />
      </Section>
      <div style={{ height: 14 }} />

      <div className="grid gap-3 lg:grid-cols-[1fr_1.6fr]">
        <Section index={1} expand title="Order status distribution" sub="Click a bar to filter every chart by that status">
          <StatusBars total={n} rows={ORDER_STATUSES.map((s) => ({ status: s, count: s === "Delivery" ? k.delivered : s === "Return" ? k.returned : k.lost }))} />
        </Section>
        <Section index={2} expand title="Daily order trend" sub="Orders closed per day">
          <DailyOrders rows={days} avg={days.length ? days.reduce((s, d) => s + d.orders, 0) / days.length : 0} />
        </Section>
      </div>
      <div className="mt-3 grid gap-3 lg:grid-cols-2">
        <Section index={3} expand title="Daily delivered vs returned" sub="Orders closed per day by outcome">
          <DailyOutcomes rows={days} />
        </Section>
        <Section index={4} expand title="Daily return ratio" sub="Returns ÷ orders closed that day; line = mean across days">
          <ReturnRatio rows={days} avg={k.daily_avg_return_ratio} />
        </Section>
      </div>
      <div className="mt-3 grid gap-3 lg:grid-cols-[1.15fr_1fr]">
        <Section index={5} expand title="Pickup city vs delivery city" sub="Order count for every route; the diagonal is same-city">
          <RouteHeatmap m={routeMatrix(view)} />
        </Section>
        <Section index={6} expand title="Delivery performance trend" sub="Weekly success and SLA breach rates; weeks with fewer than 10 orders are omitted">
          <WeeklyPerformance rows={weeklyPerformance(view).map((w) => ({ week: w.week, success: w.success_rate, breach: w.breach_rate, orders: w.orders }))} />
          {best && <Insight text={`Highest daily return ratio (days with ≥ 5 orders): **${fmtPct(best.return_ratio)}** on ${fmtDt(best.closure_date, false)} (${best.returned} of ${best.orders} orders).`} />}
        </Section>
      </div>
      <div style={{ height: 14 }} />
      <Section index={7} title="Recent orders" sub="The 15 most recently closed orders in the current filter">
        <DataTable exportName="recent_orders" columns={[
          { key: "order_id", label: "Order ID", kind: "id" }, { key: "order_status", label: "Final status" },
          { key: "customer_name", label: "Customer" }, { key: "delivery_man_name", label: "Delivery man" },
          { key: "pickup_city", label: "Pickup city" }, { key: "delivery_city", label: "Delivery city" },
          { key: "order_pickup_date", label: "Picked up", kind: "dt" }, { key: "order_delivery_date", label: "Closed", kind: "dt" },
          { key: "aging_hours", label: "Aging (h)", kind: "hours" }, { key: "sla_hours", label: "SLA (h)", kind: "int" },
          { key: "sla_breached", label: "SLA breached", kind: "bool" },
        ]} rows={recent.map((r) => ({
          order_id: r.order_id, order_status: r.order_status, customer_name: r.customer_name, delivery_man_name: r.delivery_man_name,
          pickup_city: r.pickup_city, delivery_city: r.delivery_city, order_pickup_date: r.order_pickup_date,
          order_delivery_date: r.order_delivery_date, aging_hours: r.aging_hours, sla_hours: r.sla_hours, sla_breached: r.sla_breached,
        }))} />
      </Section>
    </>
  );
}

