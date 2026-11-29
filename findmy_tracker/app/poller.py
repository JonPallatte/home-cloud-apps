"""Background polling, retention and reverse geocoding."""
from __future__ import annotations

import json
import logging
import math
import os
import queue
import random
import threading
import time
import urllib.parse
import urllib.request
from typing import Any

from . import db
from .icloud import registry

log = logging.getLogger("findmy.poller")

DEMO = os.environ.get("FINDMY_DEMO") == "1"
VERSION = os.environ.get("APP_VERSION", "dev")


def haversine(lat1: float, lon1: float, lat2: float, lon2: float) -> float:
    r = 6371000.0
    p1, p2 = math.radians(lat1), math.radians(lat2)
    dp, dl = p2 - p1, math.radians(lon2 - lon1)
    a = math.sin(dp / 2) ** 2 + math.cos(p1) * math.cos(p2) * math.sin(dl / 2) ** 2
    return 2 * r * math.asin(math.sqrt(a))


class Poller:
    def __init__(self) -> None:
        self.wake = threading.Event()
        self.last_poll: int | None = None
        self.next_poll: int | None = None
        self.last_result: str = "Not polled yet"
        self.running = False
        self._last_purge = 0.0

    def start(self) -> None:
        threading.Thread(target=self._loop, daemon=True, name="poller").start()

    def poll_now(self) -> None:
        self.wake.set()

    def _loop(self) -> None:
        if not DEMO:
            registry.load_saved()
        while True:
            settings = db.get_settings()
            try:
                self.running = True
                self.poll_once(settings)
            except Exception:  # noqa: BLE001
                log.exception("Poll cycle failed")
                self.last_result = "Poll failed, see add-on log"
            finally:
                self.running = False
            if time.time() - self._last_purge > 6 * 3600:
                removed = db.purge(int(settings["retention_days"]))
                if removed:
                    log.info("Retention: removed %d points older than %s days",
                             removed, settings["retention_days"])
                self._last_purge = time.time()
            interval = max(1, int(settings["poll_minutes"])) * 60
            self.next_poll = int((time.time() + interval) * 1000)
            self.wake.wait(interval)
            self.wake.clear()

    def poll_once(self, settings: dict[str, Any]) -> None:
        snapshots: dict[str, dict[str, Any]] = {}
        if DEMO:
            snapshots = {s["id"]: s for s in demo_snapshots()}
        else:
            for acc in list(registry.accounts.values()):
                self._maybe_retry(acc)
                for snap in acc.poll(bool(settings["request_fresh_location"])):
                    if not snap.get("id"):
                        continue
                    prev = snapshots.get(snap["id"])
                    # Same device can show up via two Apple IDs (family). Keep the fresher fix.
                    if prev and _loc_ts(prev) >= _loc_ts(snap):
                        continue
                    snapshots[snap["id"]] = snap

        new_points = 0
        min_move = float(settings.get("min_move_meters") or 0)
        for snap in snapshots.values():
            loc = snap.get("location")
            ts = _loc_ts(snap) or None
            db.upsert_device({**{k: snap.get(k) for k in (
                "id", "account", "name", "display_name", "device_class", "owner_guess",
                "battery", "battery_status")}, "last_seen": ts})
            if not loc or loc.get("latitude") is None or not ts:
                continue
            point = {
                "device_id": snap["id"], "ts": ts,
                "lat": float(loc["latitude"]), "lon": float(loc["longitude"]),
                "accuracy": loc.get("horizontalAccuracy"), "altitude": loc.get("altitude"),
                "position_type": loc.get("positionType"), "battery": snap.get("battery"),
            }
            if min_move > 0:
                last = db.last_location(snap["id"])
                if last and haversine(last["lat"], last["lon"], point["lat"], point["lon"]) < min_move \
                        and ts - last["ts"] < 3600_000:
                    continue
            if db.insert_location(point):
                new_points += 1
        export_devices()
        self.last_poll = int(time.time() * 1000)
        self.last_result = f"{len(snapshots)} devices, {new_points} new locations"
        log.info("Poll: %s", self.last_result)


    _retry_at: dict[str, float] = {}

    def _maybe_retry(self, acc) -> None:
        """Retry accounts that failed for transient reasons (network down at boot etc.)."""
        if acc.state not in ("error", "logged_out"):
            return
        err = (acc.error or "").lower()
        if any(w in err for w in ("incorrect", "locked", "security key")):
            return
        if time.time() < self._retry_at.get(acc.apple_id, 0):
            return
        self._retry_at[acc.apple_id] = time.time() + 1800
        row = db.one("SELECT password FROM accounts WHERE apple_id=?", (acc.apple_id,))
        if row and row["password"]:
            log.info("Retrying sign-in for %s", acc.apple_id)
            acc.login(row["password"])


def export_devices() -> None:
    """Share the device list (names and owners only, never locations) with other add-ons,
    so Home Cloud's storage bank can create a folder per device."""
    share = os.environ.get("SHARE_ROOT", "/share")
    if not os.path.isdir(share):
        return
    rows = db.rows("SELECT id, name, display_name, device_class, owner_guess, person, hidden FROM devices")
    out = {"version": 1, "updated": int(time.time()), "devices": [
        {"id": r["id"], "name": r["name"], "display_name": r["display_name"],
         "device_class": r["device_class"], "person": r["person"] or r["owner_guess"],
         "hidden": bool(r["hidden"])} for r in rows]}
    folder = os.path.join(share, "findmy_tracker")
    try:
        os.makedirs(folder, exist_ok=True)
        tmp = os.path.join(folder, "devices.json.tmp")
        with open(tmp, "w", encoding="utf-8") as f:
            json.dump(out, f, indent=2)
        os.replace(tmp, os.path.join(folder, "devices.json"))
    except OSError as exc:
        log.debug("Could not export devices: %s", exc)


def _loc_ts(snap: dict[str, Any]) -> int:
    loc = snap.get("location") or {}
    try:
        return int(loc.get("timeStamp") or 0)
    except (TypeError, ValueError):
        return 0


# ---------------------------------------------------------------- geocoding
class Geocoder:
    """Reverse geocodes current positions via OpenStreetMap Nominatim (1 req/s)."""

    def __init__(self) -> None:
        self.q: queue.Queue[tuple[float, float]] = queue.Queue()
        self.pending: set[str] = set()
        threading.Thread(target=self._loop, daemon=True, name="geocoder").start()

    @staticmethod
    def key(lat: float, lon: float) -> str:
        return f"{lat:.4f},{lon:.4f}"

    def lookup(self, lat: float, lon: float) -> str | None:
        k = self.key(lat, lon)
        r = db.one("SELECT label FROM geocache WHERE key=?", (k,))
        if r:
            return r["label"]
        if k not in self.pending and not DEMO:
            self.pending.add(k)
            self.q.put((lat, lon))
        return None

    def _loop(self) -> None:
        while True:
            lat, lon = self.q.get()
            k = self.key(lat, lon)
            try:
                url = "https://nominatim.openstreetmap.org/reverse?" + urllib.parse.urlencode(
                    {"lat": lat, "lon": lon, "format": "jsonv2", "zoom": 18, "addressdetails": 1})
                req = urllib.request.Request(url, headers={
                    "User-Agent": f"FindMyTracker-HomeAssistant/{VERSION}"})
                with urllib.request.urlopen(req, timeout=15) as resp:
                    data = json.loads(resp.read().decode())
                db.execute("INSERT OR REPLACE INTO geocache(key, label, ts) VALUES(?,?,?)",
                           (k, _short_address(data), int(time.time())))
            except Exception as exc:  # noqa: BLE001
                log.debug("Geocode failed for %s: %s", k, exc)
            finally:
                self.pending.discard(k)
            time.sleep(1.1)


def _short_address(data: dict[str, Any]) -> str:
    a = data.get("address") or {}
    street = " ".join(x for x in (a.get("house_number"), a.get("road")) if x)
    area = a.get("suburb") or a.get("neighbourhood") or a.get("village") or a.get("town")
    city = a.get("city") or a.get("town") or a.get("municipality")
    parts = [p for p in (data.get("name") if data.get("name") and data.get("name") != a.get("road") else None,
                         street, area, city if city != area else None) if p]
    return ", ".join(parts[:3]) or data.get("display_name", "")[:80]


# ---------------------------------------------------------------- demo data
_demo_state: dict[str, list[float]] = {}


def demo_snapshots() -> list[dict[str, Any]]:
    base = {
        "demo-alex-iphone": ("Alex's iPhone", "iPhone 16 Pro", "iPhone", -33.9036, 18.4207, 0.82),
        "demo-alex-watch": ("Alex's Apple Watch", "Apple Watch Series 10", "Watch", -33.9038, 18.4209, 0.64),
        "demo-sam-iphone": ("Sam's iPhone", "iPhone 15", "iPhone", -33.9249, 18.4241, 0.47),
        "demo-sam-ipad": ("Sam's iPad", "iPad Air", "iPad", -33.9580, 18.4610, 0.91),
    }
    out = []
    now = int(time.time() * 1000)
    for did, (name, disp, cls, lat, lon, batt) in base.items():
        st = _demo_state.setdefault(did, [lat, lon])
        if cls in ("iPhone", "Watch"):
            st[0] += random.uniform(-0.002, 0.002)
            st[1] += random.uniform(-0.002, 0.002)
        out.append({
            "id": did, "account": "demo@icloud.com", "name": name, "display_name": disp,
            "device_class": cls, "owner_guess": name.split("'")[0], "battery": batt,
            "battery_status": "NotCharging",
            "location": {"latitude": st[0], "longitude": st[1], "horizontalAccuracy": 12,
                         "timeStamp": now, "positionType": "GPS"},
        })
    return out


def seed_demo_history() -> None:
    if db.one("SELECT 1 FROM locations LIMIT 1"):
        return
    now = int(time.time() * 1000)
    snaps = demo_snapshots()
    for s in snaps:
        db.upsert_device({k: s.get(k) for k in ("id", "account", "name", "display_name",
                         "device_class", "owner_guess", "battery", "battery_status")} | {"last_seen": now})
    # Three days of a commuting pattern for the two iPhones.
    routes = {
        "demo-alex-iphone": [(-33.9036, 18.4207), (-33.9249, 18.4241), (-33.9340, 18.4470)],
        "demo-sam-iphone": [(-33.9036, 18.4207), (-33.9150, 18.3900), (-33.9249, 18.4241)],
    }
    for did, pts in routes.items():
        for step in range(3 * 288):
            ts = now - (3 * 288 - step) * 300_000
            hour = (ts // 3600_000 + 2) % 24
            seg = 0 if hour < 7 or hour >= 18 else (1 if hour < 12 else 2)
            a, b = pts[seg], pts[(seg + 1) % 3]
            f = ((ts // 300_000) % 12) / 12 if hour in (7, 12, 17) else 0
            lat = a[0] + (b[0] - a[0]) * f + random.uniform(-0.0004, 0.0004)
            lon = a[1] + (b[1] - a[1]) * f + random.uniform(-0.0004, 0.0004)
            db.insert_location({"device_id": did, "ts": ts, "lat": lat, "lon": lon,
                                "accuracy": 15, "altitude": None, "position_type": "GPS",
                                "battery": 0.5})


poller = Poller()
geocoder = Geocoder()
