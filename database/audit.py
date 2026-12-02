"""Phase 1: dataset audit. Reads the four Excel files (read-only) and writes docs/AUDIT_REPORT.md.

Usage:  python -m database.audit
"""
from __future__ import annotations

import sys
from datetime import datetime

import pandas as pd

from config.settings import DOCS_DIR, SOURCE_FILES
from utils import calculations as calc
from utils.validators import blocking_failures, run_all_checks


def load_excel() -> dict[str, pd.DataFrame]:
    return {name: pd.read_excel(path) for name, path in SOURCE_FILES.items()}


def md_table(df: pd.DataFrame) -> str:
    cols = [str(c) for c in df.columns]
    lines = ["| " + " | ".join(cols) + " |", "|" + "|".join("---" for _ in cols) + "|"]
    for row in df.itertuples(index=False):
        lines.append("| " + " | ".join(str(v) for v in row) + " |")
    return "\n".join(lines)


def build_report(frames: dict[str, pd.DataFrame]) -> tuple[str, list]:
    checks = run_all_checks(frames)
    o, lg, c, dm = frames["orders"], frames["order_logs"], frames["customers"], frames["delivery_men"]
    out = [f"# Dataset Audit Report\n\nGenerated {datetime.now():%Y-%m-%d %H:%M} by `python -m database.audit` "
           "from the four source workbooks in `data/`. The files are read only; nothing is changed.\n"]

    out.append("## 1. Row and column counts\n")
    out.append(md_table(pd.DataFrame(
        [(n, len(df), df.shape[1], SOURCE_FILES[n].name) for n, df in frames.items()],
        columns=["dataset", "rows", "columns", "file"])))

    out.append("\n## 2. Data types\n")
    rows = [(n, col, str(dt)) for n, df in frames.items() for col, dt in df.dtypes.items()]
    out.append(md_table(pd.DataFrame(rows, columns=["dataset", "column", "pandas dtype"])))

    out.append("\n## 3. Missing values and duplicates\n")
    rows = []
    for n, df in frames.items():
        rows.append((n, int(df.isna().sum().sum()), int(df.duplicated().sum()),
                     int(df.iloc[:, 0].duplicated().sum())))
    out.append(md_table(pd.DataFrame(rows, columns=["dataset", "missing cells", "duplicate rows",
                                                    "duplicate primary keys"])))

    out.append("\n## 4. Validation checks\n")
    out.append(md_table(pd.DataFrame(
        [("PASS" if k.passed else ("FAIL" if k.severity == "error" else "NOTE"), k.name, k.detail,
          ", ".join(map(str, k.sample)) or "–") for k in checks],
        columns=["result", "check", "detail", "sample ids"])))

    out.append("\n## 5. Date ranges\n")
    rows = [("delivery_men.joining_date", dm.joining_date.min(), dm.joining_date.max()),
            ("orders.order_pickup_date", o.order_pickup_date.min(), o.order_pickup_date.max()),
            ("orders.order_delivery_date", o.order_delivery_date.min(), o.order_delivery_date.max()),
            ("order_logs.log_creation_time", lg.log_creation_time.min(), lg.log_creation_time.max())]
    out.append(md_table(pd.DataFrame(rows, columns=["column", "min", "max"])))

    out.append("\n## 6. Status distribution\n")
    s = o.order_status.value_counts().rename_axis("order_status").reset_index(name="orders")
    s["share"] = (s["orders"] / len(o)).map(lambda v: f"{v:.2%}")
    out.append(md_table(s))
    out.append("\nLog statuses (`order_logs.current_status`; these are events, not orders):\n")
    out.append(md_table(lg.current_status.value_counts().rename_axis("current_status").reset_index(name="log rows")))

    out.append("\n## 7. City distribution\n")
    cities = sorted(set(o.pickup_city) | set(o.delivery_city))
    reg = c.address.map(calc.extract_city)
    cd = pd.DataFrame({"city": cities})
    cd["pickup orders"] = cd.city.map(o.pickup_city.value_counts()).fillna(0).astype(int)
    cd["delivery orders"] = cd.city.map(o.delivery_city.value_counts()).fillna(0).astype(int)
    cd["registered customers"] = cd.city.map(reg.value_counts()).fillna(0).astype(int)
    cd["delivery men (working_area)"] = cd.city.map(dm.working_area.value_counts()).fillna(0).astype(int)
    out.append(md_table(cd))
    out.append(f"\n{len(cities)} cities appear in orders. Same-city orders: "
               f"{int((o.pickup_city == o.delivery_city).sum())}; outside-city: "
               f"{int((o.pickup_city != o.delivery_city).sum())}.")

    out.append("\n## 8. Customer address structure\n")
    parts = c.address.str.split(",").map(len)
    out.append(f"All {len(c)} addresses split into {sorted(parts.unique().tolist())} comma-separated part(s). "
               f"Malformed (not exactly 3 non-empty parts): {int(reg.isna().sum())}. "
               f"Customers with at least one order: {o.customer_id.nunique()} of {len(c)}.")

    out.append("\n## 9. City Change events\n")
    is_cc = lg.description.map(calc.is_city_change)
    cc = calc.city_change_orders(lg)
    hold = lg[lg.current_status == "Hold"]
    out.append(f"* Hold log rows: {len(hold)}, of which City Change: {int(is_cc.sum())}; the rest are "
               f"`{', '.join(sorted(set(hold.description[~hold.description.map(calc.is_city_change)])))}`.\n"
               f"* City Change log rows: {int(is_cc.sum())}; distinct orders: {lg[is_cc].order_id.nunique()}.\n"
               f"* Orders with more than one City Change log: "
               f"{int((lg[is_cc].groupby('order_id').size() > 1).sum())}.\n"
               f"* Unparseable City Change descriptions: {int(cc.city_change_reason.isna().sum())}.")
    m = cc.merge(o[["order_id", "delivery_city", "order_status"]], on="order_id")
    out.append(f"* `orders.delivery_city` equals the City Change *to* city for "
               f"{int((m.to_city == m.delivery_city).sum())} / {len(m)} orders (it is the final city).\n")
    out.append(md_table(cc.city_change_reason.value_counts().rename_axis("reason").reset_index(name="orders")))
    out.append("\nFinal status of City Change orders:\n")
    out.append(md_table(m.order_status.value_counts().rename_axis("order_status").reset_index(name="orders")))

    out.append("\n## 10. Issues and resolutions\n")
    fails = [k for k in checks if not k.passed]
    if not fails:
        out.append("No issues found. No rows were removed, changed or filled.")
    for k in fails:
        out.append(f"* **{k.name}** — {k.detail}. "
                   + ("Blocks the import until resolved." if k.severity == "error"
                      else "Reported for information; data loaded unchanged."))
    return "\n".join(out) + "\n", checks


def main() -> int:
    frames = load_excel()
    report, checks = build_report(frames)
    DOCS_DIR.mkdir(exist_ok=True)
    (DOCS_DIR / "AUDIT_REPORT.md").write_text(report, encoding="utf-8")
    print(report)
    bad = blocking_failures(checks)
    print(f"\n{sum(k.passed for k in checks)}/{len(checks)} checks passed; {len(bad)} blocking failures.")
    return 1 if bad else 0


if __name__ == "__main__":
    sys.exit(main())
