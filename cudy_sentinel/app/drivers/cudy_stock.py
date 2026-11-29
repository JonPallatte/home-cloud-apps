"""Driver for Cudy routers running the stock (LuCI-based) firmware.

Uses the vendored, GPL-3.0 Cudy LuCI client from usersaynoso/ha-cudy-router,
which handles every Cudy login scheme (legacy, salt/token, nonce+RSA).
"""

from __future__ import annotations

import asyncio
import logging
import re
import time

import requests
from typing import Any

from classify import normalize_mac
from vendor.cudy_luci.parser import parse_devices
from vendor.cudy_luci.router import CudyRouter
from vendor.cudy_luci.router_data import collect_router_data

from .base import ClientSample, RouterDriver

_LOGGER = logging.getLogger(__name__)

DEVLIST = "admin/network/devices/devlist?detail=1"
INFO_REFRESH_S = 300


class _HassShim:
    """Just enough of HomeAssistant for collect_router_data()."""

    async def async_add_executor_job(self, func, *args):
        return await asyncio.get_running_loop().run_in_executor(None, func, *args)


def _flatten(module: Any) -> dict[str, Any]:
    out: dict[str, Any] = {}
    if isinstance(module, dict):
        for key, val in module.items():
            if isinstance(val, dict) and "value" in val and len(val) <= 3:
                out[key] = val["value"]
    return out


class CudyStockDriver(RouterDriver):
    kind = "cudy_stock"
    capabilities = {"block_internet", "reboot", "per_device_speed", "mesh", "vpn_builtin"}

    def __init__(self, cfg: dict[str, Any]) -> None:
        super().__init__(cfg)
        host = cfg.get("host", "192.168.10.1")
        if not host.startswith("http"):
            host = f"http://{host}"
        self.router = CudyRouter(_HassShim(), host, cfg.get("username") or "admin", cfg.get("password") or "")
        # Talk to the router directly, never through an HTTP proxy from the environment.
        self.router._get_session().trust_env = False
        self.model = "default"
        self._info_ts = 0.0
        self._ap_ts = 0.0
        self.ap_map: dict[str, str] = {}
        self.main_ap_name = self.name
        self._lock = asyncio.Lock()
        self._last_devices: list[dict[str, Any]] = []
        self._looks_cudy = True

    async def _run(self, func, *args):
        return await asyncio.get_running_loop().run_in_executor(None, func, *args)

    def _reachable(self) -> str | None:
        """Return None if the router answers, else a human explanation."""
        session = self.router._get_session()
        try:
            resp = session.get(f"{self.router.base_url}/cgi-bin/luci/", timeout=6, allow_redirects=True)
            page = (resp.text or "")[:20000].lower()
            self._looks_cudy = any(k in page for k in ("luci", "cudy", "sysauth", "luci_password"))
            return None
        except requests.exceptions.SSLError:
            return None  # answering, just a self-signed certificate
        except requests.exceptions.ConnectTimeout:
            return f"No answer from {self.router.base_url}. Is that your router's address?"
        except requests.exceptions.ConnectionError as err:
            if self.router.base_url.startswith("https://"):
                # Some Cudy firmware only serves plain http.
                self.router.base_url = "http://" + self.router.base_url[len("https://"):]
                return self._reachable()
            return f"Can't connect to {self.router.base_url} ({err.__class__.__name__}). Check the address."
        except requests.exceptions.RequestException as err:
            return f"Router didn't respond properly: {err}"

    async def connect(self) -> None:
        async with self._lock:
            problem = await self._run(self._reachable)
            if problem:
                self.online = False
                raise ConnectionError(problem)
            self.model = await self._run(self.router.get_model) or "default"
            ok = await self._run(self.router.authenticate)
            if not ok:
                self.online = False
                if not self._looks_cudy:
                    raise ConnectionError(f"Something answered at {self.router.base_url}, but it isn't a Cudy "
                                          "login page. Check the router's address.")
                raise PermissionError("The router rejected the login. Check the admin password "
                                      "(the one you use on the Cudy web page; username is usually admin).")
            self.online = True
            self.last_error = None
            self.info["model"] = self.model

    async def _get(self, path: str, silent: bool = False) -> str:
        html = await self._run(self.router.get, path, silent)
        if not html or self.router._looks_like_login_page(html):  # session expired
            await self._run(self.router.authenticate)
            html = await self._run(self.router.get, path, silent)
        return html or ""

    async def poll(self) -> list[ClientSample]:
        async with self._lock:
            html = await self._get(DEVLIST)
        if not html:
            self.online = False
            raise ConnectionError("Router did not return its device list")
        self.online = True
        parsed = parse_devices(html, None)
        devices = parsed.get("device_list") or []
        self._last_devices = devices
        if time.time() - self._info_ts > INFO_REFRESH_S:
            asyncio.create_task(self.refresh_info())
        elif self.info.get("mesh_nodes") and time.time() - getattr(self, "_ap_ts", 0) > 60:
            self._ap_ts = time.time()
            asyncio.create_task(self._refresh_ap_map())
        out = []
        for d in devices:
            mac = normalize_mac(d.get("mac"))
            if not mac:
                continue
            out.append(ClientSample(
                mac=mac,
                ip=d.get("ip"),
                hostname=d.get("hostname"),
                down_mbps=float(d.get("down_speed") or 0),
                up_mbps=float(d.get("up_speed") or 0),
                connection=d.get("connection_type"),
                signal=d.get("signal"),
                online_time=d.get("online_time"),
                internet_allowed=d.get("internet"),
                vpn_enabled=d.get("vpn"),
                node=self.name,
                ap=self.ap_map.get(mac) or self.main_ap_name,
            ))
        return out

    async def refresh_info(self) -> dict[str, Any]:
        self._info_ts = time.time()
        try:
            data = await collect_router_data(self.router, _HassShim(), {}, self.model)
        except Exception as err:  # noqa: BLE001 - scraping is best effort
            _LOGGER.debug("Info refresh failed: %s", err)
            return self.info
        info: dict[str, Any] = {"model": self.model}
        for module in ("system", "wan", "lan", "wifi_2g", "wifi_5g", "vpn", "vpn_settings"):
            flat = _flatten(data.get(module))
            if flat:
                info[module] = flat
        mesh = (data.get("mesh") or {}).get("mesh_devices") or {}
        info["mesh_nodes"] = [
            {"mac": mac, "name": n.get("name"), "model": n.get("model"),
             "status": n.get("status"), "ip": n.get("ip_address"), "firmware": n.get("firmware_version")}
            for mac, n in mesh.items() if isinstance(n, dict)
        ]
        self.info = info
        self.main_ap_name = (data.get("mesh") or {}).get("main_router_name") or self.name
        await self._refresh_ap_map()
        return info

    async def _refresh_ap_map(self) -> None:
        """Which mesh satellite each device is connected to (from each satellite's device list page)."""
        self._ap_ts = time.time()
        nodes = (self.info or {}).get("mesh_nodes") or []
        mapping: dict[str, str] = {}
        for n in nodes:
            raw = re.sub(r"[^0-9A-Fa-f]", "", n.get("mac") or "")
            if len(raw) != 12 or n.get("status") == "offline":
                continue
            try:
                html = await self._run_get(f"admin/network/mesh/client/devlist?embedded=&client={raw.upper()}")
            except Exception:  # noqa: BLE001
                continue
            own = normalize_mac(n.get("mac"))
            for m in re.findall(r"(?:[0-9A-Fa-f]{2}[:-]){5}[0-9A-Fa-f]{2}", html or ""):
                mac = normalize_mac(m)
                if mac and mac != own:
                    mapping[mac] = n.get("name") or own
        self.ap_map = mapping

    async def _run_get(self, url: str) -> str:
        loop = asyncio.get_running_loop()
        return await loop.run_in_executor(None, lambda: self.router.get(url, True))

    async def _toggle(self, mac: str, feature: str, enabled: bool) -> tuple[bool, str]:
        target = next((d for d in self._last_devices if normalize_mac(d.get("mac")) == mac), None)
        if target is None:
            return False, "Device is not currently connected to this router"
        async with self._lock:
            status, message = await self._run(self.router.set_device_access, target, feature, enabled)
        return bool(status), message

    async def set_internet(self, mac: str, ip: str | None, allowed: bool) -> tuple[bool, str]:
        return await self._toggle(mac, "internet", allowed)

    async def set_builtin_vpn(self, mac: str, enabled: bool) -> tuple[bool, str]:
        return await self._toggle(mac, "vpn", enabled)

    # -- internet connection (WAN) ---------------------------------------------
    WAN_PAGES = ("admin/network/wan/config/nomodal?iface=wan", "admin/network/wan/config?iface=wan",
                 "admin/network/wan/config/nomodal", "admin/network/wan/config", "admin/network/wan/iface/wan",
                 "admin/network/wan")

    def _wan_form(self) -> tuple[str, str, str]:
        """(page, html, field prefix) of the Cudy WAN settings form, e.g. prefix 'cbid.network.wan.'."""
        from bs4 import BeautifulSoup
        for page in self.WAN_PAGES:
            html = self.router.get(page, True)
            if not html or self.router._looks_like_login_page(html):
                continue
            soup = BeautifulSoup(html, "html.parser")
            for el in soup.find_all(["select", "input"]):
                name = (el.get("name") or "").strip()
                if name.startswith("cbid.") and re.search(r"\.(_?proto)$", name):
                    return page, html, name[: name.rfind(".") + 1]
        raise RuntimeError("Couldn't find the internet (WAN) settings page on this Cudy firmware")

    def _read_wan_sync(self) -> dict[str, Any]:
        page, html, prefix = self._wan_form()
        _action, payload = self.router._extract_form_payload(html, page, submit_hint="save")
        get = lambda *names: next((str(payload[prefix + n]) for n in names if prefix + n in payload), "")  # noqa: E731
        proto = get("proto", "_proto")
        return {"type": proto or "dhcp", "username": get("username", "_username"), "password": get("password", "_password"),
                "ipaddr": get("ipaddr"), "netmask": get("netmask"), "gateway": get("gateway"),
                "dns": get("dns", "_dns"), "service": get("service"), "vlan": get("vid", "vlan", "_vid"),
                "page": page, "fields": sorted(k for k in payload if k.startswith(prefix))}

    def _set_wan_sync(self, profile: dict[str, Any]) -> tuple[bool, str]:
        page, html, prefix = self._wan_form()
        _action, payload = self.router._extract_form_payload(html, page, submit_hint="save")
        name = lambda *opts: next((prefix + o for o in opts if prefix + o in payload), prefix + opts[0])  # noqa: E731
        overrides: dict[str, str] = {name("proto", "_proto"): profile["type"]}
        if profile["type"] == "pppoe":
            overrides[name("username", "_username")] = profile.get("username", "")
            overrides[name("password", "_password")] = profile.get("password", "")
            if profile.get("service"):
                overrides[name("service")] = profile["service"]
        elif profile["type"] == "static":
            for key in ("ipaddr", "netmask", "gateway"):
                overrides[name(key)] = profile.get(key, "")
            if profile.get("dns"):
                overrides[name("dns", "_dns")] = profile["dns"]
        if profile.get("vlan"):
            overrides[name("vid", "vlan", "_vid")] = str(profile["vlan"])
        code, msg = self.router._submit_form(page, overrides, referer=f"{self.router.base_url}/cgi-bin/luci/{page}")
        return bool(code) and code < 400, msg

    async def read_wan(self) -> dict[str, Any]:
        async with self._lock:
            return await self._run(self._read_wan_sync)

    async def set_wan(self, profile: dict[str, Any]) -> tuple[bool, str]:
        async with self._lock:
            return await self._run(self._set_wan_sync, profile)

    async def reboot(self) -> tuple[bool, str]:
        async with self._lock:
            status, message = await self._run(self.router.reboot_router)
        return bool(status), message
