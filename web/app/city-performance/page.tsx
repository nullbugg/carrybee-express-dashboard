/** Page 2 - City Performance: outcomes, rates and SLA by delivery city, with a city drill-down (views/city_performance.py). */
import type { Metadata } from "next";
import { Suspense } from "react";
import { DailyOutcomes, GroupedBars, HBar } from "@/components/charts/charts";
import { FilterBar, ParamSelect } from "@/components/controls";
import { DataTable } from "@/components/data-table";
import { OutcomeSla } from "@/components/panels";
import { Section } from "@/components/section";
import { PageSkeleton } from "@/components/skeleton";
import { Caption, Empty, Insight, KpiMeter, KpiRow, Note, PageHeader } from "@/components/ui";
import { cityPerformance, dailySummary, groupBy, kpis, q5Flags, riderTable, sortBy } from "@/lib/core/calc";
import { comma, fmtHours, fmtInt, fmtPct } from "@/lib/core/format";
import { list, type Params } from "@/lib/core/filters";
import { dataset, refDate } from "@/lib/data";
import { globalView } from "@/lib/view";

export const metadata: Metadata = { title: "City Performance" };

export default function Page(props: PageProps<"/city-performance">) {
  return (
    <div className="cb-page">
      <PageHeader eyebrow="Network" title="City Performance" icon="city"
        subtitle="Compare every delivery city on volume, success, returns and SLA breaches, and open any city for a closer look."
        facts={[
          { icon: "city", text: "Grouped by the order's final `delivery_city`" },
          { icon: "percent", text: "Rates use **all orders closed in the city** as the denominator" },
        ]} />
      <Suspense fallback={<PageSkeleton cards={4} />}><CityPerformance sp={props.searchParams} /></Suspense>
    </div>
  );
}

async function CityPerformance({ sp }: { sp: Promise<Params> }) {
  const p = await sp;
  const g = globalView(p, { city: false, status: false });
  const { view, facts } = g;
  const header = (
    <>
      <FilterBar {...g.bar} />
      <Caption shown={view.length} total={facts.length} description={g.description} />
    </>
  );
  if (!view.length) return <>{header}<Empty /></>;

  const perf = cityPerformance(view);
  const overall = kpis(view);
  const best = perf[0];
  const worstSla = sortBy(perf, [{ key: (r) => r.sla_breach_rate, desc: true }])[0];
  const byOrders = sortBy(perf, [{ key: (r) => r.orders }]);              // ascending, stable
  const busiest = byOrders[byOrders.length - 1].delivery_city;
  const cities = perf.map((r) => r.delivery_city).sort();
  const wanted = list(p, "detail")[0];
  const sel = wanted && cities.includes(wanted) ? wanted : busiest;

  const cityView = view.filter((r) => r.delivery_city === sel);
  const ck = kpis(cityView);
  const ds = dataset();
  const flags = q5Flags(facts, ds.riders);
  const riders = riderTable(cityView, ds.riders, refDate()).filter((r) => r.orders > 0);
  const src = sortBy(groupBy(cityView, (r) => r.pickup_city).map(([c, rows]) => ({ c, n: rows.length })), [{ key: (r) => r.n, desc: true }]);
  const byOrdersDesc = sortBy(perf, [{ key: (r) => r.orders, desc: true }]);
  const same = cityView.filter((r) => r.route_type === "Same City").length;

  return (
    <>
      {header}
      <KpiRow items={[
        { label: "Delivery Cities", value: fmtInt(perf.length), icon: "city", foot: "Distinct delivery_city values" },
        { label: "Orders", value: fmtInt(overall.total_orders), icon: "box", foot: <>Busiest: <b>{busiest}</b></> },
        { label: "Highest Success Rate", value: fmtPct(best.success_rate), icon: "check",
          meter: <KpiMeter num={best.delivered} den={best.orders} color="var(--cb-delivered)" what={`${best.delivery_city}: delivered orders`} delay={300} />,
          foot: <><b>{best.delivery_city}</b> · network {fmtPct(overall.success_rate)}</> },
        { label: "Highest SLA Breach Rate", value: fmtPct(worstSla.sla_breach_rate), icon: "alert",
          meter: <KpiMeter num={worstSla.sla_breaches} den={worstSla.orders} color="var(--cb-accent)" what={`${worstSla.delivery_city}: orders that breached their SLA`} delay={370} />,
          foot: <><b>{worstSla.delivery_city}</b> · network {fmtPct(overall.sla_breach_rate)}</> },
      ]} />
      <div style={{ height: 14 }} />

      <div className="grid gap-3 lg:grid-cols-[1fr_1.5fr]">
        <Section index={0} expand title="Total orders by city" sub="Click a bar to open that city's detail below">
          <HBar height={430} hover="orders" clickParam="detail" ariaLabel="Total orders by city"
            rows={byOrders.map((r) => ({ cat: r.delivery_city, value: r.orders, text: comma(r.orders), dim: r.delivery_city !== sel }))} />
        </Section>
        <Section index={1} expand title="Delivered, returned and lost by city" sub="Grouped by outcome; sorted by total orders">
          <GroupedBars height={430} yTitle="Orders" ariaLabel="Delivered, returned and lost by city"
            cats={byOrdersDesc.map((r) => r.delivery_city)}
            series={[
              { name: "Delivered", status: "Delivery", values: byOrdersDesc.map((r) => r.delivered) },
              { name: "Returned", status: "Return", values: byOrdersDesc.map((r) => r.returned) },
              { name: "Lost", status: "Lost", values: byOrdersDesc.map((r) => r.lost) },
            ]} />
        </Section>
      </div>
      <div style={{ height: 12 }} />
      <Section index={2} expand title="City-wise success, return and SLA breach rates" sub="All three rates share one percentage axis">
        <GroupedBars height={340} pct ariaLabel="City-wise success, return and SLA breach rates"
          cats={sortBy(perf, [{ key: (r) => r.success_rate, desc: true }]).map((r) => r.delivery_city)}
          series={[
            { name: "Success rate", values: sortBy(perf, [{ key: (r) => r.success_rate, desc: true }]).map((r) => r.success_rate) },
            { name: "Return rate", values: sortBy(perf, [{ key: (r) => r.success_rate, desc: true }]).map((r) => r.return_rate) },
            { name: "SLA breach rate", values: sortBy(perf, [{ key: (r) => r.success_rate, desc: true }]).map((r) => r.sla_breach_rate) },
          ]} />
      </Section>
      <div style={{ height: 12 }} />
      <Section index={3} title="City performance ranking" sub="Ranked by delivery success rate (ties: more orders first)">
        <DataTable exportName="city_performance" columns={[
          { key: "rank", label: "Rank", kind: "int" }, { key: "delivery_city", label: "Delivery city" },
          { key: "orders", label: "Orders", kind: "int" }, { key: "delivered", label: "Delivered", kind: "int" },
          { key: "returned", label: "Returned", kind: "int" }, { key: "lost", label: "Lost", kind: "int" },
          { key: "success_rate", label: "Success rate", kind: "pctbar" }, { key: "return_rate", label: "Return rate", kind: "pctbar" },
          { key: "sla_breaches", label: "SLA breaches", kind: "int" },
          { key: "sla_breach_rate", label: "SLA breach rate", kind: "pctbar", help: "Breaches ÷ all orders in the city" },
          { key: "avg_aging_hours", label: "Avg aging (h)", kind: "num" },
        ]} rows={perf.map((r) => ({
          rank: r.rank, delivery_city: r.delivery_city, orders: r.orders, delivered: r.delivered, returned: r.returned, lost: r.lost,
          success_rate: r.success_rate, return_rate: r.return_rate, sla_breaches: r.sla_breaches, sla_breach_rate: r.sla_breach_rate,
          avg_aging_hours: r.avg_aging_hours,
        }))} />
        <div style={{ height: 10 }} />
        <Note>No geographic map is shown: the dataset has no coordinates, and placing cities by guessed positions would add precision the data does not have.</Note>
      </Section>

      <div style={{ height: 18 }} />
      <div style={{ maxWidth: 320 }}>
        <ParamSelect label="City detail" param="detail" value={sel} options={cities.map((c) => ({ value: c, label: c }))} />
      </div>
      <div style={{ height: 12 }} />
      <KpiRow items={[
        { label: `${sel} · Orders`, value: fmtInt(ck.total_orders), icon: "box", foot: `${same} same-city · ${cityView.length - same} outside` },
        { label: "Success Rate", value: fmtPct(ck.success_rate), icon: "check",
          meter: <KpiMeter num={ck.delivered} den={ck.total_orders} color="var(--cb-delivered)" what={`${sel}: delivered orders`} />,
          foot: `${ck.delivered} delivered · network ${fmtPct(overall.success_rate)}` },
        { label: "Return Rate", value: fmtPct(ck.return_rate), icon: "undo",
          meter: <KpiMeter num={ck.returned} den={ck.total_orders} color="var(--cb-returned)" what={`${sel}: returned orders`} delay={370} />,
          foot: `${ck.returned} returned · ${ck.lost} lost` },
        { label: "SLA Breach Rate", value: fmtPct(ck.sla_breach_rate), icon: "clock",
          meter: <KpiMeter num={ck.sla_breaches} den={ck.total_orders} color="var(--cb-accent)" what={`${sel}: orders that breached their SLA`} delay={440} />,
          foot: `${ck.sla_breaches} breaches · avg aging ${fmtHours(ck.avg_aging_hours)}` },
      ]} />
      <div style={{ height: 14 }} />
      <Section index={4} expand fit title={`${sel}: outcome mix and SLA breaches`}
        sub="Shares of this city's orders. A breach is aging above the SLA; lower is better.">
        <OutcomeSla facts={cityView} />
      </Section>
      <div style={{ height: 12 }} />
      <div className="grid gap-3 lg:grid-cols-[1.4fr_1fr]">
        <Section index={5} expand title={`${sel}: daily delivered vs returned`}>
          <DailyOutcomes height={300} rows={dailySummary(cityView).map((d) => ({ day: d.closure_date, orders: d.orders, delivered: d.delivered, returned: d.returned, ratio: d.return_ratio }))} />
        </Section>
        <Section index={6} title={`${sel}: delivery men`} sub="Assigned orders in this city and the current date range">
          <DataTable height={330} columns={[
            { key: "delivery_man_name", label: "Delivery man" }, { key: "orders", label: "Orders", kind: "int" },
            { key: "delivered", label: "Delivered", kind: "int" }, { key: "return_ratio", label: "Return ratio", kind: "pct" },
            { key: "q5_flag", label: "Q5 flag", kind: "bool", help: "Tenure > 30 days and return ratio > 20%" },
          ]} rows={riders.map((r) => ({
            delivery_man_name: r.delivery_man_name, orders: r.orders, delivered: r.delivered, return_ratio: r.return_ratio,
            q5_flag: flags.get(r.delivery_man_id) ?? false,
          }))} />
        </Section>
      </div>
      {src.length > 0 && (
        <Insight text={`Most ${sel} orders were picked up in **${src[0].c}** (${src[0].n} of ${cityView.length}). Its success rate is **${fmtPct(ck.success_rate)}** against a network rate of ${fmtPct(overall.success_rate)}.`} />
      )}
    </>
  );
}
