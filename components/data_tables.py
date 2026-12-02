"""Interactive tables with search and CSV export of exactly what is shown."""
from __future__ import annotations

import re

import pandas as pd
import streamlit as st


def _slug(text: str) -> str:
    return re.sub(r"[^a-z0-9]+", "_", text.lower()).strip("_")


def csv_button(df: pd.DataFrame, filename: str, key: str, label: str = "Export CSV") -> None:
    st.download_button(label, df.to_csv(index=False).encode("utf-8"), file_name=f"{_slug(filename)}.csv",
                       mime="text/csv", key=key, icon=":material/download:")


def data_table(df: pd.DataFrame, key: str, column_config: dict | None = None, height: int | None = None,
               export_name: str | None = None, searchable: bool = False, selectable: bool = False,
               hide_index: bool = True):
    """Render a dataframe. Returns the selection event when selectable=True."""
    shown = df
    if searchable:
        q = st.text_input("Search table", key=f"{key}_q", placeholder="Type to filter rows…",
                          label_visibility="collapsed")
        if q:
            mask = df.astype(str).apply(lambda s: s.str.contains(q, case=False, regex=False)).any(axis=1)
            shown = df[mask]
    kwargs = dict(hide_index=hide_index, width="stretch", column_config=column_config or {}, key=key)
    if height:
        kwargs["height"] = height
    if selectable:
        kwargs.update(on_select="rerun", selection_mode="single-row")
    event = st.dataframe(shown, **kwargs)
    if export_name:
        c1, c2 = st.columns([3, 1], vertical_alignment="center")
        c1.caption(f"{len(shown):,} rows")
        with c2:
            csv_button(shown, export_name, key=f"{key}_csv")
    return (event, shown) if selectable else None


def pct_col(label: str, help: str | None = None):
    """Ratio stored 0-1, displayed as a percentage."""
    return st.column_config.NumberColumn(label, format="percent", help=help)


def hours_col(label: str = "Aging (h)", help: str | None = None):
    return st.column_config.NumberColumn(label, format="%.1f", help=help)


def dt_col(label: str):
    return st.column_config.DatetimeColumn(label, format="DD MMM YYYY, HH:mm")
