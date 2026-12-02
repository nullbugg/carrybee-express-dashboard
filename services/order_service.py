"""Order-level look-ups (parameterised SQL)."""
from __future__ import annotations

import pandas as pd
import streamlit as st

from config.database import read_sql
from config.settings import CACHE_TTL_SECONDS


@st.cache_data(ttl=CACHE_TTL_SECONDS, show_spinner=False)
def order_logs(order_id: int) -> pd.DataFrame:
    """Every log of one order in chronological order."""
    df = read_sql(
        """SELECT id AS log_id, current_status, description, city,
                  log_creation_time, log_update_time
           FROM order_logs
           WHERE order_id = :order_id
           ORDER BY log_creation_time, id""",
        {"order_id": int(order_id)},
    )
    for c in ("log_creation_time", "log_update_time"):
        df[c] = pd.to_datetime(df[c])
    if len(df):
        start = df["log_creation_time"].iloc[0]
        df["hours_since_created"] = (df["log_creation_time"] - start).dt.total_seconds() / 3600
    return df


def search_orders(facts: pd.DataFrame, text: str) -> pd.DataFrame:
    """Free-text search on order id, customer and delivery man (id or name)."""
    t = (text or "").strip().lower()
    if not t:
        return facts
    cols = ["order_id", "customer_id", "customer_name", "delivery_man_id", "delivery_man_name"]
    hay = facts[cols].astype(str).apply(lambda s: s.str.lower())
    mask = hay.apply(lambda s: s.str.contains(t, regex=False)).any(axis=1)
    return facts[mask]
