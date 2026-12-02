"""Database access. The dashboard reads through `read_sql`, which runs every statement
in a READ ONLY transaction with a statement timeout, so even a modified query cannot
write. Credentials never leave this module, and errors are sanitised before display."""
from __future__ import annotations

import re
from functools import lru_cache

import pandas as pd
from sqlalchemy import create_engine, text
from sqlalchemy.engine import Engine

from config.settings import QUERY_TIMEOUT_MS, database_url


class DatabaseNotConfigured(RuntimeError):
    pass


@lru_cache(maxsize=1)
def get_engine() -> Engine:
    url = database_url()
    if not url:
        raise DatabaseNotConfigured(
            "DATABASE_URL is not set. Add it to .env (local) or to Streamlit Secrets (cloud).")
    return create_engine(
        url,
        pool_pre_ping=True,        # Neon closes idle connections; re-check before use
        pool_size=3, max_overflow=2, pool_recycle=300,
        connect_args={"connect_timeout": 10, "application_name": "carrybee-dashboard"},
    )


def read_sql(sql: str, params: dict | None = None) -> pd.DataFrame:
    """Run one SELECT in a read-only transaction and return a DataFrame."""
    with get_engine().connect() as conn:
        with conn.begin():
            conn.execute(text("SET TRANSACTION READ ONLY"))
            conn.execute(text(f"SET LOCAL statement_timeout = {int(QUERY_TIMEOUT_MS)}"))
            result = conn.execute(text(sql), params or {})
            return pd.DataFrame(result.fetchall(), columns=list(result.keys()))


def server_info() -> dict:
    """Connection facts that are safe to show: no user name, password or full host."""
    df = read_sql("SELECT version() AS version, current_database() AS database, now() AS server_time")
    url = get_engine().url
    host = url.host or "local"
    provider = "Neon (cloud PostgreSQL)" if "neon.tech" in host else (
        "Local PostgreSQL" if host in {"localhost", "127.0.0.1", "local"} else "PostgreSQL")
    return {
        "provider": provider,
        "database": df.at[0, "database"],
        "version": str(df.at[0, "version"]).split(",")[0],
        "server_time": df.at[0, "server_time"],
        "ssl": "required" if "sslmode=require" in str(url) or "neon.tech" in host else "per server default",
    }


_SECRET_PATTERNS = [
    re.compile(r"postgres(?:ql)?(?:\+\w+)?://[^\s'\"]+", re.I),   # connection strings
    re.compile(r"password[=:]\s*\S+", re.I),
    re.compile(r"(user|host)\s*=\s*\S+", re.I),
    re.compile(r"\b[\w.-]+\.neon\.tech\b", re.I),
]


def safe_error(exc: Exception) -> str:
    """A user-facing error message with connection details removed."""
    if isinstance(exc, DatabaseNotConfigured):
        return str(exc)
    orig = getattr(exc, "orig", None)
    msg = str(orig if orig is not None else exc).split("\n[SQL:")[0]
    for pat in _SECRET_PATTERNS:
        msg = pat.sub("[redacted]", msg)
    return msg.strip()[:600]
