"""REST API, live event stream and static UI."""

from __future__ import annotations

import asyncio
import logging
import os
import csv
import io
import json
import re
import time
from typing import Any

import aiohttp
from aiohttp import web

import classify
from drivers.base import PORT_BLOCK_TYPES
from drivers import build_driver
from monitor import Monitor, default_gateway
from store import DEFAULT_SETTINGS
from vpn import VPNConfigError

_LOGGER = logging.getLogger(__name__)
STATIC = os.path.join(os.path.dirname(__file__), "static")
VERSION = "0.8.1"
INGRESS_PROXY = "172.30.32.2"
_DOMAIN_RE = re.compile(r"^(?=.{1,253}$)([a-z0-9-]{1,63}\.)+[a-z]{2,63}$")
_TIME_RE = re.compile(r"^\d{2}:\d{2}$")
_DAY_RE = re.compile(r"^\d{4}-\d{2}-\d{2}$")
RANGES = {"1h": (3600, 60), "3h": (10800, 60), "24h": (86400, 600), "7d": (604800, 3600),
          "30d": (2592000, 14400), "1y": (31536000, 86400), "2y": (63072000, 172800)}
LIMITS = {"retention_days": (7, 3650), "live_poll_seconds": (1, 30), "hog_threshold_mbps": (1, 10000),
          "hog_sustain_seconds": (5, 3600), "qos_congestion_pct": (50, 100), "qos_throttle_pct": (5, 90),
          "qos_pause_minutes": (1, 240)}


def _day_ts(day: str | None, default: float) -> float:
    if not day or not _DAY_RE.match(day):
        return default
    return time.mktime(time.strptime(day, "%Y-%m-%d"))


def _clean_mac(mac: str) -> str:
    return classify.normalize_mac(mac)


def build_app(monitor: Monitor, options: dict[str, Any], rebuild_drivers=None, auth=None, tls=None,
              direct_port: int = 8443) -> web.Application:
    dev_mode = os.environ.get("SENTINEL_DEV") == "1"
    public_paths = {"/login", "/auth/login", "/auth/passkey/options", "/auth/passkey/verify",
                    "/manifest.webmanifest", "/icon.svg", "/icon-180.png", "/icon-512.png",
                    "/setup", "/setup/ca.mobileconfig", "/setup/ca.crt"}

    def _https_url(request: web.Request, host: str | None = None) -> str:
        h = host or request.host.split(":")[0]
        return f"https://{h}{'' if direct_port == 443 else f':{direct_port}'}"

    @web.middleware
    async def guard(request: web.Request, handler):
        remote = request.remote or ""
        request["ingress"] = remote == INGRESS_PROXY
        if request["ingress"] or dev_mode:
            return await handler(request)
        # Plain-http direct visits go to the secure link (Face ID needs https). /setup stays on http
        # because it's where the iPhone gets the certificate it needs to trust the https link.
        if (tls is not None and request.scheme == "http" and request.method == "GET"
                and not request.path.startswith(("/api/", "/setup"))):
            raise web.HTTPFound(_https_url(request) + request.path_qs)
        if request.path in public_paths:
            return await handler(request)
        if auth is not None and auth.valid(request.cookies.get("cs_session")):
            return await handler(request)
        if auth is None or not auth.enabled:
            return web.Response(status=403, content_type="text/html", text=OFF_HTML)
        if request.path.startswith("/api/") or request.path.startswith("/auth/"):
            raise web.HTTPUnauthorized()
        raise web.HTTPFound("/login")

    @web.middleware
    async def no_cache(request: web.Request, handler):
        resp = await handler(request)
        if request.path.startswith("/api/") and request.path != "/api/stream":
            resp.headers["Cache-Control"] = "no-store"
        elif request.path.endswith((".js", ".css", ".html", ".webmanifest")) and "Cache-Control" not in resp.headers:
            resp.headers["Cache-Control"] = "no-cache"   # always check with the add-on for a newer copy
        if request.scheme == "https":
            resp.headers["Strict-Transport-Security"] = "max-age=31536000"
        resp.headers["X-Frame-Options"] = "SAMEORIGIN"
        resp.headers["X-Content-Type-Options"] = "nosniff"
        return resp

    app = web.Application(middlewares=[guard, no_cache])
    store = monitor.store

    async def index(_):
        # Stamp the version on the app's files so phones (and the home-screen app) fetch
        # the new ones after every update instead of using cached copies.
        with open(os.path.join(STATIC, "index.html"), encoding="utf-8") as fh:
            html = fh.read().replace("?v=1", f"?v={VERSION}")
        return web.Response(text=html, content_type="text/html",
                            headers={"Cache-Control": "no-store", "X-Sentinel-Version": VERSION})

    # -- direct link sign-in -------------------------------------------------
    def _on_hostname(request: web.Request) -> bool:
        return (auth is not None and request.scheme == "https"
                and request.host.split(":")[0].lower() == auth.hostname)

    def _set_session(resp: web.StreamResponse, request: web.Request, method: str) -> None:
        token = auth.new_session(request.headers.get("User-Agent", "browser"), method)
        resp.set_cookie("cs_session", token, max_age=30 * 86400, httponly=True, samesite="Strict",
                        secure=request.scheme == "https", path="/")

    async def login_page(request: web.Request):
        if auth is None or not auth.enabled:
            return web.Response(status=403, content_type="text/html", text=OFF_HTML)
        with open(os.path.join(STATIC, "login.html"), encoding="utf-8") as fh:
            html = fh.read()
        html = (html.replace("{{PASSKEYS}}", "1" if auth.a["passkeys"] else "0")
                    .replace("{{ON_HOST}}", "1" if _on_hostname(request) else "0")
                    .replace("{{SECURE_URL}}", _https_url(request, auth.hostname))
                    .replace("{{HOSTNAME}}", auth.hostname)
                    .replace("{{ENROLL}}", "1" if request.query.get("enroll") and auth.valid(request.cookies.get("cs_session")) else "0"))
        return web.Response(content_type="text/html", text=html, headers={"Cache-Control": "no-store"})

    async def auth_login(request: web.Request):
        body = await request.json()
        ip = request.remote or "?"
        if auth.throttled(ip):
            return web.json_response({"ok": False, "error": "Too many attempts. Wait 5 minutes."}, status=429)
        if not auth.check_password(str(body.get("password", "")), ip):
            await asyncio.sleep(1.0)
            return web.json_response({"ok": False, "error": "Wrong password"}, status=401)
        resp = web.json_response({"ok": True, "offer_passkey": _on_hostname(request)})
        _set_session(resp, request, "password")
        store.add_event("info", "access", "Signed in with password", f"Direct link from {ip}.")
        return resp

    async def passkey_options(request: web.Request):
        if not _on_hostname(request) or not auth.a["passkeys"]:
            raise web.HTTPBadRequest(text="Face ID isn't set up for this address")
        return web.Response(content_type="application/json", text=auth.authentication_options())

    async def passkey_verify(request: web.Request):
        if not _on_hostname(request):
            raise web.HTTPBadRequest()
        body = await request.json()
        ip = request.remote or "?"
        try:
            ok = auth.authenticate(body["credential"], ip)
        except Exception as err:  # noqa: BLE001 - any verification problem is a failed sign-in
            _LOGGER.info("Passkey sign-in failed: %s", err)
            ok = False
        if not ok:
            return web.json_response({"ok": False, "error": "Face ID sign-in failed. Use your password."}, status=401)
        resp = web.json_response({"ok": True})
        _set_session(resp, request, "passkey")
        return resp

    async def passkey_register_options(request: web.Request):
        if not _on_hostname(request):
            return web.json_response({"error": f"Open {_https_url(request, auth.hostname)} to set up Face ID"}, status=400)
        return web.Response(content_type="application/json", text=auth.registration_options("iPhone"))

    async def passkey_register(request: web.Request):
        if not _on_hostname(request):
            raise web.HTTPBadRequest()
        body = await request.json()
        try:
            pk = auth.register(body["credential"], str(body.get("name") or "iPhone"))
        except Exception as err:  # noqa: BLE001
            return web.json_response({"ok": False, "error": f"Couldn't save Face ID: {err}"}, status=400)
        store.add_event("info", "access", "Face ID sign-in turned on", f"Passkey saved for {pk['name']}.")
        return web.json_response({"ok": True, "passkey": pk})

    async def auth_logout(request: web.Request):
        auth.end_session(request.cookies.get("cs_session"))
        resp = web.json_response({"ok": True})
        resp.del_cookie("cs_session", path="/")
        return resp

    async def setup_page(request: web.Request):
        with open(os.path.join(STATIC, "setup.html"), encoding="utf-8") as fh:
            html = fh.read()
        html = (html.replace("{{HOSTNAME}}", auth.hostname if auth else "")
                    .replace("{{SECURE_URL}}", _https_url(request, auth.hostname if auth else None))
                    .replace("{{IP_URL}}", _https_url(request, monitor.local_ip or request.host.split(":")[0]))
                    .replace("{{FINGERPRINT}}", (tls.ca_fingerprint() or "") if tls else "")
                    .replace("{{HAS_CA}}", "1" if tls and not tls.external else "0"))
        return web.Response(content_type="text/html", text=html)

    async def setup_profile(request: web.Request):
        if tls is None or tls.external:
            raise web.HTTPNotFound()
        if request.path.endswith(".crt"):
            return web.Response(body=tls.ca_der(), content_type="application/x-x509-ca-cert",
                                headers={"Content-Disposition": 'attachment; filename="cudy-sentinel-ca.crt"'})
        return web.Response(body=tls.mobileconfig(), content_type="application/x-apple-aspen-config",
                            headers={"Content-Disposition": 'attachment; filename="CudySentinel.mobileconfig"'})

    # -- direct link settings (from the app) ------------------------------------
    async def access_get(request: web.Request):
        info = auth.public() if auth else {"enabled": False, "passkeys": []}
        info.update({
            "hostname": auth.hostname if auth else None,
            "secure_url": _https_url(request, auth.hostname) if auth else None,
            "ip_url": _https_url(request, monitor.local_ip) if monitor.local_ip else None,
            "setup_url": f"http://{monitor.local_ip}:8099/setup" if monitor.local_ip else None,
            "tls": {"available": tls is not None, "external": bool(tls and tls.external),
                    "fingerprint": tls.ca_fingerprint() if tls else None,
                    "expires": tls.cert_expires() if tls else None},
            "this_device_on_link": _on_hostname(request),
            "dns_answers_hostname": bool(monitor.dns and monitor.dns.running),
        })
        return web.json_response(info)

    async def access_put(request: web.Request):
        body = await request.json()
        try:
            if body.get("disable"):
                auth.disable()
            elif body.get("password"):
                auth.set_password(str(body["password"]))
                store.add_event("info", "access", "Direct link password set", "Everyone was signed out.")
            if "lock_after_minutes" in body:
                auth.a["lock_after_minutes"] = max(0, min(43200, int(body["lock_after_minutes"])))
                store.save()
        except ValueError as err:
            return web.json_response({"error": str(err)}, status=400)
        return await access_get(request)

    async def access_passkey_delete(request: web.Request):
        auth.remove_passkey(request.match_info["id"])
        return await access_get(request)

    async def access_signout_all(request: web.Request):
        auth.sign_out_everywhere()
        return await access_get(request)

    async def meta(request: web.Request):
        return web.json_response({
            "via": "ingress" if request.get("ingress") else "direct",
            "device_categories": classify.DEVICE_CATEGORIES,
            "traffic_categories": classify.TRAFFIC_CATEGORIES,
            "blockable": classify.BLOCKABLE,
            "port_blocks": {k: v["label"] for k, v in PORT_BLOCK_TYPES.items()},
            "priorities": classify.PRIORITIES,
            "capabilities": sorted(monitor.capabilities()),
            "local_ip": monitor.local_ip,
            "dns_port": monitor.dns.port if monitor.dns else None,
            "demo": bool(options.get("demo_mode")),
            "version": VERSION,
        })

    async def overview(_):
        return web.json_response(monitor.overview())

    async def devices(_):
        return web.json_response(monitor.devices())

    async def device(request: web.Request):
        mac = _clean_mac(request.match_info["mac"])
        if not store.device(mac):
            raise web.HTTPNotFound()
        view = monitor.device_view(mac, store.usage_today())
        seconds, bucket = RANGES.get(request.query.get("range", "3h"), RANGES["3h"])
        view["history"] = store.traffic_history(mac, seconds, bucket)
        view["dns"] = store.dns_breakdown(mac, 1)
        if monitor.dns:
            pending = {k[1]: v for k, v in monitor.dns.pending_counts.items() if k[0] == mac}
            for cat, (q, b) in pending.items():
                agg = view["dns"].setdefault(cat, {"queries": 0, "blocked": 0})
                agg["queries"] += q
                agg["blocked"] += b
            view["queries"] = [e for e in reversed(monitor.dns.log) if e["mac"] == mac][:60]
        view["events"] = store.events(30, mac)
        view["rules"] = monitor.rules.for_device(mac) if monitor.rules else []
        today = time.mktime(time.localtime()[:3] + (0, 0, 0, 0, 0, -1))
        summary = store.blocked_summary(today, today + 86400, mac)
        view["blocked_today"] = summary[0] if summary else None
        return web.json_response(view)

    async def update_device(request: web.Request):
        mac = _clean_mac(request.match_info["mac"])
        dev = store.device(mac)
        if not dev:
            raise web.HTTPNotFound()
        body = await request.json()
        if "name" in body:
            dev["name"] = (str(body["name"]).strip()[:60]) or None
        if body.get("category") in classify.DEVICE_CATEGORIES:
            dev["category"] = body["category"]
            dev["category_locked"] = True
        if body.get("category") == "auto":
            dev["category_locked"] = False
            dev["category"] = classify.classify_device(mac, dev.get("hostname"))[0]
        if body.get("priority") in classify.PRIORITIES:
            dev["priority"] = body["priority"]
        for key in ("approved", "internet_blocked", "adblock"):
            if key in body:
                dev[key] = bool(body[key])
        if body.get("approved"):
            if store.settings.get("quarantine_new_devices") and dev.get("internet_blocked") and "internet_blocked" not in body:
                dev["internet_blocked"] = False
        if "blocked_categories" in body:
            dev["blocked_categories"] = [c for c in body["blocked_categories"] if c in classify.BLOCKABLE]
        if "port_blocks" in body:
            dev["port_blocks"] = [c for c in body["port_blocks"] if c in PORT_BLOCK_TYPES]
        if isinstance(body.get("schedule"), dict):
            sc = body["schedule"]
            dev["schedule"] = {
                "enabled": bool(sc.get("enabled")),
                "start": sc.get("start") if _TIME_RE.match(str(sc.get("start", ""))) else "21:00",
                "end": sc.get("end") if _TIME_RE.match(str(sc.get("end", ""))) else "06:00",
                "days": [int(d) for d in sc.get("days", range(7)) if str(d).isdigit() and 0 <= int(d) <= 6],
            }
        if "notes" in body:
            dev["notes"] = str(body["notes"])[:500]
        if "vpn" in body and monitor.vpn:
            dev["vpn"] = body["vpn"] if body["vpn"] in monitor.vpn.profiles else None
        store.save()
        if "internet_blocked" in body:
            store.add_event("info", "control", f"{'Blocked' if dev['internet_blocked'] else 'Unblocked'} {monitor.display_name(mac)}",
                            "Internet access changed from the app.", mac)
        await monitor.enforce_now(mac)
        return web.json_response(monitor.device_view(mac, store.usage_today()))

    async def forget_device(request: web.Request):
        mac = _clean_mac(request.match_info["mac"])
        store.state["devices"].pop(mac, None)
        monitor.live.pop(mac, None)
        store.save()
        return web.json_response({"ok": True})

    async def approve_all(_):
        for dev in store.state["devices"].values():
            if not dev.get("approved"):
                dev["approved"] = True
                if store.settings.get("quarantine_new_devices"):
                    dev["internet_blocked"] = False
        store.save()
        await monitor.enforce_now()
        return web.json_response({"ok": True})

    async def get_settings(_):
        return web.json_response(store.settings)

    async def put_settings(request: web.Request):
        body = await request.json()
        s = store.settings
        for key, default in DEFAULT_SETTINGS.items():
            if key not in body:
                continue
            val = body[key]
            if isinstance(default, bool):
                s[key] = bool(val)
            elif isinstance(default, (int, float)):
                try:
                    v = type(default)(val)
                    lo, hi = LIMITS.get(key, (v, v))
                    s[key] = min(max(v, lo), hi)
                except (TypeError, ValueError):
                    pass
            elif key == "monitor_targets":
                from netdiag import valid_target
                s[key] = [t.strip() for t in val if isinstance(t, str) and valid_target(t)][:5] or ["1.1.1.1", "8.8.8.8"]
            elif isinstance(default, list):
                if key.startswith("custom_"):
                    s[key] = sorted({d.strip().lower() for d in val if _DOMAIN_RE.match(d.strip().lower())})
                else:
                    s[key] = [c for c in val if c in classify.BLOCKABLE]
            elif key == "qos_action" and val in ("notify", "throttle", "pause"):
                s[key] = val
        store.save()
        return web.json_response(s)

    async def history(request: web.Request):
        rng = request.query.get("range", "1h")
        seconds, bucket = RANGES.get(rng, RANGES["1h"])
        mac = request.query.get("mac")
        return web.json_response(store.traffic_history(_clean_mac(mac) if mac else None, seconds, bucket))

    async def dns(request: web.Request):
        if not monitor.dns:
            return web.json_response({"running": False, "log": []})
        q = request.query.get("q", "").lower()
        only_blocked = request.query.get("blocked") == "1"
        want_mac = _clean_mac(request.query["mac"]) if request.query.get("mac") else None
        log = []
        for e in reversed(monitor.dns.log):
            if only_blocked and not e["blocked"]:
                continue
            if want_mac and e["mac"] != want_mac:
                continue
            if q and q not in e["domain"].lower() and q not in str(e["name"]).lower():
                continue
            log.append(e)
            if len(log) >= 200:
                break
        out = monitor.dns.stats()
        out["log"] = log
        out["breakdown"] = store.dns_breakdown(None, 1)
        return web.json_response(out)

    async def dns_list_edit(request: web.Request):
        kind = request.match_info["kind"]
        body = await request.json()
        domain = str(body.get("domain", "")).strip().lower()
        if not _DOMAIN_RE.match(domain):
            raise web.HTTPBadRequest(text="Invalid domain")
        add, other = ("custom_allowlist", "custom_blocklist") if kind == "allow" else ("custom_blocklist", "custom_allowlist")
        s = store.settings
        if body.get("remove"):
            s[add] = [d for d in s.get(add, []) if d != domain]
        else:
            s[add] = sorted(set(s.get(add, [])) | {domain})
            s[other] = [d for d in s.get(other, []) if d != domain]
        store.save()
        monitor.dns.cache.data.clear() if monitor.dns else None
        return web.json_response(s)

    # -- long-term logs ------------------------------------------------------
    def _names() -> dict[str, str]:
        return {m: monitor.display_name(m) for m in store.state["devices"]}

    async def logs_dns(request: web.Request):
        qy = request.query
        start = _day_ts(qy.get("day"), 0) or None
        end = start + 86400 if start else None
        before = float(qy["before"]) if qy.get("before") else None
        blocked = {"1": True, "0": False}.get(qy.get("blocked", ""))
        rows = await asyncio.get_running_loop().run_in_executor(None, lambda: store.dns_search(
            q=qy.get("q", ""), mac=_clean_mac(qy["mac"]) if qy.get("mac") else None, start=start, end=end,
            blocked=blocked, category=qy.get("category") or None, limit=min(500, int(qy.get("limit", 150))), before=before))
        names = _names()
        for r in rows:
            r["name"] = names.get(r["mac"]) or (f"Tailscale {r['ip']}" if r["ip"].startswith("100.") else r["ip"])
        return web.json_response(rows)

    async def logs_events(request: web.Request):
        qy = request.query
        start = _day_ts(qy.get("day"), 0) or None
        before = float(qy["before"]) if qy.get("before") else (start + 86400 if start else None)
        return web.json_response(store.events(min(500, int(qy.get("limit", 150))), before=before, since=start,
                                              q=qy.get("q") or None, mac=_clean_mac(qy["mac"]) if qy.get("mac") else None))

    def _blocked(start: float, end: float, mac: str | None) -> list[dict]:
        rows = store.blocked_summary(start, end, mac)
        names = _names()
        for r in rows:
            r["name"] = names.get(r["mac"]) if r["mac"] else (f"Tailscale {r['ip']}" if r["ip"].startswith("100.") else r["ip"])
            dev = store.device(r["mac"]) if r["mac"] else None
            r["category"] = (dev or {}).get("category") or "other"
        return rows

    async def blocked_summary(request: web.Request):
        day_start = _day_ts(request.query.get("day"), time.mktime(time.localtime()[:3] + (0, 0, 0, 0, 0, -1)))
        mac = _clean_mac(request.query["mac"]) if request.query.get("mac") else None
        rows = await asyncio.get_running_loop().run_in_executor(None, _blocked, day_start, day_start + 86400, mac)
        return web.json_response(rows)

    async def usage(request: web.Request):
        mac = request.query.get("mac")
        days = min(800, int(request.query.get("days", 30)))
        return web.json_response(store.usage_range(_clean_mac(mac) if mac else None, days))

    async def storage(_):
        info = await asyncio.get_running_loop().run_in_executor(None, store.storage)
        info["retention_days"] = store.settings.get("retention_days", 730)
        return web.json_response(info)

    async def export(request: web.Request):
        kind = request.match_info["kind"]
        start = _day_ts(request.query.get("start"), time.time() - 30 * 86400)
        end = _day_ts(request.query.get("end"), time.time()) + 86400
        store.flush()
        names = _names()
        resp = web.StreamResponse(headers={
            "Content-Type": "text/csv; charset=utf-8",
            "Content-Disposition": f'attachment; filename="cudy-sentinel-{kind}-{time.strftime("%Y%m%d", time.localtime(start))}'
                                   f'-{time.strftime("%Y%m%d", time.localtime(end - 86400))}.csv"'})
        await resp.prepare(request)
        buf = io.StringIO()
        writer = csv.writer(buf)
        rows = store.export_rows(kind, start, end)
        header = next(rows)
        mac_idx = header.index("mac") if "mac" in header else None
        writer.writerow(header + (["device"] if mac_idx is not None else []))
        n = 0
        for row in rows:
            writer.writerow(list(row) + ([names.get(row[mac_idx], "")] if mac_idx is not None else []))
            n += 1
            if n % 2000 == 0:
                await resp.write(buf.getvalue().encode())
                buf.seek(0)
                buf.truncate()
        await resp.write(buf.getvalue().encode())
        await resp.write_eof()
        return resp

    # -- app groups & block rules ---------------------------------------------
    async def rules_get(_):
        return web.json_response(monitor.rules.public())

    async def group_save(request: web.Request):
        body = await request.json()
        try:
            g = monitor.rules.save_group(body, request.match_info.get("id"))
        except ValueError as err:
            return web.json_response({"error": str(err)}, status=400)
        _flush_dns_cache()
        return web.json_response(g)

    async def group_add_domain(request: web.Request):
        gid = request.match_info["id"]
        body = await request.json()
        domain = str(body.get("domain", "")).strip().lower()
        if gid not in monitor.rules.groups or not _DOMAIN_RE.match(domain):
            raise web.HTTPBadRequest(text="Invalid")
        g = monitor.rules.add_domain(gid, domain)
        _flush_dns_cache()
        return web.json_response(g)

    async def group_delete(request: web.Request):
        monitor.rules.delete_group(request.match_info["id"])
        return web.json_response(monitor.rules.public())

    async def rule_save(request: web.Request):
        body = await request.json()
        try:
            r = monitor.rules.save_rule(body, request.match_info.get("id"))
        except ValueError as err:
            return web.json_response({"error": str(err)}, status=400)
        _flush_dns_cache()
        store.add_event("info", "control", f"Block rule saved: {r['name']}",
                        "Always on." if r["schedule"]["always"] else
                        f"{r['schedule']['start']}-{r['schedule']['end']} on selected days.")
        out = dict(r)
        out["reconnected"] = []
        out["not_using_dns"] = []
        if monitor.appblock:
            done = await monitor.appblock.rule_saved(r)
            out["reconnected"] = [monitor.display_name(m) for m in done]
            macs = r["macs"] if (r.get("macs") and not r.get("all_devices")) else []
            out["not_using_dns"] = [monitor.display_name(m) for m in macs
                                    if (monitor.appblock.dns_status(m) or {}).get("ok") is False]
        return web.json_response(out)

    async def rule_delete(request: web.Request):
        monitor.rules.delete_rule(request.match_info["id"])
        _flush_dns_cache()
        return web.json_response(monitor.rules.public())

    async def suggest_site(request: web.Request):
        from rules import site_of
        domain = request.query.get("domain", "")
        return web.json_response({"site": site_of(domain), "group": monitor.rules.group_for(domain)})

    def _flush_dns_cache() -> None:
        if monitor.dns:
            monitor.dns.cache.data.clear()

    # -- internet health -------------------------------------------------------
    async def net_status(_):
        return web.json_response({**monitor._net_summary(), "outages": monitor.netdiag.outages(30)[:5],
                                  "targets": monitor.netdiag.targets(), "gateway": monitor.netdiag.gateway()})

    async def net_speedtest(_):
        if monitor.netdiag.speed_running:
            return web.json_response({"started": False, "error": "Already running"}, status=409)
        asyncio.create_task(monitor.netdiag.speedtest("manual"))
        return web.json_response({"started": True})

    async def net_speedtests(request: web.Request):
        return web.json_response(monitor.netdiag.speed_history(min(800, int(request.query.get("days", 30)))))

    async def net_ping(request: web.Request):
        from netdiag import valid_target
        body = await request.json()
        target = str(body.get("target", "")).strip()
        if not valid_target(target):
            return web.json_response({"error": "Enter a host name or IP address"}, status=400)
        return web.json_response(await monitor.netdiag.ping(target, count=max(1, min(30, int(body.get("count", 10))))))

    async def net_pings(request: web.Request):
        seconds, bucket = RANGES.get(request.query.get("range", "24h"), RANGES["24h"])
        return web.json_response(monitor.netdiag.ping_history(seconds, max(60, bucket)))

    async def net_traceroute(request: web.Request):
        from netdiag import valid_target
        body = await request.json()
        target = str(body.get("target", "")).strip()
        if not valid_target(target):
            return web.json_response({"error": "Enter a host name or IP address"}, status=400)
        return web.json_response(await monitor.netdiag.traceroute(target))

    async def net_traceroutes(_):
        return web.json_response(monitor.netdiag.traceroute_history())

    async def net_outages(request: web.Request):
        return web.json_response(monitor.netdiag.outages(int(request.query.get("days", 90))))

    # -- internet connections (ISP switching) ----------------------------------
    async def wan_get(_):
        from wan import TYPES
        return web.json_response({"profiles": monitor.wan.list(), "busy": monitor.wan.busy,
                                  "progress": monitor.wan.progress, "types": TYPES,
                                  "router": bool(monitor.wan.driver())})

    async def wan_current(_):
        try:
            cur = await monitor.wan.current()
        except Exception as err:  # noqa: BLE001
            return web.json_response({"error": str(err)}, status=400)
        return web.json_response({"type": cur.get("type"), "username": cur.get("username"),
                                  "has_password": bool(cur.get("password")), "ipaddr": cur.get("ipaddr")})

    async def wan_import(request: web.Request):
        body = await request.json()
        try:
            return web.json_response(await monitor.wan.import_current(str(body.get("name", ""))))
        except Exception as err:  # noqa: BLE001
            return web.json_response({"error": str(err)}, status=400)

    async def wan_save(request: web.Request):
        try:
            return web.json_response(monitor.wan.save(await request.json(), request.match_info.get("id")))
        except ValueError as err:
            return web.json_response({"error": str(err)}, status=400)

    async def wan_delete(request: web.Request):
        monitor.wan.delete(request.match_info["id"])
        return web.json_response({"ok": True})

    async def wan_switch(request: web.Request):
        pid = request.match_info["id"]
        if monitor.wan.busy:
            return web.json_response({"error": "Already switching"}, status=409)
        if pid not in monitor.wan.profiles:
            raise web.HTTPNotFound()
        store.add_event("info", "wan", f"Switching internet to {monitor.wan.profiles[pid]['name']}", "Requested from the app.")
        asyncio.create_task(monitor.wan.switch(pid))
        return web.json_response({"started": True})

    # -- IoT watch ---------------------------------------------------------------
    async def iot_get(_):
        return web.json_response(monitor.watch.overview())

    async def iot_device(request: web.Request):
        mac = _clean_mac(request.match_info["mac"])
        dev = store.device(mac)
        if not dev:
            raise web.HTTPNotFound()
        body = await request.json()
        if "watch" in body:
            dev["watch"] = None if body["watch"] is None else bool(body["watch"])
        if "watch_critical" in body:
            dev["watch_critical"] = bool(body["watch_critical"])
        if "watch_minutes" in body:
            dev["watch_minutes"] = max(1, min(120, int(body["watch_minutes"]))) if body["watch_minutes"] else None
        if "group" in body:
            for gid, g in monitor.watch.groups.items():
                g["macs"] = [m for m in g.get("macs", []) if m != mac]
                if gid == body["group"]:
                    g["macs"].append(mac)
        store.save()
        return web.json_response(monitor.watch.overview())

    async def iot_group_save(request: web.Request):
        try:
            monitor.watch.save_group(await request.json(), request.match_info.get("id"))
        except ValueError as err:
            return web.json_response({"error": str(err)}, status=400)
        return web.json_response(monitor.watch.overview())

    async def iot_group_delete(request: web.Request):
        monitor.watch.delete_group(request.match_info["id"])
        return web.json_response(monitor.watch.overview())

    async def events(request: web.Request):
        return web.json_response(store.events(int(request.query.get("limit", 100))))

    async def reboot(request: web.Request):
        idx = int(request.match_info["idx"])
        if idx >= len(monitor.drivers):
            raise web.HTTPNotFound()
        ok, msg = await monitor.drivers[idx].reboot()
        store.add_event("info", "router", f"Reboot requested for {monitor.drivers[idx].name}", msg)
        return web.json_response({"ok": ok, "message": msg})

    # -- VPNs ----------------------------------------------------------------
    async def vpns(_):
        return web.json_response({"profiles": monitor.vpn.list(), "locations": monitor.vpn.locations(),
                                  "local_ip": monitor.local_ip})

    async def vpn_save(request: web.Request):
        body = await request.json()
        pid = request.match_info.get("id")
        try:
            prof = monitor.vpn.add_or_update(body, pid)
        except VPNConfigError as err:
            return web.json_response({"error": str(err)}, status=400)
        store.add_event("info", "vpn", f"VPN {'updated' if pid else 'added'}: {prof['name']}",
                        f"Runs on {prof['location']}.")
        await monitor.vpn.reconcile()
        return web.json_response(monitor.vpn.public(prof["id"]))

    async def vpn_delete(request: web.Request):
        pid = request.match_info["id"]
        name = monitor.vpn.profiles.get(pid, {}).get("name", "VPN")
        monitor.vpn.delete(pid)
        store.add_event("info", "vpn", f"VPN removed: {name}", "Its devices use the normal internet again.")
        await monitor.vpn.reconcile()
        await monitor.enforce_now()
        return web.json_response({"ok": True})

    async def vpn_devices(request: web.Request):
        pid = request.match_info["id"]
        if pid not in monitor.vpn.profiles:
            raise web.HTTPNotFound()
        body = await request.json()
        macs = {_clean_mac(m) for m in body.get("macs", [])}
        for mac, dev in store.state["devices"].items():
            if mac in macs:
                dev["vpn"] = pid
            elif dev.get("vpn") == pid:
                dev["vpn"] = None
        store.save()
        await monitor.enforce_now()
        return web.json_response(monitor.vpn.public(pid))

    # -- router logins -------------------------------------------------------
    def _router_cfg(body: dict[str, Any], existing: dict[str, Any] | None) -> dict[str, Any]:
        kind = body.get("type") if body.get("type") in ("cudy_stock", "openwrt_ssh") else "cudy_stock"
        host = str(body.get("host", "")).strip().rstrip("/")
        if not host:
            raise web.HTTPBadRequest(text="Enter the router's address")
        if kind == "cudy_stock" and not host.startswith(("http://", "https://")):
            host = f"http://{host}"
        cfg = {
            "name": str(body.get("name") or (existing or {}).get("name") or "Main router").strip()[:40],
            "host": host,
            "username": str(body.get("username") or ("admin" if kind == "cudy_stock" else "root")).strip(),
            "password": str(body.get("password") or (existing or {}).get("password") or ""),
            "type": kind,
        }
        if kind == "openwrt_ssh":
            cfg["ssh_port"] = int(body.get("ssh_port") or (existing or {}).get("ssh_port") or 22)
            if body.get("ssh_key_path") or (existing or {}).get("ssh_key_path"):
                cfg["ssh_key_path"] = body.get("ssh_key_path") or existing.get("ssh_key_path")
        return cfg

    async def _test(cfg: dict[str, Any]) -> dict[str, Any]:
        drv = build_driver(cfg)
        try:
            await asyncio.wait_for(drv.connect(), 45)
            clients = await asyncio.wait_for(drv.poll(), 45)
            model = drv.info.get("model") or getattr(drv, "model", None)
            return {"ok": True, "devices": len(clients), "model": None if model == "default" else model}
        except PermissionError as err:
            return {"ok": False, "kind": "auth", "error": str(err)}
        except asyncio.TimeoutError:
            return {"ok": False, "kind": "timeout", "error": "The router took too long to answer."}
        except Exception as err:  # noqa: BLE001
            msg = str(err) or err.__class__.__name__
            kind = "auth" if "auth" in msg.lower() or "permission" in msg.lower() else "network"
            return {"ok": False, "kind": kind, "error": msg}
        finally:
            try:
                await drv.close()
            except Exception:  # noqa: BLE001
                pass

    def _saved_routers() -> list[dict[str, Any]]:
        return store.state.setdefault("routers", [])

    async def routers_get(_):
        saved = _saved_routers()
        live = {d.host: d for d in monitor.drivers}
        out = []
        for i, r in enumerate(saved):
            drv = next((d for d in monitor.drivers if d.cfg is r or d.cfg.get("host") == r.get("host")), None)
            out.append({"index": i, "name": r.get("name"), "host": r.get("host"), "username": r.get("username"),
                        "type": r.get("type", "cudy_stock"), "has_password": bool(r.get("password")),
                        "online": bool(drv and drv.online), "error": drv.last_error if drv else None,
                        "model": (drv.info.get("model") if drv else None)})
        gw = default_gateway()
        return web.json_response({
            "routers": out,
            "from_options": [d.describe() for d in monitor.drivers] if not saved else [],
            "suggested_host": f"http://{gw}" if gw else "http://192.168.10.1",
            "demo": bool(options.get("demo_mode")),
            "live": len(live),
        })

    async def routers_test(request: web.Request):
        body = await request.json()
        idx = body.get("index")
        existing = _saved_routers()[idx] if isinstance(idx, int) and 0 <= idx < len(_saved_routers()) else None
        return web.json_response(await _test(_router_cfg(body, existing)))

    async def routers_save(request: web.Request):
        body = await request.json()
        saved = _saved_routers()
        idx = request.match_info.get("idx")
        idx = int(idx) if idx is not None else None
        existing = saved[idx] if idx is not None and idx < len(saved) else None
        cfg = _router_cfg(body, existing)
        result = await _test(cfg)
        if not result["ok"] and not body.get("save_anyway"):
            return web.json_response(result, status=400)
        if existing is not None:
            saved[idx] = cfg
        else:
            saved.append(cfg)
        store.save()
        store.add_event("info", "router", f"Signed in to {cfg['name']}",
                        f"{result.get('model') or 'Router'} at {cfg['host']} · {result.get('devices', 0)} devices found.")
        if rebuild_drivers:
            await monitor.set_drivers(rebuild_drivers())
        return web.json_response(result)

    async def routers_delete(request: web.Request):
        idx = int(request.match_info["idx"])
        saved = _saved_routers()
        if idx < len(saved):
            saved.pop(idx)
            store.save()
            if rebuild_drivers:
                await monitor.set_drivers(rebuild_drivers())
        return web.json_response({"ok": True})

    # -- alarm & cameras -------------------------------------------------------------------
    def _alarm():
        return monitor.alarm

    async def alarm_get(_):
        return web.json_response(_alarm().public())

    async def alarm_mode(request: web.Request):
        body = await request.json()
        await _alarm().set_mode(str(body.get("mode")), source="the app")
        return web.json_response(_alarm().public())

    async def alarm_ha(_):
        al = _alarm()
        return web.json_response({**al.ha_entities(), "network": al.network_cameras()})

    async def alarm_cam_save(request: web.Request):
        body = await request.json()
        try:
            cam = _alarm().save_camera(body, request.match_info.get("id"))
        except ValueError as err:
            return web.json_response({"error": str(err)}, status=400)
        return web.json_response(cam)

    async def alarm_cam_delete(request: web.Request):
        _alarm().delete_camera(request.match_info["id"])
        return web.json_response({"ok": True})

    async def alarm_cam_test(request: web.Request):
        body = await request.json()
        al = _alarm()
        from alarm import Camera
        try:
            cam = Camera("_test", al.build_config(body))
            jpeg = await asyncio.wait_for(al.snapshot(cam), 20)
        except Exception as err:  # noqa: BLE001
            return web.json_response({"ok": False, "error": (str(err) or err.__class__.__name__)[:200]})
        import base64
        return web.json_response({"ok": True, "image": "data:image/jpeg;base64," + base64.b64encode(jpeg).decode()})

    async def cam_snapshot(request: web.Request):
        cam = _alarm().cams.get(request.match_info["id"])
        if not cam:
            raise web.HTTPNotFound()
        fresh = cam.last_jpeg if cam.last_jpeg and time.time() - cam.last_ok < 1.2 else None
        if fresh is None:
            try:
                async with cam.lock:
                    fresh = await asyncio.wait_for(_alarm().snapshot(cam), 15)
            except Exception:  # noqa: BLE001
                fresh = cam.last_jpeg
        if not fresh:
            return web.json_response({"error": getattr(cam, "last_error", None) or "No picture"}, status=503)
        return web.Response(body=fresh, content_type="image/jpeg", headers={"Cache-Control": "no-store"})

    async def cam_live(request: web.Request):
        """MJPEG stream: HA cameras are proxied, others are built from fast snapshots."""
        al = _alarm()
        cam = al.cams.get(request.match_info["id"])
        if not cam:
            raise web.HTTPNotFound()
        b = "sentinelframe"
        resp = web.StreamResponse(headers={"Content-Type": f"multipart/x-mixed-replace; boundary={b}",
                                           "Cache-Control": "no-store", "X-Accel-Buffering": "no"})
        await resp.prepare(request)
        end = time.time() + 600
        try:
            if cam.cfg.get("source") == "ha" and al.ha.available:
                async with al.ha.session().get(f"{al.ha.base}/camera_proxy_stream/{cam.cfg['entity_id']}",
                                               timeout=aiohttp.ClientTimeout(total=600, sock_read=30)) as up:
                    if up.status == 200:
                        async for chunk in up.content.iter_chunked(65536):
                            await resp.write(chunk)
                            if time.time() > end:
                                break
                        return resp
            while time.time() < end:
                t0 = time.time()
                try:
                    if cam.last_jpeg and time.time() - cam.last_ok < 0.4:
                        jpeg = cam.last_jpeg
                    else:
                        async with cam.lock:
                            jpeg = await asyncio.wait_for(al.snapshot(cam), 10)
                except Exception:  # noqa: BLE001
                    await asyncio.sleep(2)
                    continue
                await resp.write(f"--{b}\r\nContent-Type: image/jpeg\r\nContent-Length: {len(jpeg)}\r\n\r\n".encode()
                                 + jpeg + b"\r\n")
                await asyncio.sleep(max(0.05, 0.5 - (time.time() - t0)))
        except (ConnectionResetError, asyncio.CancelledError, aiohttp.ClientError):
            pass
        return resp

    async def cam_record(request: web.Request):
        res = await _alarm().record_now(request.match_info["id"])
        return web.json_response(res or {"error": "Camera not found"}, status=200 if res else 404)

    async def alarm_events(request: web.Request):
        q = request.query
        return web.json_response(_alarm().events(min(200, int(q.get("limit", 50))),
                                                 float(q["before"]) if q.get("before") else None, q.get("camera")))

    async def alarm_media(request: web.Request):
        path = _alarm().media_path(request.match_info["id"], request.match_info["name"])
        if not path:
            raise web.HTTPNotFound()
        return web.FileResponse(path, headers={"Cache-Control": "private, max-age=86400"})

    async def alarm_ack(request: web.Request):
        _alarm().ack(request.match_info.get("id"))
        return web.json_response({"ok": True})

    async def alarm_event_delete(request: web.Request):
        _alarm().delete_event(request.match_info["id"])
        return web.json_response({"ok": True})

    async def alarm_panel(request: web.Request):
        body = await request.json() if request.can_read_body else {}
        ok = await _alarm().panel_action(request.match_info["entity"], request.match_info["action"],
                                         body.get("code") or _alarm().settings.get("panel_code"))
        return web.json_response({"ok": ok, "panels": _alarm().panels()})

    async def alarm_settings(request: web.Request):
        _alarm().save_settings(await request.json())
        return web.json_response(_alarm().public())

    async def alarm_test(request: web.Request):
        body = await request.json() if request.can_read_body else {}
        al = _alarm()
        cam = al.cams.get(body.get("camera") or "") or next(iter(al.cams.values()), None)
        if cam:
            try:
                await al.snapshot(cam)
            except Exception:  # noqa: BLE001
                pass
        await al.trigger(cam, "test", force=True)
        return web.json_response({"ok": True})

    async def alarm_demo_unplug(request: web.Request):
        body = await request.json()
        _alarm().demo_unplug(request.match_info["id"], bool(body.get("off")))
        return web.json_response({"ok": True})

    # -- guest mode ---------------------------------------------------------------------
    async def guest_get(_):
        return web.json_response(monitor.guest.public())

    async def guest_put(request: web.Request):
        monitor.guest.save_settings(await request.json())
        return web.json_response(monitor.guest.public())

    async def guest_action(request: web.Request):
        mac = _clean_mac(request.match_info["mac"])
        act = request.match_info["action"]
        body = await request.json() if request.can_read_body else {}
        gm = monitor.guest
        if act == "approve":
            ok = gm.approve(mac, body.get("grant"))
        elif act == "extend":
            ok = gm.extend(mac, float(body.get("minutes", 30)))
        elif act == "block":
            ok = gm.block(mac)
        elif act == "forget":
            gm.forget(mac)
            ok = True
        elif act == "code":
            ok = bool(gm.new_code(mac))
        else:
            raise web.HTTPNotFound()
        return web.json_response({"ok": ok, **gm.public()})

    async def guest_qr(_):
        svg = monitor.guest.wifi_qr_svg()
        if not svg:
            raise web.HTTPNotFound()
        return web.Response(text=svg, content_type="image/svg+xml", headers={"Cache-Control": "no-store"})

    # -- guest page port, usage tracker, ports ------------------------------------------------
    async def guest_port_get(_):
        await monitor.guest.refresh_addons()
        return web.json_response(monitor.guest.port_info())

    async def guest_port_put(request: web.Request):
        body = await request.json()
        try:
            port = int(body.get("port"))
        except (TypeError, ValueError):
            return web.json_response({"error": "Enter a port number"}, status=400)
        try:
            info = await monitor.guest.set_port(port)
        except ValueError as err:
            return web.json_response({"error": str(err)}, status=400)
        return web.json_response(info)

    async def guest_portal_qr(_):
        svg = monitor.guest.wifi_qr_svg("portal")
        if not svg:
            raise web.HTTPNotFound()
        return web.Response(text=svg, content_type="image/svg+xml", headers={"Cache-Control": "no-store"})

    def _days(request) -> int:
        try:
            return max(1, min(730, int(request.query.get("days", 1))))
        except ValueError:
            return 1

    async def usage_get(request: web.Request):
        mac = request.query.get("mac")
        return web.json_response(monitor.flows.usage(_clean_mac(mac) if mac else None, _days(request)))

    async def usage_app(request: web.Request):
        return web.json_response(monitor.flows.app_detail(request.match_info["app"], _days(request)))

    async def ports_get(request: web.Request):
        mac = request.query.get("mac")
        return web.json_response(monitor.flows.ports(_clean_mac(mac) if mac else None, _days(request)))

    async def connections_get(request: web.Request):
        return web.json_response(monitor.flows.connections(_clean_mac(request.match_info["mac"])))

    # -- traffic inspector, packet capture, leak finder -------------------------------------------
    from inspector import FilterError

    def _mins(request):
        try:
            v = float(request.query.get("minutes") or 0)
            return v if v > 0 else None
        except ValueError:
            return None

    async def inspect_frames(request: web.Request):
        q = request.query
        try:
            res = monitor.inspector.query(q.get("filter", ""), int(q.get("since") or 0), min(1000, int(q.get("limit") or 300)),
                                          int(q["before"]) if q.get("before") else None)
        except FilterError as err:
            return web.json_response({"error": str(err)}, status=400)
        return web.json_response(res)

    async def inspect_frame(request: web.Request):
        f = monitor.inspector.get(int(request.match_info["id"]))
        if not f:
            raise web.HTTPNotFound()
        out = {"frame": monitor.inspector.public(f)}
        if f.get("source") == "packet" and f.get("capture"):
            out["packet"] = monitor.capture.packet(f["capture"], f["index"])
        return web.json_response(out)

    async def inspect_stats(request: web.Request):
        kind = request.match_info["kind"]
        flt = request.query.get("filter", "")
        ins = monitor.inspector
        try:
            if kind == "conversations":
                data = ins.conversations(flt, _mins(request))
            elif kind == "endpoints":
                data = ins.endpoints(flt, _mins(request))
            elif kind == "protocols":
                data = ins.protocols(flt, _mins(request))
            elif kind == "io":
                data = ins.io_graph(flt, _mins(request) or 10)
            elif kind == "expert":
                data = ins.expert(flt, _mins(request))
            else:
                raise web.HTTPNotFound()
        except FilterError as err:
            return web.json_response({"error": str(err)}, status=400)
        return web.json_response({"data": data, "since": ins.frames[0]["ts"] if ins.frames else None, "total": len(ins.frames)},
                                 dumps=lambda o: json.dumps(o, default=lambda x: sorted(x) if isinstance(x, set) else str(x)))

    async def inspect_export(request: web.Request):
        try:
            rows = monitor.inspector.query(request.query.get("filter", ""), 0, 20000)["frames"]
        except FilterError as err:
            return web.json_response({"error": str(err)}, status=400)
        buf = io.StringIO()
        w = csv.writer(buf)
        w.writerow(["time", "device", "mac", "source", "protocol", "src", "dst", "dst_port", "domain", "app", "category",
                    "blocked", "flag", "length", "info"])
        for f in reversed(rows):
            w.writerow([time.strftime("%Y-%m-%d %H:%M:%S", time.localtime(f["ts"])), f.get("device"), f.get("mac"), f.get("source"),
                        f.get("proto"), f.get("src"), f.get("dst"), f.get("dport"), f.get("domain"), f.get("app"), f.get("category"),
                        f.get("blocked"), f.get("flag"), f.get("len"), f.get("info")])
        return web.Response(text=buf.getvalue(), content_type="text/csv",
                            headers={"Content-Disposition": f'attachment; filename="sentinel-traffic-{time.strftime("%Y%m%d-%H%M")}.csv"'})

    async def capture_get(_):
        return web.json_response({"sources": await monitor.capture.sources(), "captures": monitor.capture.list()})

    async def capture_start(request: web.Request):
        b = await request.json()
        try:
            cap = await monitor.capture.start(_clean_mac(b["target"]) if b.get("target") else None, b.get("source"),
                                              b.get("filter", ""), int(b.get("seconds") or 60), bool(b.get("full")))
        except (ValueError, KeyError) as err:
            return web.json_response({"error": str(err)}, status=400)
        return web.json_response(cap.public(monitor))

    async def capture_stop(request: web.Request):
        monitor.capture.stop(request.match_info["id"])
        await asyncio.sleep(0.3)
        return web.json_response({"captures": monitor.capture.list()})

    async def capture_delete(request: web.Request):
        monitor.capture.delete(request.match_info["id"])
        return web.json_response({"captures": monitor.capture.list()})

    async def capture_file(request: web.Request):
        cid = request.match_info["id"]
        path = monitor.capture.path(cid)
        if not path:
            raise web.HTTPNotFound()
        return web.FileResponse(path, headers={"Content-Type": "application/vnd.tcpdump.pcap",
                                               "Content-Disposition": f'attachment; filename="sentinel-{cid}.pcap"'})

    async def leaks_scan(request: web.Request):
        days = _days(request) if request.query.get("days") else 7
        return web.json_response(await asyncio.get_running_loop().run_in_executor(None, monitor.leaks.scan, days))

    async def leaks_report(request: web.Request):
        days = _days(request) if request.query.get("days") else 7
        mac = _clean_mac(request.match_info["mac"])
        return web.json_response(await asyncio.get_running_loop().run_in_executor(None, monitor.leaks.report, mac, days))

    async def leaks_block(request: web.Request):
        b = await request.json()
        mac = _clean_mac(request.match_info["mac"])
        try:
            if b.get("unblock"):
                lst = monitor.leaks.unblock(mac, b["unblock"])
            else:
                lst = monitor.leaks.block(mac, b.get("domains") or [])
        except ValueError as err:
            return web.json_response({"error": str(err)}, status=400)
        return web.json_response({"blocked": lst})

    # -- home network map ----------------------------------------------------------------------
    async def map_get(_):
        return web.json_response(monitor.homemap.view())

    async def map_put(request: web.Request):
        return web.json_response(monitor.homemap.save(await request.json()))

    async def map_template(request: web.Request):
        try:
            return web.json_response(monitor.homemap.template(request.match_info["key"]))
        except ValueError as err:
            return web.json_response({"error": str(err)}, status=400)

    async def map_pin(request: web.Request):
        b = await request.json()
        monitor.homemap.pin(_clean_mac(request.match_info["mac"]), b.get("floor"), b.get("room"))
        return web.json_response({"where": monitor.homemap.where(_clean_mac(request.match_info["mac"]))})

    # -- backup & restore (moving installs) -------------------------------------------------------
    async def backup_get(_):
        from backup import make_backup
        path = await asyncio.get_running_loop().run_in_executor(None, make_backup, store, store.data_dir, VERSION)
        resp = web.FileResponse(path, headers={
            "Content-Type": "application/gzip",
            "Content-Disposition": f'attachment; filename="cudy-sentinel-backup-{time.strftime("%Y%m%d-%H%M")}-v{VERSION}.tar.gz"'})
        asyncio.get_running_loop().call_later(120, lambda: os.path.exists(path) and os.remove(path))
        return resp

    async def restore_post(request: web.Request):
        from backup import restore_backup
        reader = await request.multipart()
        field = await reader.next()
        if field is None or field.name != "file":
            return web.json_response({"error": "Choose a backup file"}, status=400)
        tmp = os.path.join(store.data_dir, ".upload.tar.gz")
        size = 0
        with open(tmp, "wb") as fh:
            while chunk := await field.read_chunk(1 << 20):
                size += len(chunk)
                if size > 2 * 1024 ** 3:
                    return web.json_response({"error": "File too big"}, status=400)
                fh.write(chunk)
        try:
            meta = await asyncio.get_running_loop().run_in_executor(None, restore_backup, store, store.data_dir, tmp)
        except ValueError as err:
            return web.json_response({"error": str(err)}, status=400)
        finally:
            if os.path.exists(tmp):
                os.remove(tmp)

        async def _restart():
            await asyncio.sleep(1.5)
            tok = os.environ.get("SUPERVISOR_TOKEN")
            if tok:
                try:
                    async with aiohttp.ClientSession() as s:
                        await s.post("http://supervisor/addons/self/restart", headers={"Authorization": f"Bearer {tok}"},
                                     timeout=aiohttp.ClientTimeout(total=10))
                    return
                except Exception:  # noqa: BLE001
                    pass
            os._exit(0)
        asyncio.ensure_future(_restart())
        return web.json_response({"ok": True, "from_version": meta.get("version"), "created": meta.get("created")})

    async def stream(request: web.Request):
        resp = web.StreamResponse(headers={"Content-Type": "text/event-stream", "Cache-Control": "no-cache",
                                           "X-Accel-Buffering": "no"})
        await resp.prepare(request)
        q: asyncio.Queue = asyncio.Queue()
        monitor.subscribers.add(q)
        try:
            await resp.write(b": hello\n\n")
            while True:
                try:
                    data = await asyncio.wait_for(q.get(), 20)
                    await resp.write(f"data: {data}\n\n".encode())
                except asyncio.TimeoutError:
                    await resp.write(b": ping\n\n")
        except (ConnectionResetError, asyncio.CancelledError):
            pass
        finally:
            monitor.subscribers.discard(q)
        return resp

    app.router.add_get("/", index)
    app.router.add_get("/login", login_page)
    app.router.add_post("/auth/login", auth_login)
    app.router.add_post("/auth/passkey/options", passkey_options)
    app.router.add_post("/auth/passkey/verify", passkey_verify)
    app.router.add_post("/auth/passkey/register-options", passkey_register_options)
    app.router.add_post("/auth/passkey/register", passkey_register)
    app.router.add_post("/auth/logout", auth_logout)
    app.router.add_get("/setup", setup_page)
    app.router.add_get("/setup/ca.mobileconfig", setup_profile)
    app.router.add_get("/setup/ca.crt", setup_profile)
    app.router.add_get("/api/access", access_get)
    app.router.add_put("/api/access", access_put)
    app.router.add_delete("/api/access/passkeys/{id}", access_passkey_delete)
    app.router.add_post("/api/access/signout-all", access_signout_all)
    app.router.add_get("/api/meta", meta)
    app.router.add_get("/api/overview", overview)
    app.router.add_get("/api/devices", devices)
    app.router.add_post("/api/devices/approve-all", approve_all)
    app.router.add_get("/api/devices/{mac}", device)
    app.router.add_patch("/api/devices/{mac}", update_device)
    app.router.add_delete("/api/devices/{mac}", forget_device)
    app.router.add_get("/api/settings", get_settings)
    app.router.add_put("/api/settings", put_settings)
    app.router.add_get("/api/history", history)
    app.router.add_get("/api/dns", dns)
    app.router.add_post("/api/dns/{kind:allow|block}", dns_list_edit)
    app.router.add_get("/api/events", events)
    app.router.add_get("/api/net/status", net_status)
    app.router.add_post("/api/net/speedtest", net_speedtest)
    app.router.add_get("/api/net/speedtests", net_speedtests)
    app.router.add_post("/api/net/ping", net_ping)
    app.router.add_get("/api/net/pings", net_pings)
    app.router.add_post("/api/net/traceroute", net_traceroute)
    app.router.add_get("/api/net/traceroutes", net_traceroutes)
    app.router.add_get("/api/net/outages", net_outages)
    app.router.add_get("/api/wan", wan_get)
    app.router.add_get("/api/wan/current", wan_current)
    app.router.add_post("/api/wan/import", wan_import)
    app.router.add_post("/api/wan", wan_save)
    app.router.add_put("/api/wan/{id}", wan_save)
    app.router.add_delete("/api/wan/{id}", wan_delete)
    app.router.add_post("/api/wan/{id}/switch", wan_switch)
    app.router.add_get("/api/iot", iot_get)
    app.router.add_put("/api/iot/device/{mac}", iot_device)
    app.router.add_post("/api/iot/groups", iot_group_save)
    app.router.add_put("/api/iot/groups/{id}", iot_group_save)
    app.router.add_delete("/api/iot/groups/{id}", iot_group_delete)
    app.router.add_get("/api/rules", rules_get)
    app.router.add_post("/api/groups", group_save)
    app.router.add_put("/api/groups/{id}", group_save)
    app.router.add_post("/api/groups/{id}/domains", group_add_domain)
    app.router.add_delete("/api/groups/{id}", group_delete)
    app.router.add_post("/api/rules", rule_save)
    app.router.add_put("/api/rules/{id}", rule_save)
    app.router.add_delete("/api/rules/{id}", rule_delete)
    app.router.add_get("/api/suggest-site", suggest_site)
    app.router.add_get("/api/logs/dns", logs_dns)
    app.router.add_get("/api/logs/events", logs_events)
    app.router.add_get("/api/usage", usage)
    app.router.add_get("/api/blocked-summary", blocked_summary)
    app.router.add_get("/api/storage", storage)
    app.router.add_get("/api/export/{kind:dns|traffic|events}.csv", export)
    app.router.add_post("/api/routers/{idx:\\d+}/reboot", reboot)
    app.router.add_get("/api/vpns", vpns)
    app.router.add_post("/api/vpns", vpn_save)
    app.router.add_patch("/api/vpns/{id}", vpn_save)
    app.router.add_delete("/api/vpns/{id}", vpn_delete)
    app.router.add_put("/api/vpns/{id}/devices", vpn_devices)
    app.router.add_get("/api/routers", routers_get)
    app.router.add_post("/api/routers/test", routers_test)
    app.router.add_post("/api/routers", routers_save)
    app.router.add_put("/api/routers/{idx:\\d+}", routers_save)
    app.router.add_delete("/api/routers/{idx:\\d+}", routers_delete)
    app.router.add_get("/api/alarm", alarm_get)
    app.router.add_put("/api/alarm/mode", alarm_mode)
    app.router.add_get("/api/alarm/ha", alarm_ha)
    app.router.add_post("/api/alarm/cameras", alarm_cam_save)
    app.router.add_post("/api/alarm/cameras/test", alarm_cam_test)
    app.router.add_put("/api/alarm/cameras/{id}", alarm_cam_save)
    app.router.add_delete("/api/alarm/cameras/{id}", alarm_cam_delete)
    app.router.add_post("/api/alarm/cameras/{id}/record", cam_record)
    app.router.add_post("/api/alarm/cameras/{id}/demo-unplug", alarm_demo_unplug)
    app.router.add_get("/api/cam/{id}/snapshot", cam_snapshot)
    app.router.add_get("/api/cam/{id}/live", cam_live)
    app.router.add_get("/api/alarm/events", alarm_events)
    app.router.add_post("/api/alarm/events/ack", alarm_ack)
    app.router.add_post("/api/alarm/events/{id}/ack", alarm_ack)
    app.router.add_delete("/api/alarm/events/{id}", alarm_event_delete)
    app.router.add_get("/api/alarm/media/{id}/{name}", alarm_media)
    app.router.add_post("/api/alarm/panels/{entity}/{action}", alarm_panel)
    app.router.add_put("/api/alarm/settings", alarm_settings)
    app.router.add_post("/api/alarm/test", alarm_test)
    app.router.add_get("/api/guest", guest_get)
    app.router.add_put("/api/guest", guest_put)
    app.router.add_get("/api/guest/wifi-qr.svg", guest_qr)
    app.router.add_post("/api/guest/{mac}/{action}", guest_action)
    app.router.add_get("/api/guest/port", guest_port_get)
    app.router.add_put("/api/guest/port", guest_port_put)
    app.router.add_get("/api/guest/portal-qr.svg", guest_portal_qr)
    app.router.add_get("/api/app-usage", usage_get)
    app.router.add_get("/api/app-usage/{app}", usage_app)
    app.router.add_get("/api/ports", ports_get)
    app.router.add_get("/api/devices/{mac}/connections", connections_get)
    app.router.add_get("/api/inspect/frames", inspect_frames)
    app.router.add_get("/api/inspect/frame/{id}", inspect_frame)
    app.router.add_get("/api/inspect/stats/{kind}", inspect_stats)
    app.router.add_get("/api/inspect/export.csv", inspect_export)
    app.router.add_get("/api/capture", capture_get)
    app.router.add_post("/api/capture", capture_start)
    app.router.add_post("/api/capture/{id}/stop", capture_stop)
    app.router.add_delete("/api/capture/{id}", capture_delete)
    app.router.add_get("/api/capture/{id}/file.pcap", capture_file)
    app.router.add_get("/api/leaks", leaks_scan)
    app.router.add_get("/api/leaks/{mac}", leaks_report)
    app.router.add_post("/api/leaks/{mac}/block", leaks_block)
    app.router.add_get("/api/homemap", map_get)
    app.router.add_put("/api/homemap", map_put)
    app.router.add_get("/api/homemap/template/{key}", map_template)
    app.router.add_post("/api/homemap/pin/{mac}", map_pin)
    app.router.add_get("/api/backup", backup_get)
    app.router.add_post("/api/restore", restore_post)
    app.router.add_get("/api/stream", stream)
    app.router.add_static("/", STATIC, show_index=False)
    return app


OFF_HTML = """<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Cudy Sentinel</title><style>body{margin:0;font:17px -apple-system,system-ui,sans-serif;background:#f2f2f7;display:grid;
place-items:center;min-height:100vh;text-align:center;padding:24px;box-sizing:border-box}@media(prefers-color-scheme:dark){body{background:#000;color:#fff}}
</style></head><body><div><div style="font-size:56px">🛡️</div><h2>Direct link is off</h2><p style="opacity:.6;max-width:340px">
Open Cudy Sentinel from the Home Assistant sidebar, go to Settings &rarr; Direct link &amp; Face ID and set a password.</p></div></body></html>"""
