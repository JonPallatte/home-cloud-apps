"""Make app block rules bite right away, beyond DNS.

DNS blocking alone has three gaps on real phones:
1. Apps keep connections open for hours (WhatsApp, Instagram, TikTok). A new block only
   applies when they next look the name up. -> When a rule starts, Sentinel closes the
   device's open connections: on OpenWrt by deleting them from the router's connection
   table; on stock Cudy firmware by switching the device's internet off for ~10 seconds.
2. Some apps fall back to hard-coded server addresses (WhatsApp does). -> On OpenWrt,
   Sentinel also blocks the app's server addresses for that device in the firewall.
3. Devices that don't use Sentinel's DNS at all (IPv6 DNS from the router, a custom DNS
   on the phone, iCloud Private Relay) never see the block. -> Sentinel spots devices
   that are online and busy but haven't asked it anything, and says so.
"""

from __future__ import annotations

import asyncio
import logging
import socket
import time
from datetime import datetime
from typing import Any

from rules import _active

_LOGGER = logging.getLogger(__name__)
KICK_SECONDS = 10
RESOLVE_EVERY = 600


class AppBlocker:
    def __init__(self, store, monitor) -> None:
        self.store = store
        self.monitor = monitor
        self._was_active: set[str] = set()
        self._first = True
        self.resolved: dict[str, tuple[float, set[str]]] = {}   # domain -> (ts, ips)
        self.ip_blocks: dict[str, list[str]] = {}               # device ip -> remote ips (OpenWrt firewall)
        self.kicked: dict[str, float] = {}                      # mac -> when we last reconnected it
        self.last_kick_note: dict[str, str] = {}

    # -- helpers ------------------------------------------------------------------------
    def _rule_domains(self, r: dict[str, Any]) -> set[str]:
        groups = self.monitor.rules.groups
        out: set[str] = set()
        for gid in r.get("groups", []):
            out |= set(groups.get(gid, {}).get("domains", []))
        return out

    def _targets(self, r: dict[str, Any], domains: set[str]) -> list[str]:
        if r.get("macs") and not r.get("all_devices"):
            return [m for m in r["macs"] if (self.monitor.live.get(m) or {}).get("online")]
        # whole network: only devices that actually used these apps in the last day
        cut = time.time() - 86400
        with self.store._lock:
            rows = self.store.db.execute("SELECT DISTINCT mac, domain FROM dns_log WHERE ts >= ? AND mac IS NOT NULL", (cut,)).fetchall()
        hits = {mac for mac, d in rows if any(d == x or d.endswith("." + x) for x in domains)}
        return [m for m in hits if (self.monitor.live.get(m) or {}).get("online")][:15]

    def active_rules(self) -> list[dict[str, Any]]:
        now = datetime.now()
        return [r for r in self.monitor.rules.rules if r.get("enabled", True) and _active(r.get("schedule", {}), now)]

    # -- closing open connections --------------------------------------------------------
    async def reconnect(self, macs: list[str], reason: str) -> list[str]:
        done = []
        for mac in macs:
            if time.time() - self.kicked.get(mac, 0) < 60:
                continue
            live = self.monitor.live.get(mac) or {}
            ip = live.get("ip")
            dropped = False
            for drv in self.monitor.drivers:
                dropper = getattr(drv, "drop_connections", None)
                if dropper and drv.online and ip:
                    try:
                        dropped = await dropper(ip) or dropped
                    except Exception:  # noqa: BLE001
                        pass
            if not dropped:
                # stock firmware: a short internet cut makes apps reconnect (and look names up again)
                self.monitor.kick_until[mac] = time.time() + KICK_SECONDS
                self.monitor.loop_task(self._unkick(mac))
            self.kicked[mac] = time.time()
            self.last_kick_note[mac] = reason
            done.append(mac)
        if done:
            await self.monitor.enforce_now()
        return done

    async def _unkick(self, mac: str) -> None:
        await asyncio.sleep(KICK_SECONDS + 1)
        self.monitor.kick_until.pop(mac, None)
        await self.monitor.enforce_now(mac)

    # -- server addresses for firewall blocking (OpenWrt) ----------------------------------------
    def _resolve(self, domains: set[str]) -> None:
        now = time.time()
        for d in list(domains)[:120]:
            ts, _ips = self.resolved.get(d, (0, set()))
            if now - ts < RESOLVE_EVERY:
                continue
            ips: set[str] = set()
            for host in (d, "www." + d):
                try:
                    for fam, _t, _p, _c, sa in socket.getaddrinfo(host, 443, proto=socket.IPPROTO_TCP):
                        if fam == socket.AF_INET:
                            ips.add(sa[0])
                except OSError:
                    pass
            self.resolved[d] = (now, ips)

    def _ips_for(self, domains: set[str]) -> set[str]:
        ips: set[str] = set()
        for d in domains:
            ips |= self.resolved.get(d, (0, set()))[1]
        if self.monitor.flows:
            for ip, (name, _ts) in list(self.monitor.flows.ip_domain.items()):
                if ":" not in ip and any(name == d or name.endswith("." + d) for d in domains):
                    ips.add(ip)
        return ips

    # -- loop ------------------------------------------------------------------------------------
    async def tick(self) -> None:
        active = self.active_rules()
        ids = {r["id"] for r in active}
        newly = [r for r in active if r["id"] not in self._was_active]
        self._was_active = ids
        wants_fw = any("port_block" in d.capabilities for d in self.monitor.drivers)
        all_domains: set[str] = set()
        per_rule = []
        for r in active:
            doms = self._rule_domains(r)
            all_domains |= doms
            per_rule.append((r, doms))
        if wants_fw and all_domains:
            await asyncio.get_running_loop().run_in_executor(None, self._resolve, all_domains)
        blocks: dict[str, set[str]] = {}
        if wants_fw:
            for r, doms in per_rule:
                ips = self._ips_for(doms)
                if not ips:
                    continue
                macs = r.get("macs") if (r.get("macs") and not r.get("all_devices")) else list(self.monitor.live)
                for mac in macs:
                    live = self.monitor.live.get(mac) or {}
                    if live.get("ip"):
                        blocks.setdefault(live["ip"], set()).update(ips)
        new_blocks = {k: sorted(v)[:400] for k, v in blocks.items()}
        changed = new_blocks != self.ip_blocks
        self.ip_blocks = new_blocks
        if self._first:          # don't kick everyone when the add-on starts
            self._first = False
            newly = []
        for r in newly:
            if r.get("kick", True):
                await self.reconnect(self._targets(r, self._rule_domains(r)), r.get("name") or "Block rule")
        if changed and wants_fw:
            await self.monitor.enforce_now()

    async def run(self) -> None:
        while True:
            try:
                await self.tick()
            except Exception:  # noqa: BLE001
                _LOGGER.exception("app block tick failed")
            await asyncio.sleep(15)

    async def rule_saved(self, rule: dict[str, Any]) -> list[str]:
        """Called right after a rule is created or edited."""
        if not rule.get("enabled", True) or not _active(rule.get("schedule", {}), datetime.now()):
            return []
        self._was_active.add(rule["id"])
        if not rule.get("kick", True):
            return []
        return await self.reconnect(self._targets(rule, self._rule_domains(rule)), rule.get("name") or "Block rule")

    # -- does a device use Sentinel's DNS? -------------------------------------------------------
    def dns_status(self, mac: str) -> dict[str, Any] | None:
        ins = self.monitor.inspector
        live = self.monitor.live.get(mac) or {}
        if not ins or not live.get("online") or not self.monitor.dns:
            return None
        last = ins.last_lookup.get(mac)
        warm = time.time() - ins.started > 1200
        busy = (live.get("down_mbps") or 0) + (live.get("up_mbps") or 0) > 0.05 or bool(self.monitor.flows and self.monitor.flows.live.get(mac))
        if last and time.time() - last < 1800:
            return {"ok": True, "last": last}
        if warm and busy:
            return {"ok": False, "last": last}
        return None
