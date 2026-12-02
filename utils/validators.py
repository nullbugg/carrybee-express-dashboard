"""Dataset validation checks used by the audit, the importer and the tests.

Every function is pure: it takes DataFrames and returns findings. Nothing here
modifies, drops or fills data.
"""
from __future__ import annotations

from dataclasses import dataclass, field

import pandas as pd

EXPECTED_COLUMNS: dict[str, list[str]] = {
    "customers": ["id", "name", "address"],
    "delivery_men": ["id", "name", "working_area", "joining_date"],
    "orders": [
        "order_id", "order_status", "customer_id", "delivery_man_id",
        "pickup_city", "delivery_city", "order_pickup_date", "order_delivery_date",
    ],
    "order_logs": [
        "id", "order_id", "current_status", "description", "city",
        "log_creation_time", "log_update_time",
    ],
}
PRIMARY_KEYS = {"customers": "id", "delivery_men": "id", "orders": "order_id", "order_logs": "id"}
DATETIME_COLUMNS = {
    "delivery_men": ["joining_date"],
    "orders": ["order_pickup_date", "order_delivery_date"],
    "order_logs": ["log_creation_time", "log_update_time"],
}
FOREIGN_KEYS = [
    # (child table, child column, parent table, parent column)
    ("orders", "customer_id", "customers", "id"),
    ("orders", "delivery_man_id", "delivery_men", "id"),
    ("order_logs", "order_id", "orders", "order_id"),
]
VALID_ORDER_STATUSES = {"Delivery", "Return", "Lost"}


@dataclass
class Check:
    name: str
    passed: bool
    detail: str
    severity: str = "error"  # "error" blocks the import, "info" is reported only
    sample: list = field(default_factory=list)


def check_columns(frames: dict[str, pd.DataFrame]) -> list[Check]:
    out = []
    for table, expected in EXPECTED_COLUMNS.items():
        actual = list(frames[table].columns)
        missing = [c for c in expected if c not in actual]
        extra = [c for c in actual if c not in expected]
        out.append(Check(
            f"{table}: expected columns present", not missing and not extra,
            "OK" if not missing and not extra else f"missing={missing} extra={extra}",
        ))
    return out


def check_missing(frames: dict[str, pd.DataFrame]) -> list[Check]:
    out = []
    for table, df in frames.items():
        nulls = df.isna().sum()
        blanks = df.select_dtypes("object").apply(lambda s: s.astype(str).str.strip().eq("").sum())
        total = int(nulls.sum()) + int(blanks.sum() if len(blanks) else 0)
        out.append(Check(f"{table}: no missing or blank values", total == 0,
                         f"{total} missing/blank cells"))
    return out


def check_duplicates(frames: dict[str, pd.DataFrame]) -> list[Check]:
    out = []
    for table, df in frames.items():
        dup_rows = int(df.duplicated().sum())
        pk = PRIMARY_KEYS[table]
        dup_pk = df[df[pk].duplicated(keep=False)][pk].unique().tolist()
        out.append(Check(f"{table}: no duplicate rows", dup_rows == 0, f"{dup_rows} duplicate rows"))
        out.append(Check(f"{table}: primary key `{pk}` unique and not null",
                         not dup_pk and df[pk].notna().all(),
                         f"{len(dup_pk)} duplicated keys", sample=dup_pk[:10]))
    return out


def check_datetimes(frames: dict[str, pd.DataFrame]) -> list[Check]:
    out = []
    for table, cols in DATETIME_COLUMNS.items():
        for col in cols:
            s = frames[table][col]
            ok = pd.api.types.is_datetime64_any_dtype(s) and s.notna().all()
            out.append(Check(f"{table}.{col}: valid timestamps", bool(ok),
                             f"dtype={s.dtype}, range {s.min()} → {s.max()}"))
    return out


def check_foreign_keys(frames: dict[str, pd.DataFrame]) -> list[Check]:
    out = []
    for child, ccol, parent, pcol in FOREIGN_KEYS:
        orphans = sorted(set(frames[child][ccol]) - set(frames[parent][pcol]))
        out.append(Check(f"{child}.{ccol} → {parent}.{pcol}", not orphans,
                         f"{len(orphans)} orphan values", sample=orphans[:10]))
    return out


def check_statuses(frames: dict[str, pd.DataFrame]) -> list[Check]:
    bad = sorted(set(frames["orders"]["order_status"]) - VALID_ORDER_STATUSES)
    return [Check("orders.order_status in {Delivery, Return, Lost}", not bad,
                  f"invalid values: {bad}" if bad else "OK")]


def check_date_sequences(frames: dict[str, pd.DataFrame]) -> list[Check]:
    o, lg, dm = frames["orders"], frames["order_logs"], frames["delivery_men"]
    out = []
    bad = o[o["order_delivery_date"] < o["order_pickup_date"]]
    out.append(Check("orders: order_delivery_date >= order_pickup_date", bad.empty,
                     f"{len(bad)} orders violate", sample=bad["order_id"].head(10).tolist()))
    bad = lg[lg["log_update_time"] < lg["log_creation_time"]]
    out.append(Check("order_logs: log_update_time >= log_creation_time", bad.empty,
                     f"{len(bad)} logs violate", sample=bad["id"].head(10).tolist()))
    # Orders delivered by a rider before the rider joined.
    m = o.merge(dm[["id", "joining_date"]], left_on="delivery_man_id", right_on="id")
    bad = m[m["order_pickup_date"] < m["joining_date"]]
    out.append(Check("orders: picked up on/after the rider's joining_date", bad.empty,
                     f"{len(bad)} orders picked up before the rider joined",
                     severity="info", sample=bad["order_id"].head(10).tolist()))
    return out


def address_parts(address: str) -> list[str]:
    return [p.strip() for p in str(address).split(",")]


def check_addresses(frames: dict[str, pd.DataFrame]) -> list[Check]:
    c = frames["customers"]
    parts = c["address"].map(address_parts)
    malformed = c[parts.map(lambda p: len(p) != 3 or any(x == "" for x in p))]
    return [Check("customers.address has 3 parts 'area, zone, city'", malformed.empty,
                  f"{len(malformed)} malformed addresses", severity="info",
                  sample=malformed["id"].head(10).tolist())]


def check_log_consistency(frames: dict[str, pd.DataFrame]) -> list[Check]:
    """Facts that the SLA and City Change rules rely on. Reported as info."""
    o, lg = frames["orders"], frames["order_logs"].sort_values(["order_id", "log_creation_time", "id"])
    out = []
    picked = lg[lg["current_status"] == "Picked"].groupby("order_id")["log_creation_time"].min()
    eq = o.set_index("order_id")["order_pickup_date"].eq(picked.reindex(o["order_id"]).values)
    out.append(Check("order_pickup_date equals the 'Picked' log time", bool(eq.all()),
                     f"{int(eq.sum())}/{len(o)} orders match", severity="info"))
    last = lg.groupby("order_id").tail(1).set_index("order_id")
    eq_t = o.set_index("order_id")["order_delivery_date"].eq(last["log_creation_time"].reindex(o["order_id"]).values)
    out.append(Check("order_delivery_date equals the last log time", bool(eq_t.all()),
                     f"{int(eq_t.sum())}/{len(o)} orders match", severity="info"))
    eq_s = o.set_index("order_id")["order_status"].eq(last["current_status"].reindex(o["order_id"]).values)
    out.append(Check("order_status equals the last log status", bool(eq_s.all()),
                     f"{int(eq_s.sum())}/{len(o)} orders match", severity="info"))
    no_logs = sorted(set(o["order_id"]) - set(lg["order_id"]))
    out.append(Check("every order has at least one log", not no_logs,
                     f"{len(no_logs)} orders without logs", severity="info", sample=no_logs[:10]))
    return out


def run_all_checks(frames: dict[str, pd.DataFrame]) -> list[Check]:
    checks: list[Check] = []
    for fn in (check_columns, check_missing, check_duplicates, check_datetimes,
               check_foreign_keys, check_statuses, check_date_sequences, check_addresses,
               check_log_consistency):
        checks.extend(fn(frames))
    return checks


def blocking_failures(checks: list[Check]) -> list[Check]:
    return [c for c in checks if not c.passed and c.severity == "error"]
