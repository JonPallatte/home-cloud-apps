"""Saved internet connections (PPPoE accounts, DHCP, static IP) and one-tap switching.

Switching is protected: if the internet isn't back within the check window,
Sentinel puts the previous connection back by itself.
"""

from __future__ import annotations

import asyncio
import logging
import secrets
import time
from typing import Any

_LOGGER = logging.getLogger(__name__)

TYPES = {"pppoe": "PPPoE", "dhcp": "Automatic (DHCP)", "static": "Static IP"}
FIELDS = ("type", "username", "password", "ipaddr", "netmask", "gateway", "dns", "service", "vlan")


class WanManager:
    def __init__(self, store, monitor) -> None:
        self.store = store
        self.monitor = monitor
        store.state.setdefault("wan_profiles", {})
        self.busy = False
        self.progress: dict[str, Any] = {}

    @property
    def profiles(self) -> dict[str, dict[str, Any]]:
        return self.store.state["wan_profiles"]

    def driver(self):
        for d in self.monitor.drivers:  # the main router owns the internet connection
            if d.kind in ("cudy_stock", "openwrt_ssh", "demo"):
                return d
        return None

    def public(self, pid: str) -> dict[str, Any]:
        p = self.profiles[pid]
        return {"id": pid, "name": p["name"], "type": p["type"], "type_label": TYPES.get(p["type"], p["type"]),
                "username": p.get("username", ""), "has_password": bool(p.get("password")),
                "ipaddr": p.get("ipaddr", ""), "netmask": p.get("netmask", ""), "gateway": p.get("gateway", ""),
                "dns": p.get("dns", ""), "service": p.get("service", ""), "vlan": p.get("vlan", ""),
                "isp": p.get("isp", ""), "active": self.store.state.get("wan_active") == pid,
                "last_used": p.get("last_used"), "last_result": p.get("last_result")}

    def list(self) -> list[dict[str, Any]]:
        order = sorted(self.profiles, key=lambda k: (self.store.state.get("wan_active") != k, self.profiles[k].get("created", 0)))
        return [self.public(pid) for pid in order]

    def save(self, data: dict[str, Any], pid: str | None = None) -> dict[str, Any]:
        p = dict(self.profiles.get(pid, {})) if pid else {}
        if pid and not p:
            raise ValueError("Unknown connection")
        kind = data.get("type", p.get("type", "pppoe"))
        if kind not in TYPES:
            raise ValueError("Choose PPPoE, DHCP or static")
        name = str(data.get("name", p.get("name", ""))).strip()[:40]
        if not name:
            raise ValueError("Give the connection a name, e.g. the ISP")
        p.update({"name": name, "type": kind, "isp": str(data.get("isp", p.get("isp", "")))[:40]})
        for k in ("username", "ipaddr", "netmask", "gateway", "dns", "service", "vlan"):
            if k in data:
                p[k] = str(data[k]).strip()[:120]
        if data.get("password"):
            p["password"] = str(data["password"])[:120]
        if kind == "pppoe" and (not p.get("username") or not p.get("password")):
            raise ValueError("PPPoE needs the username and password from your ISP")
        if kind == "static" and not (p.get("ipaddr") and p.get("netmask") and p.get("gateway")):
            raise ValueError("Static needs IP address, subnet mask and gateway")
        pid = pid or secrets.token_hex(4)
        p.setdefault("created", time.time())
        self.profiles[pid] = p
        self.store.save()
        return self.public(pid)

    def delete(self, pid: str) -> None:
        self.profiles.pop(pid, None)
        if self.store.state.get("wan_active") == pid:
            self.store.state["wan_active"] = None
        self.store.save()

    async def current(self) -> dict[str, Any]:
        drv = self.driver()
        if not drv:
            raise RuntimeError("Sign in to your router first")
        return await drv.read_wan()

    async def import_current(self, name: str) -> dict[str, Any]:
        cur = await self.current()
        if cur.get("type") == "pppoe" and not cur.get("username"):
            raise RuntimeError("The router didn't reveal its PPPoE login - add it by hand")
        data = {k: cur.get(k, "") for k in FIELDS}
        data["name"] = name or ("Current connection" if cur.get("type") != "pppoe" else cur.get("username", "PPPoE"))
        prof = self.save(data)
        # If nothing is marked active yet, this is what the router is using now.
        if not self.store.state.get("wan_active"):
            self.store.state["wan_active"] = prof["id"]
            self.store.save()
        return self.public(prof["id"])

    def _step(self, phase: str, msg: str, **kw) -> None:
        self.progress = {"phase": phase, "msg": msg, "ts": time.time(), **kw}
        self.monitor.broadcast({"type": "wan", **self.progress})
        _LOGGER.info("WAN switch: %s - %s", phase, msg)

    async def _internet_ok(self, wait: float) -> bool:
        netdiag = self.monitor.netdiag
        deadline = time.time() + wait
        await asyncio.sleep(8)  # let PPPoE / DHCP negotiate
        while time.time() < deadline:
            for target in netdiag.targets():
                r = await netdiag.ping(target, count=2, interval=0.3)
                if r["received"]:
                    return True
            await asyncio.sleep(4)
        return False

    async def switch(self, pid: str, wait: float = 90) -> dict[str, Any]:
        if self.busy:
            return {"ok": False, "error": "Already switching"}
        prof = self.profiles.get(pid)
        drv = self.driver()
        if not prof or not drv:
            return {"ok": False, "error": "Unknown connection or no router"}
        self.busy = True
        try:
            self._step("saving", "Remembering the current connection so it can be put back")
            try:
                previous = await drv.read_wan()
            except Exception as err:  # noqa: BLE001
                return {"ok": False, "error": f"Couldn't read the current connection, nothing changed: {err}"}
            prev_id = self.store.state.get("wan_active")
            self._step("applying", f"Switching to {prof['name']} - the internet drops for about 30 seconds")
            ok, msg = await drv.set_wan(prof)
            if not ok:
                self._step("failed", f"The router refused the change: {msg}")
                return {"ok": False, "error": msg}
            self._step("checking", "Waiting for the internet to come back")
            if await self._internet_ok(wait):
                self.store.state["wan_active"] = pid
                prof["last_used"] = time.time()
                prof["last_result"] = "ok"
                self.store.save()
                self.monitor.alert("info", "wan", f"Switched internet to {prof['name']}", "Connected and working.")
                self._step("done", f"Online through {prof['name']}", ok=True)
                asyncio.create_task(self.monitor.netdiag.speedtest("after-switch"))
                return {"ok": True}
            prof["last_result"] = "failed"
            self.store.save()
            self._step("rollback", "No internet - putting the previous connection back")
            ok2, msg2 = await drv.set_wan(previous)
            back = ok2 and await self._internet_ok(wait)
            self.store.state["wan_active"] = prev_id
            self.store.save()
            self.monitor.alert("critical" if not back else "warning", "wan",
                               f"{prof['name']} didn't connect",
                               "Rolled back to the previous connection" + (" and the internet is working again." if back else
                               f", but the internet is still down ({msg2}). Check the router."))
            self._step("done", "Rolled back" if back else "Rolled back, still offline", ok=False, rolled_back=True)
            return {"ok": False, "rolled_back": True, "back_online": back}
        finally:
            self.busy = False
