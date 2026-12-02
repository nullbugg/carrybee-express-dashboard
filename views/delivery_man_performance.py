"""Page 3 - Delivery Man Performance: volume, outcomes, return ratio and tenure per rider."""
import streamlit as st

from components import charts
from components.data_tables import data_table, dt_col
from components.filters import describe, filter_bar
from components.header import card, empty_state, insight, note, page_header
from components.kpi_cards import kpi_row
from components.page_data import require
from components.progress import kpi_meter
from services.rider_service import q5_flags, reference_date, rider_table
from utils.formatting import fmt_hours, fmt_int, fmt_pct

MIN_ORDERS = 5   # riders with fewer orders are excluded from best/worst rankings (ratios are unstable)

data = require("facts", "riders")
facts, riders = data["facts"], data["riders"]
ref = reference_date(facts)

page_header("People", "Delivery Man Performance",
            f"Per-rider outcomes for the filtered orders. Tenure is measured to {ref:%d %b %Y}, the latest "
            "order_delivery_date in the data, and does not change with filters.")
flt = filter_bar(facts, show_status=False, key="dm")
view = flt.apply(facts)
st.caption(f"Showing **{len(view):,}** of {len(facts):,} orders · {describe(flt, facts)}")
if view.empty:
    empty_state()
    st.stop()

t = rider_table(view, riders, ref)
t["q5_flag"] = t["delivery_man_id"].map(q5_flags(facts, riders)).fillna(False).astype(bool)
active = t[t["orders"] > 0].copy()
delivered_view = view[view["order_status"] == "Delivery"]
assigned, n_delivered, n_returned = int(active["orders"].sum()), int(active["delivered"].sum()), int(active["returned"].sum())
n_flagged = int(t["q5_flag"].sum())
kpi_row([
    dict(label="Delivery Men", value=fmt_int(len(active)), icon="user",
         meter=kpi_meter(len(active), len(riders), "var(--cb-highlight)", "dm_active", "Delivery men with orders (of the roster)"),
         foot=f"with orders · {len(riders)} on the roster"),
    dict(label="Assigned Orders", value=fmt_int(assigned), icon="box",
         foot=f"<b>{active['orders'].mean():.1f}</b> per active rider"),
    dict(label="Delivered", value=fmt_int(n_delivered), icon="check", swatch="var(--cb-delivered)",
         meter=kpi_meter(n_delivered, assigned, "var(--cb-delivered)", "dm_deliv", "Delivered of assigned orders", 440),
         foot=f"Success rate <b>{fmt_pct(n_delivered / assigned if assigned else float('nan'))}</b>"),
    dict(label="Returned", value=fmt_int(n_returned), icon="undo", swatch="var(--cb-returned)",
         meter=kpi_meter(n_returned, assigned, "var(--cb-returned)", "dm_ret", "Returned of assigned orders", 510),
         foot=f"Return ratio <b>{fmt_pct(n_returned / assigned if assigned else float('nan'))}</b> (returned ÷ assigned)"),
    dict(label="Avg Delivery Time", value=fmt_hours(delivered_view["aging_hours"].mean()), icon="clock",
         foot="Pickup → delivery, delivered orders only"),
    dict(label="Q5 Flagged", value=fmt_int(n_flagged), icon="alert",
         meter=kpi_meter(n_flagged, len(riders), "var(--cb-accent)", "dm_q5", "Delivery men meeting both Q5 conditions (of the roster)", 650),
         foot="Tenure > 30 days and return ratio > 20%"),
])
st.write("")

ranked = active[active["orders"] >= MIN_ORDERS]
c1, c2 = st.columns(2, gap="medium")
with c1:
    with card("top", "Top performing delivery men", "Most delivered orders (top 10)"):
        top = active.sort_values(["delivered", "success_rate"], ascending=False).head(10)
        top = top.assign(label=top["delivery_man_name"] + " · " + top["working_area"])
        charts.show(charts.hbar(top, "label", "delivered",
                                text=[f"{d} of {o} · {r:.0%}" for d, o, r in zip(top["delivered"], top["orders"], top["success_rate"])],
                                hover="%{y}: %{x} delivered"), "dm_top", height=380)
with c2:
    with card("low", "Lowest performing delivery men",
              f"Lowest delivery success rate (bottom 10, riders with ≥ {MIN_ORDERS} orders)"):
        low = ranked.sort_values(["success_rate", "orders"], ascending=[True, False]).head(10)
        low = low.assign(label=low["delivery_man_name"] + " · " + low["working_area"])
        charts.show(charts.hbar(low, "label", "success_rate",
                                text=[f"{r:.0%} ({d} of {o})" for r, d, o in zip(low["success_rate"], low["delivered"], low["orders"])],
                                hover="%{y}: %{x:.1%} success", xfmt=".0%", smallest_on_top=True), "dm_low", height=380)

c1, c2 = st.columns(2, gap="medium")
with c1:
    with card("rr", "Return ratio comparison", "Each dot is a rider. Orange = meets both Q5 conditions"):
        charts.show(charts.scatter_riders(active, "orders", "return_ratio", "Assigned orders", "Return ratio",
                                          flag_col="q5_flag", flag_name="Q5 flagged", y_threshold=0.20),
                    "dm_rr", height=380)
with c2:
    with card("tenure", "Tenure analysis", "Tenure vs return ratio, with the Q5 thresholds"):
        charts.show(charts.scatter_riders(active, "tenure_days", "return_ratio", "Tenure (days)", "Return ratio",
                                          flag_col="q5_flag", flag_name="Q5 flagged", y_threshold=0.20,
                                          x_threshold=30), "dm_tenure", height=380)
corr = active[["tenure_days", "return_ratio"]].corr().iloc[0, 1] if len(active) > 2 else float("nan")
note(f"Tenure is context, not a quality score. Across active riders the correlation between tenure and return "
     f"ratio is <b>{corr:+.2f}</b>, so longer service alone does not indicate better or worse performance. "
     "22 orders in the data were picked up before their rider's joining_date; they are kept as recorded.")

st.write("")
with card("table", "Delivery man ranking", "Rank by delivered orders, then success rate; ties share a rank"):
    show_q5 = st.toggle("Show only Q5-flagged delivery men", key="dm_q5_only")
    tbl = t[t["q5_flag"]] if show_q5 else t
    tbl = tbl[["rank", "delivery_man_id", "delivery_man_name", "working_area", "joining_date", "tenure_days", "orders",
               "delivered", "returned", "lost", "success_rate", "return_ratio", "sla_breaches", "avg_aging_hours",
               "q5_flag"]]
    data_table(tbl, key="dm_table", export_name="delivery_man_performance", searchable=True, column_config={
        "rank": st.column_config.NumberColumn("Rank", width="small"),
        "delivery_man_id": st.column_config.NumberColumn("ID", format="%d"), "delivery_man_name": "Name",
        "working_area": "Working area", "joining_date": dt_col("Joined"), "tenure_days": "Tenure (days)",
        "orders": "Orders", "delivered": "Delivered", "returned": "Returned", "lost": "Lost",
        "success_rate": st.column_config.ProgressColumn("Success rate", format="percent", min_value=0, max_value=1),
        "return_ratio": st.column_config.ProgressColumn("Return ratio", format="percent", min_value=0, max_value=1,
                                                        help="Returned ÷ assigned"),
        "sla_breaches": "SLA breaches", "avg_aging_hours": st.column_config.NumberColumn("Avg aging (h)", format="%.1f"),
        "q5_flag": st.column_config.CheckboxColumn("Q5 flag", help="Tenure > 30 days and return ratio > 20% (all orders)")})
flagged = t[t["q5_flag"]].sort_values("return_ratio", ascending=False)
if len(flagged):
    insight(f"**{len(flagged)} of {len(riders)} delivery men** meet the Q5 conditions on the full dataset. "
            f"The highest return ratio among them is **{flagged.iloc[0]['return_ratio']:.1%}** "
            f"({flagged.iloc[0]['delivery_man_name']}, {flagged.iloc[0]['working_area']}).")
