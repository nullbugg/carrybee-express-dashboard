"""Progress indicators for shares of a whole (HTML, themed by --cb-* variables).

Every value is a share of orders (0-1) computed by the caller from the filtered data; it is
clamped to 0-100 % for drawing only, and the label always shows the real figure. The fill
widths are the final state in the HTML: with JavaScript off or reduced motion the bars are
simply drawn at their value; on the Overview the client animates them from the previous value.
"""
from __future__ import annotations

import html
import math

from utils.formatting import fmt_int, fmt_pct


def _pct(frac: float) -> float:
    """0-1 share -> 0-100 for drawing; NaN -> 0."""
    if frac is None or not math.isfinite(frac):
        return 0.0
    return min(max(float(frac), 0.0), 1.0) * 100


def meter_html(frac: float, color: str, key: str, title: str, delay_ms: int = 0, label: str = "") -> str:
    """A thin horizontal bar filled to `frac` of its width. `title` is the tooltip and the accessible name."""
    pct = _pct(frac)
    t = html.escape(title, quote=True)
    return (f'<div class="cb-meter" role="img" aria-label="{t}" title="{t}">'
            f'<span class="cb-meter-fill" data-cb-w="{pct:.4f}" data-cb-key="{html.escape(key)}" '
            f'data-cb-delay="{delay_ms}" style="width:{pct:.4f}%;background:{color}"></span></div>')


def segmented_html(segments: list[dict], total: int, key: str = "mix") -> str:
    """One bar split into parts of a whole: segments = [{'label', 'count', 'color'}].
    Widths are proportional to count / total (flex-grow = share, so they always sum to the bar)."""
    total = max(int(total), 0)
    parts, legend = [], []
    for i, s in enumerate(segments):
        share = s["count"] / total if total else 0.0
        tip = html.escape(f"{s['label']}: {fmt_int(s['count'])} of {fmt_int(total)} orders ({fmt_pct(share)})", quote=True)
        parts.append(f'<span class="cb-seg-part" title="{tip}" data-cb-w="{share:.6f}" data-cb-prop="flexGrow" '
                     f'data-cb-key="{key}_{i}" data-cb-delay="150" '
                     f'style="flex-grow:{share:.6f};background:{s["color"]}"></span>')
        legend.append(f'<div class="cb-seg-item" title="{tip}"><span class="cb-seg-dot" style="background:{s["color"]}">'
                      f'</span><span class="cb-seg-name">{html.escape(s["label"])}</span>'
                      f'<span class="cb-seg-val"><b>{fmt_pct(share)}</b> · {fmt_int(s["count"])}</span></div>')
    aria = html.escape("; ".join(f"{s['label']} {fmt_pct(s['count'] / total if total else 0)}" for s in segments),
                       quote=True)
    return (f'<div class="cb-seg" role="img" aria-label="{aria}">{"".join(parts)}</div>'
            f'<div class="cb-seg-legend">{"".join(legend)}</div>')


def rate_rows_html(rows: list[dict], color: str, key: str, noun: str = "breached") -> str:
    """Labelled meters, one per row: rows = [{'label', 'num', 'den'}]. Shows the share and 'num of den'."""
    out = []
    for i, r in enumerate(rows):
        frac = r["num"] / r["den"] if r["den"] else float("nan")
        title = f"{r['label']}: {fmt_int(r['num'])} of {fmt_int(r['den'])} orders {noun} ({fmt_pct(frac)})"
        out.append(f'<div class="cb-rate-row{" cb-rate-total" if r.get("total") else ""}">'
                   f'<div class="cb-rate-head"><span>{html.escape(r["label"])}</span>'
                   f'<span class="cb-rate-val"><b>{fmt_pct(frac)}</b> · {fmt_int(r["num"])} of {fmt_int(r["den"])}</span></div>'
                   f'{meter_html(frac, color, f"{key}_{i}", title, delay_ms=250 + 120 * i)}</div>')
    return "".join(out)
