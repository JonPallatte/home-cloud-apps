"""App & site groups and scheduled block rules.

A group is a named set of domains (WhatsApp, Facebook, TikTok, or anything
you build from the traffic log). A rule blocks one or more groups for chosen
devices, always or during set hours. Enforced by the DNS shield, so it works
with any router firmware.
"""

from __future__ import annotations

import secrets
import time
from datetime import datetime, timedelta
from typing import Any

import classify

DEFAULT_GROUPS: dict[str, dict[str, Any]] = {
    "whatsapp": {"name": "WhatsApp", "icon": "💬", "color": "#25d366",
                 "domains": ["whatsapp.com", "whatsapp.net", "wa.me"]},
    "facebook": {"name": "Facebook", "icon": "📘", "color": "#1877f2",
                 "domains": ["facebook.com", "facebook.net", "fbcdn.net", "fb.com", "fb.me", "fbsbx.com",
                             "messenger.com", "m.me", "facebook.gg"]},
    "tiktok": {"name": "TikTok", "icon": "🎵", "color": "#fe2c55",
               "domains": ["tiktok.com", "tiktokv.com", "tiktokcdn.com", "tiktokcdn-us.com", "tiktokv.us",
                           "byteoversea.com", "ibytedtos.com", "ibyteimg.com", "muscdn.com", "musical.ly",
                           "tiktokcdn-eu.com", "tiktokv.eu", "ttwstatic.com", "bytefcdn-oversea.com"]},
    "instagram": {"name": "Instagram", "icon": "📸", "color": "#e1306c",
                  "domains": ["instagram.com", "cdninstagram.com", "ig.me", "instagr.am"]},
    "youtube": {"name": "YouTube", "icon": "▶️", "color": "#ff0000",
                "domains": ["youtube.com", "googlevideo.com", "ytimg.com", "youtu.be", "youtube-nocookie.com",
                            "youtubei.googleapis.com", "yt3.ggpht.com"]},
    "snapchat": {"name": "Snapchat", "icon": "👻", "color": "#fffc00",
                 "domains": ["snapchat.com", "sc-cdn.net", "snapkit.co", "snap-dev.net", "sc-static.net", "snapads.com"]},
    "netflix": {"name": "Netflix", "icon": "🎬", "color": "#e50914",
                "domains": ["netflix.com", "nflxvideo.net", "nflximg.net", "nflxext.com", "nflxso.net", "netflix.net"]},
    "roblox": {"name": "Roblox", "icon": "🧱", "color": "#7a7a7a",
               "domains": ["roblox.com", "rbxcdn.com", "rbx.com", "robloxlabs.com", "roblox.cn"]},
}

# Multi-part public suffixes common in South Africa and elsewhere, for "whole site" suggestions.
_TWO_PART = {"co.za", "org.za", "gov.za", "ac.za", "net.za", "co.uk", "org.uk", "ac.uk", "com.au", "net.au",
             "co.nz", "com.br", "co.jp", "com.cn", "co.in", "com.mx", "web.za"}


def site_of(domain: str) -> str:
    """mmx-ds.cdn.whatsapp.net -> whatsapp.net; www.news24.co.za -> news24.co.za"""
    parts = domain.lower().rstrip(".").split(".")
    if len(parts) >= 3 and ".".join(parts[-2:]) in _TWO_PART:
        return ".".join(parts[-3:])
    return ".".join(parts[-2:])


def _active(sched: dict[str, Any], now: datetime) -> bool:
    if not sched or sched.get("always", True):
        return True
    try:
        sh, sm = (int(x) for x in sched.get("start", "21:00").split(":"))
        eh, em = (int(x) for x in sched.get("end", "06:00").split(":"))
    except ValueError:
        return False
    days = set(sched.get("days", range(7)))
    cur, start, end = now.hour * 60 + now.minute, sh * 60 + sm, eh * 60 + em
    if start == end:
        return now.weekday() in days
    if start < end:
        return now.weekday() in days and start <= cur < end
    if cur >= start:
        return now.weekday() in days
    return cur < end and (now - timedelta(days=1)).weekday() in days


class Rules:
    def __init__(self, store) -> None:
        self.store = store
        groups = store.state.setdefault("app_groups", {})
        for gid, g in DEFAULT_GROUPS.items():
            if gid not in groups:
                groups[gid] = {**g, "builtin": True, "domains": list(g["domains"])}
        store.state.setdefault("block_rules", [])
        self._cache: tuple[float, dict[str, list[tuple[set[str], str]]], list[tuple[set[str], str]]] | None = None

    @property
    def groups(self) -> dict[str, dict[str, Any]]:
        return self.store.state["app_groups"]

    @property
    def rules(self) -> list[dict[str, Any]]:
        return self.store.state["block_rules"]

    def invalidate(self) -> None:
        self._cache = None

    # -- lookup used by the DNS shield on every query ---------------------------
    def _compiled(self) -> tuple[dict[str, list[tuple[set[str], str]]], list[tuple[set[str], str]]]:
        now = time.time()
        if self._cache and now - self._cache[0] < 20:
            return self._cache[1], self._cache[2]
        dt_now = datetime.now()
        per_mac: dict[str, list[tuple[set[str], dict]]] = {}
        everyone: list[tuple[set[str], dict]] = []
        for r in self.rules:
            if not r.get("enabled", True) or not _active(r.get("schedule", {}), dt_now):
                continue
            domains: set[str] = set()
            for gid in r.get("groups", []):
                domains |= set(self.groups.get(gid, {}).get("domains", []))
            if not domains:
                continue
            apps = " / ".join(self.groups[g]["name"] for g in r.get("groups", []) if g in self.groups)
            entry = (domains, {"id": r["id"], "name": r.get("name") or "Rule", "notify": bool(r.get("notify")), "apps": apps})
            if r.get("all_devices") or not r.get("macs"):
                everyone.append(entry)
            else:
                for mac in r["macs"]:
                    per_mac.setdefault(mac, []).append(entry)
        self._cache = (now, per_mac, everyone)
        return per_mac, everyone

    def match(self, domain: str, mac: str | None) -> str | None:
        hit = self.match_rule(domain, mac)
        return hit["name"] if hit else None

    def match_rule(self, domain: str, mac: str | None) -> dict | None:
        """The rule that blocks this lookup right now, if any."""
        per_mac, everyone = self._compiled()
        candidates = everyone + (per_mac.get(mac, []) if mac else [])
        if not candidates:
            return None
        suffixes = set(classify.iter_suffixes(domain)) | {domain.lower().rstrip(".")}
        for domains, name in candidates:
            if suffixes & domains:
                return name
        return None

    def group_for(self, domain: str) -> str | None:
        suffixes = set(classify.iter_suffixes(domain)) | {domain.lower()}
        for gid, g in self.groups.items():
            if suffixes & set(g.get("domains", [])):
                return gid
        return None

    # -- editing ---------------------------------------------------------------
    def save_group(self, data: dict[str, Any], gid: str | None = None) -> dict[str, Any]:
        g = self.groups.get(gid, {}) if gid else {}
        name = str(data.get("name", g.get("name", ""))).strip()[:40]
        if not name:
            raise ValueError("Give it a name")
        domains = data.get("domains", g.get("domains", []))
        clean = sorted({d.strip().lower().rstrip(".") for d in domains if "." in d.strip() and " " not in d.strip()})
        g.update({"name": name, "icon": str(data.get("icon", g.get("icon", "🚫")))[:4],
                  "color": str(data.get("color", g.get("color", "#8e8e93")))[:9], "domains": clean})
        gid = gid or secrets.token_hex(4)
        self.groups[gid] = g
        self.store.save()
        self.invalidate()
        return {"id": gid, **g}

    def add_domain(self, gid: str, domain: str) -> dict[str, Any]:
        g = self.groups[gid]
        g["domains"] = sorted(set(g["domains"]) | {domain.lower().rstrip(".")})
        self.store.save()
        self.invalidate()
        return {"id": gid, **g}

    def delete_group(self, gid: str) -> None:
        self.groups.pop(gid, None)
        for r in self.rules:
            r["groups"] = [x for x in r.get("groups", []) if x != gid]
        self.store.save()
        self.invalidate()

    def save_rule(self, data: dict[str, Any], rid: str | None = None) -> dict[str, Any]:
        r = next((x for x in self.rules if x["id"] == rid), None) if rid else None
        if rid and r is None:
            raise ValueError("Unknown rule")
        groups = [g for g in data.get("groups", (r or {}).get("groups", [])) if g in self.groups]
        if not groups:
            raise ValueError("Pick at least one app or site")
        sched = data.get("schedule", (r or {}).get("schedule", {"always": True}))
        sched = {"always": bool(sched.get("always", False)), "start": str(sched.get("start", "21:00"))[:5],
                 "end": str(sched.get("end", "06:00"))[:5],
                 "days": sorted({int(d) for d in sched.get("days", range(7)) if str(d).isdigit() and 0 <= int(d) <= 6})}
        macs = [classify.normalize_mac(m) for m in data.get("macs", (r or {}).get("macs", []))]
        auto_name = " + ".join(self.groups[g]["name"] for g in groups[:3])
        new = {
            "id": rid or secrets.token_hex(4),
            "name": (str(data.get("name") or "").strip()[:50]) or auto_name,
            "groups": groups, "macs": macs,
            "all_devices": bool(data.get("all_devices", (r or {}).get("all_devices", not macs))),
            "schedule": sched, "enabled": bool(data.get("enabled", (r or {}).get("enabled", True))),
            "notify": bool(data.get("notify", (r or {}).get("notify", False))),
            "kick": bool(data.get("kick", (r or {}).get("kick", True))),
            "created": (r or {}).get("created", time.time()),
        }
        if r is None:
            self.rules.append(new)
        else:
            r.clear()
            r.update(new)
        self.store.save()
        self.invalidate()
        return self.public_rule(new)

    def delete_rule(self, rid: str) -> None:
        self.store.state["block_rules"] = [r for r in self.rules if r["id"] != rid]
        self.store.save()
        self.invalidate()

    def public_rule(self, r: dict[str, Any]) -> dict[str, Any]:
        return {**r, "active": bool(r.get("enabled", True) and _active(r.get("schedule", {}), datetime.now()))}

    def public(self) -> dict[str, Any]:
        return {
            "groups": [{"id": gid, **g} for gid, g in sorted(self.groups.items(), key=lambda kv: (not kv[1].get("builtin"), kv[1]["name"].lower()))],
            "rules": [self.public_rule(r) for r in self.rules],
        }

    def for_device(self, mac: str) -> list[dict[str, Any]]:
        return [self.public_rule(r) for r in self.rules if r.get("all_devices") or not r.get("macs") or mac in r.get("macs", [])]
