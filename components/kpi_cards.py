"""KPI tiles: label + icon, one value, and an optional plain-text footnote."""
from __future__ import annotations

import html

import streamlit as st

_P = 'fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"'
ICONS = {
    "box": f'<svg viewBox="0 0 24 24" {_P}><path d="M21 8 12 3 3 8v8l9 5 9-5z"/><path d="m3 8 9 5 9-5M12 13v8"/></svg>',
    "check": f'<svg viewBox="0 0 24 24" {_P}><circle cx="12" cy="12" r="9"/><path d="m8 12 3 3 5-6"/></svg>',
    "percent": f'<svg viewBox="0 0 24 24" {_P}><path d="M19 5 5 19"/><circle cx="7" cy="7" r="2.5"/><circle cx="17" cy="17" r="2.5"/></svg>',
    "undo": f'<svg viewBox="0 0 24 24" {_P}><path d="M9 14 4 9l5-5"/><path d="M4 9h11a5 5 0 0 1 0 10h-3"/></svg>',
    "lost": f'<svg viewBox="0 0 24 24" {_P}><circle cx="11" cy="11" r="7"/><path d="m21 21-4.3-4.3M8.5 8.5l5 5M13.5 8.5l-5 5"/></svg>',
    "alert": f'<svg viewBox="0 0 24 24" {_P}><path d="M12 3 2 20h20z"/><path d="M12 10v4M12 17h.01"/></svg>',
    "clock": f'<svg viewBox="0 0 24 24" {_P}><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/></svg>',
    "city": f'<svg viewBox="0 0 24 24" {_P}><path d="M3 21h18M5 21V7l6-4v18M19 21V11l-8-4"/></svg>',
    "user": f'<svg viewBox="0 0 24 24" {_P}><circle cx="12" cy="8" r="4"/><path d="M4 21a8 8 0 0 1 16 0"/></svg>',
    "swap": f'<svg viewBox="0 0 24 24" {_P}><path d="M7 4 3 8l4 4M3 8h14M17 20l4-4-4-4M21 16H7"/></svg>',
    "route": f'<svg viewBox="0 0 24 24" {_P}><circle cx="6" cy="19" r="2"/><circle cx="18" cy="5" r="2"/><path d="M8 19h7a4 4 0 0 0 0-8H9a4 4 0 0 1 0-8h7"/></svg>',
    "calendar": f'<svg viewBox="0 0 24 24" {_P}><rect x="3" y="5" width="18" height="16" rx="2"/><path d="M3 10h18M8 3v4M16 3v4"/></svg>',
}


def kpi_html(label: str, value: str, icon: str = "box", foot: str = "", swatch: str | None = None) -> str:
    sw = f'<span class="cb-swatch" style="background:{swatch}"></span>' if swatch else ""
    return (f'<div class="cb-kpi"><div class="cb-kpi-label"><span class="cb-kpi-icon">{ICONS.get(icon, "")}</span>'
            f'{sw}{html.escape(label)}</div><div class="cb-kpi-value">{html.escape(value)}</div>'
            f'<div class="cb-kpi-foot">{foot}</div></div>')


def kpi_row(items: list[dict], columns: int | None = None) -> None:
    """items: [{'label', 'value', 'icon', 'foot', 'swatch'}]. Footnotes may contain <b> only."""
    cols = st.columns(columns or len(items), gap="small")
    for i, item in enumerate(items):
        with cols[i % len(cols)]:
            st.markdown(kpi_html(**item), unsafe_allow_html=True)
