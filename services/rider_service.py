"""Delivery man performance built on the shared calculation rules."""
from __future__ import annotations

import pandas as pd

from utils.calculations import rider_performance


def reference_date(all_facts: pd.DataFrame) -> pd.Timestamp:
    """Q5 reference: the latest order_delivery_date in the whole dataset (not the filtered view),
    so tenure does not change when filters change."""
    return pd.Timestamp(all_facts["order_delivery_date"].max())


def rider_table(facts: pd.DataFrame, riders: pd.DataFrame, ref: pd.Timestamp) -> pd.DataFrame:
    """Per rider, ranked by delivered orders, then success rate (ties share the lower rank)."""
    t = rider_performance(facts, riders, ref)
    # Delivered count first; success rate (0-1, scaled below 1) only breaks ties between equal counts.
    key = t["delivered"] + t["success_rate"].fillna(0) * 0.999
    t["rank"] = key.rank(method="min", ascending=False).astype(int)
    return t.sort_values(["rank", "delivery_man_id"]).reset_index(drop=True)


def q5_flags(all_facts: pd.DataFrame, riders: pd.DataFrame) -> pd.Series:
    """Q5 condition evaluated on ALL orders (as in sql/q5), indexed by delivery_man_id.
    Filters on a page never change who is flagged."""
    t = rider_performance(all_facts, riders, reference_date(all_facts))
    return t.set_index("delivery_man_id")["q5_flag"]
