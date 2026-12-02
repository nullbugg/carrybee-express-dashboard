"""Page 1 - Overview: headline KPIs, trends and recent orders for the filtered order set."""
import streamlit as st

from components import charts
from components.data_tables import data_table, dt_col, hours_col
from components.filters import describe, filter_bar, set_filter
from components.header import card, empty_state, insight, page_header
from components.kpi_cards import kpi_row
from components.motion import inject_overview_motion, kpi_skeleton, with_transition
from components.page_data import require
from components.progress import meter_html, rate_rows_html, segmented_html
from services.city_service import route_matrix
from utils.calculations import daily_summary, group_performance, kpis
from utils.formatting import fmt_hours, fmt_int, fmt_pct
from utils.theme import status_colors

page_header("Operations", "Delivery Operations Overview",
            "Outcomes, SLA compliance and daily trends. Orders are dated by their closure date "
            "(order_delivery_date), the day the final outcome happened.")
inject_overview_motion()

# Placeholder tiles while the first (possibly cold) database read runs; later reruns use the cache.
loading = st.empty()
if not st.session_state.get("ov_loaded"):
    loading.html(kpi_skeleton())
try:
    data = require("facts")
finally:
    loading.empty()
st.session_state["ov_loaded"] = True
facts = data["facts"]
flt = filter_bar(facts, key="ov")
view = flt.apply(facts)
st.caption(f"Showing **{len(view):,}** of {len(facts):,} orders · {describe(flt, facts)}")
if view.empty:
    empty_state()
    st.stop()

k = kpis(view)
sc = status_colors()


def _meter(rate: float, color: str, key: str, what: str, num: int, delay: int) -> str:
    return meter_html(rate, color, key, f"{what}: {fmt_int(num)} of {fmt_int(k['total_orders'])} orders "
                      f"({fmt_pct(rate)})", delay_ms=delay)


kpi_row([
    dict(label="Total Orders", value=fmt_int(k["total_orders"]), icon="box", count=(k["total_orders"], 0, ""),
         foot=f"Avg aging <b>{fmt_hours(k['avg_aging_hours'])}</b>"),
    dict(label="Delivered Orders", value=fmt_int(k["delivered"]), icon="check", swatch=sc["Delivery"],
         count=(k["delivered"], 0, ""), foot="order_status = Delivery"),
    dict(label="Delivery Success Rate", value=fmt_pct(k["success_rate"]), icon="percent",
         count=(k["success_rate"] * 100, 1, "%"), foot="Delivered ÷ all orders",
         meter=_meter(k["success_rate"], "var(--cb-delivered)", "m_success", "Delivered", k["delivered"], 260)),
    dict(label="Returned Orders", value=fmt_int(k["returned"]), icon="undo", swatch=sc["Return"],
         count=(k["returned"], 0, ""), foot="order_status = Return"),
], animate_from=0)
st.write("")
kpi_row([
    dict(label="Return Rate", value=fmt_pct(k["return_rate"]), icon="percent", count=(k["return_rate"] * 100, 1, "%"),
         meter=_meter(k["return_rate"], "var(--cb-returned)", "m_return", "Returned", k["returned"], 400),
         foot=f"Daily average ratio <b>{fmt_pct(k['daily_avg_return_ratio'])}</b>"),
    dict(label="Lost Orders", value=fmt_int(k["lost"]), icon="lost", swatch=sc["Lost"], count=(k["lost"], 0, ""),
         foot=f"<b>{fmt_pct(k['lost_rate'])}</b> of orders"),
    dict(label="SLA Breach Count", value=fmt_int(k["sla_breaches"]), icon="alert", count=(k["sla_breaches"], 0, ""),
         foot="Aging > 24 h same city / 48 h outside"),
    dict(label="SLA Breach Rate", value=fmt_pct(k["sla_breach_rate"]), icon="clock",
         count=(k["sla_breach_rate"] * 100, 1, "%"),
         meter=_meter(k["sla_breach_rate"], "var(--cb-accent)", "m_breach", "SLA breached", k["sla_breaches"], 610),
         foot="Breaches ÷ all orders (every outcome)"),
], animate_from=4)
st.write("")

# Parts of the whole: the final-status mix, and the SLA breach share for each route type.
with card("mix", "Outcome mix and SLA breaches",
          "Shares of the orders in the current filter. A breach is aging above the SLA (24 h same city, "
          "48 h outside city); lower is better. Hover a bar for the counts."):
    c1, c2 = st.columns([1.2, 1], gap="large")
    with c1:
        st.markdown('<div class="cb-card-sub" style="margin-top:6px">Final status</div>' + segmented_html(
            [dict(label="Delivered", count=k["delivered"], color="var(--cb-delivered)"),
             dict(label="Returned", count=k["returned"], color="var(--cb-returned)"),
             dict(label="Lost", count=k["lost"], color="var(--cb-lost)")], k["total_orders"]),
            unsafe_allow_html=True)
    with c2:
        routes = group_performance(view, "route_type").set_index("route_type")
        rows = [dict(label=label, num=int(routes.at[rt, "sla_breaches"]), den=int(routes.at[rt, "orders"]))
                for rt, label in (("Same City", "Same city · 24 h SLA"), ("Outside City", "Outside city · 48 h SLA"))
                if rt in routes.index]
        rows.append(dict(label="All orders", num=k["sla_breaches"], den=k["total_orders"], total=True))
        st.markdown(rate_rows_html(rows, "var(--cb-accent)", "sla"), unsafe_allow_html=True)
st.write("")

daily = daily_summary(view)
c1, c2 = st.columns([1, 1.6], gap="medium")
with c1:
    with card("status", "Order status distribution", "Click a bar to filter every chart by that status"):
        clicked = charts.show(with_transition(charts.status_bars(view)), "ov_status", height=250, clickable=True)
        # Act only on a new click: Plotly keeps its selection across reruns, and a stale
        # selection must not re-apply a filter the user has just reset.
        sel = clicked[:1]
        if sel != st.session_state.get("ov_status_last"):
            st.session_state["ov_status_last"] = sel
            if sel and list(flt.statuses) != sel:
                set_filter("statuses", sel)
                st.rerun()
with c2:
    with card("daily", "Daily order trend", "Orders closed per day"):
        charts.show(with_transition(charts.daily_orders(daily)), "ov_daily", height=250)

c1, c2 = st.columns(2, gap="medium")
with c1:
    with card("outcomes", "Daily delivered vs returned", "Orders closed per day by outcome"):
        charts.show(with_transition(charts.daily_outcomes(daily)), "ov_outcomes", height=290)
with c2:
    with card("rr", "Daily return ratio", "Returns ÷ orders closed that day; line = mean across days"):
        charts.show(with_transition(charts.daily_return_ratio(daily, k["daily_avg_return_ratio"])), "ov_rr", height=290)

c1, c2 = st.columns([1.15, 1], gap="medium")
with c1:
    with card("routes", "Pickup city vs delivery city", "Order count for every route; the diagonal is same-city"):
        charts.show(charts.route_heatmap(route_matrix(view)), "ov_routes", height=420)
with c2:
    with card("perf", "Delivery performance trend",
              "Weekly success and SLA breach rates; weeks with fewer than 10 orders are omitted"):
        charts.show(with_transition(charts.weekly_performance(view)), "ov_perf", height=420)
        busy = daily[daily["orders"] >= 5]
        best = busy.loc[busy["return_ratio"].idxmax()] if len(busy) else None
        if best is not None:
            insight(f"Highest daily return ratio (days with ≥ 5 orders): **{fmt_pct(best['return_ratio'])}** on "
                    f"{best['closure_date']:%d %b %Y} ({int(best['returned'])} of {int(best['orders'])} orders).")

with card("recent", "Recent orders", "The 15 most recently closed orders in the current filter"):
    recent = view.sort_values("order_delivery_date", ascending=False).head(15)
    table = recent[["order_id", "order_status", "customer_name", "delivery_man_name", "pickup_city", "delivery_city",
                    "order_pickup_date", "order_delivery_date", "aging_hours", "sla_hours", "sla_breached"]].copy()
    data_table(table, key="ov_recent", export_name="recent_orders", column_config={
        "order_id": st.column_config.NumberColumn("Order ID", format="%d"),
        "order_status": "Final status", "customer_name": "Customer", "delivery_man_name": "Delivery man",
        "pickup_city": "Pickup city", "delivery_city": "Delivery city",
        "order_pickup_date": dt_col("Picked up"), "order_delivery_date": dt_col("Closed"),
        "aging_hours": hours_col(), "sla_hours": st.column_config.NumberColumn("SLA (h)"),
        "sla_breached": st.column_config.CheckboxColumn("SLA breached")})
