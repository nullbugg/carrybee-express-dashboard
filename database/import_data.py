"""Import the four Excel workbooks into PostgreSQL (Neon or local).

    python -m database.import_data              # create schema, import if the tables are empty
    python -m database.import_data --replace    # reload everything (one transaction)
    python -m database.import_data --check      # validate files and report DB state; write nothing

The whole import runs in a single transaction: either every table is loaded and every
check passes, or nothing is committed. Source values and column names are kept as-is.
"""
from __future__ import annotations

import argparse
import hashlib
import json
import sys

import numpy as np
import pandas as pd
import psycopg

from config.settings import DB_DIR, IMPORT_ORDER, SOURCE_FILES, database_url
from config.database import safe_error
from utils.validators import EXPECTED_COLUMNS, blocking_failures, run_all_checks

FK_CHECKS = {
    "orders.customer_id -> customers.id":
        "SELECT COUNT(*) FROM orders o LEFT JOIN customers c ON c.id = o.customer_id WHERE c.id IS NULL",
    "orders.delivery_man_id -> delivery_men.id":
        "SELECT COUNT(*) FROM orders o LEFT JOIN delivery_men d ON d.id = o.delivery_man_id WHERE d.id IS NULL",
    "order_logs.order_id -> orders.order_id":
        "SELECT COUNT(*) FROM order_logs l LEFT JOIN orders o ON o.order_id = l.order_id WHERE o.order_id IS NULL",
}


def log(msg: str) -> None:
    print(msg, flush=True)


def source_hash() -> str:
    h = hashlib.sha256()
    for name in IMPORT_ORDER:
        h.update(SOURCE_FILES[name].read_bytes())
    return h.hexdigest()


def load_frames() -> dict[str, pd.DataFrame]:
    frames = {}
    for name in IMPORT_ORDER:
        path = SOURCE_FILES[name]
        if not path.exists():
            raise FileNotFoundError(f"Missing source file: {path}")
        frames[name] = pd.read_excel(path)
    return frames


def psycopg_url() -> str:
    url = database_url()
    if not url:
        raise SystemExit("DATABASE_URL is not set. Copy .env.example to .env and fill it in.")
    return url.replace("postgresql+psycopg://", "postgresql://", 1)


def table_counts(cur) -> dict[str, int]:
    counts = {}
    for t in IMPORT_ORDER:
        cur.execute("SELECT to_regclass(%s)", (t,))
        if cur.fetchone()[0] is None:
            counts[t] = -1
        else:
            cur.execute(f"SELECT COUNT(*) FROM {t}")  # t comes from the fixed IMPORT_ORDER list
            counts[t] = cur.fetchone()[0]
    return counts


def _py(value):
    """numpy/pandas scalars -> plain Python values for COPY."""
    if isinstance(value, pd.Timestamp):
        return value.to_pydatetime()
    if isinstance(value, np.generic):
        return value.item()
    return value


def copy_table(cur, name: str, df: pd.DataFrame) -> None:
    cols = EXPECTED_COLUMNS[name]  # fixed, known column names (not user input)
    with cur.copy(f"COPY {name} ({', '.join(cols)}) FROM STDIN") as cp:
        for row in df[cols].itertuples(index=False, name=None):
            cp.write_row([_py(v) for v in row])


def main() -> int:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--replace", action="store_true", help="truncate and reload all four tables")
    ap.add_argument("--check", action="store_true", help="validate and report only; write nothing")
    args = ap.parse_args()

    log("1/5  Reading and validating the Excel files ...")
    frames = load_frames()
    checks = run_all_checks(frames)
    for c in checks:
        if not c.passed:
            log(f"     {'FAIL' if c.severity == 'error' else 'NOTE'}: {c.name} - {c.detail}")
    bad = blocking_failures(checks)
    if bad:
        log(f"     {len(bad)} blocking validation failure(s). Nothing imported.")
        return 1
    log(f"     {sum(c.passed for c in checks)}/{len(checks)} checks passed, no blocking issues.")
    expected = {n: len(df) for n, df in frames.items()}
    digest = source_hash()

    log("2/5  Connecting to PostgreSQL ...")
    try:
        conn = psycopg.connect(psycopg_url(), connect_timeout=15, application_name="carrybee-import")
    except Exception as exc:  # never print the URL
        log(f"     Connection failed: {safe_error(exc)}")
        return 2

    with conn:
        with conn.cursor() as cur:
            cur.execute("SELECT current_database(), split_part(version(), ',', 1)")
            db, ver = cur.fetchone()
            log(f"     Connected to database '{db}' ({ver}).")
            before = table_counts(cur)
            log(f"     Current row counts: {before}")
            if args.check:
                log("     --check: no changes made.")
                conn.rollback()
                return 0

            log("3/5  Applying schema (idempotent) ...")
            cur.execute((DB_DIR / "schema.sql").read_text(encoding="utf-8"))

            populated = {t: n for t, n in table_counts(cur).items() if n > 0}
            if populated and not args.replace:
                cur.execute("SELECT source_hash FROM import_runs ORDER BY run_id DESC LIMIT 1")
                last = cur.fetchone()
                if last and last[0] == digest and table_counts(cur) == expected:
                    log("     Data from these exact files is already imported. Nothing to do.")
                    conn.commit()  # keep schema/view updates
                    return 0
                log(f"     Tables already contain data {populated}. Re-run with --replace to reload.")
                conn.rollback()
                return 3
            if args.replace:
                log("     --replace: truncating existing data inside the transaction ...")
                cur.execute("TRUNCATE order_logs, orders, delivery_men, customers")

            log("4/5  Loading tables (customers -> delivery_men -> orders -> order_logs) ...")
            for name in IMPORT_ORDER:
                copy_table(cur, name, frames[name])
                log(f"     {name}: {len(frames[name])} rows copied")

            log("5/5  Verifying ...")
            after = table_counts(cur)
            ok = True
            for t in IMPORT_ORDER:
                match = after[t] == expected[t]
                ok &= match
                log(f"     {'OK ' if match else 'BAD'} {t}: {after[t]} rows (expected {expected[t]})")
            for label, sql in FK_CHECKS.items():
                cur.execute(sql)
                orphans = cur.fetchone()[0]
                ok &= orphans == 0
                log(f"     {'OK ' if orphans == 0 else 'BAD'} FK {label}: {orphans} orphans")
            cur.execute("SELECT COUNT(*), COUNT(DISTINCT order_id) FROM vw_order_facts")
            n, d = cur.fetchone()
            ok &= n == d == expected["orders"]
            log(f"     {'OK ' if n == d == expected['orders'] else 'BAD'} vw_order_facts: {n} rows, {d} distinct orders")
            if not ok:
                conn.rollback()
                log("     Verification failed. Transaction rolled back; database unchanged.")
                return 4
            cur.execute("INSERT INTO import_runs (source_hash, row_counts) VALUES (%s, %s)",
                        (digest, json.dumps(after)))
        conn.commit()
    log("Import committed successfully.")
    return 0


if __name__ == "__main__":
    sys.exit(main())
