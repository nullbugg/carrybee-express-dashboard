"""City-level performance built on the shared calculation rules."""
from __future__ import annotations

import pandas as pd

from utils.calculations import group_performance


def city_performance(facts: pd.DataFrame) -> pd.DataFrame:
    """Per delivery city: orders, outcomes, success/return/SLA rates, ranked by success rate."""
    perf = group_performance(facts, "delivery_city")
    if perf.empty:
        return perf
    perf = perf.sort_values(["success_rate", "orders"], ascending=[False, False]).reset_index(drop=True)
    perf.insert(0, "rank", range(1, len(perf) + 1))
    return perf


def route_matrix(facts: pd.DataFrame) -> pd.DataFrame:
    """Order counts for each pickup city x delivery city pair."""
    if facts.empty:
        return pd.DataFrame()
    return facts.pivot_table(index="pickup_city", columns="delivery_city", values="order_id",
                             aggfunc="count", fill_value=0)
