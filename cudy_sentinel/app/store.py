"""Persistent state: device metadata, settings, events and traffic history."""

from __future__ import annotations

import json
import logging
import os
import sqlite3
import threading
import time
from typing import Any

_LOGGER = logging.getLogger(__name__)


def _why(reason: str | None, category: str | None) -> str:
    """Older records have no reason saved; fall back to the category label."""
    if reason:
        return reason
    import classify
    return classify.TRAFFIC_CATEGORIES.get(category or "", {}).get("label") or "Blocked"

DEFAULT_SETTINGS: dict[str, Any] = {
    "adblock_enabled": True,
    "global_blocked_categories": ["ads", "trackers", "malware"],
    "custom_blocklist": [],
    "custom_allowlist": [],
    "block_doh": True,
    "quarantine_new_devices": False,
    "alert_new_devices": True,
    "hog_threshold_mbps": 40,
    "hog_sustain_seconds": 120,
    "qos_enabled": True,
    "qos_congestion_pct": 85,
    "qos_action": "notify",          # notify | throttle | pause
    "qos_throttle_pct": 25,          # throttle low-priority hogs to this % of WAN
    "qos_pause_minutes": 5,
    "threat_alerts": True,
    "dga_alerts": True,
    "retention_days": 730,           # keep logs for 2 years
    "speedtest_interval_hours": 6,   # 0 = off
    "speedtest_alert_pct": 50,       # alert when download is below this % of the line speed
    "monitor_enabled": True,         # ping the internet every 30 s and alert on outages
    "monitor_targets": ["1.1.1.1", "8.8.8.8"],
    "iot_watch_default": True,       # watch smart-home devices automatically
    "iot_offline_minutes": 3,
    "live_poll_seconds": 2,          # how often to read the router while the app is open
}

DEVICE_DEFAULTS: dict[str, Any] = {
    "name": None,
    "category": None,
    "priority": "normal",
    "approved": False,
    "internet_blocked": False,
    "blocked_categories": [],
    "port_blocks": [],
    "adblock": True,
    "vpn": None,
    "schedule": {"enabled": False, "start": "21:00", "end": "06:00", "days": [0, 1, 2, 3, 4, 5, 6]},
    "notes": "",
}


class Store:
    def __init__(self, data_dir: str) -> None:
        os.makedirs(data_dir, exist_ok=True)
        self.data_dir = data_dir
        self._path = os.path.join(data_dir, "state.json")
        self._lock = threading.Lock()
        self._db_path = os.path.join(data_dir, "sentinel.db")
        self.db = sqlite3.connect(self._db_path, check_same_thread=False)
        self.db.execute("PRAGMA journal_mode=WAL")
        self.db.execute("PRAGMA synchronous=NORMAL")
        self._tbuf: dict[tuple[int, str], list[float]] = {}
        self._dbuf: dict[tuple, int] = {}
        self.db.executescript(
            """
            CREATE TABLE IF NOT EXISTS events (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                ts REAL, level TEXT, kind TEXT, title TEXT, message TEXT, mac TEXT
            );
            CREATE INDEX IF NOT EXISTS events_ts ON events(ts);
            DROP TABLE IF EXISTS traffic;
            CREATE TABLE IF NOT EXISTS traffic_min (
                ts INTEGER, mac TEXT, down REAL, up REAL, down_max REAL, PRIMARY KEY(ts, mac)
            ) WITHOUT ROWID;
            CREATE INDEX IF NOT EXISTS traffic_min_mac ON traffic_min(mac, ts);
            CREATE TABLE IF NOT EXISTS dns_log (
                ts INTEGER, mac TEXT, ip TEXT, domain TEXT, qtype TEXT, category TEXT, blocked INTEGER, count INTEGER
            );
            CREATE INDEX IF NOT EXISTS dns_log_ts ON dns_log(ts);
            CREATE INDEX IF NOT EXISTS dns_log_mac ON dns_log(mac, ts);
            CREATE INDEX IF NOT EXISTS dns_log_domain ON dns_log(domain);
            CREATE INDEX IF NOT EXISTS dns_log_blocked ON dns_log(blocked, ts);
            CREATE TABLE IF NOT EXISTS usage_daily (
                day TEXT, mac TEXT, down_mb REAL, up_mb REAL, PRIMARY KEY(day, mac)
            );
            CREATE TABLE IF NOT EXISTS dns_daily (
                day TEXT, mac TEXT, category TEXT, queries INTEGER, blocked INTEGER,
                PRIMARY KEY(day, mac, category)
            );
            """
        )
        cols = {r[1] for r in self.db.execute("PRAGMA table_info(dns_log)")}
        if "reason" not in cols:
            self.db.execute("ALTER TABLE dns_log ADD COLUMN reason TEXT")
            self.db.commit()
        self.state: dict[str, Any] = {"settings": dict(DEFAULT_SETTINGS), "devices": {}, "vpns": {}, "routers": []}
        if os.path.exists(self._path):
            try:
                with open(self._path, encoding="utf-8") as fh:
                    loaded = json.load(fh)
                self.state["settings"].update(loaded.pop("settings", {}))
                # everything else (devices, vpns, routers, auth, rules, groups, ISP profiles, alarm, guests...)
                for key, val in loaded.items():
                    self.state[key] = val
            except (OSError, ValueError) as err:
                _LOGGER.error("Could not read state.json, starting fresh: %s", err)

    # -- settings / devices -------------------------------------------------
    @property
    def settings(self) -> dict[str, Any]:
        return self.state["settings"]

    def device(self, mac: str) -> dict[str, Any] | None:
        return self.state["devices"].get(mac)

    def ensure_device(self, mac: str, **seed: Any) -> tuple[dict[str, Any], bool]:
        created = False
        dev = self.state["devices"].get(mac)
        if dev is None:
            dev = json.loads(json.dumps(DEVICE_DEFAULTS))
            dev.update(seed)
            dev["first_seen"] = time.time()
            self.state["devices"][mac] = dev
            created = True
        for key, val in DEVICE_DEFAULTS.items():
            dev.setdefault(key, json.loads(json.dumps(val)))
        return dev, created

    frozen = False      # set while a backup is being restored

    def save(self) -> None:
        if self.frozen:
            return
        with self._lock:
            tmp = self._path + ".tmp"
            with open(tmp, "w", encoding="utf-8") as fh:
                json.dump(self.state, fh, indent=1)
            os.replace(tmp, self._path)

    # -- events -----------------------------------------------------------
    def add_event(self, level: str, kind: str, title: str, message: str, mac: str | None = None) -> dict:
        ts = time.time()
        with self._lock:
            cur = self.db.execute(
                "INSERT INTO events(ts, level, kind, title, message, mac) VALUES (?,?,?,?,?,?)",
                (ts, level, kind, title, message, mac),
            )
            self.db.commit()
        return {"id": cur.lastrowid, "ts": ts, "level": level, "kind": kind,
                "title": title, "message": message, "mac": mac}

    def events(self, limit: int = 100, mac: str | None = None, before: float | None = None,
               since: float | None = None, q: str | None = None) -> list[dict]:
        sql = "SELECT id, ts, level, kind, title, message, mac FROM events WHERE 1=1"
        args: list[Any] = []
        if mac:
            sql += " AND mac = ?"
            args.append(mac)
        if before:
            sql += " AND ts < ?"
            args.append(before)
        if since:
            sql += " AND ts >= ?"
            args.append(since)
        if q:
            sql += " AND (title LIKE ? OR message LIKE ?)"
            args += [f"%{q}%", f"%{q}%"]
        sql += " ORDER BY ts DESC LIMIT ?"
        args.append(limit)
        with self._lock:
            rows = self.db.execute(sql, args).fetchall()
        keys = ["id", "ts", "level", "kind", "title", "message", "mac"]
        return [dict(zip(keys, r)) for r in rows]

    # -- traffic ------------------------------------------------------------
    def record_traffic(self, samples: list[tuple[str, float, float]], interval_s: float) -> None:
        """Called every poll. Accumulates per-minute averages; usage totals update immediately."""
        now = time.time()
        minute = int(now // 60 * 60)
        day = time.strftime("%Y-%m-%d")
        for mac, d, u in samples:
            b = self._tbuf.setdefault((minute, mac), [0.0, 0.0, 0.0, 0.0])  # down*s, up*s, max_down, seconds
            b[0] += d * interval_s
            b[1] += u * interval_s
            b[2] = max(b[2], d)
            b[3] += interval_s
        with self._lock:
            self.db.executemany(
                """INSERT INTO usage_daily(day, mac, down_mb, up_mb) VALUES (?,?,?,?)
                   ON CONFLICT(day, mac) DO UPDATE SET down_mb = down_mb + excluded.down_mb,
                   up_mb = up_mb + excluded.up_mb""",
                [(day, m, d * interval_s / 8, u * interval_s / 8) for m, d, u in samples if d or u],
            )
            self.db.commit()
        self.flush(force=False)

    def flush(self, force: bool = False) -> None:
        """Write finished minutes (traffic + DNS log) to the database."""
        cur_minute = int(time.time() // 60 * 60)
        done_t = [k for k in self._tbuf if force or k[0] < cur_minute]
        done_d = [k for k in self._dbuf if force or k[0] < cur_minute]
        if not done_t and not done_d:
            return
        trows = []
        for k in done_t:
            ds, us, mx, _secs = self._tbuf.pop(k)
            # average over the whole minute (idle seconds count as zero)
            trows.append((k[0], k[1], round(ds / 60, 3), round(us / 60, 3), round(mx, 2)))
        drows = [(*k, v) for k, v in ((k, self._dbuf.pop(k)) for k in done_d)]
        with self._lock:
            self.db.executemany(
                """INSERT INTO traffic_min(ts, mac, down, up, down_max) VALUES (?,?,?,?,?)
                   ON CONFLICT(ts, mac) DO UPDATE SET down = down + excluded.down, up = up + excluded.up,
                   down_max = MAX(down_max, excluded.down_max)""", trows)
            self.db.executemany(
                "INSERT INTO dns_log(ts, mac, ip, domain, qtype, category, blocked, reason, count) VALUES (?,?,?,?,?,?,?,?,?)",
                drows)
            self.db.commit()

    def traffic_history(self, mac: str | None, seconds: int, bucket: int) -> list[dict]:
        bucket = max(60, bucket)
        since = int(time.time()) - seconds
        per_bucket_minutes = bucket / 60
        with self._lock:
            if mac:
                rows = self.db.execute(
                    """SELECT (ts / ?) * ? AS b, SUM(down), SUM(up), MAX(down_max) FROM traffic_min
                       WHERE ts >= ? AND mac = ? GROUP BY b ORDER BY b""",
                    (bucket, bucket, since, mac)).fetchall()
            else:
                rows = self.db.execute(
                    """SELECT (ts / ?) * ? AS b, SUM(down), SUM(up), 0 FROM traffic_min
                       WHERE ts >= ? GROUP BY b ORDER BY b""",
                    (bucket, bucket, since)).fetchall()
        found = {r[0]: (r[1] or 0, r[2] or 0, r[3] or 0) for r in rows}
        start = (since // bucket) * bucket
        end = (int(time.time()) // bucket) * bucket
        first = min(found) if found else end
        out = []
        for b in range(max(start, first), end + 1, bucket):  # fill idle gaps with zero
            d, u, mx = found.get(b, (0, 0, 0))
            out.append({"t": b, "down": round(d / per_bucket_minutes, 2), "up": round(u / per_bucket_minutes, 2),
                        "peak": round(mx, 1)})
        return out

    def usage_range(self, mac: str | None, days: int) -> list[dict]:
        since = time.strftime("%Y-%m-%d", time.localtime(time.time() - (days - 1) * 86400))
        with self._lock:
            if mac:
                rows = self.db.execute("SELECT day, down_mb, up_mb FROM usage_daily WHERE day >= ? AND mac = ? ORDER BY day",
                                       (since, mac)).fetchall()
            else:
                rows = self.db.execute("""SELECT day, SUM(down_mb), SUM(up_mb) FROM usage_daily WHERE day >= ?
                                          GROUP BY day ORDER BY day""", (since,)).fetchall()
        return [{"day": r[0], "down_mb": round(r[1], 1), "up_mb": round(r[2], 1)} for r in rows]

    def usage_today(self) -> dict[str, dict[str, float]]:
        day = time.strftime("%Y-%m-%d")
        with self._lock:
            rows = self.db.execute("SELECT mac, down_mb, up_mb FROM usage_daily WHERE day = ?", (day,)).fetchall()
        return {r[0]: {"down_mb": round(r[1], 1), "up_mb": round(r[2], 1)} for r in rows}

    # -- DNS --------------------------------------------------------------
    def log_dns(self, mac: str | None, ip: str, domain: str, qtype: str, category: str, blocked: bool,
                reason: str | None = None) -> None:
        minute = int(time.time() // 60 * 60)
        key = (minute, mac or "", ip, domain, qtype, category, 1 if blocked else 0, reason or "")
        self._dbuf[key] = self._dbuf.get(key, 0) + 1

    def record_dns(self, counts: dict[tuple[str, str], list[int]]) -> None:
        if not counts:
            return
        day = time.strftime("%Y-%m-%d")
        with self._lock:
            self.db.executemany(
                """INSERT INTO dns_daily(day, mac, category, queries, blocked) VALUES (?,?,?,?,?)
                   ON CONFLICT(day, mac, category) DO UPDATE SET queries = queries + excluded.queries,
                   blocked = blocked + excluded.blocked""",
                [(day, mac, cat, v[0], v[1]) for (mac, cat), v in counts.items()],
            )
            self.db.commit()

    def dns_breakdown(self, mac: str | None = None, days: int = 1) -> dict[str, dict[str, int]]:
        since = time.strftime("%Y-%m-%d", time.localtime(time.time() - (days - 1) * 86400))
        q = "SELECT category, SUM(queries), SUM(blocked) FROM dns_daily WHERE day >= ?"
        args: list[Any] = [since]
        if mac:
            q += " AND mac = ?"
            args.append(mac)
        q += " GROUP BY category"
        with self._lock:
            rows = self.db.execute(q, args).fetchall()
        return {r[0]: {"queries": r[1], "blocked": r[2]} for r in rows}

    def dns_search(self, q: str = "", mac: str | None = None, start: float | None = None, end: float | None = None,
                   blocked: bool | None = None, category: str | None = None, limit: int = 200,
                   before: float | None = None) -> list[dict]:
        self.flush(force=False)
        sql = "SELECT ts, mac, ip, domain, qtype, category, blocked, count, reason FROM dns_log WHERE 1=1"
        args: list[Any] = []
        if q:
            sql += " AND domain LIKE ?"
            args.append(f"%{q.lower()}%")
        if mac:
            sql += " AND mac = ?"
            args.append(mac)
        if start:
            sql += " AND ts >= ?"
            args.append(int(start))
        if end:
            sql += " AND ts < ?"
            args.append(int(end))
        if before:
            sql += " AND ts < ?"
            args.append(int(before))
        if blocked is not None:
            sql += " AND blocked = ?"
            args.append(1 if blocked else 0)
        if category:
            sql += " AND category = ?"
            args.append(category)
        sql += " ORDER BY ts DESC LIMIT ?"
        args.append(limit)
        with self._lock:
            rows = self.db.execute(sql, args).fetchall()
        keys = ["ts", "mac", "ip", "domain", "type", "category", "blocked", "count", "reason"]
        return [dict(zip(keys, r)) | {"blocked": bool(r[6]), "reason": _why(r[8], r[5]) if r[6] else None} for r in rows]

    def blocked_summary(self, start: float, end: float, mac: str | None = None) -> list[dict]:
        """Who tried to reach blocked things, how often, and why."""
        self.flush(force=False)
        args: list[Any] = [int(start), int(end)]
        where = "blocked = 1 AND ts >= ? AND ts < ?"
        if mac:
            where += " AND mac = ?"
            args.append(mac)
        with self._lock:
            per_dev = self.db.execute(f"SELECT mac, ip, SUM(count), MAX(ts) FROM dns_log WHERE {where} "  # noqa: S608
                                      "GROUP BY mac, ip ORDER BY SUM(count) DESC LIMIT 50", args).fetchall()
            reasons = self.db.execute(f"SELECT mac, ip, reason, category, SUM(count) FROM dns_log WHERE {where} "  # noqa: S608
                                      "GROUP BY mac, ip, reason, category ORDER BY SUM(count) DESC", args).fetchall()
            domains = self.db.execute(f"SELECT mac, ip, domain, reason, category, SUM(count), MAX(ts) FROM dns_log WHERE {where} "  # noqa: S608
                                      "GROUP BY mac, ip, domain ORDER BY SUM(count) DESC LIMIT 400", args).fetchall()
        # include the minute still in memory
        live: dict[tuple[str, str], list] = {}
        for k, v in self._dbuf.items():
            if k[6] == 1 and start <= k[0] < end and (not mac or k[1] == mac):
                live.setdefault((k[1], k[2]), []).append((k, v))
        out: dict[tuple[str, str], dict] = {}
        for m, ip, n, last in per_dev:
            out[(m, ip)] = {"mac": m or None, "ip": ip, "attempts": n, "last": last, "reasons": {}, "domains": []}
        for (m, ip), items in live.items():
            e = out.setdefault((m, ip), {"mac": m or None, "ip": ip, "attempts": 0, "last": 0, "reasons": {}, "domains": []})
            for k, v in items:
                e["attempts"] += v
                e["last"] = max(e["last"], k[0])
                why = _why(k[7], k[5])
                e["reasons"][why] = e["reasons"].get(why, 0) + v
        for m, ip, reason, cat, n in reasons:
            e = out.get((m, ip))
            if e is not None:
                why = _why(reason, cat)
                e["reasons"][why] = e["reasons"].get(why, 0) + n
        for m, ip, dom, reason, cat, n, last in domains:
            e = out.get((m, ip))
            if e is not None and len(e["domains"]) < 8:
                e["domains"].append({"domain": dom, "reason": _why(reason, cat), "count": n, "last": last})
        res = sorted(out.values(), key=lambda e: -e["attempts"])
        for e in res:
            e["reasons"] = sorted(e["reasons"].items(), key=lambda kv: -kv[1])
        return res

    def dns_top(self, mac: str | None, start: float, end: float, blocked: bool | None, limit: int = 20) -> list[tuple]:
        sql = "SELECT domain, SUM(count) c FROM dns_log WHERE ts >= ? AND ts < ?"
        args: list[Any] = [int(start), int(end)]
        if mac:
            sql += " AND mac = ?"
            args.append(mac)
        if blocked is not None:
            sql += " AND blocked = ?"
            args.append(1 if blocked else 0)
        sql += " GROUP BY domain ORDER BY c DESC LIMIT ?"
        args.append(limit)
        with self._lock:
            return self.db.execute(sql, args).fetchall()

    # -- retention / export ---------------------------------------------------
    def purge(self, retention_days: int) -> dict[str, int]:
        cutoff = time.time() - retention_days * 86400
        day_cut = time.strftime("%Y-%m-%d", time.localtime(cutoff))
        out = {}
        with self._lock:
            for table, col, val in (("events", "ts", cutoff), ("traffic_min", "ts", int(cutoff)),
                                    ("dns_log", "ts", int(cutoff)), ("usage_daily", "day", day_cut),
                                    ("dns_daily", "day", day_cut)):
                cur = self.db.execute(f"DELETE FROM {table} WHERE {col} < ?", (val,))  # noqa: S608 - fixed names
                out[table] = cur.rowcount
            self.db.commit()
        return out

    def storage(self) -> dict[str, Any]:
        with self._lock:
            counts = {t: self.db.execute(f"SELECT COUNT(*) FROM {t}").fetchone()[0]  # noqa: S608
                      for t in ("events", "traffic_min", "dns_log")}
            oldest = self.db.execute("SELECT MIN(ts) FROM dns_log").fetchone()[0]
            oldest_t = self.db.execute("SELECT MIN(ts) FROM traffic_min").fetchone()[0]
        size = 0
        for suffix in ("", "-wal", "-shm"):
            path = self._db_path + suffix
            if os.path.exists(path):
                size += os.path.getsize(path)
        olds = [x for x in (oldest, oldest_t) if x]
        return {"bytes": size, "rows": counts, "oldest": min(olds) if olds else None}

    def export_rows(self, kind: str, start: float, end: float):
        """Yield CSV rows for one kind of log."""
        queries = {
            "dns": ("SELECT ts, mac, ip, domain, qtype, category, blocked, reason, count FROM dns_log "
                    "WHERE ts >= ? AND ts < ? ORDER BY ts",
                    ["time", "mac", "ip", "domain", "type", "category", "blocked", "blocked_reason", "count"]),
            "traffic": ("SELECT ts, mac, down, up, down_max FROM traffic_min WHERE ts >= ? AND ts < ? ORDER BY ts",
                        ["time", "mac", "down_mbps_avg", "up_mbps_avg", "down_mbps_peak"]),
            "events": ("SELECT ts, level, kind, title, message, mac FROM events WHERE ts >= ? AND ts < ? ORDER BY ts",
                       ["time", "level", "kind", "title", "message", "mac"]),
        }
        sql, header = queries[kind]
        yield header
        con = sqlite3.connect(self._db_path)
        try:
            for row in con.execute(sql, (start, end)):
                yield [time.strftime("%Y-%m-%d %H:%M:%S", time.localtime(row[0])), *row[1:]]
        finally:
            con.close()
