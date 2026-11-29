"""Collects host, app, storage and backup health on a schedule."""
from __future__ import annotations

import json
import logging
import os
import random
import re
import threading
import time
from datetime import datetime, timezone
from typing import Any

from . import db, migrate, storagebank, supervisor
from .supervisor import MOCK

log = logging.getLogger("homecloud.collector")

# iCloud features and the self-hosted apps that replace them.
CATALOG: list[dict[str, Any]] = [
    {"key": "photos", "icloud": "iCloud Photos", "match": ["immich", "photoprism"],
     "suggest": "Immich", "repo": "https://github.com/alexbelgium/hassio-addons"},
    {"key": "backup", "icloud": "iPhone / iPad backup", "match": ["iphone_backup", "idevice", "ios_backup"],
     "suggest": "iPhone Backup", "repo": "Local add-on"},
    {"key": "files", "icloud": "iCloud Drive", "match": ["nextcloud", "seafile", "filebrowser"],
     "suggest": "Nextcloud", "repo": "https://github.com/alexbelgium/hassio-addons"},
    {"key": "passwords", "icloud": "Passwords & Keychain", "match": ["vaultwarden", "bitwarden"],
     "suggest": "Vaultwarden", "repo": "Official community add-on store"},
    {"key": "calendar", "icloud": "Calendar & Contacts", "match": ["radicale", "baikal"],
     "suggest": "Calendar & Contacts", "repo": "Local add-on"},
    {"key": "findmy", "icloud": "Find My", "match": ["findmy"],
     "suggest": "Find My Tracker", "repo": "Local add-on"},
    {"key": "remote", "icloud": "Access from anywhere", "match": ["tailscale", "cloudflared", "wireguard"],
     "suggest": "Tailscale", "repo": "Official community add-on store"},
]

SELF_SLUG_HINT = "home_cloud"


class State:
    def __init__(self) -> None:
        self.snapshot: dict[str, Any] = {"ready": False}
        self.lock = threading.Lock()
        self._prev_cpu: tuple[int, int] | None = None
        self._last_storage = 0.0
        self._wake = threading.Event()

    def start(self) -> None:
        threading.Thread(target=self._loop, daemon=True, name="collector").start()

    def refresh(self) -> None:
        self._wake.set()

    def _loop(self) -> None:
        while True:
            try:
                self.collect()
            except Exception:  # noqa: BLE001
                log.exception("Collection failed")
            self._wake.wait(60)
            self._wake.clear()

    # ------------------------------------------------------------ host
    def _cpu_percent(self) -> float | None:
        if MOCK:
            return round(random.uniform(8, 42), 1)
        try:
            with open("/proc/stat", encoding="utf-8") as f:
                parts = [int(x) for x in f.readline().split()[1:]]
            idle, total = parts[3] + parts[4], sum(parts)
            prev, self._prev_cpu = self._prev_cpu, (idle, total)
            if not prev or total == prev[1]:
                return None
            return round(100 * (1 - (idle - prev[0]) / (total - prev[1])), 1)
        except OSError:
            return None

    @staticmethod
    def _memory() -> tuple[int, int]:
        if MOCK:
            return 16_768_000_000, random.randint(6_200_000_000, 7_100_000_000)
        info: dict[str, int] = {}
        try:
            with open("/proc/meminfo", encoding="utf-8") as f:
                for line in f:
                    k, v = line.split(":", 1)
                    info[k] = int(v.strip().split()[0]) * 1024
        except OSError:
            return 0, 0
        total = info.get("MemTotal", 0)
        return total, total - info.get("MemAvailable", 0)

    @staticmethod
    def _load() -> float | None:
        if MOCK:
            return round(random.uniform(0.4, 1.8), 2)
        try:
            with open("/proc/loadavg", encoding="utf-8") as f:
                return float(f.read().split()[0])
        except OSError:
            return None

    @staticmethod
    def _temp() -> float | None:
        if MOCK:
            return round(random.uniform(48, 61), 1)
        best = None
        for root in ("/sys/class/hwmon", "/sys/class/thermal"):
            try:
                for d in os.listdir(root):
                    for fn in ("temp1_input", "temp"):
                        p = os.path.join(root, d, fn)
                        if os.path.exists(p):
                            with open(p, encoding="utf-8") as f:
                                t = int(f.read().strip()) / 1000
                            if 0 < t < 120:
                                best = max(best or 0, t)
            except OSError:
                continue
        return best

    @staticmethod
    def cpu_info() -> dict[str, Any]:
        if MOCK:
            return {"model": "AMD GX-215JJ SOC with Radeon(TM) R2E Graphics", "cores": 2,
                    "mhz": 2000, "flags": {"avx", "avx2", "sse4_2", "popcnt", "ssse3", "cx16", "aes"}}
        model, mhz, flags = "Unknown CPU", 0.0, set()
        try:
            with open("/proc/cpuinfo", encoding="utf-8") as f:
                for line in f:
                    if ":" not in line:
                        continue
                    k, v = (x.strip() for x in line.split(":", 1))
                    if k == "model name":
                        model = v
                    elif k == "cpu MHz":
                        mhz = max(mhz, float(v))
                    elif k == "flags" and not flags:
                        flags = set(v.split())
        except OSError:
            pass
        try:
            with open("/sys/devices/system/cpu/cpu0/cpufreq/cpuinfo_max_freq", encoding="utf-8") as f:
                mhz = max(mhz, int(f.read()) / 1000)
        except OSError:
            pass
        return {"model": model, "cores": os.cpu_count() or 1, "mhz": round(mhz), "flags": flags}

    # ------------------------------------------------------------ storage
    @staticmethod
    def volumes(host: dict[str, Any] | None) -> list[dict[str, Any]]:
        vols: list[dict[str, Any]] = []
        if host and host.get("disk_total"):
            gb = 1024 ** 3
            vols.append({"id": "data", "name": "Home Assistant data disk", "kind": "system",
                         "total": int(host["disk_total"] * gb), "used": int(host["disk_used"] * gb)})
        # Drives under /media (USB drives mounted by the host, including storage bank drives).
        for d in storagebank.scan():
            vols.append({"id": d["path"].strip("/"), "name": f"{d['label']} drive", "kind": "external",
                         "total": d["total"], "used": d["used"]})
        if MOCK:
            return vols
        seen = set()
        for path in ["/data"] + [d["path"] for d in storagebank.scan()]:
            try:
                seen.add(os.stat(path).st_dev)
            except OSError:
                pass
        for path in ["/share", "/backup"]:
            try:
                st = os.stat(path)
                if st.st_dev in seen:
                    continue
                seen.add(st.st_dev)
                fs = os.statvfs(path)
                total = fs.f_blocks * fs.f_frsize
                if total < 1024 ** 3:
                    continue
                vols.append({"id": path.strip("/"), "name": f"{path} drive", "kind": "external",
                             "total": total, "used": total - fs.f_bavail * fs.f_frsize})
            except OSError:
                continue
        return vols

    # ------------------------------------------------------------ apps
    @staticmethod
    def _resolve_url(info: dict[str, Any]) -> str | None:
        """What to probe for an app: its web UI if it has one, its sidebar page, else a plain TCP port.
        Many apps (MQTT, Postgres, Wyoming voice services) don't speak HTTP at all, so those only get
        a TCP connect check instead of being reported as 'not responding'."""
        host = info.get("hostname")
        if not host:
            return None
        webui = info.get("webui") or ""
        m = re.search(r"\[PORT:(\d+)\]", webui)
        if m:
            proto = re.search(r"\[PROTO:(\w+)\]", webui)
            if proto:  # e.g. [PROTO:ssl] -> https when the app's "ssl" option is on
                scheme = "https" if (info.get("options") or {}).get(proto.group(1)) else "http"
            else:
                scheme = "https" if webui.startswith("https") else "http"
            path = webui.split("]", 2)[-1] if webui.count("]") >= 2 else "/"
            path = path if path.startswith("/") else "/"
            return f"{scheme}://{host}:{m.group(1)}{path}"
        if info.get("ingress") and info.get("ingress_port"):
            return f"http://{host}:{info['ingress_port']}/"
        for key in (info.get("network") or {}):
            port = key.split("/")[0]
            if key.endswith("/tcp"):
                return f"tcp://{host}:{port}"
        return None

    def _apps(self, settings: dict[str, Any], backups: list[dict[str, Any]]) -> list[dict[str, Any]]:
        listing = supervisor.get("/addons") or {}
        apps = []
        overrides = settings.get("app_urls") or {}
        for a in listing.get("addons", []):
            slug = a["slug"]
            info = supervisor.get(f"/addons/{slug}/info") or {}
            stats = supervisor.get(f"/addons/{slug}/stats") if a.get("state") == "started" else None
            url = overrides.get(slug) or self._resolve_url(info)
            up, status, latency = (False, None, None)
            if a.get("state") == "started" and url:
                up, status, latency = supervisor.probe(url)
            elif a.get("state") == "started":
                up = True  # no web port to probe; the container is running
            last_backup = None
            for b in backups:
                if slug in ((b.get("content") or {}).get("addons") or []):
                    ts = _parse_date(b.get("date"))
                    if ts and (last_backup is None or ts > last_backup["ts"]):
                        last_backup = {"ts": ts, "name": b.get("name"), "location": b.get("location") or "local"}
            category = next((c["key"] for c in CATALOG if any(m in slug.lower() for m in c["match"])), None)
            apps.append({
                "slug": slug, "name": a.get("name", slug), "state": a.get("state"),
                "version": a.get("version"), "update_available": bool(a.get("update_available")),
                "category": category, "webui": info.get("webui"), "network": info.get("network") or {},
                "ingress": bool(info.get("ingress")), "probe_url": url, "up": up, "http_status": status,
                "latency_ms": latency,
                "cpu": (stats or {}).get("cpu_percent"), "mem": (stats or {}).get("memory_usage"),
                "last_backup": last_backup, "self": SELF_SLUG_HINT in slug,
            })
        return apps

    # ------------------------------------------------------------ main
    def collect(self) -> None:
        settings = db.get_settings()
        now = int(time.time())
        host = supervisor.get("/host/info") or {}
        info = supervisor.get("/info") or {}
        os_info = supervisor.get("/os/info") or {}
        backups = (supervisor.get("/backups") or {}).get("backups", [])
        mounts = (supervisor.get("/mounts") or {}).get("mounts", [])
        resolution = supervisor.get("/resolution/info") or {}
        core = supervisor.get("/core/stats") or {}

        cpu = self._cpu_percent()
        mem_total, mem_used = self._memory()
        load1, temp = self._load(), self._temp()
        if cpu is not None:
            db.q("INSERT OR REPLACE INTO samples(ts, cpu, mem_used, mem_total, load1, temp) VALUES(?,?,?,?,?,?)",
                 (now, cpu, mem_used, mem_total, load1, temp))

        vols = self.volumes(host)
        if time.time() - self._last_storage > 3600:
            db.exec_many("INSERT OR REPLACE INTO storage(ts, volume, used, total) VALUES(?,?,?,?)",
                         [(now, v["id"], v["used"], v["total"]) for v in vols])
            self._last_storage = time.time()
        for v in vols:
            v["forecast"] = forecast(v["id"], v["total"])

        apps = self._apps(settings, backups)
        db.exec_many("INSERT OR REPLACE INTO app_samples(ts, slug, cpu, mem, up, latency_ms) VALUES(?,?,?,?,?,?)",
                     [(now, a["slug"], a["cpu"], a["mem"], 1 if a["up"] else 0, a["latency_ms"]) for a in apps])
        # keep 7 days of minute samples
        db.q("DELETE FROM samples WHERE ts < ?", (now - 7 * 86400,))
        db.q("DELETE FROM app_samples WHERE ts < ?", (now - 7 * 86400,))

        latest_backup = max((_parse_date(b.get("date")) or 0 for b in backups), default=0) or None
        offsite = [b for b in backups if b.get("location")]
        snap = {
            "ready": True, "ts": now,
            "host": {"hostname": host.get("hostname"), "os": host.get("operating_system"),
                     "ha_version": info.get("homeassistant"), "supervisor": info.get("supervisor"),
                     "boot": (host.get("boot_timestamp") or 0) // 1_000_000 or None,
                     "disk_life_used": host.get("disk_life_time"), "data_disk": os_info.get("data_disk"),
                     "cpu": cpu, "mem_total": mem_total, "mem_used": mem_used, "load1": load1, "temp": temp,
                     "core_mem": core.get("memory_usage")},
            "cpu_info": {k: (sorted(v) if isinstance(v, set) else v) for k, v in self.cpu_info().items()
                         if k != "flags"},
            "volumes": vols, "apps": apps, "mounts": mounts,
            "backups": {"count": len(backups), "latest": latest_backup,
                        "latest_offsite": max((_parse_date(b.get("date")) or 0 for b in offsite), default=0) or None,
                        "total_gb": round(sum(float(b.get("size") or 0) for b in backups), 1)},
            "resolution": {"unhealthy": resolution.get("unhealthy", []),
                           "unsupported": resolution.get("unsupported", []),
                           "issues": len(resolution.get("issues", []))},
        }
        # Storage bank: import Find My devices, create folders, sizes, alerts.
        if settings.get("bank_auto_create", True) and storagebank.drives():
            storagebank.import_findmy(settings.get("bank_device_kinds") or ["iphone", "ipad", "mac"])
        storagebank.sync()
        storagebank.refresh_sizes()
        bank = storagebank.summary(settings)
        bank_paths = {d["path"]: d["label"] for d in bank["drives"] if d["path"]}
        for v in vols:
            if "/" + v["id"] in bank_paths:
                v["kind"], v["name"] = "bank", f"Storage bank: {bank_paths['/' + v['id']]}"
        snap["bank"] = {k: bank[k] for k in ("total", "used", "free")} | {
            "drives": len(bank["drives"]), "online": sum(1 for d in bank["drives"] if d["online"]),
            "devices": len(bank["devices"])}
        snap["iphone_backups"] = iphone_backups()
        snap["coverage"] = coverage(apps)
        snap["alerts"] = alerts(snap, settings) + storagebank.alerts(bank) + iphone_alerts(snap["iphone_backups"]) + migrate.alerts()
        order = {"critical": 0, "warning": 1, "info": 2}
        snap["alerts"].sort(key=lambda a: order[a["level"]])
        snap["immich"] = immich_stats(settings)
        with self.lock:
            self.snapshot = snap
        publish(snap, settings)


def _parse_date(s: str | None) -> int | None:
    if not s:
        return None
    try:
        return int(datetime.fromisoformat(s.replace("Z", "+00:00")).timestamp())
    except ValueError:
        return None


def forecast(volume: str, total: int) -> dict[str, Any] | None:
    """Linear growth over the last 30 days -> days until full."""
    rows = db.q("SELECT ts, used FROM storage WHERE volume=? AND ts > ? ORDER BY ts",
                (volume, int(time.time()) - 30 * 86400))
    if len(rows) < 6 or rows[-1]["ts"] - rows[0]["ts"] < 86400:
        return None
    n = len(rows)
    mx = sum(r["ts"] for r in rows) / n
    my = sum(r["used"] for r in rows) / n
    den = sum((r["ts"] - mx) ** 2 for r in rows)
    if not den:
        return None
    slope = sum((r["ts"] - mx) * (r["used"] - my) for r in rows) / den  # bytes / second
    per_day = slope * 86400
    free = total - rows[-1]["used"]
    days = free / per_day if per_day > 0 else None
    return {"bytes_per_day": int(per_day), "days_until_full": int(days) if days else None}


def coverage(apps: list[dict[str, Any]]) -> list[dict[str, Any]]:
    out = []
    for c in CATALOG:
        matches = [a for a in apps if a["category"] == c["key"]]
        running = [a for a in matches if a["state"] == "started"]
        status = "replaced" if running and all(a["up"] for a in running) else \
            "problem" if matches else "missing"
        out.append({**{k: c[k] for k in ("key", "icloud", "suggest", "repo")}, "status": status,
                    "apps": [a["name"] for a in matches]})
    return out


def alerts(s: dict[str, Any], settings: dict[str, Any]) -> list[dict[str, str]]:
    out: list[dict[str, str]] = []
    now = time.time()
    max_age = int(settings.get("backup_max_age_days", 7)) * 86400
    for a in s["apps"]:
        if a["self"]:
            continue
        if a["category"] and a["state"] != "started":
            out.append({"level": "critical", "text": f"{a['name']} is stopped"})
        elif a["state"] == "started" and not a["up"]:
            out.append({"level": "critical", "text": f"{a['name']} is running but not responding"})
        if a["category"] and (not a["last_backup"] or now - a["last_backup"]["ts"] > max_age):
            age = "not in any Home Assistant backup yet" if not a["last_backup"] else \
                f"last included in a Home Assistant backup {int((now - a['last_backup']['ts']) / 86400)} days ago"
            out.append({"level": "warning", "text": f"{a['name']} add-on: {age}"})
        if a["update_available"]:
            out.append({"level": "info", "text": f"Update available for {a['name']}"})
    warn = float(settings.get("disk_warn_percent", 85))
    for v in s["volumes"]:
        pct = 100 * v["used"] / v["total"] if v["total"] else 0
        if pct >= warn:
            out.append({"level": "critical" if pct > 95 else "warning",
                        "text": f"{v['name']} is {pct:.0f}% full"})
        f = v.get("forecast") or {}
        if f.get("days_until_full") and f["days_until_full"] < 120:
            out.append({"level": "warning", "text": f"{v['name']} will be full in ~{f['days_until_full']} days"})
    h = s["host"]
    if h["mem_total"] and h["mem_used"] / h["mem_total"] > 0.88:
        out.append({"level": "warning", "text": f"RAM {100 * h['mem_used'] / h['mem_total']:.0f}% used"})
    if h["temp"] and h["temp"] > 80:
        out.append({"level": "warning", "text": f"CPU temperature {h['temp']:.0f} °C"})
    if not s["backups"]["latest_offsite"]:
        out.append({"level": "warning", "text": "No backup copy outside this machine (add a network or USB backup location)"})
    elif now - s["backups"]["latest_offsite"] > max_age:
        out.append({"level": "warning", "text": "Off-machine backup is older than "
                    f"{settings.get('backup_max_age_days', 7)} days"})
    for u in s["resolution"]["unhealthy"]:
        out.append({"level": "critical", "text": f"Supervisor reports system unhealthy: {u}"})
    order = {"critical": 0, "warning": 1, "info": 2}
    return sorted(out, key=lambda a: order[a["level"]])


IPHONE_STATUS = os.path.join(os.environ.get("SHARE_ROOT", "/share"), "iphone_backup", "status.json")


def iphone_backups() -> dict[str, Any] | None:
    """Status written by the iPhone Backup add-on."""
    try:
        with open(IPHONE_STATUS, encoding="utf-8") as f:
            data = json.load(f)
    except (OSError, ValueError):
        return None
    devs = [d for d in data.get("devices", []) if d.get("enabled", True)]
    return {"updated": data.get("updated"), "running": data.get("running"), "devices": devs,
            "stale_days": data.get("stale_days", 3),
            "ok": sum(1 for d in devs if not d.get("stale") and not d.get("last_error")),
            "latest": max((d.get("last_success") or 0 for d in devs), default=0) or None}


def iphone_alerts(ib: dict[str, Any] | None) -> list[dict[str, str]]:
    if not ib:
        return []
    out = []
    now = time.time()
    if ib.get("updated") and now - ib["updated"] > 3 * 3600:
        out.append({"level": "warning", "text": "iPhone Backup hasn't reported in over 3 hours. Is the add-on running?"})
    for d in ib["devices"]:
        name = d.get("name") or d.get("udid", "")[-8:]
        if not d.get("paired"):
            out.append({"level": "info", "text": f"{name}: plug it in by USB and pair it in iPhone Backup"})
        elif d.get("stale"):
            when = f"{int((now - d['last_success']) / 86400)} days" if d.get("last_success") else "ever"
            out.append({"level": "warning", "text": f"{name} hasn't backed up {'in ' + when if d.get('last_success') else 'yet'}"})
        if d.get("last_error"):
            out.append({"level": "warning", "text": f"{name} backup failed: {d['last_error']}"})
        if d.get("paired") and not d.get("encrypted"):
            out.append({"level": "info", "text": f"{name}: turn on backup encryption to include passwords and Health data"})
    return out


def immich_stats(settings: dict[str, Any]) -> dict[str, Any] | None:
    url, key = (settings.get("immich_url") or "").rstrip("/"), settings.get("immich_api_key")
    if MOCK:
        return {"photos": 18342, "videos": 911, "usage": 231_400_000_000}
    if not url or not key:
        return None
    import json
    import urllib.request
    try:
        req = urllib.request.Request(f"{url}/api/server/statistics", headers={"x-api-key": key, "Accept": "application/json"})
        with urllib.request.urlopen(req, timeout=10) as r:
            d = json.loads(r.read().decode())
        return {"photos": d.get("photos"), "videos": d.get("videos"), "usage": d.get("usage")}
    except Exception as exc:  # noqa: BLE001
        return {"error": str(exc)[:120]}


def publish(s: dict[str, Any], settings: dict[str, Any]) -> None:
    levels = [a["level"] for a in s["alerts"]]
    status = "critical" if "critical" in levels else "warning" if "warning" in levels else "ok"
    supervisor.post_ha_state("sensor.home_cloud_status", status, {
        "friendly_name": "Home Cloud status", "icon": "mdi:cloud-check",
        "alerts": [a["text"] for a in s["alerts"] if a["level"] != "info"]})
    for v in s["volumes"]:
        slug = re.sub(r"[^a-z0-9]+", "_", v["id"].lower()).strip("_")
        supervisor.post_ha_state(f"sensor.home_cloud_{slug}_free", round((v["total"] - v["used"]) / 1e9, 1), {
            "friendly_name": f"{v['name']} free", "unit_of_measurement": "GB", "icon": "mdi:harddisk",
            "percent_used": round(100 * v["used"] / v["total"], 1) if v["total"] else None})
    saved = sum(float(x.get("monthly") or 0) for x in settings.get("subscriptions", []) if x.get("cancelled"))
    supervisor.post_ha_state("sensor.home_cloud_monthly_savings", round(saved, 2), {
        "friendly_name": "Home Cloud monthly savings", "unit_of_measurement": settings.get("currency", "R"),
        "icon": "mdi:piggy-bank"})


state = State()
