"""Load the shared datasets for a page, or show a safe error and stop the page."""
from __future__ import annotations

import pandas as pd
import streamlit as st

from config.database import safe_error
from services import analytics_service as svc


def require(*names: str) -> dict[str, pd.DataFrame]:
    loaders = {"facts": svc.load_order_facts, "riders": svc.load_delivery_men, "customers": svc.load_customers,
               "city_change": svc.load_city_change_events}
    try:
        data = {n: loaders[n]() for n in names}
    except Exception as exc:  # connection or query failure: show a message without secrets
        st.error(f"Could not load data from PostgreSQL. {safe_error(exc)}", icon=":material/cloud_off:")
        st.caption("Check DATABASE_URL in .env (local) or in Streamlit Secrets (cloud), then use Refresh data.")
        st.stop()
    if "facts" in data and data["facts"].empty:
        st.warning("The database is reachable but the orders table is empty. Run `python -m database.import_data`.")
        st.stop()
    return data
