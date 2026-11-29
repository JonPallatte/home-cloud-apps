"""SQLite persistence (stored in the add-on's /data, included in HA backups)."""
from __future__ import annotations

import json
import os
import sqlite3
import threading
import time

DATA = os.environ.get("HH_DATA", "/data")
DB_PATH = os.path.join(DATA, "homehost.db")
_lock = threading.RLock()
_conn = None

SCHEMA = """
CREATE TABLE IF NOT EXISTS users (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  username TEXT UNIQUE NOT NULL,
  name TEXT, email TEXT, company TEXT, phone TEXT,
  pw_hash TEXT NOT NULL,
  role TEXT NOT NULL DEFAULT 'client',
  active INTEGER NOT NULL DEFAULT 1,
  created REAL
);
CREATE TABLE IF NOT EXISTS sites (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  slug TEXT UNIQUE NOT NULL,
  domain TEXT UNIQUE NOT NULL,
  aliases TEXT DEFAULT '[]',
  client_id INTEGER,
  mode TEXT NOT NULL DEFAULT 'tunnel',
  plan TEXT NOT NULL DEFAULT 'small',
  status TEXT NOT NULL DEFAULT 'provisioning',
  php_upload_mb INTEGER DEFAULT 128,
  db_root_pw TEXT, db_pw TEXT,
  sftp_user TEXT, sftp_pw TEXT,
  wp_admin_user TEXT, wp_admin_email TEXT,
  mail_enabled INTEGER DEFAULT 0,
  staging_of INTEGER,
  notes TEXT,
  created REAL
);
CREATE TABLE IF NOT EXISTS mailboxes (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  site_id INTEGER NOT NULL,
  address TEXT UNIQUE NOT NULL,
  quota_mb INTEGER DEFAULT 1024,
  created REAL
);
CREATE TABLE IF NOT EXISTS backups (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  site_id INTEGER NOT NULL,
  filename TEXT NOT NULL,
  size INTEGER,
  kind TEXT DEFAULT 'manual',
  created REAL
);
CREATE TABLE IF NOT EXISTS settings (
  key TEXT PRIMARY KEY,
  value TEXT
);
CREATE TABLE IF NOT EXISTS events (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  ts REAL, actor TEXT, site_id INTEGER, message TEXT, level TEXT DEFAULT 'info'
);
"""

DEFAULT_SETTINGS = {
    "acme_email": "",
    "direct_enabled": False,
    "http_port": 80,
    "https_port": 443,
    "public_ip": "",
    "panel_domain": "",
    "panel_domain_mode": "tunnel",
    "cf_api_token": "",
    "cf_account_id": "",
    "tunnel_id": "",
    "tunnel_token": "",
    "sftp_port": 2222,
    "backup_hour": 2,
    "backup_keep": 7,
    "backup_auto": True,
    "default_plan": "small",
    "mail_enabled": False,
    "mail_hostname": "",
    "webmail_domain": "",
    "relay_host": "",
    "relay_port": 587,
    "relay_user": "",
    "relay_password": "",
    "brand_name": "HomeHost",
}


def conn():
    global _conn
    if _conn is None:
        os.makedirs(DATA, exist_ok=True)
        _conn = sqlite3.connect(DB_PATH, check_same_thread=False, isolation_level=None)
        _conn.row_factory = sqlite3.Row
        _conn.execute("PRAGMA journal_mode=WAL")
        _conn.executescript(SCHEMA)
    return _conn


def q(sql, args=()):
    with _lock:
        return [dict(r) for r in conn().execute(sql, args).fetchall()]


def one(sql, args=()):
    r = q(sql, args)
    return r[0] if r else None


def x(sql, args=()):
    with _lock:
        cur = conn().execute(sql, args)
        return cur.lastrowid


def get_settings() -> dict:
    s = dict(DEFAULT_SETTINGS)
    for r in q("SELECT key, value FROM settings"):
        try:
            s[r["key"]] = json.loads(r["value"])
        except Exception:
            s[r["key"]] = r["value"]
    return s


def setting(key):
    return get_settings().get(key)


def set_settings(values: dict):
    for k, v in values.items():
        if k in DEFAULT_SETTINGS:
            x("INSERT INTO settings(key,value) VALUES(?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value",
              (k, json.dumps(v)))


def event(message, actor="system", site_id=None, level="info"):
    x("INSERT INTO events(ts,actor,site_id,message,level) VALUES(?,?,?,?,?)",
      (time.time(), actor, site_id, message, level))
    x("DELETE FROM events WHERE id < (SELECT MAX(id) - 2000 FROM events)")


def site(site_id):
    s = one("SELECT * FROM sites WHERE id=?", (site_id,))
    if s:
        s["aliases"] = json.loads(s.get("aliases") or "[]")
    return s


def sites(client_id=None):
    rows = q("SELECT * FROM sites WHERE (? IS NULL OR client_id=?) ORDER BY domain", (client_id, client_id))
    for r in rows:
        r["aliases"] = json.loads(r.get("aliases") or "[]")
    return rows
