"""iPhone Backup – Home Assistant add-on."""
from __future__ import annotations

import json
import os
import time
from typing import Any

from fastapi import Body, FastAPI, HTTPException, Request
from fastapi.responses import FileResponse, JSONResponse
from fastapi.staticfiles import StaticFiles

from . import engine, tools
from .muxer import Muxer

VERSION = os.environ.get("APP_VERSION", "dev")
STATIC = os.path.join(os.path.dirname(__file__), "static")
INGRESS_IP = os.environ.get("INGRESS_TEST_IP", "172.30.32.2")


def _options() -> dict[str, Any]:
    try:
        with open(os.path.join(engine.DATA, "options.json"), encoding="utf-8") as f:
            return json.load(f)
    except (OSError, ValueError):
        return {}


muxer = Muxer(_options().get("muxer", "both"))
app = FastAPI(title="iPhone Backup", version=VERSION, docs_url=None, redoc_url=None)


@app.middleware("http")
async def ingress_only(request: Request, call_next):
    # This add-on uses host networking (for Wi-Fi discovery), so its port is reachable on
    # the LAN. Only the Home Assistant sidebar (ingress proxy) may use it.
    if not tools.MOCK and (request.client is None or request.client.host != INGRESS_IP):
        return JSONResponse({"detail": "Open iPhone Backup from the Home Assistant sidebar."}, status_code=403)
    return await call_next(request)


@app.on_event("startup")
def startup() -> None:
    engine.db_init()
    muxer.start()
    engine.scheduler.start()


@app.get("/")
def index() -> FileResponse:
    return FileResponse(os.path.join(STATIC, "index.html"), headers={"Cache-Control": "no-cache"})


app.mount("/static", StaticFiles(directory=STATIC), name="static")


@app.get("/api/state")
def state() -> dict[str, Any]:
    b = engine.bank()
    return {
        "version": VERSION, "mock": tools.MOCK, "muxer": muxer.status(),
        "devices": engine.device_rows(), "job": engine.runner.job, "recent": engine.runner.recent,
        "settings": engine.settings(), "last_scan": engine.scheduler.last_scan,
        "bank_folders": [{"user": d["user"], "device": d["device"], "online": d["online"], "drive": d.get("drive")}
                         for d in b.get("devices", [])],
        "bank_available": os.path.exists(engine.BANK_MANIFEST),
        "history": engine.q("SELECT h.*, d.name FROM history h LEFT JOIN devices d ON d.udid=h.udid "
                            "ORDER BY h.id DESC LIMIT 20"),
        "now": int(time.time()),
    }


def _dev(udid: str) -> dict[str, Any]:
    rows = engine.q("SELECT * FROM devices WHERE udid=?", (udid,))
    if not rows:
        raise HTTPException(404, "Unknown device")
    return rows[0]


@app.post("/api/devices/{udid}/pair")
def pair(udid: str) -> dict[str, Any]:
    dev = _dev(udid)
    if dev["transport"] != "usb":
        raise HTTPException(400, "Plug the iPhone into the Home Assistant machine with a USB cable to pair it.")
    ok, msg = tools.pair(udid)
    if ok:
        engine.q("UPDATE devices SET paired=1, last_seen=0 WHERE udid=?", (udid,))
        engine.scheduler.poke()
    return {"ok": ok, "message": msg}


@app.post("/api/devices/{udid}/wifi")
def wifi(udid: str, body: dict = Body(...)) -> dict[str, Any]:
    dev = _dev(udid)
    if not dev["transport"]:
        raise HTTPException(400, "The iPhone isn't connected")
    if body.get("on") and not muxer.wifi_capable:
        raise HTTPException(400, "Wi-Fi backups need the netmuxd option in the add-on Configuration tab.")
    ok, msg = tools.wifi(udid, dev["transport"], "on" if body.get("on") else "off")
    if not ok:
        raise HTTPException(400, msg or "The iPhone refused the change")
    engine.q("UPDATE devices SET wifi=? WHERE udid=?", (1 if msg == "on" else 0, udid))
    return {"ok": True, "wifi": msg == "on"}


@app.post("/api/devices/{udid}/encryption")
def encryption(udid: str, body: dict = Body(...)) -> dict[str, Any]:
    dev = _dev(udid)
    pw = str(body.get("password", ""))
    if len(pw) < 6:
        raise HTTPException(400, "Use a password of at least 6 characters, and store it somewhere safe.")
    if not dev["transport"]:
        raise HTTPException(400, "The iPhone isn't connected")
    ok, msg = tools.set_encryption(udid, dev["transport"], pw, on=bool(body.get("on", True)))
    if not ok:
        raise HTTPException(400, msg)
    engine.q("UPDATE devices SET encrypted=? WHERE udid=?", (1 if body.get("on", True) else 0, udid))
    return {"ok": True, "message": msg}


@app.patch("/api/devices/{udid}")
def patch_device(udid: str, body: dict = Body(...)) -> dict[str, Any]:
    _dev(udid)
    if "folder" in body:
        folder = body["folder"] or ""
        user, _, device = folder.partition("/")
        engine.q("UPDATE devices SET bank_user=?, bank_device=? WHERE udid=?",
                 (user or None, device or None, udid))
    if "enabled" in body:
        engine.q("UPDATE devices SET enabled=? WHERE udid=?", (1 if body["enabled"] else 0, udid))
    engine.export_status()
    return {"ok": True}


@app.delete("/api/devices/{udid}")
def forget(udid: str) -> dict[str, Any]:
    _dev(udid)
    engine.q("DELETE FROM devices WHERE udid=?", (udid,))
    return {"ok": True}


@app.post("/api/devices/{udid}/backup")
def backup_now(udid: str) -> dict[str, Any]:
    dev = _dev(udid)
    if not dev["paired"]:
        raise HTTPException(400, "Pair the iPhone first")
    if not dev["transport"]:
        raise HTTPException(400, "The iPhone isn't connected (USB or Wi-Fi)")
    dest, why = engine.destination(dev)
    if not dest:
        raise HTTPException(400, why)
    try:
        return engine.runner.start("backup", udid)
    except RuntimeError as exc:
        raise HTTPException(409, str(exc)) from exc


@app.post("/api/devices/{udid}/restore")
def restore(udid: str, body: dict = Body(...)) -> dict[str, Any]:
    if body.get("confirm") != "RESTORE":
        raise HTTPException(400, "Type RESTORE to confirm")
    _dev(udid)
    try:
        return engine.runner.start("restore", udid, source_udid=str(body.get("source", "")),
                                   password=str(body.get("password", "")))
    except RuntimeError as exc:
        raise HTTPException(409, str(exc)) from exc


@app.post("/api/cancel")
def cancel() -> dict[str, Any]:
    engine.runner.cancel()
    return {"ok": True}


@app.post("/api/scan")
def scan() -> dict[str, Any]:
    engine.scheduler.poke()
    return {"ok": True}


@app.put("/api/settings")
def put_settings(body: dict = Body(...)) -> dict[str, Any]:
    return engine.set_settings(body)
