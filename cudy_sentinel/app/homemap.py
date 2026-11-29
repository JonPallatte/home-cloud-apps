"""Home network map: floors made of room blocks, routers placed in rooms, devices shown at the
router (or mesh satellite) they're actually connected to.

Coordinates are in map units: each floor is 100 wide x 70 high, snapped to a 2.5-unit grid.
"""

from __future__ import annotations

import secrets
import time
from typing import Any

W, H = 100.0, 70.0
COLORS = ["#5e9cf5", "#55c38a", "#f0a04b", "#c77dd9", "#ef6b73", "#4fc1c9", "#d6b44a", "#8e8e93"]

TEMPLATES: dict[str, dict[str, Any]] = {
    "apartment": {"label": "Apartment", "floors": [{"name": "Apartment", "rooms": [
        ("Lounge", 2.5, 2.5, 50, 35), ("Kitchen", 52.5, 2.5, 22.5, 20), ("Bathroom", 75, 2.5, 22.5, 20),
        ("Bedroom 1", 52.5, 22.5, 45, 25), ("Bedroom 2", 52.5, 47.5, 45, 20), ("Entrance", 2.5, 37.5, 25, 30),
        ("Balcony", 27.5, 37.5, 25, 30)]}]},
    "house": {"label": "House (single storey)", "floors": [{"name": "House", "rooms": [
        ("Lounge", 2.5, 2.5, 40, 30), ("Kitchen", 42.5, 2.5, 25, 20), ("Dining", 67.5, 2.5, 30, 20),
        ("Passage", 42.5, 22.5, 55, 10), ("Main bedroom", 2.5, 32.5, 32.5, 35), ("Bedroom 2", 35, 32.5, 25, 22.5),
        ("Bathroom", 60, 32.5, 17.5, 22.5), ("Study", 77.5, 32.5, 20, 22.5), ("Garage", 35, 55, 62.5, 12.5)]}]},
    "double": {"label": "Double storey", "floors": [
        {"name": "Ground floor", "rooms": [("Lounge", 2.5, 2.5, 45, 32.5), ("Kitchen", 47.5, 2.5, 25, 22.5),
                                           ("Dining", 72.5, 2.5, 25, 22.5), ("Garage", 2.5, 35, 35, 32.5),
                                           ("Guest loo", 37.5, 35, 15, 15), ("Entrance", 47.5, 25, 22.5, 20),
                                           ("Patio", 52.5, 45, 45, 22.5)]},
        {"name": "Upstairs", "rooms": [("Main bedroom", 2.5, 2.5, 40, 32.5), ("En-suite", 42.5, 2.5, 20, 17.5),
                                       ("Bedroom 2", 62.5, 2.5, 35, 27.5), ("Landing", 42.5, 20, 20, 22.5),
                                       ("Bedroom 3", 2.5, 35, 40, 32.5), ("Bathroom", 62.5, 30, 35, 17.5),
                                       ("Study", 62.5, 47.5, 35, 20)]}]},
}


def _snap(v: float, lo: float = 0, hi: float = W) -> float:
    return max(lo, min(hi, round(float(v) / 2.5) * 2.5))


class HomeMap:
    def __init__(self, store, monitor) -> None:
        self.store = store
        self.monitor = monitor
        m = store.state.setdefault("homemap", {})
        m.setdefault("floors", [])
        m.setdefault("aps", {})      # ap name -> {"floor": id, "x": .., "y": ..}
        m.setdefault("pins", {})     # mac -> {"floor": id, "room": id}
        m.setdefault("updated", None)

    @property
    def m(self) -> dict[str, Any]:
        return self.store.state["homemap"]

    # -- access points --------------------------------------------------------------------
    def access_points(self) -> list[dict[str, Any]]:
        out = []
        seen = set()
        for drv in self.monitor.drivers:
            info = getattr(drv, "info", {}) or {}
            main = getattr(drv, "main_ap_name", None) or drv.name
            if main not in seen:
                seen.add(main)
                out.append({"name": main, "kind": "router", "model": info.get("model"), "online": drv.online, "router": drv.name})
            for n in info.get("mesh_nodes") or []:
                name = n.get("name") or n.get("mac")
                if name and name not in seen:
                    seen.add(name)
                    out.append({"name": name, "kind": "mesh", "model": n.get("model"), "online": n.get("status") != "offline",
                                "router": drv.name, "ip": n.get("ip")})
        # any AP name devices report that we don't know yet
        for live in self.monitor.live.values():
            a = live.get("ap") or live.get("node")
            if a and a not in seen:
                seen.add(a)
                out.append({"name": a, "kind": "router", "model": None, "online": True, "router": live.get("node")})
        return out

    # -- view -----------------------------------------------------------------------------------
    def view(self) -> dict[str, Any]:
        aps = self.access_points()
        counts: dict[str, int] = {}
        devices = []
        for mac, dev in self.store.state["devices"].items():
            live = self.monitor.live.get(mac) or {}
            online = bool(live.get("online"))
            if not online and not self.m["pins"].get(mac):
                continue
            ap = live.get("ap") or live.get("node")
            if online and ap:
                counts[ap] = counts.get(ap, 0) + 1
            v = self.monitor.device_view(mac)
            devices.append({"mac": mac, "name": v["name"], "category": v.get("category"), "brand": v.get("brand"),
                            "brand_color": v.get("brand_color"), "brand_mono": v.get("brand_mono"), "online": online,
                            "ap": ap, "connection": live.get("connection"), "signal": live.get("signal"),
                            "down": live.get("down_mbps") or 0, "up": live.get("up_mbps") or 0, "pin": self.m["pins"].get(mac),
                            "blocked": v.get("blocked")})
        for a in aps:
            a["devices"] = counts.get(a["name"], 0)
            a["placed"] = self.m["aps"].get(a["name"])
        return {"floors": self.m["floors"], "aps": aps, "devices": devices, "w": W, "h": H, "updated": self.m.get("updated"),
                "templates": {k: v["label"] for k, v in TEMPLATES.items()}, "colors": COLORS}

    def room_of_ap(self, ap: str) -> dict[str, Any] | None:
        p = self.m["aps"].get(ap)
        if not p:
            return None
        fl = next((f for f in self.m["floors"] if f["id"] == p["floor"]), None)
        if not fl:
            return None
        for r in fl["rooms"]:
            if r["x"] <= p["x"] <= r["x"] + r["w"] and r["y"] <= p["y"] <= r["y"] + r["h"]:
                return {"floor": fl["name"], "room": r["name"]}
        return {"floor": fl["name"], "room": None}

    def where(self, mac: str) -> dict[str, Any] | None:
        """Best guess at where a device is: its pinned room, else the room of the router it uses."""
        pin = self.m["pins"].get(mac)
        if pin:
            fl = next((f for f in self.m["floors"] if f["id"] == pin.get("floor")), None)
            room = next((r for r in (fl or {}).get("rooms", []) if r["id"] == pin.get("room")), None)
            if fl and room:
                return {"floor": fl["name"], "room": room["name"], "pinned": True}
        live = self.monitor.live.get(mac) or {}
        ap = live.get("ap") or live.get("node")
        if not ap:
            return None
        r = self.room_of_ap(ap)
        return {"ap": ap, **(r or {}), "pinned": False, "connection": live.get("connection"), "signal": live.get("signal")}

    # -- editing ----------------------------------------------------------------------------------
    def _touch(self) -> None:
        self.m["updated"] = time.time()
        self.store.save()

    def save(self, data: dict[str, Any]) -> dict[str, Any]:
        """Replace floors/rooms and router positions (the editor sends the whole map)."""
        floors = []
        for f in (data.get("floors") or [])[:6]:
            fid = str(f.get("id") or secrets.token_hex(3))[:12]
            rooms = []
            for r in (f.get("rooms") or [])[:60]:
                w = _snap(r.get("w", 10), 2.5, W)
                h = _snap(r.get("h", 10), 2.5, H)
                x = _snap(r.get("x", 0), 0, W - w)
                y = _snap(r.get("y", 0), 0, H - h)
                color = r.get("color") if r.get("color") in COLORS else COLORS[len(rooms) % len(COLORS)]
                rooms.append({"id": str(r.get("id") or secrets.token_hex(3))[:12], "name": str(r.get("name") or "Room")[:24],
                              "x": x, "y": y, "w": w, "h": h, "color": color})
            floors.append({"id": fid, "name": str(f.get("name") or "Floor")[:24], "rooms": rooms})
        self.m["floors"] = floors
        ids = {f["id"] for f in floors}
        aps = {}
        for name, p in (data.get("aps") or {}).items():
            if p and p.get("floor") in ids:
                aps[str(name)[:40]] = {"floor": p["floor"], "x": _snap(p.get("x", 50), 0, W), "y": _snap(p.get("y", 35), 0, H)}
        self.m["aps"] = aps
        self.m["pins"] = {m: p for m, p in self.m["pins"].items() if p.get("floor") in ids}
        self._touch()
        return self.view()

    def template(self, key: str) -> dict[str, Any]:
        t = TEMPLATES.get(key)
        if not t:
            raise ValueError("Unknown template")
        floors = []
        for f in t["floors"]:
            floors.append({"id": secrets.token_hex(3), "name": f["name"],
                           "rooms": [{"id": secrets.token_hex(3), "name": n, "x": x, "y": y, "w": w, "h": h,
                                      "color": COLORS[i % len(COLORS)]} for i, (n, x, y, w, h) in enumerate(f["rooms"])]})
        return {"floors": floors}

    def pin(self, mac: str, floor: str | None, room: str | None) -> None:
        if not floor or not room:
            self.m["pins"].pop(mac, None)
        else:
            self.m["pins"][mac] = {"floor": floor, "room": room}
        self._touch()
