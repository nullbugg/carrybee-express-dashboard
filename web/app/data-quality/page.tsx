/** Page 7 - Data Quality / About: integrity checks, methodology and definitions (views/data_quality.py). */
import type { Metadata } from "next";
import { ChevronRight } from "lucide-react";
import results from "@/data/sql_results.json";
import { Tabs } from "@/components/controls";
import { DataTable } from "@/components/data-table";
import { Section } from "@/components/section";
import { KpiMeter, KpiRow, Note, PageHeader, Segmented } from "@/components/ui";
import { rowsOf, type Result } from "@/lib/core/sql";
import { fmtInt } from "@/lib/core/format";
import { sourceMeta } from "@/lib/data";

export const metadata: Metadata = { title: "Data Quality / About" };

const md = (s: string) => s.split(/(`[^`]+`|\*\*[^*]+\*\*)/g).map((x, i) =>
  x.startsWith("`") ? <code key={i}>{x.slice(1, -1)}</code> : x.startsWith("**") ? <b key={i}>{x.slice(2, -2)}</b> : x);

function Table2({ head, rows }: { head: [string, string]; rows: [string, string][] }) {
  return (
    <div className="cb-table-wrap"><table className="cb-table">
      <thead><tr><th>{head[0]}</th><th>{head[1]}</th></tr></thead>
      <tbody>{rows.map(([a, b]) => <tr key={a}><td>{md(a)}</td><td className="wrap">{md(b)}</td></tr>)}</tbody>
    </table></div>
  );
}

export default function Page() {
  const q = results.quality;
  const checks = rowsOf(q.checks as Result).map((r) => ({
    ...r, result: r.failing_rows === 0 ? "PASS" : r.severity === "info" ? "NOTE" : "FAIL",
  }));
  const fails = checks.filter((c) => c.result === "FAIL").length, notes = checks.filter((c) => c.result === "NOTE").length;
  const passes = checks.length - fails - notes;
  const counts = Object.fromEntries(rowsOf(q.counts as Result).map((r) => [r.table_name as string, Number(r.rows)]));
  const missing = rowsOf(q.missing as Result);
  const perTable = [...new Set(missing.map((m) => m.table_name as string))].map((t) => ({
    table_name: t, missing: missing.filter((m) => m.table_name === t).reduce((s, m) => s + Number(m.missing), 0),
  }));

  return (
    <div className="cb-page">
      <PageHeader eyebrow="Trust" title="Data Quality & About" icon="shield"
        subtitle="Integrity checks on the source data, the definitions behind every KPI, and how this dashboard was built."
        facts={[
          { icon: "database", text: "Checks ran on **PostgreSQL** against the dashboard's own data" },
          { icon: "shield", text: "Source files loaded unchanged · nothing deleted, filled or corrected" },
        ]} />
      <KpiRow items={[
        { label: "customers", value: fmtInt(counts.customers), icon: "user", foot: "rows" },
        { label: "delivery_men", value: fmtInt(counts.delivery_men), icon: "user", foot: "rows" },
        { label: "orders", value: fmtInt(counts.orders), icon: "box", foot: "rows" },
        { label: "order_logs", value: fmtInt(counts.order_logs), icon: "calendar", foot: "rows (events, not orders)" },
        { label: "Integrity Checks", value: `${passes}/${checks.length} pass`, icon: "check", count: null,
          meter: <KpiMeter num={passes} den={checks.length} color="var(--cb-good-text)" what="Integrity checks passed" />,
          foot: <><b>{fails}</b> failures · <b>{notes}</b> documented notes</> },
      ]} />
      <div style={{ height: 14 }} />
      <div className="grid gap-3 lg:grid-cols-[1.5fr_1fr]">
        <Section index={0} expand title="Integrity checks" sub="database/validation.sql · failing_rows = 0 is a pass">
          <Segmented unit="checks" total={checks.length} segments={[
            { label: "Pass", count: passes, color: "var(--cb-good-text)" },
            { label: "Note", count: notes, color: "var(--cb-warn-text)" },
            { label: "Fail", count: fails, color: "var(--cb-bad-text)" },
          ]} />
          <DataTable exportName="integrity_checks" height={705} columns={[
            { key: "n", label: "#", kind: "int" }, { key: "result", label: "Result" }, { key: "check_name", label: "Check", wrap: true },
            { key: "failing_rows", label: "Failing rows", kind: "int" }, { key: "severity", label: "Severity" },
          ]} rows={checks} />
        </Section>
        <div style={{ display: "grid", gap: 12, alignContent: "start" }}>
          <Section index={1} title="Missing values" sub="NULL or blank cells per table">
            <DataTable columns={[{ key: "table_name", label: "Table" }, { key: "missing", label: "Missing cells", kind: "int" }]} rows={perTable} />
            <details className="cb-details" style={{ marginTop: 10 }}>
              <summary><ChevronRight aria-hidden /> Per column</summary>
              <div className="cb-details-body">
                <DataTable height={360} columns={[{ key: "table_name", label: "table_name" }, { key: "column_name", label: "column_name" },
                  { key: "missing", label: "missing", kind: "int" }]} rows={missing} />
              </div>
            </details>
          </Section>
          <Section index={2} title="Duplicates" sub="Repeated primary keys, and rows identical apart from the key">
            <DataTable columns={[{ key: "table_name", label: "Table" }, { key: "duplicate_primary_keys", label: "Duplicate keys", kind: "int" },
              { key: "duplicate_rows_excluding_key", label: "Identical rows (excl. key)", kind: "int" }]} rows={rowsOf(q.duplicates as Result)} />
          </Section>
          <Section index={3} title="Data source">
            <DataTable columns={[{ key: "Item", label: "Item" }, { key: "Value", label: "Value", wrap: true }]} rows={[
              { Item: "Storage", Value: "Static JSON bundled with the app (no database, no connection, no credentials)" },
              { Item: "Built from", Value: "data/customers.xlsx, delivery_men.xlsx, orders.xlsx, order_logs.xlsx (unchanged)" },
              { Item: "SQL engine for Q1–Q6 and checks", Value: results.engine },
              ...Object.entries(sourceMeta.source).map(([t, s]) => ({ Item: `SHA-256 ${t}.xlsx`, Value: s.sha256 })),
            ]} />
          </Section>
        </div>
      </div>
      <div style={{ height: 12 }} />
      <Note><b>Notes explained.</b> 22 orders were picked up before the assigned rider&apos;s joining_date (check 18). The data is used as recorded; it affects how tenure in Q5 should be read, not the counts.</Note>
      <div style={{ height: 16 }} />
      <Section index={4}>
        <Tabs labels={["Methodology", "KPI definitions", "SLA & business rules", "Technology"]}>
          <ol style={{ listStyle: "decimal", paddingLeft: 22, display: "grid", gap: 8, fontSize: 14, color: "var(--cb-text-2)" }}>
            <li>{md("**Audit** – the four Excel files were profiled: types, missing values, duplicates, keys, foreign keys, statuses, date order, address structure, City Change events.")}</li>
            <li>{md("**Convert** – `web/scripts/convert_excel.py` reads the files with pandas (the same reader as the original PostgreSQL import) and writes compact JSON (`web/data/*.json`): every record and column 1:1, timestamps to the second, plus the SHA-256 of each source file. The original version of this dashboard loaded the same rows into PostgreSQL in one transaction.")}</li>
            <li>{md("**Model** – raw tables keep the source columns and values. Two derived views of the original schema are rebuilt in `lib/core/dataset.ts`: one parsed City Change per order (`vw_city_change_events`) and one row per order with aging, SLA and City Change flags (`vw_order_facts`).")}</li>
            <li>{md("**Analyse** – the six assessment queries (`sql/`) and `database/validation.sql` run unchanged on PostgreSQL (PGlite) over the same rows (`web/scripts/run_sql.ts`); dashboard pages compute on the server with the same rules (`lib/core/calc.ts`). Automated tests check every order fact, KPI, table and SQL result against the original app's output from Neon.")}</li>
          </ol>
          <Table2 head={["KPI", "Definition"]} rows={[
            ["Total orders", "Distinct `order_id` in `orders` (log rows are never counted as orders)"],
            ["Delivered / Returned / Lost", "Orders whose final `order_status` is Delivery / Return / Lost"],
            ["Delivery success rate", "Delivered ÷ all orders"], ["Return rate", "Returned ÷ all orders"],
            ["Daily return ratio", "Returns closed that day ÷ orders closed that day"],
            ["Daily average return ratio", "Mean of the daily ratios over days with ≥ 1 order"],
            ["Aging hours", "`order_delivery_date − order_pickup_date`"],
            ["SLA breach", "Aging > 24 h (same city) or > 48 h (outside city)"], ["SLA breach rate", "Breaches ÷ all orders"],
            ["Rider return ratio", "Rider's returned orders ÷ rider's assigned orders"],
            ["Tenure", "Latest `order_delivery_date` (as a date) − `joining_date`, in days"],
            ["City Change orders", "Distinct orders with a log whose description contains \"City Change\""],
            ["Zero denominators", "Ratios with a zero denominator are shown as “–”, never as 0 %"],
          ]} />
          <ul style={{ listStyle: "disc", paddingLeft: 22, display: "grid", gap: 8, fontSize: 14, color: "var(--cb-text-2)" }}>
            <li>{md("**Same city vs outside city** compares `pickup_city` with the final `delivery_city`. For City Change orders that is the new city (verified: the \"to\" city equals `orders.delivery_city` for every City Change order).")}</li>
            <li>{md("**The SLA clock** starts at pickup (`order_pickup_date` = the *Picked* log for every order) and stops at the final outcome (`order_delivery_date` = the last log for every order).")}</li>
            <li>{md("**Return and Lost orders are SLA-checked too.** Their final timestamp is the closure time; a slow return or loss is counted as a breach. The SQL page shows the split by status, so the delivered-only figure is also available.")}</li>
            <li>{md("**Breach is strict**: closing at exactly 24 h 00 m 00 s is within SLA.")}</li>
            <li>{md("**Reporting date** for filters and daily charts is the closure date (`order_delivery_date`).")}</li>
            <li>{md("**\"Last 7 days\"** (Q2) is anchored to the latest `order_delivery_date` because the data is historical.")}</li>
          </ul>
          <Table2 head={["Layer", "Technology"]} rows={[
            ["App", "Next.js (App Router, Server Components), React, TypeScript"],
            ["UI", "Tailwind CSS, Lucide icons, glass design system with Dark / Light themes"],
            ["Charts", "Apache ECharts (canvas), CVD-validated palette"],
            ["Data", "Static JSON converted from the source Excel files; calculations on the server"],
            ["SQL", "The original PostgreSQL queries, run on PGlite (PostgreSQL in WebAssembly) at data-build time"],
            ["Tests", "Vitest: parity with the original app (facts, KPIs, tables, SQL results, number formatting)"],
            ["Hosting", "Vercel (no database, no secrets)"],
          ]} />
        </Tabs>
      </Section>
    </div>
  );
}
