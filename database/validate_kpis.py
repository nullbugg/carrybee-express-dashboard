"""Write docs/VALIDATION_REPORT.md: every headline KPI computed three ways.

* Expected   - pandas, straight from the Excel files (independent of the database)
* SQL        - the assessment queries in sql/, run against PostgreSQL
* Dashboard  - utils.calculations on vw_order_facts (what the pages display)

Usage:  python -m database.validate_kpis
"""
from __future__ import annotations

import sys
from datetime import datetime

import pandas as pd

from config.database import read_sql
from config.settings import DOCS_DIR, SOURCE_FILES
from services.sql_service import load_questions
from utils import calculations as calc


def part(qs, qid, key):
    return read_sql(next(p.sql for p in qs[qid].parts if p.key == key))


def main() -> int:
    xl = {n: pd.read_excel(p) for n, p in SOURCE_FILES.items()}
    exp_f = calc.add_order_metrics(xl["orders"])
    ek = calc.kpis(exp_f)
    qs = {q.qid: q for q in load_questions()}
    view = read_sql("SELECT * FROM vw_order_facts")
    view["aging_hours"] = view["aging_hours"].astype(float)
    view["closure_date"] = pd.to_datetime(view["closure_date"])
    dk = calc.kpis(view)
    riders_db = read_sql("SELECT * FROM delivery_men")
    riders_db["joining_date"] = pd.to_datetime(riders_db["joining_date"])
    ref = exp_f["order_delivery_date"].max()

    q1a, q1b, q1c = part(qs, "Q1", "q1a").iloc[0], part(qs, "Q1", "q1b").iloc[0], part(qs, "Q1", "q1c")
    q2a, q3a = part(qs, "Q2", "q2a").iloc[0], part(qs, "Q3", "q3a").iloc[0]
    q4, q5, q6b = part(qs, "Q4", "q4"), part(qs, "Q5", "q5"), part(qs, "Q6", "q6b").iloc[0]
    cc = calc.city_change_orders(xl["order_logs"]).merge(xl["orders"], on="order_id")
    rp_exp = calc.rider_performance(exp_f, xl["delivery_men"], ref)
    rp_dash = calc.rider_performance(view, riders_db, view["order_delivery_date"].max())
    view_cc = view[view["has_city_change"].astype(bool)]

    rows = [
        ("Total orders", ek["total_orders"], int(q1a.total_orders), dk["total_orders"]),
        ("Delivered orders", ek["delivered"], int(q1a.delivered_orders), dk["delivered"]),
        ("Returned orders", ek["returned"], None, dk["returned"]),
        ("Lost orders", ek["lost"], None, dk["lost"]),
        ("Delivery success rate %", round(ek["success_rate"] * 100, 2), float(q1a.delivery_success_rate_pct),
         round(dk["success_rate"] * 100, 2)),
        ("Daily average return ratio %", round(ek["daily_avg_return_ratio"] * 100, 2),
         float(q1b.daily_avg_return_ratio_pct), round(dk["daily_avg_return_ratio"] * 100, 2)),
        ("SLA breaches", ek["sla_breaches"], int(q1c.set_index("route_type").loc["All orders", "sla_breached"]),
         dk["sla_breaches"]),
        ("Q2 customers > 1 delivered (7 days)", len(calc.customers_with_multiple_orders(exp_f, ref)),
         int(q2a.customers_gt1_delivered), len(calc.customers_with_multiple_orders(view, view["order_delivery_date"].max()))),
        ("Q3 customers with city mismatch", calc.city_mismatch(exp_f, xl["customers"])["customer_id"].nunique(),
         int(q3a.customers_mismatch_delivered), int(view[(view.order_status == "Delivery") &
                                                         (view.delivery_city != view.registered_city)].customer_id.nunique())),
        ("Q4 top-3 rows", len(calc.top_n_per_city(exp_f, xl["delivery_men"])), len(q4),
         len(calc.top_n_per_city(view, riders_db))),
        ("Q5 flagged delivery men", int(rp_exp["q5_flag"].sum()), len(q5), int(rp_dash["q5_flag"].sum())),
        ("Q6 City Change orders", cc["order_id"].nunique(), int(q6b.city_change_orders), len(view_cc)),
        ("Q6 City Change orders returned", int((cc.order_status == "Return").sum()), int(q6b.returned_orders),
         int((view_cc.order_status == "Return").sum())),
    ]
    out, ok_all = [], True
    for name, e, s, d in rows:
        vals = [v for v in (s, d) if v is not None]
        ok = all(float(v) == float(e) for v in vals)
        ok_all &= ok
        out.append((name, e, "–" if s is None else s, d, "PASS" if ok else "FAIL"))
    df = pd.DataFrame(out, columns=["KPI", "Expected (pandas on Excel)", "Actual: SQL", "Actual: dashboard", "Status"])
    md = ["# KPI Validation Report", "",
          f"Generated {datetime.now():%Y-%m-%d %H:%M} by `python -m database.validate_kpis` against the configured "
          "database. *Expected* is computed in pandas directly from the four Excel files, without the database. "
          "*SQL* is the assessment query output. *Dashboard* is the code path the pages use (`vw_order_facts` + "
          "`utils/calculations.py`). \"–\" means that KPI is not a direct output of an assessment query.", "",
          "| " + " | ".join(df.columns) + " |", "|" + "---|" * len(df.columns)]
    def cell(v):
        return str(int(v)) if isinstance(v, float) and v.is_integer() else str(v)
    md += ["| " + " | ".join(cell(v) for v in r) + " |" for r in df.itertuples(index=False)]
    md += ["", f"**Result: {int((df.Status == 'PASS').sum())}/{len(df)} KPIs agree across all three paths.**"]
    DOCS_DIR.mkdir(exist_ok=True)
    (DOCS_DIR / "VALIDATION_REPORT.md").write_text("\n".join(md) + "\n", encoding="utf-8")
    print(df.to_string(index=False))
    return 0 if ok_all else 1


if __name__ == "__main__":
    sys.exit(main())
