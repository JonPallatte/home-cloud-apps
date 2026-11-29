"""MBO Aircon Control - Home Assistant add-on backend (v1.0.1).

Talks to Home Assistant Core through the Supervisor proxy, controls any
climate entity (Gree, Midea, Tuya, etc. integrations) and decodes error
codes reported by the unit or by a separate error sensor.
"""

import asyncio
import json
import logging
import os
import time
from pathlib import Path

from aiohttp import ClientSession, ClientTimeout, web

import error_codes as ec

VERSION = os.environ.get("ADDON_VERSION", "1.0.1")
DATA_DIR = Path(os.environ.get("DATA_DIR", "/data"))
OPTIONS_FILE = DATA_DIR / "options.json"
HISTORY_FILE = DATA_DIR / "error_history.json"
STATIC_DIR = Path(__file__).parent / "static"
PORT = int(os.environ.get("PORT", "8099"))

# Inside the add-on: Supervisor proxy. For local dev: set HA_URL + HA_TOKEN.
HA_URL = os.environ.get("HA_URL", "http://supervisor/core").rstrip("/")
HA_TOKEN = os.environ.get("HA_TOKEN") or os.environ.get("SUPERVISOR_TOKEN", "")

ERROR_ATTRS = (
    "error_code", "error", "fault_code", "fault", "err_code", "errcode",
    "malfunction", "error_msg", "fault_status", "error_status",
)
ALLOWED_SERVICES = {
    "set_temperature", "set_hvac_mode", "set_fan_mode", "set_swing_mode",
    "set_preset_mode", "turn_on", "turn_off",
}
MAX_HISTORY = 500

logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(message)s")
log = logging.getLogger("mbo_aircon")


def load_options():
    defaults = {"code_set": "auto", "poll_seconds": 5, "notify_on_error": True, "units": []}
    try:
        defaults.update(json.loads(OPTIONS_FILE.read_text()))
    except FileNotFoundError:
        log.warning("No options.json found, using defaults")
    except Exception as exc:  # noqa: BLE001
        log.error("Could not read options: %s", exc)
    return defaults


class AirconHub:
    def __init__(self, options):
        self.options = options
        self.session = None
        self.units = {}          # entity_id -> unit dict
        self.active_errors = {}  # entity_id -> code
        self.history = self._load_history()
        self.last_poll = 0
        self.last_error = None

    # ---------- persistence ----------
    def _load_history(self):
        try:
            return json.loads(HISTORY_FILE.read_text())
        except Exception:  # noqa: BLE001
            return []

    def _save_history(self):
        try:
            DATA_DIR.mkdir(parents=True, exist_ok=True)
            HISTORY_FILE.write_text(json.dumps(self.history[-MAX_HISTORY:]))
        except Exception as exc:  # noqa: BLE001
            log.error("Could not save history: %s", exc)

    # ---------- HA API ----------
    async def start(self):
        self.session = ClientSession(
            headers={"Authorization": f"Bearer {HA_TOKEN}", "Content-Type": "application/json"},
            timeout=ClientTimeout(total=10),
        )

    async def stop(self):
        if self.session:
            await self.session.close()

    async def ha_get(self, path):
        async with self.session.get(f"{HA_URL}/api{path}") as resp:
            resp.raise_for_status()
            return await resp.json()

    async def ha_service(self, domain, service, data):
        async with self.session.post(f"{HA_URL}/api/services/{domain}/{service}", json=data) as resp:
            text = await resp.text()
            if resp.status >= 400:
                raise web.HTTPBadGateway(text=f"Home Assistant returned {resp.status}: {text[:200]}")
            return json.loads(text) if text else []

    # ---------- polling ----------
    def _configured_units(self):
        return {u["entity"]: u for u in self.options.get("units") or [] if u.get("entity")}

    async def poll(self):
        states = await self.ha_get("/states")
        by_id = {s["entity_id"]: s for s in states}
        configured = self._configured_units()
        entity_ids = list(configured) if configured else sorted(
            e for e in by_id if e.startswith("climate.")
        )
        units = {}
        for eid in entity_ids:
            st = by_id.get(eid)
            cfg = configured.get(eid, {})
            units[eid] = self._build_unit(eid, st, cfg, by_id)
        self.units = units
        self.last_poll = time.time()
        self.last_error = None
        await self._track_errors()

    def _build_unit(self, eid, st, cfg, by_id):
        attrs = (st or {}).get("attributes", {})
        code_set = cfg.get("code_set") or self.options.get("code_set", "auto")

        raw_error, source = None, None
        sensor_id = cfg.get("error_sensor")
        if sensor_id and sensor_id in by_id:
            raw_error, source = by_id[sensor_id]["state"], sensor_id
        else:
            for key in ERROR_ATTRS:
                if key in attrs and attrs[key] not in (None, ""):
                    raw_error, source = attrs[key], f"attribute:{key}"
                    break
        code = ec.normalise(raw_error)

        return {
            "entity_id": eid,
            "name": cfg.get("name") or attrs.get("friendly_name") or eid,
            "available": bool(st) and st["state"] not in ("unavailable", "unknown"),
            "state": (st or {}).get("state", "missing"),
            "current_temperature": attrs.get("current_temperature"),
            "target_temperature": attrs.get("temperature"),
            "min_temp": attrs.get("min_temp", 16),
            "max_temp": attrs.get("max_temp", 30),
            "temp_step": attrs.get("target_temp_step") or 1,
            "current_humidity": attrs.get("current_humidity"),
            "hvac_modes": attrs.get("hvac_modes", []),
            "hvac_action": attrs.get("hvac_action"),
            "fan_mode": attrs.get("fan_mode"),
            "fan_modes": attrs.get("fan_modes", []),
            "swing_mode": attrs.get("swing_mode"),
            "swing_modes": attrs.get("swing_modes", []),
            "preset_mode": attrs.get("preset_mode"),
            "preset_modes": attrs.get("preset_modes", []),
            "code_set": code_set,
            "error": {
                "raw": raw_error,
                "source": source,
                "code": code,
                "decoded": ec.decode(code, code_set) if code and code != "FAULT" else None,
                "monitored": source is not None,
            },
        }

    async def _track_errors(self):
        for eid, unit in self.units.items():
            code = unit["error"]["code"]
            prev = self.active_errors.get(eid)
            if code == prev:
                continue
            now = time.strftime("%Y-%m-%d %H:%M:%S")
            if code:
                decoded = unit["error"]["decoded"]
                meaning = "; ".join(f"{m['set_label']}: {m['meaning']}" for m in (decoded or {}).get("matches", [])) \
                    or "Unknown code - check the unit's manual"
                self.history.append({"time": now, "entity_id": eid, "name": unit["name"],
                                     "event": "error", "code": code, "meaning": meaning})
                log.warning("%s reported %s (%s)", unit["name"], code, meaning)
                if self.options.get("notify_on_error", True):
                    await self._notify(unit, code, meaning)
            elif prev:
                self.history.append({"time": now, "entity_id": eid, "name": unit["name"],
                                     "event": "cleared", "code": prev, "meaning": "Error cleared"})
            self.active_errors[eid] = code
            self._save_history()

    async def _notify(self, unit, code, meaning):
        try:
            await self.ha_service("persistent_notification", "create", {
                "title": f"Aircon error {code} on {unit['name']}",
                "message": f"{meaning}\n\nOpen the Aircon panel for checks you can do.",
                "notification_id": f"mbo_aircon_{unit['entity_id']}",
            })
        except Exception as exc:  # noqa: BLE001
            log.error("Notification failed: %s", exc)

    async def poll_loop(self):
        while True:
            try:
                await self.poll()
            except Exception as exc:  # noqa: BLE001
                self.last_error = str(exc)
                log.error("Poll failed: %s", exc)
            await asyncio.sleep(max(2, int(self.options.get("poll_seconds", 5))))

    # ---------- control ----------
    async def control(self, entity_id, service, data):
        if service not in ALLOWED_SERVICES:
            raise web.HTTPBadRequest(text=f"Service {service} not allowed")
        if entity_id not in self.units:
            raise web.HTTPNotFound(text=f"Unknown unit {entity_id}")
        payload = {"entity_id": entity_id, **(data or {})}
        if service == "turn_on":
            try:
                await self.ha_service("climate", "turn_on", payload)
            except web.HTTPBadGateway:
                # Some integrations don't support turn_on: fall back to a mode.
                modes = [m for m in self.units[entity_id]["hvac_modes"] if m != "off"]
                mode = "cool" if "cool" in modes else (modes[0] if modes else "cool")
                await self.ha_service("climate", "set_hvac_mode", {"entity_id": entity_id, "hvac_mode": mode})
        elif service == "turn_off":
            await self.ha_service("climate", "set_hvac_mode", {"entity_id": entity_id, "hvac_mode": "off"})
        else:
            await self.ha_service("climate", service, payload)
        await asyncio.sleep(0.6)
        try:
            await self.poll()
        except Exception as exc:  # noqa: BLE001
            log.error("Refresh after control failed: %s", exc)


# ---------- web app ----------
routes = web.RouteTableDef()

# Inside Home Assistant only the ingress proxy (the sidebar) may connect.
# Uses the real socket address, never forwarded headers.
INGRESS_ONLY = bool(os.environ.get("SUPERVISOR_TOKEN")) and not os.environ.get("HA_URL")
ALLOWED_PEERS = {"172.30.32.2", "127.0.0.1", "::1"}


@web.middleware
async def ingress_guard(request, handler):
    if INGRESS_ONLY:
        peer = request.transport.get_extra_info("peername") if request.transport else None
        if not peer or peer[0] not in ALLOWED_PEERS:
            raise web.HTTPForbidden(text="Open this app from the Home Assistant sidebar.")
    return await handler(request)


@routes.get("/")
async def index(_request):
    return web.FileResponse(STATIC_DIR / "index.html")


@routes.get("/api/status")
async def status(request):
    hub = request.app["hub"]
    return web.json_response({
        "version": VERSION, "last_poll": hub.last_poll, "last_error": hub.last_error,
        "code_set": hub.options.get("code_set", "auto"),
    })


@routes.get("/api/units")
async def units(request):
    hub = request.app["hub"]
    return web.json_response({"units": list(hub.units.values()), "last_poll": hub.last_poll,
                              "last_error": hub.last_error, "version": VERSION})


@routes.post("/api/units/{entity_id}/{service}")
async def control(request):
    hub = request.app["hub"]
    try:
        data = await request.json() if request.can_read_body else {}
    except json.JSONDecodeError:
        raise web.HTTPBadRequest(text="Invalid JSON")
    await hub.control(request.match_info["entity_id"], request.match_info["service"], data)
    return web.json_response(hub.units.get(request.match_info["entity_id"]))


@routes.get("/api/codes")
async def codes(_request):
    return web.json_response(ec.as_table())


@routes.get("/api/decode/{code}")
async def decode(request):
    code = ec.normalise(request.match_info["code"])
    return web.json_response(ec.decode(code, request.query.get("set", "auto")) or {})


@routes.get("/api/history")
async def history(request):
    return web.json_response(list(reversed(request.app["hub"].history[-200:])))


@routes.delete("/api/history")
async def clear_history(request):
    hub = request.app["hub"]
    hub.history = []
    hub._save_history()
    return web.json_response({"ok": True})


async def on_startup(app):
    hub = app["hub"]
    await hub.start()
    app["poller"] = asyncio.create_task(hub.poll_loop())


async def on_cleanup(app):
    app["poller"].cancel()
    await app["hub"].stop()


def make_app():
    app = web.Application(middlewares=[ingress_guard])
    app["hub"] = AirconHub(load_options())
    app.add_routes(routes)
    app.router.add_static("/static", STATIC_DIR)
    app.on_startup.append(on_startup)
    app.on_cleanup.append(on_cleanup)
    return app


if __name__ == "__main__":
    log.info("MBO Aircon Control v%s on port %s (HA: %s)", VERSION, PORT, HA_URL)
    web.run_app(make_app(), host="0.0.0.0", port=PORT, print=None)
