"""Cached reads from PostgreSQL and the filter model shared by every page.

Data volumes are small (700 orders, 4,052 logs), so each table is read once per cache
period and filtered in memory. The refresh button calls `clear_cache()`.
"""
from __future__ import annotations

from dataclasses import dataclass
from datetime import datetime

import pandas as pd
import streamlit as st

from config.database import read_sql, server_info
from config.settings import CACHE_TTL_SECONDS

FACT_SQL = "SELECT * FROM vw_order_facts ORDER BY order_id"


@st.cache_data(ttl=CACHE_TTL_SECONDS, show_spinner="Loading orders from PostgreSQL …")
def load_order_facts() -> pd.DataFrame:
    df = read_sql(FACT_SQL)
    for c in ("order_pickup_date", "order_delivery_date"):
        df[c] = pd.to_datetime(df[c])
    df["closure_date"] = pd.to_datetime(df["closure_date"])
    df["aging_hours"] = df["aging_hours"].astype(float)
    df["sla_hours"] = df["sla_hours"].astype(int)
    df["sla_breached"] = df["sla_breached"].astype(bool)
    df["has_city_change"] = df["has_city_change"].astype(bool)
    return df


@st.cache_data(ttl=CACHE_TTL_SECONDS, show_spinner=False)
def load_delivery_men() -> pd.DataFrame:
    df = read_sql("SELECT id, name, working_area, joining_date FROM delivery_men ORDER BY id")
    df["joining_date"] = pd.to_datetime(df["joining_date"])
    return df


@st.cache_data(ttl=CACHE_TTL_SECONDS, show_spinner=False)
def load_customers() -> pd.DataFrame:
    return read_sql("SELECT id, name, address FROM customers ORDER BY id")


@st.cache_data(ttl=CACHE_TTL_SECONDS, show_spinner=False)
def load_city_change_events() -> pd.DataFrame:
    df = read_sql("SELECT order_id, city_change_time, from_city, to_city, city_change_reason "
                  "FROM vw_city_change_events ORDER BY order_id")
    df["city_change_time"] = pd.to_datetime(df["city_change_time"])
    return df


@st.cache_data(ttl=CACHE_TTL_SECONDS, show_spinner=False)
def load_table_counts() -> pd.DataFrame:
    return read_sql("""
        SELECT 'customers' AS table_name, COUNT(*) AS rows FROM customers
        UNION ALL SELECT 'delivery_men', COUNT(*) FROM delivery_men
        UNION ALL SELECT 'orders', COUNT(*) FROM orders
        UNION ALL SELECT 'order_logs', COUNT(*) FROM order_logs""")


@st.cache_data(ttl=CACHE_TTL_SECONDS, show_spinner=False)
def load_last_import() -> pd.DataFrame:
    return read_sql("SELECT imported_at, row_counts FROM import_runs ORDER BY run_id DESC LIMIT 1")


@st.cache_data(ttl=60, show_spinner=False)
def connection_status() -> dict:
    """Ping the database. Never raises; returns {'ok': bool, ...safe facts}."""
    from config.database import safe_error
    try:
        info = server_info()
        info["ok"] = True
        return info
    except Exception as exc:
        return {"ok": False, "error": safe_error(exc)}


def clear_cache() -> None:
    st.cache_data.clear()
    st.session_state["last_refresh"] = datetime.now()


def last_refresh() -> datetime:
    return st.session_state.setdefault("last_refresh", datetime.now())


# ------------------------------------------------------------------ filters
@dataclass
class OrderFilter:
    start: pd.Timestamp | None = None          # closure date (order_delivery_date), inclusive
    end: pd.Timestamp | None = None            # inclusive
    cities: tuple[str, ...] = ()               # delivery_city
    statuses: tuple[str, ...] = ()             # order_status
    pickup_cities: tuple[str, ...] = ()

    def apply(self, facts: pd.DataFrame) -> pd.DataFrame:
        f = facts
        if self.start is not None:
            f = f[f["closure_date"] >= pd.Timestamp(self.start)]
        if self.end is not None:
            f = f[f["closure_date"] <= pd.Timestamp(self.end)]
        if self.cities:
            f = f[f["delivery_city"].isin(self.cities)]
        if self.pickup_cities:
            f = f[f["pickup_city"].isin(self.pickup_cities)]
        if self.statuses:
            f = f[f["order_status"].isin(self.statuses)]
        return f
