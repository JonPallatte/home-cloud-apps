"""SQLite storage for Find My Tracker."""
from __future__ import annotations

import json
import os
import sqlite3
import threading
import time
from contextlib import contextmanager
from typing import Any, Iterator

DATA_DIR = os.environ.get("DATA_DIR", "/data")
DB_PATH = os.path.join(DATA_DIR, "findmy.db")

_lock = threading.RLock()

SCHEMA = """
PRAGMA journal_mode=WAL;
CREATE TABLE IF NOT EXISTS accounts (
    apple_id     TEXT PRIMARY KEY,
    password     TEXT,
    status       TEXT NOT NULL DEFAULT 'new',
    last_error   TEXT,
    last_ok      INTEGER,
    created      INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS devices (
    id            TEXT PRIMARY KEY,
    account       TEXT,
    name          TEXT,
    display_name  TEXT,
    device_class  TEXT,
    owner_guess   TEXT,
    person        TEXT,
    hidden        INTEGER NOT NULL DEFAULT 0,
    battery       REAL,
    battery_status TEXT,
    last_seen     INTEGER,
    first_seen    INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS locations (
    id          INTEGER PRIMARY KEY AUTOINCREMENT,
    device_id   TEXT NOT NULL,
    ts          INTEGER NOT NULL,
    lat         REAL NOT NULL,
    lon         REAL NOT NULL,
    accuracy    REAL,
    altitude    REAL,
    position_type TEXT,
    battery     REAL,
    UNIQUE(device_id, ts)
);
CREATE INDEX IF NOT EXISTS idx_loc_dev_ts ON locations(device_id, ts);
CREATE INDEX IF NOT EXISTS idx_loc_ts ON locations(ts);
CREATE TABLE IF NOT EXISTS people (
    name           TEXT PRIMARY KEY,
    color          TEXT NOT NULL DEFAULT '#0a84ff',
    primary_device TEXT,
    sort           INTEGER NOT NULL DEFAULT 0
);
CREATE TABLE IF NOT EXISTS settings (
    key   TEXT PRIMARY KEY,
    value TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS geocache (
    key   TEXT PRIMARY KEY,
    label TEXT,
    ts    INTEGER NOT NULL
);
"""

DEFAULT_SETTINGS: dict[str, Any] = {
    "poll_minutes": 5,
    "request_fresh_location": True,
    "retention_days": 730,
    "reverse_geocode": True,
    "min_move_meters": 0,
}


def _connect() -> sqlite3.Connection:
    os.makedirs(DATA_DIR, exist_ok=True)
    conn = sqlite3.connect(DB_PATH, check_same_thread=False, timeout=30)
    conn.row_factory = sqlite3.Row
    return conn


_conn: sqlite3.Connection | None = None


def init() -> None:
    global _conn
    with _lock:
        _conn = _connect()
        _conn.executescript(SCHEMA)
        _conn.commit()


@contextmanager
def cursor() -> Iterator[sqlite3.Cursor]:
    assert _conn is not None, "db.init() not called"
    with _lock:
        cur = _conn.cursor()
        try:
            yield cur
            _conn.commit()
        except Exception:
            _conn.rollback()
            raise
        finally:
            cur.close()


def rows(sql: str, params: tuple | list = ()) -> list[dict[str, Any]]:
    with cursor() as c:
        c.execute(sql, params)
        return [dict(r) for r in c.fetchall()]


def one(sql: str, params: tuple | list = ()) -> dict[str, Any] | None:
    r = rows(sql, params)
    return r[0] if r else None


def execute(sql: str, params: tuple | list = ()) -> int:
    with cursor() as c:
        c.execute(sql, params)
        return c.rowcount


# ---------------------------------------------------------------- settings
def get_settings() -> dict[str, Any]:
    out = dict(DEFAULT_SETTINGS)
    for r in rows("SELECT key, value FROM settings"):
        try:
            out[r["key"]] = json.loads(r["value"])
        except ValueError:
            pass
    return out


def set_setting(key: str, value: Any) -> None:
    execute(
        "INSERT INTO settings(key, value) VALUES(?, ?) "
        "ON CONFLICT(key) DO UPDATE SET value=excluded.value",
        (key, json.dumps(value)),
    )


def get_raw(key: str) -> Any:
    r = one("SELECT value FROM settings WHERE key=?", (key,))
    return json.loads(r["value"]) if r else None


# ---------------------------------------------------------------- devices
def upsert_device(dev: dict[str, Any]) -> None:
    now = int(time.time() * 1000)
    execute(
        """INSERT INTO devices(id, account, name, display_name, device_class, owner_guess,
                               battery, battery_status, last_seen, first_seen)
           VALUES(:id, :account, :name, :display_name, :device_class, :owner_guess,
                  :battery, :battery_status, :last_seen, :now)
           ON CONFLICT(id) DO UPDATE SET
               account=excluded.account, name=excluded.name,
               display_name=excluded.display_name, device_class=excluded.device_class,
               owner_guess=excluded.owner_guess, battery=excluded.battery,
               battery_status=excluded.battery_status,
               last_seen=COALESCE(excluded.last_seen, devices.last_seen)""",
        {**dev, "now": now},
    )
    # Auto-create person record the first time we see an owner.
    person = dev.get("owner_guess")
    if person:
        existing = one("SELECT name FROM people WHERE name=?", (person,))
        if not existing:
            palette = ["#0a84ff", "#ff375f", "#30d158", "#ff9f0a", "#bf5af2", "#64d2ff"]
            n = one("SELECT COUNT(*) AS n FROM people")["n"]
            execute(
                "INSERT INTO people(name, color, sort) VALUES(?, ?, ?)",
                (person, palette[n % len(palette)], n),
            )


def last_location(device_id: str) -> dict[str, Any] | None:
    return one(
        "SELECT * FROM locations WHERE device_id=? ORDER BY ts DESC LIMIT 1", (device_id,)
    )


def insert_location(loc: dict[str, Any]) -> bool:
    with cursor() as c:
        c.execute(
            """INSERT OR IGNORE INTO locations(device_id, ts, lat, lon, accuracy, altitude,
                                               position_type, battery)
               VALUES(:device_id, :ts, :lat, :lon, :accuracy, :altitude,
                      :position_type, :battery)""",
            loc,
        )
        return c.rowcount > 0


def purge(retention_days: int) -> int:
    cutoff = int((time.time() - retention_days * 86400) * 1000)
    return execute("DELETE FROM locations WHERE ts < ?", (cutoff,))


def stats() -> dict[str, Any]:
    r = one("SELECT COUNT(*) AS n, MIN(ts) AS first, MAX(ts) AS last FROM locations") or {}
    size = os.path.getsize(DB_PATH) if os.path.exists(DB_PATH) else 0
    return {"points": r.get("n", 0), "first": r.get("first"), "last": r.get("last"),
            "db_bytes": size}
