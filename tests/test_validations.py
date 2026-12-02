"""Validator tests: each check must catch a planted defect, and the real files must pass."""
import pandas as pd
import pytest

from config.settings import SOURCE_FILES
from services.sql_service import validate_select
from utils import validators as v


def good_frames():
    t = pd.Timestamp("2026-04-01 10:00")
    return {
        "customers": pd.DataFrame({"id": [1, 2], "name": ["a", "b"], "address": ["x, y, Dhaka", "x, y, Feni"]}),
        "delivery_men": pd.DataFrame({"id": [10], "name": ["r"], "working_area": ["Dhaka"],
                                      "joining_date": [pd.Timestamp("2026-01-01")]}),
        "orders": pd.DataFrame({"order_id": [100], "order_status": ["Delivery"], "customer_id": [1],
                                "delivery_man_id": [10], "pickup_city": ["Dhaka"], "delivery_city": ["Dhaka"],
                                "order_pickup_date": [t], "order_delivery_date": [t + pd.Timedelta(hours=3)]}),
        "order_logs": pd.DataFrame({"id": [1, 2], "order_id": [100, 100],
                                    "current_status": ["Picked", "Delivery"],
                                    "description": ["Order has been picked", "Order delivered successfully"],
                                    "city": ["Dhaka", "Dhaka"],
                                    "log_creation_time": [t, t + pd.Timedelta(hours=3)],
                                    "log_update_time": [t, t + pd.Timedelta(hours=3)]}),
    }


def failing(checks):
    return [c.name for c in checks if not c.passed]


def test_clean_frames_pass_everything():
    assert failing(v.run_all_checks(good_frames())) == []


def test_detects_orphan_foreign_key():
    f = good_frames()
    f["orders"].loc[0, "customer_id"] = 999
    assert any("customer_id" in n for n in failing(v.check_foreign_keys(f)))


def test_detects_duplicate_primary_key():
    f = good_frames()
    f["customers"] = pd.concat([f["customers"], f["customers"].iloc[[0]].assign(name="dup")])
    assert any("primary key" in n for n in failing(v.check_duplicates(f)))


def test_detects_invalid_status_and_date_sequence():
    f = good_frames()
    f["orders"].loc[0, "order_status"] = "Delivered"
    f["orders"].loc[0, "order_delivery_date"] = f["orders"].loc[0, "order_pickup_date"] - pd.Timedelta(hours=1)
    assert failing(v.check_statuses(f))
    assert any(">=" in n for n in failing(v.check_date_sequences(f)))


def test_detects_missing_and_blank_values():
    f = good_frames()
    f["customers"].loc[1, "address"] = "  "
    assert failing(v.check_missing(f))


def test_malformed_address_is_reported_not_blocking():
    f = good_frames()
    f["customers"].loc[0, "address"] = "no commas"
    checks = v.check_addresses(f)
    assert failing(checks) and not v.blocking_failures(checks)


@pytest.mark.skipif(not all(p.exists() for p in SOURCE_FILES.values()), reason="source files missing")
def test_real_source_files_have_no_blocking_issues():
    frames = {n: pd.read_excel(p) for n, p in SOURCE_FILES.items()}
    assert {n: len(df) for n, df in frames.items()} == {
        "customers": 180, "delivery_men": 48, "orders": 700, "order_logs": 4052}
    assert v.blocking_failures(v.run_all_checks(frames)) == []


# ------------------------------------------------------------------ SQL guard
@pytest.mark.parametrize("sql", [
    "SELECT 1", "WITH x AS (SELECT 1) SELECT * FROM x;", "select log_update_time from order_logs",
    "SELECT 'drop table orders' AS s",
])
def test_sql_guard_accepts_read_only_selects(sql):
    validate_select(sql)


@pytest.mark.parametrize("sql", [
    "DELETE FROM orders", "SELECT 1; DROP TABLE orders", "UPDATE orders SET order_status='x'",
    "WITH d AS (DELETE FROM orders RETURNING *) SELECT * FROM d", "SELECT pg_sleep(10)", "",
    "COPY orders TO STDOUT", "SET statement_timeout = 0",
])
def test_sql_guard_rejects_everything_else(sql):
    with pytest.raises(ValueError):
        validate_select(sql)
