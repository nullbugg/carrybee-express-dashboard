"""Overview-only motion layer: a stylesheet and a small script, injected once per page view.

The content is constant (no data, no user input), so Streamlit keeps the same element across
reruns and the script is not re-executed by unrelated widget interactions. The script runs in
the page itself (st.html with JavaScript enabled), like the theme sync in utils/theme.py.
"""
from __future__ import annotations

from functools import lru_cache

import plotly.graph_objects as go
import streamlit as st

from config.settings import ASSETS_DIR

# Plotly animates between states when a figure is updated in place (e.g. a filter change).
TRANSITION = dict(duration=550, easing="cubic-in-out")


@lru_cache(maxsize=1)
def _assets() -> tuple[str, str]:
    return ((ASSETS_DIR / "overview.css").read_text(encoding="utf-8"),
            (ASSETS_DIR / "overview.js").read_text(encoding="utf-8"))


def inject_overview_motion() -> None:
    css, js = _assets()
    st.html(f'<style>{css}</style><div class="cb-ov-marker" aria-hidden="true"></div><script>{js}</script>',
            unsafe_allow_javascript=True)


def with_transition(fig: go.Figure) -> go.Figure:
    """Smoothly animate data changes when Streamlit updates this figure in place."""
    fig.update_layout(transition=TRANSITION)
    return fig


def kpi_skeleton() -> str:
    """Placeholder tiles for a cold data load. Fades in only after 350 ms, so a fast
    (cached) load never flashes it."""
    tiles = '<div class="cb-skel-tile"></div>' * 4
    return f'<div class="cb-skel-row" aria-hidden="true">{tiles}</div>' * 2
