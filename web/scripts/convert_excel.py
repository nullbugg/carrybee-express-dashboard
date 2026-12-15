"""Convert the four source workbooks (../data/*.xlsx) into the JSON datasets the web app reads.

    python web/scripts/convert_excel.py            (from the repository root)

The Excel files are only read, never changed. pandas reads them exactly as the original
PostgreSQL importer of the first (Streamlit) version did, so every value matches what that
version had in PostgreSQL. Records and columns are kept 1:1 (no rows dropped, filled or corrected); timestamps
are written as naive "YYYY-MM-DD HH:MM:SS" text (the source has whole seconds only, which is
checked here). Each file is {"columns": [...], "rows": [[...]]}. Output: web/data/{customers,delivery_men,orders,order_logs}.json and meta.json
(row counts and the SHA-256 of each source file), plus a copy of the SQL files the SQL
Assessment and Data Quality pages show (web/data/sql/), so the app has no files outside web/.
"""
from __future__ import annotations

import hashlib
import json
import shutil
import sys
from pathlib import Path

import pandas as pd

ROOT = Path(__file__).resolve().parents[2]
SRC = ROOT / "data"
OUT = ROOT / "web" / "data"
TABLES = {
    "customers": ["id", "name", "address"],
    "delivery_men": ["id", "name", "working_area", "joining_date"],
    "orders": ["order_id", "order_status", "customer_id", "delivery_man_id", "pickup_city", "delivery_city",
               "order_pickup_date", "order_delivery_date"],
    "order_logs": ["id", "order_id", "current_status", "description", "city", "log_creation_time",
                   "log_update_time"],
}
SQL_FILES = ["q1_delivery_sla.sql", "q2_multiple_orders.sql", "q3_city_mismatch.sql", "q4_top_delivery_men.sql",
             "q5_rider_tenure_return.sql", "q6_city_change.sql"]


def value(v):
    if isinstance(v, pd.Timestamp):
        if v.microsecond or v.nanosecond:
            raise SystemExit(f"Sub-second timestamp {v}: the JSON format would lose precision.")
        return v.strftime("%Y-%m-%d %H:%M:%S")
    if hasattr(v, "item"):          # numpy scalar -> Python
        return v.item()
    return v


def main() -> int:
    OUT.mkdir(parents=True, exist_ok=True)
    meta = {"source": {}, "rows": {}}
    for name, cols in TABLES.items():
        path = SRC / f"{name}.xlsx"
        df = pd.read_excel(path)
        if list(df.columns) != cols:
            raise SystemExit(f"{name}: columns {list(df.columns)} differ from {cols}")
        if df.isna().any().any():
            raise SystemExit(f"{name}: missing values; the JSON format expects none (see the audit).")
        rows = [[value(v) for v in r] for r in df.itertuples(index=False, name=None)]
        # Table format {"columns": [...], "rows": [[...], ...]}: the column names once, not per record.
        (OUT / f"{name}.json").write_text(
            json.dumps({"columns": cols, "rows": rows}, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
        meta["rows"][name] = len(rows)
        meta["source"][name] = {"file": f"data/{name}.xlsx",
                                "sha256": hashlib.sha256(path.read_bytes()).hexdigest()}
        print(f"{name}: {len(rows)} rows -> web/data/{name}.json")
    (OUT / "meta.json").write_text(json.dumps(meta, indent=2), encoding="utf-8")
    sql_out = OUT / "sql"
    sql_out.mkdir(exist_ok=True)
    for f in SQL_FILES + ["../database/validation.sql", "../database/schema.sql"]:
        src = (ROOT / "sql" / f).resolve()
        shutil.copyfile(src, sql_out / src.name)
    print(f"meta.json written; {len(SQL_FILES) + 2} SQL files copied to web/data/sql/")
    return 0


if __name__ == "__main__":
    sys.exit(main())
