"""IoT watch: keep an eye on smart devices and alert when they go offline.

A device counts as offline only when the router no longer lists it AND it
stops answering pings for the grace period, so brief Wi-Fi power-saving naps
don't cause false alarms. Groups (e.g. "Fish tank") can be marked critical:
their alerts use iPhone critical alerts that sound even on silent.
"""

from __future__ import annotations

import asyncio
import logging
import secrets
import time
from typing import Any

_LOGGER = logging.getLogger(__name__)

IOT_CATEGORIES = {"iot", "camera", "speaker", "printer"}
DEFAULT_GRACE_MIN = 3


class IoTWatch:
    def __init__(self, store, monitor) -> None:
        self.store = store
        self.monitor = monitor
        store.state.setdefault("watch_groups", {})
        self.state: dict[str, dict[str, Any]] = {}     # mac -> {down_since, alerted, last_ok}
        self._ping_ts = 0.0

    @property
    def groups(self) -> dict[str, dict[str, Any]]:
        return self.store.state["watch_groups"]

    # -- who is watched ------------------------------------------------------------
    def is_iot(self, dev: dict[str, Any]) -> bool:
        return (dev.get("category") or "other") in IOT_CATEGORIES

    def watched(self, mac: str, dev: dict[str, Any]) -> bool:
        w = dev.get("watch")
        if w is not None:
            return bool(w)
        if any(mac in g.get("macs", []) for g in self.groups.values()):
            return True
        return self.is_iot(dev) and bool(self.store.settings.get("iot_watch_default", True))

    def group_of(self, mac: str) -> dict[str, Any] | None:
        for gid, g in self.groups.items():
            if mac in g.get("macs", []):
                return {"id": gid, **g}
        return None

    def critical(self, mac: str, dev: dict[str, Any]) -> bool:
        g = self.group_of(mac)
        return bool(dev.get("watch_critical") or (g and g.get("critical")))

    def grace(self, mac: str, dev: dict[str, Any]) -> float:
        g = self.group_of(mac)
        mins = dev.get("watch_minutes") or (g or {}).get("minutes") or self.store.settings.get("iot_offline_minutes", DEFAULT_GRACE_MIN)
        return max(1.0, float(mins)) * 60

    # -- loop ----------------------------------------------------------------------
    async def check(self) -> None:
        now = time.time()
        devices = self.store.state["devices"]
        watched = {m: d for m, d in devices.items() if self.watched(m, d)}
        # Ping watched devices the router doesn't currently list (every 30 s).
        missing = [m for m in watched if not self.monitor.live.get(m, {}).get("online")]
        answered: set[str] = set()
        if missing and self.monitor.netdiag and now - self._ping_ts >= 30:
            self._ping_ts = now
            ips = {m: (self.monitor.live.get(m, {}).get("ip") or devices[m].get("last_ip")) for m in missing}
            jobs = {m: self.monitor.netdiag.ping(ip, count=2, interval=0.3) for m, ip in ips.items() if ip}
            results = await asyncio.gather(*jobs.values(), return_exceptions=True)
            for m, r in zip(jobs, results):
                if isinstance(r, dict) and r.get("received"):
                    answered.add(m)
        for mac, dev in watched.items():
            st = self.state.setdefault(mac, {"down_since": None, "alerted": False, "last_ok": None})
            if mac in answered:
                st["ping_ok_ts"] = now
            # Online if the router lists it, or it answered a ping in the last 45 s.
            online = bool(self.monitor.live.get(mac, {}).get("online")) or now - st.get("ping_ok_ts", 0) < 45
            name = self.monitor.display_name(mac)
            g = self.group_of(mac)
            prefix = f"{g.get('icon', '')} {g['name']}: ".strip() + " " if g else ""
            if online:
                st["last_ok"] = now
                if st["down_since"] and st["alerted"]:
                    mins = (now - st["down_since"]) / 60
                    self.monitor.alert("info", "iot_online", f"{prefix}{name} is back online",
                                       f"It was offline for {mins:.0f} min.", mac)
                st["down_since"] = None
                st["alerted"] = False
                continue
            if st["down_since"] is None:
                # Never seen since startup? Count from its last known sighting.
                st["down_since"] = min(now, dev.get("last_seen") or now)
            if not st["alerted"] and now - st["down_since"] >= self.grace(mac, dev):
                st["alerted"] = True
                crit = self.critical(mac, dev)
                self.monitor.alert("critical" if crit else "warning", "iot_offline", f"{prefix}{name} is offline",
                                   f"No sign of it for {int((now - st['down_since']) / 60)} min"
                                   f" (last seen {time.strftime('%H:%M', time.localtime(dev.get('last_seen') or st['down_since']))})."
                                   + (" This device is marked critical." if crit else ""), mac, critical=crit)

    async def run(self) -> None:
        await asyncio.sleep(20)  # give the router a moment to report devices after a restart
        while True:
            try:
                await self.check()
            except Exception:  # noqa: BLE001
                _LOGGER.exception("IoT watch check failed")
            await asyncio.sleep(10)

    # -- views ---------------------------------------------------------------------
    def overview(self) -> dict[str, Any]:
        devices = self.store.state["devices"]
        now = time.time()
        usage = self.store.usage_today()
        rows = []
        for mac, dev in devices.items():
            if not (self.is_iot(dev) or self.watched(mac, dev) or self.group_of(mac)):
                continue
            st = self.state.get(mac, {})
            v = self.monitor.device_view(mac, usage)
            v.update({"watched": self.watched(mac, dev), "critical": self.critical(mac, dev),
                      "watch_explicit": dev.get("watch"), "group": (self.group_of(mac) or {}).get("id"),
                      "down_since": st.get("down_since"), "alerting": bool(st.get("alerted")),
                      "watch_minutes": dev.get("watch_minutes")})
            v["status"] = "online" if v["online"] or (st and st.get("down_since") is None and st.get("last_ok") and now - st["last_ok"] < 60) else (
                "offline" if st.get("alerted") else "missing")
            rows.append(v)
        rows.sort(key=lambda r: (r["status"] == "online", not r["critical"], r["name"].lower()))
        groups = [{"id": gid, **g, "count": len(g.get("macs", [])),
                   "offline": sum(1 for r in rows if r["group"] == gid and r["status"] != "online")}
                  for gid, g in self.groups.items()]
        return {"devices": rows, "groups": groups,
                "online": sum(1 for r in rows if r["status"] == "online"),
                "offline": sum(1 for r in rows if r["status"] != "online" and r["watched"]),
                "watched": sum(1 for r in rows if r["watched"])}

    def save_group(self, data: dict[str, Any], gid: str | None = None) -> dict[str, Any]:
        g = dict(self.groups.get(gid, {})) if gid else {}
        name = str(data.get("name", g.get("name", ""))).strip()[:40]
        if not name:
            raise ValueError("Give the group a name")
        macs = [m for m in data.get("macs", g.get("macs", [])) if m in self.store.state["devices"]]
        g.update({"name": name, "icon": str(data.get("icon", g.get("icon", "📦")))[:4], "macs": macs,
                  "critical": bool(data.get("critical", g.get("critical", False))),
                  "minutes": max(1, min(120, int(data.get("minutes", g.get("minutes", DEFAULT_GRACE_MIN)))))})
        # a device lives in one group
        for other_id, other in self.groups.items():
            if other_id != gid:
                other["macs"] = [m for m in other.get("macs", []) if m not in macs]
        gid = gid or secrets.token_hex(4)
        self.groups[gid] = g
        self.store.save()
        return {"id": gid, **g}

    def delete_group(self, gid: str) -> None:
        self.groups.pop(gid, None)
        self.store.save()
