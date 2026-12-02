"""CarryBee Express Ltd. - Logistics Operations Analytics Dashboard (entry point).

Run locally:   streamlit run app.py
"""
from __future__ import annotations

import streamlit as st

from config.settings import APP_TITLE, ASSETS_DIR
from components.sidebar import render_branding, render_sidebar_controls
from utils.theme import apply_plotly_defaults, current_theme, inject_css, sync_native_theme

st.set_page_config(page_title=APP_TITLE, page_icon=str(ASSETS_DIR / "logo_mark.svg"), layout="wide",
                   initial_sidebar_state="expanded")

current_theme()
inject_css()
apply_plotly_defaults()

PAGES = [
    st.Page("views/overview.py", title="Overview", icon=":material/dashboard:", url_path="overview", default=True),
    st.Page("views/city_performance.py", title="City Performance", icon=":material/location_city:",
            url_path="city-performance"),
    st.Page("views/delivery_man_performance.py", title="Delivery Man Performance", icon=":material/two_wheeler:",
            url_path="delivery-men"),
    st.Page("views/order_analysis.py", title="Order Analysis", icon=":material/receipt_long:", url_path="orders"),
    st.Page("views/city_change_analysis.py", title="City Change Analysis", icon=":material/swap_horiz:",
            url_path="city-change"),
    st.Page("views/sql_assessment.py", title="SQL Assessment", icon=":material/database:", url_path="sql-assessment"),
    st.Page("views/data_quality.py", title="Data Quality / About", icon=":material/verified:", url_path="data-quality"),
]

render_branding()
page = st.navigation(PAGES, position="sidebar", expanded=True)
render_sidebar_controls()
sync_native_theme([p.url_path for p in PAGES], page.url_path)
page.run()
