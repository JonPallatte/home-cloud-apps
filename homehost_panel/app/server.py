"""HomeHost web server.

Port 8099 = Home Assistant ingress (admin, authenticated by Home Assistant).
Port 8100 = client portal (username/password login), normally published via the panel domain.
"""
from __future__ import annotations

import asyncio
import logging
import os
import secrets
import threading
import time

import bcrypt
import httpx
import uvicorn
from fastapi import Body, FastAPI, File, Form, HTTPException, Request, UploadFile
from fastapi.responses import FileResponse, HTMLResponse, JSONResponse, Response
from fastapi.staticfiles import StaticFiles
from itsdangerous import BadSignature, URLSafeTimedSerializer

from . import cloudflare as cf
from . import db, files, hosting, jobs
from .engine import EngineError, get_engine, socket_diagnostics

VERSION = "0.1.2"
ADMIN_PORT = int(os.environ.get("HH_ADMIN_PORT", 8099))
PORTAL_PORT = int(os.environ.get("HH_PORTAL_PORT", 8100))
DEV = os.environ.get("HH_DEV") == "1"
INGRESS_IP = "172.30.32.2"
STATIC = os.path.join(os.path.dirname(__file__), "static")
SECRET_MASK = "__set__"
SECRET_KEYS = ("cf_api_token", "tunnel_token", "relay_password")

logging.basicConfig(level=getattr(logging, os.environ.get("HH_LOG_LEVEL", "info").upper(), logging.INFO),
                    format="%(asctime)s %(levelname)s %(name)s: %(message)s")
log = logging.getLogger("homehost")

app = FastAPI(title="HomeHost", version=VERSION, docs_url=None, redoc_url=None)
ENGINE_ERROR = None


def _secret():
    p = os.path.join(db.DATA, "secret.key")
    if not os.path.exists(p):
        os.makedirs(db.DATA, exist_ok=True)
        with open(p, "w") as f:
            f.write(secrets.token_hex(32))
        os.chmod(p, 0o600)
    return open(p).read().strip()


signer = URLSafeTimedSerializer(_secret(), salt="hh-session")
_login_attempts: dict[str, list[float]] = {}


# ------------------------------------------------------------------ auth helpers

def hash_pw(p):
    return bcrypt.hashpw(p.encode(), bcrypt.gensalt(12)).decode()


def check_pw(p, h):
    try:
        return bcrypt.checkpw(p.encode(), h.encode())
    except Exception:
        return False


def is_admin_port(request: Request):
    return request.scope.get("server", (None, None))[1] == ADMIN_PORT


def current_user(request: Request):
    if is_admin_port(request):
        client = request.client.host if request.client else ""
        if DEV or client == INGRESS_IP:
            name = request.headers.get("X-Remote-User-Display-Name") or request.headers.get("X-Remote-User-Name") or "Home Assistant admin"
            return {"id": 0, "role": "admin", "name": name, "username": "ha", "via": "ingress"}
        raise HTTPException(403, "The admin port only accepts Home Assistant ingress traffic")
    tok = request.cookies.get("hh_session")
    if not tok:
        raise HTTPException(401, "Please sign in")
    try:
        data = signer.loads(tok, max_age=7 * 86400)
    except BadSignature:
        raise HTTPException(401, "Session expired - please sign in again")
    u = db.one("SELECT * FROM users WHERE id=? AND active=1", (data.get("uid"),))
    if not u or u["pw_hash"][-10:] != data.get("v"):
        raise HTTPException(401, "Session expired - please sign in again")
    return {"id": u["id"], "role": u["role"], "name": u["name"] or u["username"], "username": u["username"],
            "email": u["email"], "via": "portal"}


def require_admin(request):
    u = current_user(request)
    if u["role"] != "admin":
        raise HTTPException(403, "Administrator access required")
    return u


def site_for(request, site_id):
    u = current_user(request)
    s = db.site(site_id)
    if not s:
        raise HTTPException(404, "Site not found")
    if u["role"] != "admin" and s["client_id"] != u["id"]:
        raise HTTPException(404, "Site not found")
    return u, s


def actor(u):
    return u.get("username") if u["via"] == "portal" else f"{u['name']} (HA)"


@app.exception_handler(hosting.HostingError)
@app.exception_handler(cf.CFError)
@app.exception_handler(EngineError)
async def friendly_error(request: Request, exc: Exception):
    return JSONResponse({"detail": str(exc)}, status_code=400)


@app.middleware("http")
async def guard(request: Request, call_next):
    if ENGINE_ERROR and request.method != "GET" and request.url.path.startswith("/api/") \
            and request.url.path not in ("/api/login", "/api/logout", "/api/me/password") \
            and not request.url.path.startswith(("/api/settings", "/api/clients")):
        await asyncio.to_thread(ensure_engine)
        if ENGINE_ERROR:
            return JSONResponse({"detail": "Docker isn't reachable yet: " + ENGINE_ERROR}, status_code=503)
    # CSRF: state-changing API calls must carry our custom header (blocked cross-site without CORS)
    if request.method not in ("GET", "HEAD", "OPTIONS") and request.url.path.startswith("/api/") \
            and request.headers.get("X-HH") != "1":
        return JSONResponse({"detail": "Missing request header"}, status_code=400)
    try:
        resp = await call_next(request)
    except (hosting.HostingError, cf.CFError, EngineError) as e:
        return JSONResponse({"detail": str(e)}, status_code=400)
    resp.headers.setdefault("X-Content-Type-Options", "nosniff")
    resp.headers.setdefault("Referrer-Policy", "same-origin")
    if not request.url.path.startswith("/dbadmin/"):
        resp.headers.setdefault("X-Frame-Options", "SAMEORIGIN")
    return resp


def run_job(title, fn, *args, site_id=None, u=None, **kw):
    j = jobs.start(title, fn, *args, site_id=site_id, owner=u["id"] if u else None, **kw)
    return {"job_id": j["id"]}


def job_view(j):
    return {k: j[k] for k in ("id", "title", "status", "step", "log", "site_id", "started", "finished", "error", "result")}


# ------------------------------------------------------------------ session

_bg_started = False
_retry_lock = threading.Lock()


def start_background():
    global _bg_started
    if _bg_started:
        return
    _bg_started = True
    threading.Thread(target=hosting.reconcile, daemon=True, name="reconcile").start()
    threading.Thread(target=hosting.scheduler, daemon=True, name="scheduler").start()


def ensure_engine():
    """Reconnect to Docker if the first attempt failed (e.g. protection mode was switched off later)."""
    global ENGINE_ERROR
    if not ENGINE_ERROR:
        return
    with _retry_lock:
        if not ENGINE_ERROR:
            return
        try:
            get_engine()
            ENGINE_ERROR = None
            log.info("Docker API reachable - starting services")
            start_background()
        except EngineError as e:
            ENGINE_ERROR = str(e)


@app.get("/api/me")
def me(request: Request):
    u = current_user(request)
    ensure_engine()
    st = db.get_settings()
    return {"user": u, "version": VERSION, "brand": st.get("brand_name") or "HomeHost",
            "engine_error": ENGINE_ERROR, "mock": os.environ.get("HH_MOCK") == "1",
            "docker_socket": socket_diagnostics() if ENGINE_ERROR else None}


@app.post("/api/login")
def login(request: Request, body: dict = Body(...)):
    ip = request.headers.get("X-Forwarded-For", request.client.host if request.client else "?").split(",")[0].strip()
    now = time.time()
    attempts = [t for t in _login_attempts.get(ip, []) if now - t < 600]
    if len(attempts) >= 10:
        raise HTTPException(429, "Too many attempts - try again in 10 minutes")
    u = db.one("SELECT * FROM users WHERE lower(username)=lower(?) AND active=1", ((body.get("username") or "").strip(),))
    if not u or not check_pw(body.get("password") or "", u["pw_hash"]):
        attempts.append(now)
        _login_attempts[ip] = attempts
        time.sleep(0.5)
        raise HTTPException(401, "Incorrect username or password")
    _login_attempts.pop(ip, None)
    tok = signer.dumps({"uid": u["id"], "v": u["pw_hash"][-10:]})
    resp = JSONResponse({"ok": True})
    secure = request.headers.get("X-Forwarded-Proto") == "https"
    resp.set_cookie("hh_session", tok, max_age=7 * 86400, httponly=True, samesite="strict", secure=secure, path="/")
    db.event(f"{u['username']} signed in", u["username"])
    return resp


@app.post("/api/logout")
def logout():
    resp = JSONResponse({"ok": True})
    resp.delete_cookie("hh_session", path="/")
    return resp


@app.post("/api/me/password")
def change_my_password(request: Request, body: dict = Body(...)):
    u = current_user(request)
    if u["via"] != "portal":
        raise HTTPException(400, "Your Home Assistant account is managed by Home Assistant")
    row = db.one("SELECT * FROM users WHERE id=?", (u["id"],))
    if not check_pw(body.get("current") or "", row["pw_hash"]):
        raise HTTPException(400, "Current password is incorrect")
    new = body.get("new") or ""
    if len(new) < 10:
        raise HTTPException(400, "Use at least 10 characters")
    db.x("UPDATE users SET pw_hash=? WHERE id=?", (hash_pw(new), u["id"]))
    return {"ok": True}


# ------------------------------------------------------------------ overview

def site_summary(s, with_runtime=True):
    out = {k: s[k] for k in ("id", "slug", "domain", "aliases", "client_id", "mode", "plan", "status",
                             "mail_enabled", "staging_of", "created", "php_upload_mb", "notes")}
    if with_runtime:
        try:
            out["runtime"] = hosting.site_runtime(s)
        except Exception:
            out["runtime"] = {"wp": "unknown", "db": "unknown"}
    out["disk"] = hosting.dir_size(hosting.site_dir(s["slug"]))
    c = db.one("SELECT id, name, company, username FROM users WHERE id=?", (s["client_id"],)) if s["client_id"] else None
    out["client"] = c
    out["staging_id"] = (db.one("SELECT id FROM sites WHERE staging_of=?", (s["id"],)) or {}).get("id")
    return out


@app.get("/api/overview")
def overview(request: Request):
    u = current_user(request)
    sites = db.sites(None if u["role"] == "admin" else u["id"])
    data = {"sites": [site_summary(s) for s in sites]}
    if u["role"] == "admin":
        du = __import__("shutil").disk_usage(db.DATA)
        data.update({
            "services": hosting.services_status(),
            "disk": {"total": du.total, "used": du.used, "free": du.free},
            "clients": db.one("SELECT COUNT(*) AS n FROM users WHERE role='client'")["n"],
            "mailboxes": db.one("SELECT COUNT(*) AS n FROM mailboxes")["n"],
            "backups": db.one("SELECT COUNT(*) AS n, COALESCE(SUM(size),0) AS bytes FROM backups"),
            "events": db.q("SELECT * FROM events ORDER BY id DESC LIMIT 12"),
            "jobs": [job_view(j) for j in jobs.recent(8)],
            "settings_ok": {
                "routing": bool(db.setting("tunnel_id") or db.setting("direct_enabled")),
                "acme": bool(db.setting("acme_email")) or not db.setting("direct_enabled"),
            },
        })
    else:
        ids = {s["id"] for s in sites}
        data["jobs"] = [job_view(j) for j in jobs.recent(20) if j["site_id"] in ids][:8]
    return data


@app.get("/api/plans")
def plans(request: Request):
    current_user(request)
    return hosting.PLANS


@app.get("/api/events")
def events(request: Request, site_id: int | None = None):
    u = current_user(request)
    if site_id:
        site_for(request, site_id)
        return db.q("SELECT * FROM events WHERE site_id=? ORDER BY id DESC LIMIT 100", (site_id,))
    if u["role"] != "admin":
        raise HTTPException(403)
    return db.q("SELECT * FROM events ORDER BY id DESC LIMIT 300")


@app.get("/api/jobs/{jid}")
def job(request: Request, jid: str):
    u = current_user(request)
    j = jobs.get(jid)
    if not j:
        raise HTTPException(404, "Job not found")
    if u["role"] != "admin" and j["owner"] != u["id"]:
        raise HTTPException(404, "Job not found")
    return job_view(j)


# ------------------------------------------------------------------ sites

@app.get("/api/sites")
def list_sites(request: Request):
    u = current_user(request)
    return [site_summary(s) for s in db.sites(None if u["role"] == "admin" else u["id"])]


@app.post("/api/sites")
def create_site(request: Request, body: dict = Body(...)):
    u = require_admin(request)
    domain = hosting.clean_domain(body.get("domain"))
    aliases = []
    if body.get("www", True) and not domain.startswith("www."):
        aliases.append("www." + domain)
    for a in body.get("aliases") or []:
        if a.strip():
            aliases.append(hosting.clean_domain(a))
    for h in [domain] + aliases:
        if hosting.hostname_in_use(h):
            raise HTTPException(400, f"{h} is already used by another site")
    mode = body.get("mode") or ("tunnel" if db.setting("tunnel_id") else "direct")
    if mode not in ("tunnel", "direct"):
        raise HTTPException(400, "mode must be tunnel or direct")
    plan = body.get("plan") or db.setting("default_plan") or "small"
    if plan not in hosting.PLANS:
        raise HTTPException(400, "Unknown plan")
    client_id = body.get("client_id") or None
    install = body.get("install")
    if install:
        for k in ("title", "admin_user", "admin_password", "admin_email"):
            if not (install.get(k) or "").strip():
                raise HTTPException(400, f"WordPress install needs {k.replace('_', ' ')}")
        if len(install["admin_password"]) < 10:
            raise HTTPException(400, "WordPress admin password must be at least 10 characters")
    s = hosting.new_site_record(domain, client_id, mode, plan, aliases, upload_mb=int(body.get("upload_mb") or 128))
    if body.get("notes"):
        db.x("UPDATE sites SET notes=? WHERE id=?", (body["notes"], s["id"]))
    r = run_job(f"Create {domain}", hosting.create_site, s["id"], install, actor=actor(u), site_id=s["id"], u=u)
    r["site_id"] = s["id"]
    return r


@app.get("/api/sites/{site_id}")
def get_site(request: Request, site_id: int):
    u, s = site_for(request, site_id)
    st = db.get_settings()
    out = site_summary(s)
    out.update({
        "dns": hosting.dns_instructions(s),
        "db": {"host": hosting.names(s["slug"])["db"], "name": "wordpress", "user": "wp", "password": s["db_pw"]},
        "sftp": {"host": st.get("panel_domain") or hosting.public_ip(st) or "your-server", "port": st.get("sftp_port"),
                 "user": s["sftp_user"], "password": s["sftp_pw"], "path": "/wordpress"},
        "wp_admin_user": s.get("wp_admin_user"),
        "mail_settings": {"enabled_globally": bool(st.get("mail_enabled")), "hostname": st.get("mail_hostname"),
                          "webmail": st.get("webmail_domain")},
        "staging_of_domain": (db.site(s["staging_of"]) or {}).get("domain") if s.get("staging_of") else None,
        "is_admin": u["role"] == "admin",
    })
    return out


@app.get("/api/sites/{site_id}/stats")
def site_stats(request: Request, site_id: int):
    _, s = site_for(request, site_id)
    n = hosting.names(s["slug"])
    e = get_engine()
    hosting._du_cache.pop(hosting.site_dir(s["slug"]), None)
    return {"wp": e.stats(n["wp"]), "db": e.stats(n["db"]),
            "disk": {"files": hosting.dir_size(hosting.site_dir(s["slug"], "html"), ttl=60),
                     "database": hosting.dir_size(hosting.site_dir(s["slug"], "db"), ttl=60),
                     "backups": hosting.dir_size(hosting.backup_dir(s["slug"]), ttl=60)}}


@app.post("/api/sites/{site_id}/power")
def power(request: Request, site_id: int, body: dict = Body(...)):
    u, s = site_for(request, site_id)
    action = body.get("action")
    if action in ("suspend", "resume") and u["role"] != "admin":
        raise HTTPException(403, "Only the administrator can suspend sites")
    hosting.set_power(site_id, action, actor(u))
    return {"ok": True}


@app.patch("/api/sites/{site_id}")
def update_site(request: Request, site_id: int, body: dict = Body(...)):
    u = require_admin(request)
    s = db.site(site_id)
    if not s:
        raise HTTPException(404)
    rebuild = False
    reroute = False
    if "plan" in body and body["plan"] != s["plan"]:
        if body["plan"] not in hosting.PLANS:
            raise HTTPException(400, "Unknown plan")
        db.x("UPDATE sites SET plan=? WHERE id=?", (body["plan"], site_id)); rebuild = True
    if "php_upload_mb" in body and int(body["php_upload_mb"]) != s["php_upload_mb"]:
        mb = max(2, min(2048, int(body["php_upload_mb"])))
        db.x("UPDATE sites SET php_upload_mb=? WHERE id=?", (mb, site_id))
        hosting.write_php_ini(db.site(site_id)); rebuild = True; reroute = True
    if "client_id" in body:
        db.x("UPDATE sites SET client_id=? WHERE id=?", (body["client_id"] or None, site_id))
        db.x("UPDATE sites SET client_id=? WHERE staging_of=?", (body["client_id"] or None, site_id))
    if "notes" in body:
        db.x("UPDATE sites SET notes=? WHERE id=?", (body["notes"], site_id))
    if "mode" in body and body["mode"] != s["mode"]:
        if body["mode"] not in ("tunnel", "direct"):
            raise HTTPException(400)
        db.x("UPDATE sites SET mode=? WHERE id=?", (body["mode"], site_id)); reroute = True
    if rebuild:
        return run_job(f"Rebuild {s['domain']}", hosting.rebuild_site, site_id, actor=actor(u), site_id=site_id, u=u)
    if reroute:
        return run_job(f"Update routing for {s['domain']}", hosting.apply_routing,
                       dns_for=hosting.all_hostnames(db.site(site_id)), site_id=site_id, u=u)
    return {"ok": True}


@app.post("/api/sites/{site_id}/domains")
def set_domains(request: Request, site_id: int, body: dict = Body(...)):
    u = require_admin(request)
    s = db.site(site_id)
    return run_job(f"Change domains for {s['domain']}", hosting.change_domain, site_id, body.get("domain"),
                   body.get("aliases") or [], actor=actor(u), site_id=site_id, u=u)


@app.post("/api/sites/{site_id}/rebuild")
def rebuild(request: Request, site_id: int):
    u, s = site_for(request, site_id)
    return run_job(f"Rebuild {s['domain']}", hosting.rebuild_site, site_id, actor=actor(u), site_id=site_id, u=u)


@app.delete("/api/sites/{site_id}")
def delete_site(request: Request, site_id: int, body: dict = Body(...)):
    u = require_admin(request)
    s = db.site(site_id)
    if not s:
        raise HTTPException(404)
    if (body.get("confirm") or "").strip().lower() != s["domain"]:
        raise HTTPException(400, "Type the domain name exactly to confirm")
    return run_job(f"Delete {s['domain']}", hosting.delete_site, site_id, bool(body.get("delete_backups")),
                   actor=actor(u), u=u)


@app.get("/api/sites/{site_id}/logs")
def site_logs(request: Request, site_id: int, c: str = "wp"):
    _, s = site_for(request, site_id)
    n = hosting.names(s["slug"])
    return {"log": get_engine().logs(n["db"] if c == "db" else n["wp"], tail=300)}


@app.post("/api/sites/{site_id}/wp-password")
def wp_password(request: Request, site_id: int, body: dict = Body(...)):
    u, s = site_for(request, site_id)
    user = (body.get("user") or s.get("wp_admin_user") or "").strip()
    new = body.get("password") or ""
    if not user or len(new) < 10:
        raise HTTPException(400, "Give a WordPress username and a password of at least 10 characters")
    hosting.wp_cli(s, ["user", "update", user, f"--user_pass={new}", "--skip-email"])
    db.event(f"Reset WordPress password for {user}", actor(u), site_id)
    return {"ok": True}


@app.post("/api/sites/{site_id}/sftp-password")
def sftp_password(request: Request, site_id: int, body: dict = Body(...)):
    u, s = site_for(request, site_id)
    hosting.set_sftp_password(site_id, body.get("password") or "")
    db.event("Changed SFTP password", actor(u), site_id)
    return {"ok": True}


# ------------------------------------------------------------------ files

@app.get("/api/sites/{site_id}/files")
def file_list(request: Request, site_id: int, path: str = "/"):
    _, s = site_for(request, site_id)
    return files.listdir(s, path)


@app.get("/api/sites/{site_id}/files/read")
def file_read(request: Request, site_id: int, path: str):
    _, s = site_for(request, site_id)
    return {"path": path, "content": files.read(s, path)}


@app.post("/api/sites/{site_id}/files/write")
def file_write(request: Request, site_id: int, body: dict = Body(...)):
    u, s = site_for(request, site_id)
    files.write(s, body["path"], body.get("content", ""))
    db.event(f"Edited {body['path']}", actor(u), site_id)
    return {"ok": True}


@app.post("/api/sites/{site_id}/files/op")
def file_op(request: Request, site_id: int, body: dict = Body(...)):
    u, s = site_for(request, site_id)
    op, path = body.get("op"), body.get("path")
    if op == "mkdir":
        files.mkdir(s, path, body.get("name"))
    elif op == "newfile":
        files.write(s, (path.rstrip("/") + "/" + files.safe_name(body.get("name"))), "")
    elif op == "rename":
        files.rename(s, path, body.get("name"))
    elif op == "delete":
        files.delete(s, path)
        db.event(f"Deleted {path}", actor(u), site_id)
    elif op == "extract":
        files.extract(s, path)
    else:
        raise HTTPException(400, "Unknown operation")
    return {"ok": True}


@app.post("/api/sites/{site_id}/files/upload")
async def file_upload(request: Request, site_id: int, path: str = Form("/"), upload: list[UploadFile] = File(...)):
    u, s = site_for(request, site_id)
    saved = []
    for f in upload:
        saved.append(await asyncio.to_thread(files.save_upload, s, path, f.filename, f.file))
    db.event(f"Uploaded {len(saved)} file(s) to {path}", actor(u), site_id)
    return {"saved": saved}


@app.get("/api/sites/{site_id}/files/download")
def file_download(request: Request, site_id: int, path: str):
    _, s = site_for(request, site_id)
    p = files.resolve(s, path)
    if os.path.isdir(p):
        raise HTTPException(400, "Folders can't be downloaded directly - zip it via SFTP or take a backup")
    return FileResponse(p, filename=os.path.basename(p))


# ------------------------------------------------------------------ database admin proxy (Adminer)

@app.get("/dbadmin/{site_id}/_login", response_class=HTMLResponse)
def dbadmin_login(request: Request, site_id: int):
    _, s = site_for(request, site_id)
    hosting.ensure_adminer(s)
    n = hosting.names(s["slug"])
    import html
    e = html.escape
    return f"""<!doctype html><meta charset=utf-8><title>Opening database…</title>
<body style="font-family:system-ui;background:#0f1115;color:#ccc;display:grid;place-items:center;height:100vh">
<form method="post" action="./?server={e(n['db'])}&username=wp" id=f>
<input type=hidden name="auth[driver]" value="server"><input type=hidden name="auth[server]" value="{e(n['db'])}">
<input type=hidden name="auth[username]" value="wp"><input type=hidden name="auth[password]" value="{e(s['db_pw'])}">
<input type=hidden name="auth[db]" value="wordpress"><p>Opening database for {e(s['domain'])}…</p></form>
<script>document.getElementById('f').submit()</script>"""


_HOP = {"connection", "keep-alive", "transfer-encoding", "te", "trailer", "upgrade", "proxy-authorization",
        "proxy-authenticate", "host", "content-length", "content-encoding"}


@app.api_route("/dbadmin/{site_id}/{rest:path}", methods=["GET", "POST"])
async def dbadmin_proxy(request: Request, site_id: int, rest: str = ""):
    _, s = site_for(request, site_id)
    target = await asyncio.to_thread(hosting.ensure_adminer, s)
    url = f"{target}/{rest}"
    if request.url.query:
        url += "?" + request.url.query
    headers = {k: v for k, v in request.headers.items() if k.lower() not in _HOP and k.lower() != "cookie"}
    # pass only Adminer's own cookies, never our session cookie
    cookies = {k: v for k, v in request.cookies.items() if k.startswith("adminer")}
    if cookies:
        headers["cookie"] = "; ".join(f"{k}={v}" for k, v in cookies.items())
    if os.environ.get("HH_MOCK") == "1":
        return HTMLResponse("<h2 style='font-family:system-ui'>Adminer (mock mode)</h2><p>In Home Assistant this "
                            "opens a full database manager for the site.</p>")
    async with httpx.AsyncClient(follow_redirects=False, timeout=120) as client:
        r = await client.request(request.method, url, headers=headers, content=await request.body())
    prefix = request.headers.get("X-Ingress-Path", "") + f"/dbadmin/{site_id}"
    out_headers = []
    for k, v in r.headers.multi_items():
        lk = k.lower()
        if lk in _HOP:
            continue
        if lk == "location" and v.startswith("/"):
            v = prefix + v
        if lk == "set-cookie":
            v = v.replace("path=/;", f"path={prefix}/;").replace("path=/", f"path={prefix}/")
        out_headers.append((k, v))
    resp = Response(content=r.content, status_code=r.status_code)
    for k, v in out_headers:
        resp.headers.append(k, v)
    return resp


# ------------------------------------------------------------------ backups / import

@app.get("/api/sites/{site_id}/backups")
def backups(request: Request, site_id: int):
    site_for(request, site_id)
    return db.q("SELECT * FROM backups WHERE site_id=? AND kind!='sync' ORDER BY created DESC", (site_id,))


@app.post("/api/sites/{site_id}/backups")
def create_backup(request: Request, site_id: int):
    u, s = site_for(request, site_id)
    return run_job(f"Backup {s['domain']}", hosting.backup_site, site_id, "manual", actor=actor(u), site_id=site_id, u=u)


def backup_for(request, bid):
    b = db.one("SELECT * FROM backups WHERE id=?", (bid,))
    if not b:
        raise HTTPException(404)
    u, s = site_for(request, b["site_id"])
    return u, s, b


@app.post("/api/backups/{bid}/restore")
def restore(request: Request, bid: int):
    u, s, b = backup_for(request, bid)
    return run_job(f"Restore {s['domain']}", hosting.restore_backup, bid, actor=actor(u), site_id=s["id"], u=u)


@app.delete("/api/backups/{bid}")
def delete_backup(request: Request, bid: int):
    u, s, b = backup_for(request, bid)
    hosting.delete_backup(bid)
    db.event(f"Deleted backup {b['filename']}", actor(u), s["id"])
    return {"ok": True}


@app.get("/api/backups/{bid}/download")
def download_backup(request: Request, bid: int):
    _, s, b = backup_for(request, bid)
    return FileResponse(os.path.join(hosting.backup_dir(s["slug"]), b["filename"]), filename=b["filename"])


@app.post("/api/sites/{site_id}/import")
async def import_backup(request: Request, site_id: int, archive: UploadFile = File(...)):
    u, s = site_for(request, site_id)
    d = hosting.backup_dir(s["slug"])
    os.makedirs(d, exist_ok=True)
    fn = f"{s['slug']}-{time.strftime('%Y%m%d-%H%M%S')}-import.tar.gz"
    path = os.path.join(d, fn)

    def save():
        import shutil
        with open(path, "wb") as f:
            shutil.copyfileobj(archive.file, f, 1024 * 1024)
    await asyncio.to_thread(save)
    bid = db.x("INSERT INTO backups(site_id,filename,size,kind,created) VALUES(?,?,?,?,?)",
               (site_id, fn, os.path.getsize(path), "import", time.time()))
    return run_job(f"Import into {s['domain']}", hosting.restore_backup, bid, actor=actor(u), site_id=site_id, u=u)


# ------------------------------------------------------------------ staging

@app.post("/api/sites/{site_id}/staging")
def staging(request: Request, site_id: int, body: dict = Body(default={})):
    u, s = site_for(request, site_id)
    return run_job(f"Create staging for {s['domain']}", hosting.create_staging, site_id, body.get("domain"),
                   actor=actor(u), site_id=site_id, u=u)


@app.post("/api/sites/{site_id}/push")
def push(request: Request, site_id: int):
    u, s = site_for(request, site_id)
    return run_job(f"Push {s['domain']} to live", hosting.push_staging, site_id, actor=actor(u),
                   site_id=s["staging_of"], u=u)


# ------------------------------------------------------------------ email

@app.post("/api/sites/{site_id}/mail")
def toggle_mail(request: Request, site_id: int, body: dict = Body(...)):
    u, s = site_for(request, site_id)
    if not db.setting("mail_enabled"):
        raise HTTPException(400, "Email hosting is switched off in Settings → Email")
    enable = 1 if body.get("enabled") else 0
    if not enable and db.one("SELECT id FROM mailboxes WHERE site_id=?", (site_id,)):
        raise HTTPException(400, "Delete this domain's mailboxes first")
    db.x("UPDATE sites SET mail_enabled=? WHERE id=?", (enable, site_id))
    if enable:
        hosting.dkim_value(s["domain"])
    db.event(f"Email {'enabled' if enable else 'disabled'} for {s['domain']}", actor(u), site_id)
    return {"ok": True}


@app.get("/api/sites/{site_id}/mailboxes")
def mailboxes(request: Request, site_id: int):
    site_for(request, site_id)
    return db.q("SELECT * FROM mailboxes WHERE site_id=? ORDER BY address", (site_id,))


@app.post("/api/sites/{site_id}/mailboxes")
def add_mailbox(request: Request, site_id: int, body: dict = Body(...)):
    u, s = site_for(request, site_id)
    addr = hosting.mailbox_create(site_id, body.get("local") or "", body.get("password") or "",
                                  int(body.get("quota_mb") or 1024))
    db.event(f"Created mailbox {addr}", actor(u), site_id)
    return {"address": addr}


def mailbox_for(request, mid):
    mb = db.one("SELECT * FROM mailboxes WHERE id=?", (mid,))
    if not mb:
        raise HTTPException(404)
    u, s = site_for(request, mb["site_id"])
    return u, s, mb


@app.post("/api/mailboxes/{mid}/password")
def mailbox_pw(request: Request, mid: int, body: dict = Body(...)):
    u, s, mb = mailbox_for(request, mid)
    hosting.mailbox_password(mid, body.get("password") or "")
    db.event(f"Changed password for {mb['address']}", actor(u), s["id"])
    return {"ok": True}


@app.delete("/api/mailboxes/{mid}")
def mailbox_del(request: Request, mid: int):
    u, s, mb = mailbox_for(request, mid)
    hosting.mailbox_delete(mid)
    db.event(f"Deleted mailbox {mb['address']}", actor(u), s["id"], "warning")
    return {"ok": True}


@app.get("/api/sites/{site_id}/mail-dns")
def mail_dns(request: Request, site_id: int):
    _, s = site_for(request, site_id)
    return hosting.mail_dns(s)


@app.post("/api/sites/{site_id}/mail-dns/apply")
def mail_dns_apply(request: Request, site_id: int):
    u = require_admin(request)
    return {"applied": hosting.apply_mail_dns(db.site(site_id))}


# ------------------------------------------------------------------ clients

def client_view(c):
    c = dict(c)
    c.pop("pw_hash", None)
    c["sites"] = [{"id": s["id"], "domain": s["domain"]} for s in db.sites(c["id"])]
    return c


@app.get("/api/clients")
def clients(request: Request):
    require_admin(request)
    return [client_view(c) for c in db.q("SELECT * FROM users ORDER BY role, name, username")]


@app.post("/api/clients")
def add_client(request: Request, body: dict = Body(...)):
    u = require_admin(request)
    username = (body.get("username") or "").strip().lower()
    if not username or not username.replace(".", "").replace("-", "").replace("_", "").replace("@", "").isalnum():
        raise HTTPException(400, "Username can contain letters, numbers, dot, dash, underscore and @")
    if db.one("SELECT id FROM users WHERE username=?", (username,)):
        raise HTTPException(400, "That username is taken")
    password = body.get("password") or ""
    if len(password) < 10:
        raise HTTPException(400, "Password must be at least 10 characters")
    role = "admin" if body.get("role") == "admin" else "client"
    cid = db.x("INSERT INTO users(username,name,email,company,phone,pw_hash,role,created) VALUES(?,?,?,?,?,?,?,?)",
               (username, body.get("name"), body.get("email"), body.get("company"), body.get("phone"),
                hash_pw(password), role, time.time()))
    db.event(f"Added {role} {username}", actor(u))
    return client_view(db.one("SELECT * FROM users WHERE id=?", (cid,)))


@app.patch("/api/clients/{cid}")
def edit_client(request: Request, cid: int, body: dict = Body(...)):
    u = require_admin(request)
    c = db.one("SELECT * FROM users WHERE id=?", (cid,))
    if not c:
        raise HTTPException(404)
    for k in ("name", "email", "company", "phone"):
        if k in body:
            db.x(f"UPDATE users SET {k}=? WHERE id=?", (body[k], cid))
    if "active" in body:
        db.x("UPDATE users SET active=? WHERE id=?", (1 if body["active"] else 0, cid))
    if body.get("password"):
        if len(body["password"]) < 10:
            raise HTTPException(400, "Password must be at least 10 characters")
        db.x("UPDATE users SET pw_hash=? WHERE id=?", (hash_pw(body["password"]), cid))
        db.event(f"Reset password for {c['username']}", actor(u))
    return client_view(db.one("SELECT * FROM users WHERE id=?", (cid,)))


@app.delete("/api/clients/{cid}")
def delete_client(request: Request, cid: int):
    u = require_admin(request)
    c = db.one("SELECT * FROM users WHERE id=?", (cid,))
    if not c:
        raise HTTPException(404)
    db.x("UPDATE sites SET client_id=NULL WHERE client_id=?", (cid,))
    db.x("DELETE FROM users WHERE id=?", (cid,))
    db.event(f"Removed {c['username']}", actor(u), level="warning")
    return {"ok": True}


# ------------------------------------------------------------------ settings

@app.get("/api/settings")
def get_settings(request: Request):
    require_admin(request)
    st = db.get_settings()
    for k in SECRET_KEYS:
        st[k] = SECRET_MASK if st.get(k) else ""
    st["detected_ip"] = hosting.public_ip({})
    st["services"] = hosting.services_status()
    return st


@app.put("/api/settings")
def put_settings(request: Request, body: dict = Body(...)):
    u = require_admin(request)
    vals = {}
    for k, v in body.items():
        if k not in db.DEFAULT_SETTINGS:
            continue
        if k in SECRET_KEYS and v == SECRET_MASK:
            continue
        default = db.DEFAULT_SETTINGS[k]
        if isinstance(default, bool):
            v = bool(v)
        elif isinstance(default, int):
            try:
                v = int(v)
            except (TypeError, ValueError):
                raise HTTPException(400, f"{k} must be a number")
        elif isinstance(v, str):
            v = v.strip()
        if k in ("panel_domain", "webmail_domain", "mail_hostname") and v:
            v = hosting.clean_domain(v)
            for s in db.sites():
                if v in hosting.all_hostnames(s):
                    raise HTTPException(400, f"{v} is used by the site {s['domain']}")
        vals[k] = v
    old = db.get_settings()
    db.set_settings(vals)
    db.event("Updated settings", actor(u))
    routing_keys = ("direct_enabled", "http_port", "https_port", "acme_email", "panel_domain", "panel_domain_mode",
                    "webmail_domain", "mail_hostname", "mail_enabled")
    changed = [k for k in routing_keys if k in vals and vals[k] != old.get(k)]
    if "sftp_port" in vals and vals["sftp_port"] != old.get("sftp_port") and db.sites():
        threading.Thread(target=hosting.rebuild_sftp, daemon=True).start()
    if changed:
        new = db.get_settings()
        dns = [h for h in (new.get("panel_domain"), new.get("webmail_domain")) if h]
        return run_job("Apply network settings", hosting.apply_routing, dns_for=dns, u=u)
    return {"ok": True}


@app.post("/api/settings/cf-verify")
def cf_verify(request: Request, body: dict = Body(...)):
    require_admin(request)
    token = body.get("token")
    if not token or token == SECRET_MASK:
        token = db.setting("cf_api_token")
    if not token:
        raise HTTPException(400, "Paste a Cloudflare API token")
    info = cf.verify(token)
    db.set_settings({"cf_api_token": token})
    if len(info["accounts"]) == 1 and not db.setting("cf_account_id"):
        db.set_settings({"cf_account_id": info["accounts"][0]["id"]})
    return info


@app.post("/api/settings/tunnel")
def tunnel(request: Request):
    u = require_admin(request)
    tid = hosting.setup_tunnel()
    db.event("Created Cloudflare Tunnel", actor(u))
    return {"tunnel_id": tid}


@app.delete("/api/settings/tunnel")
def tunnel_remove(request: Request):
    u = require_admin(request)
    db.set_settings({"tunnel_id": "", "tunnel_token": ""})
    get_engine().remove(hosting.TUNNEL)
    db.event("Disconnected Cloudflare Tunnel (the tunnel still exists in your Cloudflare dashboard)", actor(u), level="warning")
    return {"ok": True}


@app.post("/api/settings/apply-routing")
def apply_routing(request: Request):
    u = require_admin(request)
    hosts = []
    for s in db.sites():
        hosts += hosting.all_hostnames(s)
    st = db.get_settings()
    hosts += [h for h in (st.get("panel_domain"), st.get("webmail_domain")) if h]
    return run_job("Resync routing + DNS", hosting.apply_routing, dns_for=hosts, u=u)


@app.post("/api/settings/mail/apply")
def mail_apply(request: Request):
    u = require_admin(request)
    return run_job("Configure mail server", hosting.ensure_mail, u=u)


@app.get("/api/services/{name}/logs")
def service_logs(request: Request, name: str):
    require_admin(request)
    m = {"edge": hosting.EDGE, "tunnel": hosting.TUNNEL, "sftp": hosting.SFTP, "mail": hosting.MAIL,
         "webmail": hosting.WEBMAIL}
    if name not in m:
        raise HTTPException(404)
    return {"log": get_engine().logs(m[name], tail=300)}


# ------------------------------------------------------------------ static SPA

app.mount("/static", StaticFiles(directory=STATIC), name="static")


@app.get("/", response_class=HTMLResponse)
def index():
    with open(os.path.join(STATIC, "index.html")) as f:
        return HTMLResponse(f.read().replace("{{VERSION}}", VERSION),
                            headers={"Cache-Control": "no-cache"})


@app.get("/manifest.webmanifest")
def manifest():
    return JSONResponse({"name": db.setting("brand_name") or "HomeHost", "short_name": "HomeHost",
                         "start_url": "./", "display": "standalone", "background_color": "#0e1014",
                         "theme_color": "#0e1014",
                         "icons": [{"src": "static/icon.png", "sizes": "512x512", "type": "image/png"}]})


# ------------------------------------------------------------------ boot

def startup():
    global ENGINE_ERROR
    db.conn()
    os.makedirs(os.path.join(db.DATA, "tmp"), exist_ok=True)
    log.info("Docker socket check: %s", socket_diagnostics())
    try:
        get_engine()
        start_background()
    except EngineError as e:
        ENGINE_ERROR = str(e)
        log.error(ENGINE_ERROR)


async def main():
    startup()
    # The ingress port must NOT trust X-Forwarded-For, otherwise the ingress IP check could be spoofed.
    servers = [uvicorn.Server(uvicorn.Config(app, host="0.0.0.0", port=ADMIN_PORT, log_level="warning",
                                             proxy_headers=False)),
               uvicorn.Server(uvicorn.Config(app, host="0.0.0.0", port=PORTAL_PORT, log_level="warning",
                                             proxy_headers=True, forwarded_allow_ips="*"))]
    log.info("HomeHost %s - admin (ingress) :%s, client portal :%s", VERSION, ADMIN_PORT, PORTAL_PORT)
    await asyncio.gather(*(s.serve() for s in servers))


if __name__ == "__main__":
    asyncio.run(main())
