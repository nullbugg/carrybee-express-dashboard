"""Page 1 - Overview: headline KPIs, trends and recent orders for the filtered order set."""
import streamlit as st

from components import charts
from components.data_tables import data_table, dt_col, hours_col
from components.filters import describe, filter_bar, set_filter
from components.header import card, empty_state, insight, page_header
from components.kpi_cards import kpi_row
from components.page_data import require
from components.progress import kpi_meter, outcome_sla_panel
from services.city_service import route_matrix
from utils.calculations import daily_summary, kpis
from utils.formatting import fmt_hours, fmt_int, fmt_pct
from utils.theme import status_colors

page_header("Operations", "Delivery Operations Overview",
            "Outcomes, SLA compliance and daily trends. Orders are dated by their closure date "
            "(order_delivery_date), the day the final outcome happened.")
data = require("facts")
facts = data["facts"]
flt = filter_bar(facts, key="ov")
view = flt.apply(facts)
st.caption(f"Showing **{len(view):,}** of {len(facts):,} orders · {describe(flt, facts)}")
if view.empty:
    empty_state()
    st.stop()

k = kpis(view)
sc = status_colors()
n = k["total_orders"]


kpi_row([
    dict(label="Total Orders", value=fmt_int(k["total_orders"]), icon="box", count=(k["total_orders"], 0, ""),
         foot=f"Avg aging <b>{fmt_hours(k['avg_aging_hours'])}</b>"),
    dict(label="Delivered Orders", value=fmt_int(k["delivered"]), icon="check", swatch=sc["Delivery"],
         count=(k["delivered"], 0, ""), foot="order_status = Delivery"),
    dict(label="Delivery Success Rate", value=fmt_pct(k["success_rate"]), icon="percent",
         count=(k["success_rate"] * 100, 1, "%"), foot="Delivered ÷ all orders",
         meter=kpi_meter(k["delivered"], n, "var(--cb-delivered)", "m_success", "Delivered orders", 260)),
    dict(label="Returned Orders", value=fmt_int(k["returned"]), icon="undo", swatch=sc["Return"],
         count=(k["returned"], 0, ""), foot="order_status = Return"),
])
st.write("")
kpi_row([
    dict(label="Return Rate", value=fmt_pct(k["return_rate"]), icon="percent", count=(k["return_rate"] * 100, 1, "%"),
         meter=kpi_meter(k["returned"], n, "var(--cb-returned)", "m_return", "Returned orders", 400),
         foot=f"Daily average ratio <b>{fmt_pct(k['daily_avg_return_ratio'])}</b>"),
    dict(label="Lost Orders", value=fmt_int(k["lost"]), icon="lost", swatch=sc["Lost"], count=(k["lost"], 0, ""),
         foot=f"<b>{fmt_pct(k['lost_rate'])}</b> of orders"),
    dict(label="SLA Breach Count", value=fmt_int(k["sla_breaches"]), icon="alert", count=(k["sla_breaches"], 0, ""),
         foot="Aging > 24 h same city / 48 h outside"),
    dict(label="SLA Breach Rate", value=fmt_pct(k["sla_breach_rate"]), icon="clock",
         count=(k["sla_breach_rate"] * 100, 1, "%"),
         meter=kpi_meter(k["sla_breaches"], n, "var(--cb-accent)", "m_breach", "Orders that breached their SLA", 610),
         foot="Breaches ÷ all orders (every outcome)"),
], animate_from=4)
st.write("")

# Parts of the whole: the final-status mix, and the SLA breach share for each route type.
with card("mix", "Outcome mix and SLA breaches",
          "Shares of the orders in the current filter. A breach is aging above the SLA (24 h same city, "
          "48 h outside city); lower is better. Hover a bar for the counts."):
    outcome_sla_panel(view, "ov")
st.write("")

daily = daily_summary(view)
c1, c2 = st.columns([1, 1.6], gap="medium")
with c1:
    with card("status", "Order status distribution", "Click a bar to filter every chart by that status"):
        clicked = charts.show(charts.status_bars(view), "ov_status", height=250, clickable=True)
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
        charts.show(charts.daily_orders(daily), "ov_daily", height=250)

c1, c2 = st.columns(2, gap="medium")
with c1:
    with card("outcomes", "Daily delivered vs returned", "Orders closed per day by outcome"):
        charts.show(charts.daily_outcomes(daily), "ov_outcomes", height=290)
with c2:
    with card("rr", "Daily return ratio", "Returns ÷ orders closed that day; line = mean across days"):
        charts.show(charts.daily_return_ratio(daily, k["daily_avg_return_ratio"]), "ov_rr", height=290)

c1, c2 = st.columns([1.15, 1], gap="medium")
with c1:
    with card("routes", "Pickup city vs delivery city", "Order count for every route; the diagonal is same-city"):
        charts.show(charts.route_heatmap(route_matrix(view)), "ov_routes", height=420)
with c2:
    with card("perf", "Delivery performance trend",
              "Weekly success and SLA breach rates; weeks with fewer than 10 orders are omitted"):
        charts.show(charts.weekly_performance(view), "ov_perf", height=420)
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
