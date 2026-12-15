/** Composite server-rendered panels shared by several pages. */
import { kpis, routeBreaches } from "@/lib/core/calc";
import type { Fact } from "@/lib/core/dataset";
import { RateRows, Segmented, type RateRow } from "./ui";

/**
 * Two parts-of-a-whole views of an order set, side by side (components/progress.outcome_sla_panel):
 * the final-status mix as one segmented bar, and the SLA breach share for each route type.
 */
export function OutcomeSla({ facts, statusLabel = "Final status" }: { facts: Fact[]; statusLabel?: string }) {
  const k = kpis(facts);
  const routes = new Map(routeBreaches(facts).map((r) => [r.route_type, r]));
  const rows: RateRow[] = [];
  for (const [rt, label] of [["Same City", "Same city · 24 h SLA"], ["Outside City", "Outside city · 48 h SLA"]] as const) {
    const r = routes.get(rt);
    if (r) rows.push({ label, num: r.sla_breaches, den: r.orders });
  }
  rows.push({ label: "All orders", num: k.sla_breaches, den: k.total_orders, total: true });
  return (
    <div className="grid gap-x-10 gap-y-4 md:grid-cols-[1.2fr_1fr]">
      <div>
        <div className="cb-panel-label">{statusLabel}</div>
        <Segmented total={k.total_orders} segments={[
          { label: "Delivered", count: k.delivered, color: "var(--cb-delivered)" },
          { label: "Returned", count: k.returned, color: "var(--cb-returned)" },
          { label: "Lost", count: k.lost, color: "var(--cb-lost)" },
        ]} />
      </div>
      <div><RateRows rows={rows} color="var(--cb-accent)" /></div>
    </div>
  );
}
