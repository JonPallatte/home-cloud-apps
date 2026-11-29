"""Thin read-only client for the Home Assistant Supervisor API (with a mock for testing)."""
from __future__ import annotations

import json
import logging
import os
import random
import socket
import ssl
import time
import urllib.error
import urllib.request
from typing import Any

log = logging.getLogger("homecloud.supervisor")
TOKEN = os.environ.get("SUPERVISOR_TOKEN", "")
BASE = "http://supervisor"
MOCK = os.environ.get("HOMECLOUD_MOCK") == "1"


def get(path: str, timeout: float = 10) -> Any:
    """GET a Supervisor endpoint and return its `data` payload (None on failure)."""
    if MOCK:
        return _mock(path)
    req = urllib.request.Request(BASE + path, headers={"Authorization": f"Bearer {TOKEN}"})
    try:
        with urllib.request.urlopen(req, timeout=timeout) as resp:
            body = json.loads(resp.read().decode())
            return body.get("data", body)
    except urllib.error.HTTPError as exc:
        log.debug("Supervisor %s -> HTTP %s", path, exc.code)
    except Exception as exc:  # noqa: BLE001
        log.debug("Supervisor %s failed: %s", path, exc)
    return None


def call(method: str, path: str, data: dict[str, Any] | None = None, timeout: float = 60) -> Any:
    """Change something through the Supervisor API (start/stop an app, set its options).
    Returns the `data` payload ({} if empty) on success, None on failure."""
    if MOCK:
        log.info("MOCK %s %s %s", method, path, json.dumps(data)[:200] if data else "")
        if path.endswith("/options") and data and "options" in data:
            _MOCK_OPTIONS[path.split("/")[2]] = dict(data["options"])
        return {}
    body = json.dumps(data).encode() if data is not None else None
    req = urllib.request.Request(BASE + path, data=body, method=method,
                                 headers={"Authorization": f"Bearer {TOKEN}", "Content-Type": "application/json"})
    try:
        with urllib.request.urlopen(req, timeout=timeout) as resp:
            raw = resp.read().decode() or "{}"
            out = json.loads(raw)
            return out.get("data", {}) if isinstance(out, dict) else {}
    except urllib.error.HTTPError as exc:
        log.warning("Supervisor %s %s -> HTTP %s %s", method, path, exc.code, exc.read()[:200])
    except Exception as exc:  # noqa: BLE001
        log.warning("Supervisor %s %s failed: %s", method, path, exc)
    return None


def post_ha_state(entity_id: str, state: Any, attributes: dict[str, Any]) -> None:
    """Publish a sensor to Home Assistant via the Core API proxy."""
    if MOCK or not TOKEN:
        return
    data = json.dumps({"state": state, "attributes": attributes}).encode()
    req = urllib.request.Request(
        f"{BASE}/core/api/states/{entity_id}", data=data, method="POST",
        headers={"Authorization": f"Bearer {TOKEN}", "Content-Type": "application/json"})
    try:
        urllib.request.urlopen(req, timeout=10).close()
    except Exception as exc:  # noqa: BLE001
        log.debug("Could not publish %s: %s", entity_id, exc)


def probe(url: str, timeout: float = 5) -> tuple[bool, int | None, int | None]:
    """Health probe. Returns (up, status, latency_ms).
    http(s)://… : any HTTP status below 500 counts as up (self-signed certificates are accepted).
    tcp://host:port : up if the port accepts a connection."""
    if MOCK:
        up = "nextcloud" not in url
        return up, (200 if up else None), (random.randint(8, 120) if up else None)
    start = time.monotonic()
    if url.startswith("tcp://"):
        host, _, port = url[6:].rpartition(":")
        try:
            with socket.create_connection((host, int(port)), timeout=timeout):
                return True, None, int((time.monotonic() - start) * 1000)
        except (OSError, ValueError):
            return False, None, None
    ctx = ssl.create_default_context()
    ctx.check_hostname = False
    ctx.verify_mode = ssl.CERT_NONE  # local apps use self-signed certificates; this is a liveness check only
    try:
        req = urllib.request.Request(url, headers={"User-Agent": "HomeCloud-Health/1.0"})
        with urllib.request.urlopen(req, timeout=timeout, context=ctx) as resp:
            return resp.status < 500, resp.status, int((time.monotonic() - start) * 1000)
    except urllib.error.HTTPError as exc:
        return exc.code < 500, exc.code, int((time.monotonic() - start) * 1000)
    except Exception:  # noqa: BLE001
        return False, None, None


# ---------------------------------------------------------------- mock data
_MOCK_ADDONS = [
    ("core_mosquitto", "Mosquitto broker", "started", None, False),
    ("a0d7b954_vaultwarden", "Vaultwarden (Bitwarden)", "started", "http://[HOST]:[PORT:7277]", False),
    ("db21ed7f_immich", "Immich", "started", "http://[HOST]:[PORT:2283]", False),
    ("db21ed7f_nextcloud", "Nextcloud", "stopped", "https://[HOST]:[PORT:443]", False),
    ("a0d7b954_tailscale", "Tailscale", "started", None, True),
    ("local_findmy_tracker", "Find My Tracker", "started", None, True),
    ("local_iphone_backup", "iPhone Backup", "started", None, True),
    ("local_radicale", "Calendar & Contacts", "started", "http://[HOST]:[PORT:5232]/.web/", False),
    ("local_home_cloud", "Home Cloud", "started", None, True),
]


_MOCK_OPTIONS: dict[str, dict[str, Any]] = {
    "db21ed7f_immich": {"data_location": os.path.join(os.environ.get("SHARE_ROOT", "/share"), "immich"), "TZ": "Africa/Johannesburg"},
}


def _mock(path: str) -> Any:
    now = time.time()
    if path == "/addons":
        return {"addons": [{"slug": s, "name": n, "state": st, "version": "1.0.0",
                            "update_available": s.endswith("vaultwarden"), "icon": True,
                            "repository": s.split("_")[0]} for s, n, st, _, _ in _MOCK_ADDONS]}
    if path.startswith("/addons/") and path.endswith("/info"):
        slug = path.split("/")[2]
        m = next(a for a in _MOCK_ADDONS if a[0] == slug)
        port = {"a0d7b954_vaultwarden": {"80/tcp": 7277}, "db21ed7f_immich": {"8080/tcp": 2283},
                "db21ed7f_nextcloud": {"443/tcp": 443}, "local_radicale": {"5232/tcp": 5232}}.get(slug, {})
        return {"slug": slug, "name": m[1], "state": m[2], "webui": m[3], "ingress": m[4],
                "ingress_panel": m[4], "ingress_port": 8099 if m[4] else None,
                "hostname": slug.replace("_", "-"), "network": port, "version": "1.0.0",
                "version_latest": "1.0.1" if slug.endswith("vaultwarden") else "1.0.0",
                "update_available": slug.endswith("vaultwarden"), "options": dict(_MOCK_OPTIONS.get(slug, {}))}
    if path.startswith("/addons/") and path.endswith("/stats"):
        slug = path.split("/")[2]
        mem = {"db21ed7f_immich": 3_100_000_000, "a0d7b954_vaultwarden": 48_000_000,
               "local_findmy_tracker": 95_000_000, "a0d7b954_tailscale": 40_000_000}.get(slug, 60_000_000)
        return {"cpu_percent": round(random.uniform(0.2, 35 if "immich" in slug else 3), 1),
                "memory_usage": mem, "memory_limit": 16_000_000_000, "memory_percent": mem / 16e9 * 100}
    if path == "/core/stats":
        return {"cpu_percent": round(random.uniform(2, 9), 1), "memory_usage": 780_000_000}
    if path == "/supervisor/stats":
        return {"cpu_percent": 0.8, "memory_usage": 210_000_000}
    if path == "/host/info":
        return {"hostname": "homeassistant", "operating_system": "Home Assistant OS 16.3",
                "disk_total": 476.9, "disk_used": 61.2, "disk_free": 415.7, "disk_life_time": 4.0,
                "boot_timestamp": int((now - 86400 * 12) * 1e6), "chassis": "embedded"}
    if path == "/os/info":
        return {"version": "16.3", "board": "generic-x86-64", "data_disk": "/dev/sda8"}
    if path == "/info":
        return {"homeassistant": "2026.11.3", "supervisor": "2026.11.2", "machine": "generic-x86-64"}
    if path == "/backups":
        return {"backups": [
            {"slug": "a1", "name": "Automatic backup", "date": time.strftime("%Y-%m-%dT%H:%M:%S+00:00", time.gmtime(now - 86400 * 1.2)),
             "type": "partial", "size": 1.9, "content": {"homeassistant": True, "addons": [
                 "a0d7b954_vaultwarden", "local_findmy_tracker", "a0d7b954_tailscale", "local_home_cloud"], "folders": []},
             "location": None},
            {"slug": "a2", "name": "Full backup", "date": time.strftime("%Y-%m-%dT%H:%M:%S+00:00", time.gmtime(now - 86400 * 16)),
             "type": "full", "size": 42.0, "content": {"homeassistant": True, "addons": [a[0] for a in _MOCK_ADDONS], "folders": ["share", "media"]},
             "location": "nas_backup"},
        ]}
    if path == "/mounts":
        return {"mounts": [{"name": "nas_backup", "usage": "backup", "type": "cifs", "server": "192.168.1.20",
                            "share": "ha-backups", "state": "active"}]}
    if path == "/resolution/info":
        return {"unhealthy": [], "unsupported": [], "issues": []}
    return None
