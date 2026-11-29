"""Guest mode: new devices get a short trial, see a sign-in sheet, and need a code from the owner.

How it reaches the guest's phone: Sentinel is the network's DNS, so for a guest on trial
the phone's captive-portal check (captive.apple.com, connectivitycheck.gstatic.com, ...)
resolves to Home Assistant, where a small web server on port 80 answers with the guest page.
iPhones and Android phones show that page in a sheet as soon as they join the Wi-Fi.
After the trial runs out the device is blocked at the router and every web lookup leads to
the "access ended" page.
"""

from __future__ import annotations

import asyncio
import html
import io
import logging
import os
import random
import secrets
import time
from typing import Any

import aiohttp
from aiohttp import web

_LOGGER = logging.getLogger(__name__)

CAPTIVE_DOMAINS = {
    "captive.apple.com", "www.appleiphonecell.com", "www.itools.info", "www.ibook.info",
    "www.airport.us", "www.thinkdifferent.us",
    "connectivitycheck.gstatic.com", "connectivitycheck.android.com", "clients3.google.com", "clients1.google.com",
    "www.msftconnecttest.com", "www.msftncsi.com", "ipv6.msftconnecttest.com",
    "detectportal.firefox.com", "nmcheck.gnome.org", "network-test.debian.org",
    "connectivity-check.ubuntu.com", "captive.g.aaplimg.com", "neverssl.com",
}
PORTAL_HOST = "guest.home.arpa"
GRANTS = {"permanent": None, "1d": 86400, "7d": 7 * 86400, "30d": 30 * 86400}


def _now() -> float:
    return time.time()


class GuestManager:
    def __init__(self, store, monitor) -> None:
        self.store = store
        self.monitor = monitor
        g = store.state.setdefault("guest", {})
        g.setdefault("enabled", False)
        g.setdefault("enabled_since", None)
        g.setdefault("minutes", 30)
        g.setdefault("grant", "permanent")
        g.setdefault("owner", "the owner")
        g.setdefault("wifi_ssid", "")
        g.setdefault("wifi_password", "")
        g.setdefault("guests", {})
        self.portal_ok = False
        if g["enabled"] and monitor.options.get("demo_mode"):
            import drivers.demo as demo
            demo.GUEST_SINCE = _now()
        self.portal_error: str | None = None
        self.port = 80
        self._runner: web.AppRunner | None = None
        self._addons: list[dict[str, Any]] = []
        self._addons_ts = 0.0
        self._tries: dict[str, list[float]] = {}

    @property
    def g(self) -> dict[str, Any]:
        return self.store.state["guest"]

    # -- state ------------------------------------------------------------------------
    def set_enabled(self, on: bool) -> None:
        if on == self.g["enabled"]:
            return
        self.g["enabled"] = on
        self.g["enabled_since"] = _now() if on else None
        self.store.save()
        if self.monitor.options.get("demo_mode"):
            import drivers.demo as demo
            demo.GUEST_SINCE = _now() if on else None
        self.store.add_event("info", "guest_mode", f"Guest mode {'on' if on else 'off'}",
                             f"New devices get {self.g['minutes']} min and must ask {self.g['owner']} for a code."
                             if on else "New devices are treated normally again. Existing guests keep their status.")
        self.monitor.broadcast({"type": "guest"})

    def consider(self, mac: str, dev: dict[str, Any]) -> None:
        """Called for every device the router reports. Registers brand-new devices as guests."""
        g = self.g
        if not g["enabled"] or mac in g["guests"] or dev.get("approved"):
            return
        if (dev.get("first_seen") or 0) < (g.get("enabled_since") or _now()) - 5:
            return  # a device we already knew before guest mode was turned on
        code = f"{secrets.randbelow(10 ** 6):06d}"
        now = _now()
        g["guests"][mac] = {"status": "trial", "start": now, "expires": now + float(g["minutes"]) * 60,
                            "code": code, "name": None, "requested": False, "warned": False, "until": None}
        dev["guest"] = True
        self.store.save()
        who = self.monitor.display_name(mac)
        self._alert("warning", "guest_join", f"Guest joined: {who}",
                    f"Code to keep them online: {code}. Internet stops at {time.strftime('%H:%M', time.localtime(now + g['minutes'] * 60))} "
                    f"unless they enter it - or approve them in Cudy Sentinel."
                    + ("" if self.port == 80 else f" Their sign-in page: {self.portal_url()}"), mac)

    def _alert(self, level, kind, title, message, mac=None, critical=False):
        self.monitor.alert(level, kind, title, message, mac, critical=critical)
        self.monitor.broadcast({"type": "guest"})

    def status(self, mac: str | None) -> dict[str, Any] | None:
        return self.g["guests"].get(mac) if mac else None

    def blocked(self, mac: str) -> bool:
        st = self.status(mac)
        return bool(st and st["status"] in ("expired", "blocked"))

    def approve(self, mac: str, grant: str | None = None, by: str = "app") -> bool:
        st = self.status(mac)
        if not st:
            return False
        grant = grant if grant in GRANTS else self.g["grant"]
        secs = GRANTS[grant]
        st.update(status="approved", until=_now() + secs if secs else None, approved_at=_now(), approved_by=by)
        dev = self.store.device(mac)
        if dev is not None and secs is None:
            dev["approved"] = True
        self.store.save()
        self.monitor.broadcast({"type": "guest"})
        asyncio.ensure_future(self.monitor.enforce())
        return True

    def extend(self, mac: str, minutes: float = 30) -> bool:
        st = self.status(mac)
        if not st:
            return False
        st["status"] = "trial"
        st["expires"] = max(_now(), st.get("expires") or 0) + minutes * 60
        st["warned"] = False
        self.store.save()
        self.monitor.broadcast({"type": "guest"})
        asyncio.ensure_future(self.monitor.enforce())
        return True

    def block(self, mac: str) -> bool:
        st = self.status(mac)
        if not st:
            return False
        st["status"] = "blocked"
        dev = self.store.device(mac)
        if dev is not None:
            dev["approved"] = False
        self.store.save()
        self.monitor.broadcast({"type": "guest"})
        asyncio.ensure_future(self.monitor.enforce())
        return True

    def forget(self, mac: str) -> None:
        self.g["guests"].pop(mac, None)
        dev = self.store.device(mac)
        if dev is not None:
            dev.pop("guest", None)
        self.store.save()
        self.monitor.broadcast({"type": "guest"})
        asyncio.ensure_future(self.monitor.enforce())

    def new_code(self, mac: str) -> str | None:
        st = self.status(mac)
        if not st:
            return None
        st["code"] = f"{secrets.randbelow(10 ** 6):06d}"
        self._tries.pop(mac, None)
        self.store.save()
        return st["code"]

    def save_settings(self, data: dict[str, Any]) -> None:
        g = self.g
        if "minutes" in data:
            g["minutes"] = max(5, min(240, int(data["minutes"])))
        if data.get("grant") in GRANTS:
            g["grant"] = data["grant"]
        for k, n in (("owner", 30), ("wifi_ssid", 32), ("wifi_password", 63)):
            if k in data:
                g[k] = str(data[k] or "").strip()[:n]
        self.store.save()
        if "enabled" in data:
            self.set_enabled(bool(data["enabled"]))

    # -- DNS hook ---------------------------------------------------------------------
    def dns_answer(self, mac: str | None, domain: str) -> str | None:
        """IP to answer with instead of the real one, or None."""
        st = self.status(mac)
        if not st or st["status"] == "approved":
            return None
        d = domain.lower()
        if d == PORTAL_HOST:
            return self.monitor.local_ip
        if st["status"] in ("expired", "blocked") and self.port == 80:
            return self.monitor.local_ip  # every lookup leads to the "ask for access" page
        if self.port != 80:
            return None  # phones only look on port 80; with another port the guest opens the link / QR instead
        if d in CAPTIVE_DOMAINS and self.portal_ok:
            return self.monitor.local_ip
        return None

    # -- loop ----------------------------------------------------------------------------
    async def run(self) -> None:
        while True:
            try:
                self.tick()
            except Exception:  # noqa: BLE001
                _LOGGER.exception("guest tick failed")
            await asyncio.sleep(5)

    def tick(self) -> None:
        now = _now()
        changed = False
        for mac, st in self.g["guests"].items():
            who = st.get("name") or self.monitor.display_name(mac)
            if st["status"] == "trial":
                left = st["expires"] - now
                if left <= 0:
                    st["status"] = "expired"
                    changed = True
                    self._alert("warning", "guest_expired", f"Guest blocked: {who}",
                                "Their free time ran out without a code. Approve them in Cudy Sentinel to let them back on.", mac)
                elif left <= 300 and not st.get("warned"):
                    st["warned"] = True
                    changed = True
                    self._alert("info", "guest_ending", f"{who}: 5 min of guest time left",
                                f"Their code is {st['code']} if you want them to stay online.", mac)
            elif st["status"] == "approved" and st.get("until") and st["until"] <= now:
                st["status"] = "expired"
                changed = True
                self._alert("info", "guest_expired", f"Guest pass ended: {who}", "Their pass has run out.", mac)
        if changed:
            self.store.save()
            asyncio.ensure_future(self.monitor.enforce())

    def summary(self) -> dict[str, Any]:
        gs = self.g["guests"].values()
        return {"enabled": self.g["enabled"], "trial": sum(1 for x in gs if x["status"] == "trial"),
                "approved": sum(1 for x in gs if x["status"] == "approved"),
                "blocked": sum(1 for x in gs if x["status"] in ("expired", "blocked")), "minutes": self.g["minutes"]}

    def public(self) -> dict[str, Any]:
        now = _now()
        out = []
        for mac, st in sorted(self.g["guests"].items(), key=lambda kv: -kv[1]["start"]):
            live = self.monitor.live.get(mac, {})
            out.append({"mac": mac, "name": st.get("name"), "device": self.monitor.display_name(mac),
                        "status": st["status"], "start": st["start"], "expires": st.get("expires"),
                        "left": max(0, int(st["expires"] - now)) if st["status"] == "trial" else None,
                        "until": st.get("until"), "code": st["code"], "requested": st.get("requested"),
                        "online": bool(live.get("online")), "ip": live.get("ip")})
        g = self.g
        return {"enabled": g["enabled"], "minutes": g["minutes"], "grant": g["grant"], "owner": g["owner"],
                "wifi_ssid": g["wifi_ssid"], "wifi_password": g["wifi_password"], "guests": out,
                "portal_ok": self.portal_ok, "portal_error": self.portal_error, "portal_port": self.port,
                "portal_url": self.portal_url(), "popup": self.port == 80,
                "dns": bool(self.monitor.dns), "grants": list(GRANTS)}

    def wifi_qr_svg(self, kind: str = "wifi") -> str | None:
        ssid, pw = self.g.get("wifi_ssid"), self.g.get("wifi_password")
        if kind == "wifi" and not ssid:
            return None
        try:
            import qrcode
            import qrcode.image.svg
        except ImportError:
            return None
        esc = lambda v: "".join("\\" + c if c in '\\;,:"' else c for c in v)  # noqa: E731
        data = (self.portal_url() if kind == "portal" else
                f"WIFI:T:{'WPA' if pw else 'nopass'};S:{esc(ssid)};{'P:' + esc(pw) + ';' if pw else ''};")
        img = qrcode.make(data, image_factory=qrcode.image.svg.SvgPathImage, box_size=10, border=2)
        buf = io.BytesIO()
        img.save(buf)
        return buf.getvalue().decode()

    # -- the guest's page (port 80) ---------------------------------------------------------
    def _client(self, request: web.Request) -> tuple[str | None, dict | None]:
        ip = request.headers.get("X-Real-IP") if request.remote in ("127.0.0.1", "::1") else None
        mac, _dev = self.monitor.client_for_ip(ip or request.remote or "")
        return mac, self.status(mac)

    def portal_app(self) -> web.Application:
        app = web.Application()

        async def probe_or_page(request: web.Request):
            mac, st = self._client(request)
            path = request.path.lower()
            probe = (path.startswith("/hotspot-detect") or path.startswith("/generate_204") or path == "/gen_204"
                     or path.startswith("/connecttest") or path.startswith("/ncsi") or path.startswith("/success.txt")
                     or path.startswith("/library/test/success") or path.startswith("/canonical.html"))
            if probe and st and st.get("seen") and st["status"] in ("trial", "approved"):
                # Guest has seen the page: tell the phone the internet works so the sheet can close.
                if "generate_204" in path or path == "/gen_204":
                    return web.Response(status=204)
                if path.startswith("/connecttest"):
                    return web.Response(text="Microsoft Connect Test")
                if path.startswith("/ncsi"):
                    return web.Response(text="Microsoft NCSI")
                if path.startswith("/success.txt"):
                    return web.Response(text="success\n")
                return web.Response(text="<HTML><HEAD><TITLE>Success</TITLE></HEAD><BODY>Success</BODY></HTML>",
                                    content_type="text/html")
            return web.Response(text=self.page(mac, st), content_type="text/html",
                                headers={"Cache-Control": "no-store"})

        async def submit(request: web.Request):
            mac, st = self._client(request)
            form = await request.post()
            action = form.get("action")
            msg = None
            if not st:
                return web.Response(text=self.page(mac, st), content_type="text/html")
            name = str(form.get("name") or "").strip()[:30]
            if name and name != st.get("name"):
                st["name"] = name
            if action == "continue":
                st["seen"] = True
            elif action == "ask":
                st["seen"] = True
                if not st.get("requested"):
                    st["requested"] = True
                    self._alert("warning", "guest_request", f"{name or 'A guest'} asks for internet access",
                                f"Device: {self.monitor.display_name(mac)}. Their code is {st['code']} - "
                                f"tell them, or approve them in Cudy Sentinel.", mac, critical=False)
                msg = f"Sent. Ask {self.g['owner']} for your code."
            elif action == "code":
                tries = [t for t in self._tries.get(mac, []) if t > _now() - 900]
                if st["status"] not in ("trial",) and st["status"] != "approved":
                    msg = "Your free time has ended. Only the owner can let this device back on now."
                elif len(tries) >= 5:
                    msg = "Too many wrong codes. Try again in 15 minutes."
                elif secrets.compare_digest(str(form.get("code") or "").strip(), st["code"]):
                    st["seen"] = True
                    self.approve(mac, by="code")
                    who = name or self.monitor.display_name(mac)
                    self._alert("info", "guest_approved", f"Guest code used: {who}", "They're now allowed on your Wi-Fi.", mac)
                else:
                    tries.append(_now())
                    self._tries[mac] = tries
                    msg = f"That code isn't right ({5 - len(tries)} tries left)."
            self.store.save()
            self.monitor.broadcast({"type": "guest"})
            return web.Response(text=self.page(mac, self.status(mac), msg), content_type="text/html",
                                headers={"Cache-Control": "no-store"})

        async def left(request: web.Request):
            _mac, st = self._client(request)
            if not st:
                return web.json_response({})
            return web.json_response({"status": st["status"], "left": max(0, int(st["expires"] - _now()))})

        app.router.add_post("/guest", submit)
        app.router.add_get("/guest/status", left)
        app.router.add_route("*", "/{tail:.*}", probe_or_page)
        return app

    async def start_portal(self, port: int) -> bool:
        """(Re)start the guest page on a port. Returns True when it's listening."""
        if self._runner is not None:
            await self._runner.cleanup()
            self._runner = None
        self.portal_ok = False
        self.portal_error = None
        self.port = port
        runner = web.AppRunner(self.portal_app(), access_log=None)
        await runner.setup()
        try:
            await web.TCPSite(runner, "0.0.0.0", port).start()
        except OSError as err:
            await runner.cleanup()
            self.portal_error = f"Port {port} is already in use{(' by ' + self.port_owner(port)) if self.port_owner(port) else ''}"
            _LOGGER.error("Guest page could not start: %s (%s)", self.portal_error, err.strerror)
            return False
        self._runner = runner
        self.portal_ok = True
        _LOGGER.info("Guest sign-in page on port %d", port)
        return True

    async def set_port(self, port: int) -> dict[str, Any]:
        if not 1 <= port <= 65535:
            raise ValueError("Pick a port between 1 and 65535")
        if port in self.reserved_ports():
            raise ValueError(f"Port {port} is used by Cudy Sentinel itself")
        if port != self.port and port in {p["port"] for p in self.listening() if p["proto"] == "tcp"}:
            raise ValueError(f"Port {port} is already in use{(' by ' + self.port_owner(port)) if self.port_owner(port) else ''}")
        old = self.port
        ok = await self.start_portal(port)
        if not ok and old and old != port:
            await self.start_portal(old)
            raise ValueError(self.portal_error or "Couldn't use that port")
        self.g["portal_port"] = port
        self.store.save()
        self.monitor.broadcast({"type": "guest"})
        return self.port_info()

    # -- which ports are in use on the Home Assistant machine --------------------------------
    def reserved_ports(self) -> set[int]:
        o = self.monitor.options
        return {8099, int(o.get("direct_port") or 8443), int(o.get("dns_port") or 53)}

    @staticmethod
    def listening() -> list[dict[str, Any]]:
        seen = {}
        for path, proto in (("/proc/net/tcp", "tcp"), ("/proc/net/tcp6", "tcp"), ("/proc/net/udp", "udp"), ("/proc/net/udp6", "udp")):
            try:
                with open(path) as fh:
                    next(fh)
                    for line in fh:
                        parts = line.split()
                        if len(parts) < 4:
                            continue
                        state = parts[3]
                        if proto == "tcp" and state != "0A":      # LISTEN
                            continue
                        if proto == "udp" and state != "07":
                            continue
                        addr, port_hex = parts[1].rsplit(":", 1)
                        local_only = addr in ("0100007F", "00000000000000000000000001000000")
                        port = int(port_hex, 16)
                        if port and (proto, port) not in seen:
                            seen[(proto, port)] = {"proto": proto, "port": port, "local_only": local_only}
            except OSError:
                continue
        return sorted(seen.values(), key=lambda x: (x["port"], x["proto"]))

    KNOWN = {22: "SSH add-on", 53: "DNS", 80: "a web add-on (NGINX / AdGuard / Proxy Manager)", 81: "Nginx Proxy Manager admin",
             111: "System (rpcbind)", 139: "Samba share", 443: "a web add-on (HTTPS)", 445: "Samba share", 1400: "Sonos",
             1883: "MQTT broker", 3000: "AdGuard Home / Grafana", 4357: "Home Assistant observer", 5353: "Device discovery (mDNS)",
             5355: "Name lookup (LLMNR)", 5580: "Matter server", 6052: "ESPHome", 8080: "a web add-on", 8086: "InfluxDB",
             8123: "Home Assistant", 8099: "Cudy Sentinel app", 8443: "Cudy Sentinel direct link", 8883: "MQTT (TLS)",
             9001: "MQTT websockets", 21063: "HomeKit bridge", 21064: "HomeKit bridge", 51827: "HomeKit bridge"}

    def port_owner(self, port: int) -> str | None:
        if port == self.port and self.portal_ok:
            return "Guest sign-in page"
        for a in self._addons:
            if port in a["ports"]:
                return a["name"]
        if port in self.reserved_ports():
            return "Cudy Sentinel"
        return self.KNOWN.get(port)

    async def refresh_addons(self) -> None:
        """Ask the Supervisor which add-ons publish which ports (best effort)."""
        if time.time() - self._addons_ts < 300:
            return
        self._addons_ts = time.time()
        ha = self.monitor.ha
        tok = os.environ.get("SUPERVISOR_TOKEN")
        if not tok:
            return
        out = []
        try:
            sess = ha.session()
            hdr = {"Authorization": f"Bearer {tok}"}
            async with sess.get("http://supervisor/addons", headers=hdr, timeout=aiohttp.ClientTimeout(total=8)) as r:
                addons = (await r.json()).get("data", {}).get("addons", [])
            for a in addons:
                if a.get("state") != "started":
                    continue
                async with sess.get(f"http://supervisor/addons/{a['slug']}/info", headers=hdr,
                                    timeout=aiohttp.ClientTimeout(total=8)) as r:
                    info = (await r.json()).get("data", {})
                ports = {int(v) for v in (info.get("network") or {}).values() if v}
                if info.get("ingress_port") and info.get("host_network"):
                    ports.add(int(info["ingress_port"]))
                out.append({"name": a.get("name") or a["slug"], "ports": ports})
        except Exception as err:  # noqa: BLE001
            _LOGGER.debug("add-on port lookup failed: %s", err)
        self._addons = out

    def suggest_port(self) -> int:
        used = {p["port"] for p in self.listening()} | self.reserved_ports()
        if 80 not in used:
            return 80
        for _ in range(200):
            port = random.randint(8100, 8999)
            if port not in used:
                return port
        return 8181

    def port_info(self) -> dict[str, Any]:
        lst = []
        for p in self.listening():
            if p["local_only"]:
                continue
            lst.append({**p, "name": self.port_owner(p["port"]) if p["proto"] == "tcp" or p["port"] in (53, 5353, 1900) else
                        self.KNOWN.get(p["port"])})
        return {"port": self.port, "ok": self.portal_ok, "error": self.portal_error, "popup": self.port == 80,
                "url": self.portal_url(), "listening": lst, "suggested": self.suggest_port(),
                "port80": self.port_owner(80) if any(x["port"] == 80 and x["proto"] == "tcp" for x in lst) else None}

    def portal_url(self) -> str:
        host = PORTAL_HOST if self.monitor.dns else (self.monitor.local_ip or "homeassistant.local")
        return f"http://{host}/" if self.port == 80 else f"http://{host}:{self.port}/"

    def page(self, mac: str | None, st: dict | None, msg: str | None = None) -> str:
        owner = html.escape(self.g["owner"] or "the owner")
        e = html.escape
        if not st:
            body = "<div class=big>👋</div><h1>Welcome</h1><p>This device isn't a guest on this network.</p>"
        elif st["status"] == "approved":
            until = (f" until {time.strftime('%d %b %H:%M', time.localtime(st['until']))}" if st.get("until") else "")
            body = (f"<div class=big>✅</div><h1>You're connected</h1><p>{owner} has let this device on{until}. "
                    "Enjoy the Wi-Fi!</p><a class=btn href='http://neverssl.com/'>Done</a>")
        elif st["status"] in ("expired", "blocked"):
            body = (f"<div class=big>⛔️</div><h1>Internet access ended</h1><p>This device's guest time is over. "
                    f"Only {owner} can let it back on from Cudy Sentinel.</p>")
            if msg:
                body += f"<p class=msg>{e(msg)}</p>"
        else:
            left = max(0, int(st["expires"] - _now()))
            name = e(st.get("name") or "")
            body = f"""<div class=big>📶</div><h1>Guest Wi-Fi</h1>
<p>You're online for <b id=t data-left="{left}">{left // 60}:{left % 60:02d}</b>.
To stay connected after that, ask <b>{owner}</b> for your access code.</p>
{f'<p class=msg>{e(msg)}</p>' if msg else ''}
<form method=post action=/guest>
<input name=name placeholder="Your name" value="{name}" autocomplete=name maxlength=30>
<input name=code inputmode=numeric pattern="[0-9]*" maxlength=6 placeholder="6-digit code" autocomplete=one-time-code>
<button name=action value=code class=btn>Unlock</button>
<button name=action value=ask class="btn sec">{'Asked ✓ - ask again' if st.get('requested') else f'Ask {owner} for access'}</button>
<button name=action value=continue class="btn link">Continue for now</button>
</form>
<script>let el=document.getElementById('t'),s=+el.dataset.left;setInterval(()=>{{s=Math.max(0,s-1);
el.textContent=Math.floor(s/60)+':'+String(s%60).padStart(2,'0');if(!s)location.reload()}},1000)</script>"""
        return f"""<!doctype html><html><head><meta charset=utf-8>
<meta name=viewport content="width=device-width,initial-scale=1,viewport-fit=cover"><title>Guest Wi-Fi</title>
<style>:root{{color-scheme:light dark}}body{{margin:0;font:17px -apple-system,system-ui,sans-serif;background:#f2f2f7;color:#000;
min-height:100vh;display:grid;place-items:center;padding:24px;box-sizing:border-box;text-align:center}}
.card{{background:#fff;border-radius:22px;padding:28px 22px;max-width:380px;width:100%;box-shadow:0 8px 30px #0001}}
.big{{font-size:54px}}h1{{font-size:26px;margin:8px 0}}p{{color:#3c3c4399;line-height:1.4}}
input{{display:block;width:100%;box-sizing:border-box;font:inherit;padding:14px;margin:10px 0;border-radius:12px;
border:0;background:#7676801f;text-align:center}}input[name=code]:not(:placeholder-shown){{font-size:24px;letter-spacing:6px}}
.btn{{display:block;width:100%;font:600 17px inherit;font-family:inherit;padding:15px;border-radius:14px;border:0;margin-top:10px;
background:#0a84ff;color:#fff;text-decoration:none;box-sizing:border-box}}.sec{{background:#7676801f;color:#0a84ff}}
.link{{background:none;color:#0a84ff;font-weight:400}}.msg{{color:#ff9f0a;font-weight:600}}
@media(prefers-color-scheme:dark){{body{{background:#000;color:#fff}}.card{{background:#1c1c1e}}p{{color:#ebebf599}}}}
</style></head><body><div class=card>{body}<p style="font-size:12px;margin-top:22px">Protected by Cudy Sentinel</p></div></body></html>"""
