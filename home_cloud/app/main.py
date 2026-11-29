"""Home Cloud – one home screen for your self-hosted iCloud replacement."""
from __future__ import annotations

import os
import time
from typing import Any

from fastapi import Body, FastAPI, HTTPException, Request
from fastapi.responses import FileResponse, JSONResponse
from fastapi.staticfiles import StaticFiles

from . import db, migrate, planner, storagebank
from .collector import state
from .supervisor import MOCK

VERSION = os.environ.get("APP_VERSION", "dev")
STATIC = os.path.join(os.path.dirname(__file__), "static")
INGRESS_IP = os.environ.get("INGRESS_TEST_IP", "172.30.32.2")  # Supervisor ingress proxy
app = FastAPI(title="Home Cloud", version=VERSION, docs_url=None, redoc_url=None)


@app.middleware("http")
async def ingress_only(request: Request, call_next):
    # Only reachable through the Home Assistant sidebar (ingress), which handles login.
    if not MOCK and (request.client is None or request.client.host != INGRESS_IP):
        return JSONResponse({"detail": "Open Home Cloud from the Home Assistant sidebar."}, status_code=403)
    return await call_next(request)


@app.on_event("startup")
def startup() -> None:
    db.init()
    storagebank.init()
    migrate.init()
    if MOCK:
        _seed_mock_history()
    state.start()


@app.get("/")
def index() -> FileResponse:
    return FileResponse(os.path.join(STATIC, "index.html"), headers={"Cache-Control": "no-cache"})


app.mount("/static", StaticFiles(directory=STATIC), name="static")


def _public_settings() -> dict[str, Any]:
    s = db.get_settings()
    s["immich_api_key"] = "••••••" if s.get("immich_api_key") else ""
    return s


@app.get("/api/overview")
def overview() -> dict[str, Any]:
    with state.lock:
        snap = dict(state.snapshot)
    return {"version": VERSION, "mock": MOCK, "snapshot": snap, "settings": _public_settings()}


@app.get("/api/history")
def history(hours: int = 24, days: int = 90) -> dict[str, Any]:
    now = int(time.time())
    hours = max(1, min(hours, 168))
    bucket = max(60, hours * 3600 // 240)
    samples = db.q(
        "SELECT (ts / ?) * ? AS t, AVG(cpu) AS cpu, AVG(mem_used) AS mem_used, MAX(mem_total) AS mem_total, "
        "AVG(temp) AS temp FROM samples WHERE ts > ? GROUP BY t ORDER BY t",
        (bucket, bucket, now - hours * 3600))
    storage = db.q(
        "SELECT volume, (ts / 86400) * 86400 AS t, MAX(used) AS used, MAX(total) AS total FROM storage "
        "WHERE ts > ? GROUP BY volume, t ORDER BY t", (now - days * 86400,))
    uptime = db.q(
        "SELECT slug, AVG(up) * 100 AS pct, AVG(latency_ms) AS latency FROM app_samples WHERE ts > ? GROUP BY slug",
        (now - 7 * 86400,))
    return {"samples": samples, "storage": storage, "uptime": {r["slug"]: r for r in uptime}}


@app.get("/api/plan")
def plan() -> dict[str, Any]:
    settings = db.get_settings()
    with state.lock:
        snap = dict(state.snapshot)
    host = snap.get("host") or {}
    hw = planner.hardware(state.cpu_info(), host.get("mem_total") or 0)
    p = dict(settings["planner"])
    bank = snap.get("bank") or {}
    if bank.get("drives"):
        # Plan against the real storage bank instead of the typed-in drive size.
        p["data_drive_gb"] = round((bank.get("total") or 0) / 1000 ** 3)
    result = planner.plan(p, hw, snap.get("apps") or [], settings)
    result["bank_drives"] = bank.get("drives", 0)
    hw = {k: v for k, v in hw.items() if k != "per_core"}
    return {"hardware": hw, "inputs": p, **result}


@app.put("/api/settings")
def put_settings(body: dict = Body(...)) -> dict[str, Any]:
    allowed = {"subscriptions", "currency", "power_watts", "power_rate", "backup_max_age_days",
               "disk_warn_percent", "app_urls", "immich_url", "immich_api_key", "planner",
               "solar_url", "bank_auto_create", "bank_device_kinds"}
    for key, value in body.items():
        if key not in allowed:
            continue
        if key == "immich_api_key" and value == "••••••":
            continue
        if key == "planner":
            cur = db.get_settings()["planner"]
            for k, v in (value or {}).items():
                if k in cur:
                    cur[k] = bool(v) if isinstance(cur[k], bool) else max(0.0, float(v))
            value = cur
        if key == "bank_device_kinds":
            value = [str(k).lower() for k in (value or []) if str(k).lower() in ("iphone", "ipad", "mac")]
        if key == "solar_url":
            value = str(value or "").strip()[:200]
        if key == "subscriptions":
            value = [{"name": str(s.get("name", ""))[:60], "monthly": max(0.0, float(s.get("monthly") or 0)),
                      "replaced_by": str(s.get("replaced_by", ""))[:80], "cancelled": bool(s.get("cancelled"))}
                     for s in (value or []) if s.get("name")]
        db.set_setting(key, value)
    state.refresh()
    return _public_settings()


# ---------------------------------------------------------------- storage bank
def _bad(exc: Exception) -> HTTPException:
    return HTTPException(400, str(exc))


@app.get("/api/bank")
def bank() -> dict[str, Any]:
    return storagebank.summary(db.get_settings())


@app.post("/api/bank/join")
def bank_join(body: dict = Body(...)) -> dict[str, Any]:
    try:
        storagebank.join(str(body.get("label", "")))
    except (ValueError, OSError) as exc:
        raise _bad(exc) from exc
    s = db.get_settings()
    if s.get("bank_auto_create", True):
        storagebank.import_findmy(s.get("bank_device_kinds") or [])
    state.refresh()
    return storagebank.summary(s)


@app.post("/api/bank/drives/{drive_id}/empty")
def bank_empty(drive_id: str) -> dict[str, Any]:
    return {"queued": storagebank.mover.empty_drive(drive_id)}


@app.delete("/api/bank/drives/{drive_id}")
def bank_forget(drive_id: str) -> dict[str, Any]:
    try:
        storagebank.forget(drive_id)
    except ValueError as exc:
        raise _bad(exc) from exc
    return {"ok": True}


@app.post("/api/bank/devices")
def bank_add_device(body: dict = Body(...)) -> dict[str, Any]:
    if not body.get("user") or not body.get("device"):
        raise HTTPException(400, "User and device name are required")
    return storagebank.add_device(body["user"], body["device"], str(body.get("kind", "")).lower())


@app.delete("/api/bank/devices/{dev_id}")
def bank_remove_device(dev_id: int) -> dict[str, Any]:
    storagebank.remove_device(dev_id)
    return {"ok": True}


@app.post("/api/bank/devices/{dev_id}/move")
def bank_move(dev_id: int, body: dict = Body(default={})) -> dict[str, Any]:
    try:
        return storagebank.mover.queue_move(dev_id, body.get("to") or None)
    except ValueError as exc:
        raise _bad(exc) from exc


@app.post("/api/bank/import")
def bank_import() -> dict[str, Any]:
    s = db.get_settings()
    return {"added": storagebank.import_findmy(s.get("bank_device_kinds") or ["iphone", "ipad", "mac"])}


# ---------------------------------------------------------------- migrate & copy
@app.get("/api/migrate")
def migrate_summary() -> dict[str, Any]:
    return migrate.summary()


def _dev_id(body: dict) -> int | None:
    v = body.get("device_id")
    return int(v) if v not in (None, "") else None


@app.post("/api/migrate/preview")
def migrate_preview(body: dict = Body(...)) -> dict[str, Any]:
    try:
        return migrate.preview(str(body.get("target", "")), str(body.get("drive_id", "")),
                               str(body.get("mode", "copy")), _dev_id(body))
    except ValueError as exc:
        raise _bad(exc) from exc


@app.post("/api/migrate/start")
def migrate_start(body: dict = Body(...)) -> dict[str, Any]:
    if body.get("mode") == "migrate" and body.get("confirm") != "MIGRATE":
        raise HTTPException(400, "Type MIGRATE to confirm")
    try:
        return migrate.start(str(body.get("target", "")), str(body.get("drive_id", "")), str(body.get("mode", "copy")),
                             "quick" if body.get("verify") == "quick" else "full", _dev_id(body))
    except ValueError as exc:
        raise _bad(exc) from exc


@app.post("/api/migrate/jobs/{jid}/cancel")
def migrate_cancel(jid: str) -> dict[str, Any]:
    try:
        migrate.cancel(jid)
    except ValueError as exc:
        raise _bad(exc) from exc
    return {"ok": True}


@app.post("/api/migrate/jobs/{jid}/free")
def migrate_free(jid: str, body: dict = Body(...)) -> dict[str, Any]:
    try:
        return migrate.free_original(jid, str(body.get("confirm", "")))
    except (ValueError, OSError) as exc:
        raise _bad(exc) from exc


@app.post("/api/migrate/jobs/{jid}/rollback")
def migrate_rollback(jid: str) -> dict[str, Any]:
    try:
        return migrate.rollback(jid)
    except (ValueError, RuntimeError) as exc:
        raise _bad(exc) from exc


@app.post("/api/refresh")
def refresh() -> dict[str, Any]:
    state.refresh()
    return {"ok": True}


def _seed_mock_history() -> None:
    import math
    import random
    if db.q("SELECT 1 FROM samples LIMIT 1"):
        return
    now = int(time.time())
    rows = []
    for i in range(24 * 60, 0, -2):
        ts = now - i * 60
        hour = (ts // 3600 + 2) % 24
        busy = 35 if 1 <= hour <= 5 else 8   # Immich jobs overnight
        rows.append((ts, max(1, busy + random.uniform(-6, 12)), int(6.4e9 + 4e8 * math.sin(i / 90)), 16_768_000_000,
                     busy / 30, 50 + busy / 4))
    db.exec_many("INSERT INTO samples(ts, cpu, mem_used, mem_total, load1, temp) VALUES(?,?,?,?,?,?)", rows)
    srows = []
    for d in range(60, 0, -1):
        ts = now - d * 86400
        srows.append((ts, "data", int((55 + (60 - d) * 0.1) * 1024 ** 3), int(476.9 * 1024 ** 3)))
        srows.append((ts, "media/backup2tb", int((300 + (60 - d) * 1.85) * 1e9), 2_000_398_934_016))
    db.exec_many("INSERT INTO storage(ts, volume, used, total) VALUES(?,?,?,?)", srows)
