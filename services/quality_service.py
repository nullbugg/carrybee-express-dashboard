"""Live data-quality checks against PostgreSQL for the Data Quality page."""
from __future__ import annotations

import pandas as pd
import streamlit as st

from config.database import read_sql
from config.settings import CACHE_TTL_SECONDS, DB_DIR
from utils.validators import EXPECTED_COLUMNS, PRIMARY_KEYS


def _strip_comments(sql: str) -> str:
    return "\n".join(line for line in sql.splitlines() if not line.strip().startswith("--"))


@st.cache_data(ttl=CACHE_TTL_SECONDS, show_spinner=False)
def integrity_checks() -> pd.DataFrame:
    df = read_sql(_strip_comments((DB_DIR / "validation.sql").read_text(encoding="utf-8")))
    df["result"] = [("PASS" if f == 0 else ("NOTE" if s == "info" else "FAIL"))
                    for f, s in zip(df["failing_rows"], df["severity"])]
    return df


@st.cache_data(ttl=CACHE_TTL_SECONDS, show_spinner=False)
def missing_values() -> pd.DataFrame:
    """NULL or blank counts per column. Table/column names come from a fixed whitelist."""
    parts = []
    for table, cols in EXPECTED_COLUMNS.items():
        for c in cols:
            blank = f" OR btrim({c}::text) = ''"
            parts.append(f"SELECT '{table}' AS table_name, '{c}' AS column_name, "
                         f"COUNT(*) FILTER (WHERE {c} IS NULL{blank}) AS missing FROM {table}")
    return read_sql(" UNION ALL ".join(parts))


@st.cache_data(ttl=CACHE_TTL_SECONDS, show_spinner=False)
def duplicates() -> pd.DataFrame:
    parts = []
    for table, cols in EXPECTED_COLUMNS.items():
        pk = PRIMARY_KEYS[table]
        non_pk = ", ".join(c for c in cols if c != pk)
        parts.append(
            f"SELECT '{table}' AS table_name, "
            f"(SELECT COUNT(*) - COUNT(DISTINCT {pk}) FROM {table}) AS duplicate_primary_keys, "
            f"(SELECT COALESCE(SUM(n - 1), 0) FROM (SELECT COUNT(*) AS n FROM {table} GROUP BY {non_pk} "
            f"HAVING COUNT(*) > 1) d) AS duplicate_rows_excluding_key")
    return read_sql(" UNION ALL ".join(parts))
