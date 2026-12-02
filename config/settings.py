"""Application settings. Secrets come from Streamlit Secrets or environment variables only."""
from __future__ import annotations

import os
from pathlib import Path

from dotenv import load_dotenv

ROOT = Path(__file__).resolve().parent.parent
DATA_DIR = ROOT / "data"
SQL_DIR = ROOT / "sql"
DB_DIR = ROOT / "database"
ASSETS_DIR = ROOT / "assets"
DOCS_DIR = ROOT / "docs"

load_dotenv(ROOT / ".env", override=False)

APP_NAME = "CarryBee Express"
APP_TITLE = "CarryBee Express · Logistics Operations Analytics"
CACHE_TTL_SECONDS = int(os.getenv("CACHE_TTL_SECONDS", "900"))      # 15 min
QUERY_TIMEOUT_MS = int(os.getenv("QUERY_TIMEOUT_MS", "15000"))       # per statement

# Editing and running modified SQL on the SQL Assessment page is off by default.
# Public visitors can read, edit and copy the queries but only run the predefined versions.
ALLOW_CUSTOM_SQL = os.getenv("ALLOW_CUSTOM_SQL", "false").strip().lower() in {"1", "true", "yes"}

SOURCE_FILES = {
    "customers": DATA_DIR / "customers.xlsx",
    "delivery_men": DATA_DIR / "delivery_men.xlsx",
    "orders": DATA_DIR / "orders.xlsx",
    "order_logs": DATA_DIR / "order_logs.xlsx",
}
IMPORT_ORDER = ["customers", "delivery_men", "orders", "order_logs"]


def _streamlit_secret(key: str) -> str | None:
    try:
        import streamlit as st
        if key in st.secrets:
            return str(st.secrets[key])
    except Exception:  # no secrets file, or not running under Streamlit
        pass
    return None


def database_url() -> str | None:
    """DATABASE_URL from Streamlit Secrets, then the environment, then PG* variables."""
    url = _streamlit_secret("DATABASE_URL") or os.getenv("DATABASE_URL")
    if not url and os.getenv("PGHOST"):
        from urllib.parse import quote_plus
        url = "postgresql://{u}:{p}@{h}:{port}/{db}".format(
            u=quote_plus(os.getenv("PGUSER", "")), p=quote_plus(os.getenv("PGPASSWORD", "")),
            h=os.getenv("PGHOST"), port=os.getenv("PGPORT", "5432"), db=os.getenv("PGDATABASE", "postgres"))
    if not url:
        return None
    # SQLAlchemy needs the psycopg (v3) dialect name.
    for prefix in ("postgres://", "postgresql://"):
        if url.startswith(prefix):
            return "postgresql+psycopg://" + url[len(prefix):]
    return url
