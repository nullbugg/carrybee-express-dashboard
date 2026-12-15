/** Page 3 - Delivery Man Performance: volume, outcomes, return ratio and tenure per rider (views/delivery_man_performance.py). */
import type { Metadata } from "next";
import { Suspense } from "react";
import { HBar, RiderScatter, type RiderPoint } from "@/components/charts/charts";
import { FilterBar } from "@/components/controls";
import { DataTable } from "@/components/data-table";
import { Section } from "@/components/section";
import { PageSkeleton } from "@/components/skeleton";
import { Caption, Empty, Insight, KpiMeter, KpiRow, Note, PageHeader } from "@/components/ui";
import { correlation, mean, q5Flags, riderTable, sortBy, type RiderRow } from "@/lib/core/calc";
import { fixed, fmtDt, fmtHours, fmtInt, fmtPct } from "@/lib/core/format";
import type { Params } from "@/lib/core/filters";
import { dataset, refDate } from "@/lib/data";
import { globalView } from "@/lib/view";

export const metadata: Metadata = { title: "Delivery Man Performance" };
const MIN_ORDERS = 5;   // riders with fewer orders are left out of the lowest-performers ranking (unstable ratios)

export default function Page(props: PageProps<"/delivery-men">) {
  return (
    <div className="cb-page">
      <PageHeader eyebrow="People" title="Delivery Man Performance" icon="bike"
        subtitle="Outcomes and return ratios for every delivery man, based on the orders that match your filters."
        facts={[
          { icon: "calendar", text: `Tenure is measured to **${fmtDt(refDate(), false)}**, the latest \`order_delivery_date\` in the data` },
          { icon: "info", text: "Tenure does not change with filters" },
        ]} />
      <Suspense fallback={<PageSkeleton tiles={6} cards={4} />}><Riders sp={props.searchParams} /></Suspense>
    </div>
  );
}

const pct0 = (v: number) => `${fixed(v * 100, 0)}%`;

async function Riders({ sp }: { sp: Promise<Params> }) {
  const g = globalView(await sp, { status: false });
  const { view, facts } = g;
  const header = (
    <>
      <FilterBar {...g.bar} />
      <Caption shown={view.length} total={facts.length} description={g.description} />
    </>
  );
  if (!view.length) return <>{header}<Empty /></>;

  const roster = dataset().riders;
  const flags = q5Flags(facts, roster);
  const t: RiderRow[] = riderTable(view, roster, refDate()).map((r) => ({ ...r, q5_flag: flags.get(r.delivery_man_id) ?? false }));
  const active = t.filter((r) => r.orders > 0);
  const assigned = active.reduce((s, r) => s + r.orders, 0);
  const nDelivered = active.reduce((s, r) => s + r.delivered, 0);
  const nReturned = active.reduce((s, r) => s + r.returned, 0);
  const nFlagged = t.filter((r) => r.q5_flag).length;
  const deliveredAging = mean(view.filter((r) => r.order_status === "Delivery").map((r) => r.aging_hours));

  const label = (r: RiderRow) => `${r.delivery_man_name} · ${r.working_area}`;
  const top = sortBy(active, [{ key: (r) => r.delivered, desc: true }, { key: (r) => r.success_rate, desc: true }]).slice(0, 10);
  const ranked = active.filter((r) => r.orders >= MIN_ORDERS);
  const low = sortBy(ranked, [{ key: (r) => r.success_rate }, { key: (r) => r.orders, desc: true }]).slice(0, 10);
  const point = (x: (r: RiderRow) => number) => (r: RiderRow): RiderPoint => ({
    id: r.delivery_man_id, name: r.delivery_man_name, area: r.working_area, x: x(r), y: r.return_ratio,
    orders: r.orders, returned: r.returned, flag: r.q5_flag,
  });
  const corr = active.length > 2 ? correlation(active.map((r) => r.tenure_days), active.map((r) => r.return_ratio)) : Number.NaN;
  const corrText = Number.isNaN(corr) ? "nan" : `${corr >= 0 ? "+" : ""}${fixed(corr, 2)}`;
  const flagged = sortBy(t.filter((r) => r.q5_flag), [{ key: (r) => r.return_ratio, desc: true }]);

  return (
    <>
      {header}
      <KpiRow items={[
        { label: "Delivery Men", value: fmtInt(active.length), icon: "user",
          meter: <KpiMeter num={active.length} den={roster.length} color="var(--cb-highlight)" what="Delivery men with orders (of the roster)" />,
          foot: `with orders · ${roster.length} on the roster` },
        { label: "Assigned Orders", value: fmtInt(assigned), icon: "box", foot: <><b>{fixed(assigned / active.length, 1)}</b> per active rider</> },
        { label: "Delivered", value: fmtInt(nDelivered), icon: "check", swatch: "var(--cb-delivered)",
          meter: <KpiMeter num={nDelivered} den={assigned} color="var(--cb-delivered)" what="Delivered of assigned orders" delay={440} />,
          foot: <>Success rate <b>{fmtPct(assigned ? nDelivered / assigned : Number.NaN)}</b></> },
        { label: "Returned", value: fmtInt(nReturned), icon: "undo", swatch: "var(--cb-returned)",
          meter: <KpiMeter num={nReturned} den={assigned} color="var(--cb-returned)" what="Returned of assigned orders" delay={510} />,
          foot: <>Return ratio <b>{fmtPct(assigned ? nReturned / assigned : Number.NaN)}</b> (returned ÷ assigned)</> },
        { label: "Avg Delivery Time", value: fmtHours(deliveredAging), icon: "clock", foot: "Pickup → delivery, delivered orders only" },
        { label: "Q5 Flagged", value: fmtInt(nFlagged), icon: "alert",
          meter: <KpiMeter num={nFlagged} den={roster.length} color="var(--cb-accent)" what="Delivery men meeting both Q5 conditions (of the roster)" delay={650} />,
          foot: "Tenure > 30 days and return ratio > 20%" },
      ]} />
      <div style={{ height: 14 }} />

      <div className="grid gap-3 lg:grid-cols-2">
        <Section index={0} expand title="Top performing delivery men" sub="Most delivered orders (top 10)">
          <HBar hover="delivered" ariaLabel="Top performing delivery men"
            rows={sortBy(top, [{ key: (r) => r.delivered }]).map((r) => ({
              cat: label(r), value: r.delivered, text: `${r.delivered} of ${r.orders} · ${pct0(r.success_rate)}` }))} />
        </Section>
        <Section index={1} expand title="Lowest performing delivery men"
          sub={`Lowest delivery success rate (bottom 10, riders with ≥ ${MIN_ORDERS} orders)`}>
          <HBar hover="success" pct ariaLabel="Lowest performing delivery men"
            rows={sortBy(low, [{ key: (r) => r.success_rate, desc: true }]).map((r) => ({
              cat: label(r), value: r.success_rate, text: `${pct0(r.success_rate)} (${r.delivered} of ${r.orders})` }))} />
        </Section>
      </div>
      <div className="mt-3 grid gap-3 lg:grid-cols-2">
        <Section index={2} expand title="Return ratio comparison" sub="Each dot is a rider. Orange = meets both Q5 conditions">
          <RiderScatter points={active.map(point((r) => r.orders))} xTitle="Assigned orders" yTitle="Return ratio"
            yThreshold={0.2} ariaLabel="Return ratio comparison" />
        </Section>
        <Section index={3} expand title="Tenure analysis" sub="Tenure vs return ratio, with the Q5 thresholds">
          <RiderScatter points={active.map(point((r) => r.tenure_days))} xTitle="Tenure (days)" yTitle="Return ratio"
            yThreshold={0.2} xThreshold={30} ariaLabel="Tenure analysis" />
        </Section>
      </div>
      <div style={{ height: 12 }} />
      <Note>Tenure is context, not a quality score. Across active riders the correlation between tenure and return ratio is <b>{corrText}</b>, so longer service alone does not indicate better or worse performance. 22 orders in the data were picked up before their rider&apos;s joining_date; they are kept as recorded.</Note>
      <div style={{ height: 14 }} />
      <Section index={4} title="Delivery man ranking" sub="Rank by delivered orders, then success rate; ties share a rank">
        <DataTable search exportName="delivery_man_performance" height={560} toggle={{ label: "Show only Q5-flagged delivery men", key: "q5_flag" }}
          columns={[
            { key: "rank", label: "Rank", kind: "int" }, { key: "delivery_man_id", label: "ID", kind: "id" },
            { key: "delivery_man_name", label: "Name" }, { key: "working_area", label: "Working area" },
            { key: "joining_date", label: "Joined", kind: "dt" }, { key: "tenure_days", label: "Tenure (days)", kind: "int" },
            { key: "orders", label: "Orders", kind: "int" }, { key: "delivered", label: "Delivered", kind: "int" },
            { key: "returned", label: "Returned", kind: "int" }, { key: "lost", label: "Lost", kind: "int" },
            { key: "success_rate", label: "Success rate", kind: "pctbar" },
            { key: "return_ratio", label: "Return ratio", kind: "pctbar", help: "Returned ÷ assigned" },
            { key: "sla_breaches", label: "SLA breaches", kind: "int" }, { key: "avg_aging_hours", label: "Avg aging (h)", kind: "num" },
            { key: "q5_flag", label: "Q5 flag", kind: "bool", help: "Tenure > 30 days and return ratio > 20% (all orders)" },
          ]}
          rows={t.map((r) => ({
            rank: r.rank, delivery_man_id: r.delivery_man_id, delivery_man_name: r.delivery_man_name, working_area: r.working_area,
            joining_date: r.joining_date, tenure_days: r.tenure_days, orders: r.orders, delivered: r.delivered, returned: r.returned,
            lost: r.lost, success_rate: r.success_rate, return_ratio: r.return_ratio, sla_breaches: r.sla_breaches,
            avg_aging_hours: r.avg_aging_hours, q5_flag: r.q5_flag,
          }))} />
      </Section>
      {flagged.length > 0 && (
        <Insight text={`**${flagged.length} of ${roster.length} delivery men** meet the Q5 conditions on the full dataset. The highest return ratio among them is **${fmtPct(flagged[0].return_ratio)}** (${flagged[0].delivery_man_name}, ${flagged[0].working_area}).`} />
      )}
    </>
  );
}
