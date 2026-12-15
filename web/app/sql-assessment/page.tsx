/**
 * Page 6 - SQL Assessment: the six questions (views/sql_assessment.py). Every result was produced by
 * running the query text shown, unchanged, on PostgreSQL (PGlite, scripts/run_sql.ts) against the same
 * data; tests compare each result with what the original app got from Neon. Nothing is typed in by hand.
 */
import type { Metadata } from "next";
import { ChevronRight } from "lucide-react";
import results from "@/data/sql_results.json";
import { Tabs } from "@/components/controls";
import { DataTable, type Column } from "@/components/data-table";
import { Section } from "@/components/section";
import { SqlEditor } from "@/components/sql-editor";
import { Insight, Note, PageHeader, RateRows, Rich, Segmented } from "@/components/ui";
import { QUESTIONS, resultMap, tokenize, type QuestionResult, type Result } from "@/lib/core/sql";
import { comma } from "@/lib/core/format";

export const metadata: Metadata = { title: "SQL Assessment" };
const Q = results.questions as unknown as Record<string, QuestionResult>;

function Code({ sql }: { sql: string }) {
  return (
    <pre className="cb-code">
      {tokenize(sql).map((t, i) => (t.t === "x" ? t.v : <span key={i} className={t.t}>{t.v}</span>))}
    </pre>
  );
}

function ResultTable({ r, name }: { r: Result; name: string }) {
  const cols: Column[] = r.columns.map((c, i) => ({
    key: c, label: c, kind: r.rows.some((row) => typeof row[i] === "boolean") ? "bool"
      : r.rows.length && r.rows.every((row) => typeof row[i] === "number" || row[i] === null) ? "id" : "text",
  }));
  return (
    <DataTable height={420} exportName={name} caption={`${comma(r.rows.length)} row(s)`} columns={cols}
      rows={r.rows.map((row) => Object.fromEntries(r.columns.map((c, i) => [c, row[i]])))} />
  );
}

export default function Page() {
  const res = Object.fromEntries(QUESTIONS.map((q) => [q.qid, resultMap(Q[q.qid])]));
  const get = (qid: string, key: string, col: string) => res[qid]?.[key]?.[0]?.[col] ?? null;
  const q1c = res.Q1.q1c ?? [];
  const summary = [
    ["Q1", "Overall delivery success rate", `${get("Q1", "q1a", "delivery_success_rate_pct")}%`],
    ["Q1", "Daily average return ratio", `${get("Q1", "q1b", "daily_avg_return_ratio_pct")}%`],
    ["Q1", "Orders that breached SLA", String(q1c.filter((r) => r.route_type === "All orders").reduce((s, r) => s + Number(r.sla_breached), 0))],
    ["Q2", "Customers with > 1 delivered order in the last 7 days", String(get("Q2", "q2a", "customers_gt1_delivered"))],
    ["Q3", "Customers with a delivery outside their registered city", String(get("Q3", "q3a", "customers_mismatch_delivered"))],
    ["Q4", "Rider rows ranked in the top 3 per city", String(res.Q4.q4?.length ?? 0)],
    ["Q5", "Delivery men with tenure > 30 days and return ratio > 20%", String(res.Q5.q5?.length ?? 0)],
    ["Q6", "City Change orders / ultimately returned", `${get("Q6", "q6b", "city_change_orders")} / ${get("Q6", "q6b", "returned_orders")}`],
  ].map(([Question, Measure, Answer]) => ({ Question, Measure, Answer }));

  const a = res.Q1.q1a[0], b = res.Q1.q1b[0], allr = q1c.find((r) => r.route_type === "All orders")!, q6 = res.Q6.q6b[0];

  return (
    <div className="cb-page">
      <PageHeader eyebrow="Assessment" title="SQL Assessment · Q1–Q6" chip="Read-only · SELECT only" icon="database"
        subtitle="The six assessment questions, each with its assumptions, the exact SQL query, the result and what it means."
        facts={[
          { icon: "database", text: "Every result comes from running the query shown on **PostgreSQL**" },
          { icon: "check", text: "Same data as the dashboard · nothing is hardcoded" },
        ]} />
      <Section index={0} title="Answers at a glance" sub="Pulled from the query results below">
        <DataTable columns={[{ key: "Question", label: "Question" }, { key: "Measure", label: "Measure" }, { key: "Answer", label: "Answer" }]}
          rows={summary} />
      </Section>
      <div style={{ height: 16 }} />
      <Tabs labels={QUESTIONS.map((q) => `${q.qid} · ${q.short}`)}>
        {QUESTIONS.map((q) => (
          <div key={q.qid} style={{ display: "grid", gap: 12 }}>
            <h2 style={{ fontSize: "1.1rem", fontWeight: 650 }}>{q.qid}. {q.title}</h2>
            <p style={{ fontSize: 14, color: "var(--cb-text-2)" }}><b style={{ color: "var(--cb-text)" }}>Question.</b> {q.question}</p>
            <details className="cb-details">
              <summary><ChevronRight aria-hidden /> Assumptions and calculation notes</summary>
              <ul className="cb-details-body" style={{ listStyle: "disc", paddingLeft: 30, display: "grid", gap: 4 }}>
                {q.assumptions.map((x) => <li key={x}><Rich text={x} /></li>)}
              </ul>
            </details>
            <div>
              <div style={{ fontSize: 14, fontWeight: 600 }}>Interpretation</div>
              {q.interpret(res[q.qid]).map((line) => <Insight key={line} text={line} />)}
            </div>
            {q.qid === "Q1" && (
              <Section expand fit title="Result shares" sub="Drawn from the query results on this tab">
                <RateRows noun="" decimals={2} color="var(--cb-accent)" rows={[
                  { label: "Delivery success rate (Q1A)", num: Number(a.delivered_orders), den: Number(a.total_orders), color: "var(--cb-delivered)" },
                  { label: "Daily average return ratio (Q1B)", frac: Number(b.daily_avg_return_ratio_pct) / 100,
                    detail: `mean of ${b.days_with_orders} daily ratios`, color: "var(--cb-returned)" },
                  { label: "Orders that breached their SLA (Q1C)", num: Number(allr.sla_breached), den: Number(allr.orders), color: "var(--cb-accent)" },
                ]} />
              </Section>
            )}
            {q.qid === "Q6" && (
              <Section expand fit title="Result shares" sub="Drawn from the query results on this tab">
                <div className="cb-panel-label">Final status of City Change orders (Q6B)</div>
                <Segmented total={Number(q6.city_change_orders)} segments={[
                  { label: "Delivered", count: Number(q6.delivered_orders), color: "var(--cb-delivered)" },
                  { label: "Returned", count: Number(q6.returned_orders), color: "var(--cb-returned)" },
                  { label: "Lost", count: Number(q6.lost_orders), color: "var(--cb-lost)" },
                ]} />
              </Section>
            )}
            {Q[q.qid].parts.map((p) => (
              <Section key={p.key} title={`${p.key.toUpperCase()} · ${p.title}`}>
                <div className="grid gap-4 xl:grid-cols-[1fr_1.1fr]">
                  <div style={{ minWidth: 0 }}>
                    <Code sql={p.sql} />
                    <SqlEditor sql={p.sql} filename={`${q.qid.toLowerCase()}_${p.key}.sql`} />
                  </div>
                  <div style={{ minWidth: 0 }}><ResultTable r={p.result} name={`${q.qid}_${p.key}_result`} /></div>
                </div>
              </Section>
            ))}
          </div>
        ))}
      </Tabs>
      <div style={{ height: 16 }} />
      <Note>Query files live in <code>sql/q1…q6*.sql</code> and are shown here unchanged. They ran on {results.engine},
        loaded with the same rows as the dashboard; tests check that every result equals the result the original Streamlit app got
        from Neon PostgreSQL. The dashboard pages use the same rules through the order facts and <code>lib/core/calc.ts</code>;
        tests confirm the two agree.</Note>
    </div>
  );
}
