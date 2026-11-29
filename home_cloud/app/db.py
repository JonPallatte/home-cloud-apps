"""SQLite storage: settings, metric samples, storage history."""
from __future__ import annotations

import json
import os
import sqlite3
import threading
from typing import Any

DATA_DIR = os.environ.get("DATA_DIR", "/data")
DB_PATH = os.path.join(DATA_DIR, "homecloud.db")
_lock = threading.RLock()
_conn: sqlite3.Connection | None = None

SCHEMA = """
PRAGMA journal_mode=WAL;
CREATE TABLE IF NOT EXISTS settings (key TEXT PRIMARY KEY, value TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS samples (
    ts INTEGER PRIMARY KEY, cpu REAL, mem_used INTEGER, mem_total INTEGER,
    load1 REAL, temp REAL
);
CREATE TABLE IF NOT EXISTS storage (
    ts INTEGER NOT NULL, volume TEXT NOT NULL, used INTEGER, total INTEGER,
    PRIMARY KEY (ts, volume)
);
CREATE TABLE IF NOT EXISTS app_samples (
    ts INTEGER NOT NULL, slug TEXT NOT NULL, cpu REAL, mem INTEGER, up INTEGER,
    latency_ms INTEGER, PRIMARY KEY (ts, slug)
);
"""

DEFAULTS: dict[str, Any] = {
    "subscriptions": [
        {"name": "iCloud+ 2 TB", "monthly": 199.99, "replaced_by": "Immich + Nextcloud + iPhone Backup", "cancelled": False},
    ],
    "currency": "R",
    "power_watts": 18,
    "power_rate": 0.0,
    "solar_url": "/local_solar",
    "bank_auto_create": True,
    "bank_device_kinds": ["iphone", "ipad", "mac"],
    "backup_max_age_days": 7,
    "disk_warn_percent": 85,
    "app_urls": {},
    "immich_url": "",
    "immich_api_key": "",
    "planner": {
        "photos": 20000, "videos": 1000, "avg_video_seconds": 45,
        "library_gb": 250, "phones": 2, "phone_backup_gb": 60, "backup_versions": 2,
        "files_gb": 50, "new_photos_per_day": 30, "new_videos_per_day": 2,
        "transcode_hevc": False, "ml_enabled": True,
        "data_drive_gb": 2000, "system_drive_gb": 512,
    },
}


def init() -> None:
    global _conn
    os.makedirs(DATA_DIR, exist_ok=True)
    with _lock:
        _conn = sqlite3.connect(DB_PATH, check_same_thread=False, timeout=30)
        _conn.row_factory = sqlite3.Row
        _conn.executescript(SCHEMA)
        _conn.commit()


def q(sql: str, params: tuple | list = ()) -> list[dict[str, Any]]:
    assert _conn is not None
    with _lock:
        cur = _conn.execute(sql, params)
        rows = [dict(r) for r in cur.fetchall()]
        _conn.commit()
        return rows


def exec_many(sql: str, rows: list[tuple]) -> None:
    assert _conn is not None
    with _lock:
        _conn.executemany(sql, rows)
        _conn.commit()


def get_settings() -> dict[str, Any]:
    out = json.loads(json.dumps(DEFAULTS))
    for r in q("SELECT key, value FROM settings"):
        try:
            val = json.loads(r["value"])
        except ValueError:
            continue
        if isinstance(out.get(r["key"]), dict) and isinstance(val, dict):
            out[r["key"]].update(val)
        else:
            out[r["key"]] = val
    return out


def set_setting(key: str, value: Any) -> None:
    q("INSERT INTO settings(key, value) VALUES(?, ?) ON CONFLICT(key) DO UPDATE SET value=excluded.value",
      (key, json.dumps(value)))
