"""Find My Tracker – Home Assistant add-on web app."""
from __future__ import annotations

import csv
import hashlib
import hmac
import io
import json
import logging
import os
import secrets
import time
from typing import Any

from fastapi import Body, FastAPI, HTTPException, Request
from fastapi.responses import FileResponse, JSONResponse, Response
from fastapi.staticfiles import StaticFiles

from . import db
from .icloud import registry
from .poller import DEMO, VERSION, geocoder, haversine, poller, seed_demo_history

log = logging.getLogger("findmy")
STATIC = os.path.join(os.path.dirname(__file__), "static")
INGRESS_IP = os.environ.get("INGRESS_TEST_IP", "172.30.32.2")  # Supervisor ingress proxy

app = FastAPI(title="Find My Tracker", version=VERSION, docs_url=None, redoc_url=None)


def _options() -> dict[str, Any]:
    try:
        with open(os.path.join(db.DATA_DIR, "options.json"), encoding="utf-8") as f:
            return json.load(f)
    except (OSError, ValueError):
        return {}


def _secret() -> bytes:
    path = os.path.join(db.DATA_DIR, "secret.key")
    if not os.path.exists(path):
        with open(path, "wb") as f:
            f.write(secrets.token_bytes(32))
        os.chmod(path, 0o600)
    with open(path, "rb") as f:
        return f.read()


def _token(ts: int) -> str:
    sig = hmac.new(_secret(), str(ts).encode(), hashlib.sha256).hexdigest()
    return f"{ts}.{sig}"


def _valid_token(tok: str | None) -> bool:
    if not tok or "." not in tok:
        return False
    ts, _ = tok.split(".", 1)
    try:
        if time.time() - int(ts) > 90 * 86400:
            return False
    except ValueError:
        return False
    return hmac.compare_digest(tok, _token(int(ts)))


def _is_ingress(request: Request) -> bool:
    return request.client is not None and request.client.host == INGRESS_IP


@app.middleware("http")
async def auth_guard(request: Request, call_next):
    path = request.url.path
    if _is_ingress(request) or DEMO and os.environ.get("FINDMY_DEMO_NOAUTH") == "1":
        return await call_next(request)
    # Direct port access (outside the HA sidebar) needs the add-on password.
    public = path in ("/", "/api/auth", "/manifest.webmanifest", "/icon.svg") or path.startswith("/static/")
    if public:
        return await call_next(request)
    if not _valid_token(request.cookies.get("fmt_session")):
        return JSONResponse({"detail": "auth_required"}, status_code=401)
    return await call_next(request)


@app.on_event("startup")
def startup() -> None:
    db.init()
    if DEMO:
        seed_demo_history()
    poller.start()


# ---------------------------------------------------------------- static
@app.get("/")
def index() -> FileResponse:
    return FileResponse(os.path.join(STATIC, "index.html"), headers={"Cache-Control": "no-cache"})


@app.get("/manifest.webmanifest")
def manifest() -> FileResponse:
    return FileResponse(os.path.join(STATIC, "manifest.webmanifest"),
                        media_type="application/manifest+json")


@app.get("/icon.svg")
def icon() -> FileResponse:
    return FileResponse(os.path.join(STATIC, "icon.svg"), media_type="image/svg+xml")


app.mount("/static", StaticFiles(directory=STATIC), name="static")


# ---------------------------------------------------------------- app auth
@app.get("/api/auth")
def auth_info(request: Request) -> dict[str, Any]:
    if _is_ingress(request) or DEMO and os.environ.get("FINDMY_DEMO_NOAUTH") == "1":
        return {"ok": True, "mode": "ingress"}
    has_pw = bool(_options().get("app_password"))
    return {"ok": _valid_token(request.cookies.get("fmt_session")), "mode": "direct",
            "password_configured": has_pw}


@app.post("/api/auth")
def auth_login(body: dict = Body(...)) -> Response:
    pw = _options().get("app_password") or ""
    if not pw:
        raise HTTPException(403, "Set app_password in the add-on Configuration tab to use direct access.")
    if not hmac.compare_digest(str(body.get("password", "")), pw):
        time.sleep(1)
        raise HTTPException(401, "Wrong password")
    resp = JSONResponse({"ok": True})
    resp.set_cookie("fmt_session", _token(int(time.time())), max_age=90 * 86400,
                    httponly=True, samesite="lax")
    return resp


# ---------------------------------------------------------------- status/settings
@app.get("/api/status")
def status() -> dict[str, Any]:
    return {
        "version": VERSION, "demo": DEMO,
        "accounts": registry.status() if not DEMO else [
            {"apple_id": "demo@icloud.com", "state": "ok", "error": None,
             "last_ok": poller.last_poll, "remembered": True, "delivery": None}],
        "settings": db.get_settings(), "stats": db.stats(),
        "last_poll": poller.last_poll, "next_poll": poller.next_poll,
        "last_result": poller.last_result, "polling": poller.running,
    }


@app.put("/api/settings")
def put_settings(body: dict = Body(...)) -> dict[str, Any]:
    allowed = {
        "poll_minutes": lambda v: max(1, min(120, int(v))),
        "request_fresh_location": bool,
        "retention_days": lambda v: max(7, min(3650, int(v))),
        "reverse_geocode": bool,
        "min_move_meters": lambda v: max(0, min(1000, int(v))),
    }
    for k, v in body.items():
        if k in allowed:
            db.set_setting(k, allowed[k](v))
    poller.poll_now()
    return db.get_settings()


@app.post("/api/refresh")
def refresh() -> dict[str, Any]:
    poller.poll_now()
    return {"ok": True}


# ---------------------------------------------------------------- iCloud accounts
@app.post("/api/accounts")
def add_account(body: dict = Body(...)) -> dict[str, Any]:
    apple_id = str(body.get("apple_id", "")).strip()
    password = str(body.get("password", ""))
    if not apple_id or not password:
        raise HTTPException(400, "Apple ID and password are required")
    acc = registry.add(apple_id, password, bool(body.get("remember", True)))
    if acc.state == "ok":
        poller.poll_now()
    return {"state": acc.state, "error": acc.error, "delivery": acc.delivery}


@app.post("/api/accounts/{apple_id}/2fa")
def verify_code(apple_id: str, body: dict = Body(...)) -> dict[str, Any]:
    acc = registry.get(apple_id)
    state = acc.verify_2fa(str(body.get("code", "")))
    if state == "ok":
        poller.poll_now()
    return {"state": state, "error": acc.error}


@app.post("/api/accounts/{apple_id}/relogin")
def relogin(apple_id: str, body: dict = Body(default={})) -> dict[str, Any]:
    acc = registry.get(apple_id)
    pw = body.get("password")
    if not pw:
        row = db.one("SELECT password FROM accounts WHERE apple_id=?", (acc.apple_id,))
        pw = row["password"] if row else None
    if not pw:
        raise HTTPException(400, "Password needed")
    acc.login(pw)
    if acc.state == "ok":
        poller.poll_now()
    return {"state": acc.state, "error": acc.error, "delivery": acc.delivery}


@app.delete("/api/accounts/{apple_id}")
def delete_account(apple_id: str) -> dict[str, Any]:
    registry.remove(apple_id)
    return {"ok": True}


# ---------------------------------------------------------------- devices & people
def _device_rows() -> list[dict[str, Any]]:
    devs = db.rows("SELECT * FROM devices ORDER BY name")
    for d in devs:
        d["person"] = d["person"] or d["owner_guess"] or "Unassigned"
        d["hidden"] = bool(d["hidden"])
    return devs


@app.get("/api/devices")
def devices() -> dict[str, Any]:
    return {"devices": _device_rows(), "people": db.rows("SELECT * FROM people ORDER BY sort, name")}


@app.patch("/api/devices/{device_id}")
def patch_device(device_id: str, body: dict = Body(...)) -> dict[str, Any]:
    if "person" in body:
        person = (body["person"] or "").strip() or None
        db.execute("UPDATE devices SET person=? WHERE id=?", (person, device_id))
        if person and not db.one("SELECT 1 FROM people WHERE name=?", (person,)):
            n = db.one("SELECT COUNT(*) AS n FROM people")["n"]
            db.execute("INSERT INTO people(name, sort) VALUES(?, ?)", (person, n))
    if "hidden" in body:
        db.execute("UPDATE devices SET hidden=? WHERE id=?", (1 if body["hidden"] else 0, device_id))
    return {"ok": True}


@app.patch("/api/people/{name}")
def patch_person(name: str, body: dict = Body(...)) -> dict[str, Any]:
    if not db.one("SELECT 1 FROM people WHERE name=?", (name,)):
        raise HTTPException(404, "Unknown person")
    if "color" in body:
        db.execute("UPDATE people SET color=? WHERE name=?", (str(body["color"])[:9], name))
    if "primary_device" in body:
        db.execute("UPDATE people SET primary_device=? WHERE name=?", (body["primary_device"] or None, name))
    if body.get("rename"):
        new = str(body["rename"]).strip()
        if new and new != name:
            db.execute("UPDATE people SET name=? WHERE name=?", (new, name))
            db.execute("UPDATE devices SET person=? WHERE person=? OR (person IS NULL AND owner_guess=?)",
                       (new, name, name))
    return {"ok": True}


@app.get("/api/current")
def current() -> dict[str, Any]:
    settings = db.get_settings()
    devs = [d for d in _device_rows() if not d["hidden"]]
    people = {p["name"]: {**p, "devices": [], "location": None}
              for p in db.rows("SELECT * FROM people ORDER BY sort, name")}
    for d in devs:
        loc = db.last_location(d["id"])
        if loc and settings["reverse_geocode"]:
            loc["address"] = geocoder.lookup(loc["lat"], loc["lon"])
        d["location"] = loc
        p = people.setdefault(d["person"], {"name": d["person"], "color": "#8e8e93",
                                            "primary_device": None, "devices": [], "location": None})
        p["devices"].append(d)
    result = []
    for p in people.values():
        if not p["devices"]:
            continue
        located = [d for d in p["devices"] if d["location"]]
        primary = next((d for d in located if d["id"] == p["primary_device"]), None)
        if not primary and located:
            # Prefer the freshest iPhone, then the freshest anything.
            phones = [d for d in located if (d["device_class"] or "").lower() == "iphone"]
            pool = phones or located
            primary = max(pool, key=lambda d: d["location"]["ts"])
        p["location"] = primary["location"] if primary else None
        p["primary_device_name"] = primary["name"] if primary else None
        result.append(p)
    distances = []
    for i, a in enumerate(result):
        for b in result[i + 1:]:
            if a["location"] and b["location"]:
                distances.append({"a": a["name"], "b": b["name"], "meters": round(haversine(
                    a["location"]["lat"], a["location"]["lon"],
                    b["location"]["lat"], b["location"]["lon"]))})
    return {"people": result, "distances": distances, "now": int(time.time() * 1000),
            "last_poll": poller.last_poll, "next_poll": poller.next_poll}


def _history_query(device_id: str | None, person: str | None, start: int, end: int,
                   limit: int = 50000) -> list[dict[str, Any]]:
    if device_id:
        ids = [device_id]
    elif person:
        ids = [d["id"] for d in _device_rows() if d["person"] == person]
        prim = db.one("SELECT primary_device FROM people WHERE name=?", (person,))
        if prim and prim["primary_device"] in ids:
            ids = [prim["primary_device"]]
        else:
            phones = [d["id"] for d in _device_rows()
                      if d["person"] == person and (d["device_class"] or "").lower() == "iphone"]
            ids = phones[:1] or ids
    else:
        raise HTTPException(400, "device_id or person required")
    if not ids:
        return []
    marks = ",".join("?" * len(ids))
    return db.rows(
        f"SELECT device_id, ts, lat, lon, accuracy, altitude, position_type, battery "
        f"FROM locations WHERE device_id IN ({marks}) AND ts BETWEEN ? AND ? "
        f"ORDER BY ts LIMIT ?", [*ids, start, end, limit])


@app.get("/api/history")
def history(start: int, end: int, device_id: str | None = None,
            person: str | None = None) -> dict[str, Any]:
    pts = _history_query(device_id, person, start, end)
    return {"points": pts, "count": len(pts)}


@app.get("/api/export")
def export(start: int, end: int, device_id: str | None = None, person: str | None = None,
           fmt: str = "csv") -> Response:
    pts = _history_query(device_id, person, start, end, limit=2_000_000)
    label = (device_id or person or "export").replace(" ", "_")
    if fmt == "gpx":
        out = io.StringIO()
        out.write('<?xml version="1.0" encoding="UTF-8"?>\n<gpx version="1.1" '
                  'creator="FindMyTracker" xmlns="http://www.topografix.com/GPX/1/1">\n'
                  f'<trk><name>{label}</name><trkseg>\n')
        for p in pts:
            t = time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime(p["ts"] / 1000))
            out.write(f'<trkpt lat="{p["lat"]:.6f}" lon="{p["lon"]:.6f}"><time>{t}</time></trkpt>\n')
        out.write("</trkseg></trk></gpx>\n")
        return Response(out.getvalue(), media_type="application/gpx+xml",
                        headers={"Content-Disposition": f'attachment; filename="{label}.gpx"'})
    out = io.StringIO()
    w = csv.writer(out)
    w.writerow(["device_id", "time_utc", "latitude", "longitude", "accuracy_m", "altitude_m",
                "source", "battery"])
    for p in pts:
        w.writerow([p["device_id"], time.strftime("%Y-%m-%d %H:%M:%S", time.gmtime(p["ts"] / 1000)),
                    p["lat"], p["lon"], p["accuracy"], p["altitude"], p["position_type"], p["battery"]])
    return Response(out.getvalue(), media_type="text/csv",
                    headers={"Content-Disposition": f'attachment; filename="{label}.csv"'})
