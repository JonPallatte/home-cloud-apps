"""Polling engine: device discovery, alerts, schedules and priority QoS."""

from __future__ import annotations

import asyncio
import collections
import json
import logging
import socket
import time
from datetime import datetime, timedelta
from typing import Any

import brands
import classify
from drivers.base import ClientSample, FirewallPlan, RouterDriver
from integrations import HomeAssistant
from store import Store

_LOGGER = logging.getLogger(__name__)

PRIORITY_RANK = {"critical": 0, "high": 1, "normal": 2, "low": 3}


def _local_ip_towards(host: str) -> str | None:
    target = host.split("://")[-1].split("/")[0].split(":")[0] or "8.8.8.8"
    try:
        s = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
        s.connect((target, 53))
        ip = s.getsockname()[0]
        s.close()
        return ip
    except OSError:
        return None


def default_gateway() -> str | None:
    """The LAN's router, i.e. Home Assistant's default gateway."""
    try:
        with open("/proc/net/route", encoding="ascii") as fh:
            for line in fh.readlines()[1:]:
                parts = line.split()
                if len(parts) > 2 and parts[1] == "00000000" and parts[2] != "00000000":
                    gw = int(parts[2], 16)
                    return socket.inet_ntoa(gw.to_bytes(4, "little"))
    except (OSError, ValueError):
        pass
    return None


def schedule_active(sched: dict[str, Any], now: datetime | None = None) -> bool:
    if not sched or not sched.get("enabled"):
        return False
    now = now or datetime.now()
    try:
        sh, sm = (int(x) for x in sched.get("start", "21:00").split(":"))
        eh, em = (int(x) for x in sched.get("end", "06:00").split(":"))
    except ValueError:
        return False
    days = set(sched.get("days", range(7)))
    cur = now.hour * 60 + now.minute
    start, end = sh * 60 + sm, eh * 60 + em
    if start == end:
        return False
    if start < end:
        return now.weekday() in days and start <= cur < end
    if cur >= start:
        return now.weekday() in days
    if cur < end:
        return (now - timedelta(days=1)).weekday() in days
    return False


class Monitor:
    def __init__(self, options: dict[str, Any], store: Store, ha: HomeAssistant,
                 drivers: list[RouterDriver]) -> None:
        self.options = options
        self.store = store
        self.ha = ha
        self.drivers = drivers
        self.interval = int(options.get("poll_interval", 10))   # background polling
        self._last_poll = 0.0
        self.wan_down = float(options.get("wan_down_mbps", 100))
        self.wan_up = float(options.get("wan_up_mbps", 50))
        self.live: dict[str, dict[str, Any]] = {}
        self.ip_map: dict[str, str] = {}
        self.totals: collections.deque = collections.deque(maxlen=1800)  # live chart points
        self.paused: dict[str, float] = {}
        self.throttled: dict[str, tuple[int, float]] = {}
        self.hog_since: dict[str, float] = {}
        self.congested_since: float | None = None
        self.last_alert: dict[str, float] = {}
        self.subscribers: set[asyncio.Queue] = set()
        self.dns = None  # set by main
        self.vpn = None  # set by main
        self.rules = None  # set by main
        self.netdiag = None
        self.wan = None
        self.watch = None
        self.guest = None
        self.flows = None
        self.appblock = None
        self.homemap = None
        self.kick_until: dict[str, float] = {}
        self._tasks: set = set()
        self.inspector = None
        self.leaks = None
        self.capture = None
        self.alarm = None
        self.local_ip = _local_ip_towards(drivers[0].host if drivers else (default_gateway() or ""))
        self._enforce_attempt: dict[str, float] = {}
        self._applied_block: dict[str, bool] = {}
        self._arp: dict[str, str] = {}
        self._arp_ts = 0.0
        self._was_online: dict[str, bool] = {}
        self.qos_log: collections.deque = collections.deque(maxlen=50)

    # -- helpers ------------------------------------------------------------
    def alert(self, level: str, kind: str, title: str, message: str, mac: str | None = None,
              critical: bool = False) -> None:
        event = self.store.add_event(level, kind, title, message, mac)
        event["critical"] = critical
        _LOGGER.info("[%s] %s - %s", level, title, message)
        asyncio.ensure_future(self.ha.alert(event))
        self.broadcast({"type": "event", "event": event})

    def _throttle_key(self, key: str, seconds: float) -> bool:
        now = time.time()
        if now - self.last_alert.get(key, 0) < seconds:
            return True
        self.last_alert[key] = now
        return False

    def broadcast(self, msg: dict[str, Any]) -> None:
        data = json.dumps(msg, default=str)
        for q in list(self.subscribers):
            if q.qsize() < 20:
                q.put_nowait(data)

    def display_name(self, mac: str) -> str:
        dev = self.store.device(mac) or {}
        live = self.live.get(mac, {})
        name = dev.get("name") or live.get("hostname") or dev.get("hostname")
        if name:
            return name
        maker = (dev.get("vendor") or "").split(",")[0].split(" ")[0]
        tail = mac[-5:].upper()
        return f"{maker} device {tail}" if maker and maker != "Private" else f"Unknown device {tail}"

    def effective_blocked(self, mac: str) -> tuple[bool, str | None]:
        dev = self.store.device(mac) or {}
        if self.kick_until.get(mac, 0) > time.time():
            return True, "reconnect"
        if self.guest and self.guest.blocked(mac):
            return True, "guest"
        if dev.get("internet_blocked"):
            quarantined = not dev.get("approved") and self.store.settings.get("quarantine_new_devices")
            return True, "quarantine" if quarantined else "manual"
        if schedule_active(dev.get("schedule", {})):
            return True, "schedule"
        if self.paused.get(mac, 0) > time.time():
            return True, "qos_pause"
        return False, None

    def _arp_lookup(self, ip: str) -> str | None:
        """Home Assistant's own ARP table: catches devices the router hasn't reported yet."""
        now = time.time()
        if now - self._arp_ts > 15:
            self._arp_ts = now
            table: dict[str, str] = {}
            try:
                with open("/proc/net/arp", encoding="ascii") as fh:
                    for line in fh.readlines()[1:]:
                        parts = line.split()
                        if len(parts) >= 4 and parts[3] != "00:00:00:00:00:00" and parts[2] != "0x0":
                            table[parts[0]] = classify.normalize_mac(parts[3])
            except OSError:
                pass
            self._arp = table
        return self._arp.get(ip)

    def client_for_ip(self, ip: str) -> tuple[str | None, dict | None]:
        mac = self.ip_map.get(ip)
        if not mac:
            mac = self._arp_lookup(ip)
            if mac:
                self.ip_map[ip] = mac
                if self.store.device(mac) is None:
                    category, vendor = classify.classify_device(mac, None)
                    dev, _ = self.store.ensure_device(mac, category=category, vendor=vendor)
                    dev["last_ip"] = ip
                    dev["last_seen"] = time.time()
                    self.store.save()
        if not mac:
            label = f"Tailscale {ip}" if ip.startswith("100.") else ip
            return None, {"name": label}
        dev = dict(self.store.device(mac) or {})
        dev["hostname"] = self.live.get(mac, {}).get("hostname") or dev.get("hostname")
        blocked, _ = self.effective_blocked(mac)
        dev["internet_blocked"] = blocked
        return mac, dev

    # -- view models --------------------------------------------------------
    def device_view(self, mac: str, usage: dict | None = None) -> dict[str, Any]:
        dev = self.store.device(mac) or {}
        live = self.live.get(mac, {})
        blocked, reason = self.effective_blocked(mac)
        u = (usage or {}).get(mac, {})
        b = brands.brand_for(dev.get("vendor"))
        return {
            "mac": mac,
            "name": self.display_name(mac),
            "brand": b["brand"],
            "brand_color": b["color"],
            "brand_mono": brands.monogram(b["brand"]),
            "oui": mac[:8].upper(),
            "category_locked": bool(dev.get("category_locked")),
            "custom_name": dev.get("name"),
            "hostname": live.get("hostname") or dev.get("hostname"),
            "vendor": dev.get("vendor"),
            "category": dev.get("category") or "other",
            "priority": dev.get("priority", "normal"),
            "approved": dev.get("approved", False),
            "online": live.get("online", False),
            "ip": live.get("ip") or dev.get("last_ip"),
            "down_mbps": live.get("down_mbps", 0) if live.get("online") else 0,
            "up_mbps": live.get("up_mbps", 0) if live.get("online") else 0,
            "connection": live.get("connection"),
            "signal": live.get("signal"),
            "online_time": live.get("online_time"),
            "node": live.get("node"),
            "ap": live.get("ap") or live.get("node"),
            "dns_status": self.appblock.dns_status(mac) if self.appblock else None,
            "reconnected": (self.appblock.kicked.get(mac) if self.appblock else None),
            "where": self.homemap.where(mac) if self.homemap else None,
            "first_seen": dev.get("first_seen"),
            "last_seen": dev.get("last_seen"),
            "random_mac": classify.is_randomized_mac(mac),
            "vpn": dev.get("vpn") if dev.get("vpn") in self._vpn_ids() else None,
            "vpn_name": self._vpn_name(dev.get("vpn")),
            "vpn_seen": (self.vpn.status.get(dev.get("vpn") or "", {}).get("devices_seen", {}).get(mac)
                         if self.vpn else None),
            "internet_blocked": dev.get("internet_blocked", False),
            "blocked": blocked,
            "blocked_reason": reason,
            "throttled": mac in self.throttled,
            "blocked_categories": dev.get("blocked_categories", []),
            "port_blocks": dev.get("port_blocks", []),
            "adblock": dev.get("adblock", True),
            "schedule": dev.get("schedule"),
            "notes": dev.get("notes", ""),
            "today_down_mb": u.get("down_mb", 0),
            "today_up_mb": u.get("up_mb", 0),
        }

    def _net_summary(self) -> dict[str, Any] | None:
        if not self.netdiag:
            return None
        last = self.netdiag.speed_history(days=60, limit=1)
        return {"status": self.netdiag.status, "last_speedtest": last[0] if last else None,
                "running": self.netdiag.speed_running, "progress": self.netdiag.speed_progress}

    def _vpn_ids(self) -> set[str]:
        return set(self.vpn.profiles) if self.vpn else set()

    def _vpn_name(self, pid: str | None) -> str | None:
        if not pid or not self.vpn or pid not in self.vpn.profiles:
            return None
        return self.vpn.profiles[pid]["name"]

    def devices(self) -> list[dict[str, Any]]:
        usage = self.store.usage_today()
        out = [self.device_view(mac, usage) for mac in self.store.state["devices"]]
        out.sort(key=lambda d: (not d["online"], -(d["down_mbps"] + d["up_mbps"]), d["name"].lower()))
        return out

    def capabilities(self) -> set[str]:
        caps: set[str] = set()
        for d in self.drivers:
            caps |= d.capabilities
        return caps

    def security(self) -> dict[str, Any]:
        s = self.store.settings
        score = 100
        items: list[dict[str, Any]] = []

        def add(ok: bool, title: str, detail: str, weight: int, fix: str | None = None):
            nonlocal score
            if not ok:
                score -= weight
            items.append({"ok": ok, "title": title, "detail": detail, "fix": fix})

        dns_ok = bool(self.dns and self.dns.running)
        add(dns_ok, "DNS shield active", "All lookups filtered for ads and threats" if dns_ok else
            (self.dns.error if self.dns and self.dns.error else "DNS shield is not running"), 25)
        seen = sum(1 for _ in self.ip_map)
        via = len({e["ip"] for e in list(self.dns.log)[-300:]}) if self.dns else 0
        add(not dns_ok or via >= max(1, seen // 3) or seen == 0, "Devices use the shield",
            f"{via} devices queried the shield recently" if via else
            "No devices are using the shield yet - set your router's DHCP DNS to " + (self.local_ip or "Home Assistant's IP"),
            15, "dns_setup")
        add(s.get("adblock_enabled", True), "Ad & tracker blocking", "On" if s.get("adblock_enabled", True) else "Off", 5, "adblock")
        add(s.get("block_doh", True), "DNS bypass protection", "Stops apps sneaking around the filter with DoH", 5, "block_doh")
        add(s.get("quarantine_new_devices") or s.get("alert_new_devices"), "New device alerts",
            "Quarantine on" if s.get("quarantine_new_devices") else ("Alerts on" if s.get("alert_new_devices") else "Off"), 5)
        unapproved = [d for d in self.store.state["devices"].values() if not d.get("approved")]
        add(len(unapproved) == 0, "All devices reviewed",
            f"{len(unapproved)} device(s) not yet approved" if unapproved else "Every device is known", min(15, 3 * len(unapproved)), "review")
        threats = [e for e in self.store.events(200) if e["kind"] in ("threat", "dga") and time.time() - e["ts"] < 86400]
        add(not threats, "No threats in 24h", f"{len(threats)} threat event(s)" if threats else "Clean", min(30, 10 * len(threats)))
        routers_ok = bool(self.drivers) and all(d.online for d in self.drivers)
        add(routers_ok, "Routers reachable", "All connected" if routers_ok else
            ("Sign in to your Cudy router" if not self.drivers else "A router is offline"), 10, "router")
        warn = [w for d in self.drivers for w in d.info.get("warnings", [])]
        for w in warn:
            items.append({"ok": False, "title": "Router setting", "detail": w, "fix": None})
        return {"score": max(0, score), "items": items}

    def _usage_summary(self):
        if not self.flows:
            return None
        now = time.time()
        if now - getattr(self, "_usage_ts", 0) > 30:
            try:
                u = self.flows.usage(None, 1, limit=3)
                self._usage_cache = {"total_minutes": u["total_minutes"], "apps": u["apps"]}
            except Exception:  # noqa: BLE001
                self._usage_cache = None
            self._usage_ts = now
        return getattr(self, "_usage_cache", None)

    def overview(self) -> dict[str, Any]:
        devs = self.devices()
        online = [d for d in devs if d["online"]]
        by_cat: dict[str, dict[str, Any]] = {}
        for d in online:
            c = by_cat.setdefault(d["category"], {"category": d["category"], "label": classify.DEVICE_CATEGORIES.get(d["category"], "Other"),
                                                   "count": 0, "down": 0.0, "up": 0.0, "today_mb": 0.0})
            c["count"] += 1
            c["down"] += d["down_mbps"]
            c["up"] += d["up_mbps"]
        usage = self.store.usage_today()
        for d in devs:
            c = by_cat.get(d["category"])
            if c is not None:
                c["today_mb"] += usage.get(d["mac"], {}).get("down_mb", 0) + usage.get(d["mac"], {}).get("up_mb", 0)
        for c in by_cat.values():
            c["down"], c["up"], c["today_mb"] = round(c["down"], 2), round(c["up"], 2), round(c["today_mb"], 1)
        down = round(sum(d["down_mbps"] for d in online), 2)
        up = round(sum(d["up_mbps"] for d in online), 2)
        return {
            "down_mbps": down, "up_mbps": up, "wan_down": self.wan_down, "wan_up": self.wan_up,
            "online": len(online), "known": len(devs),
            "new_devices": [d for d in devs if not d["approved"]][:10],
            "top": sorted(online, key=lambda d: -(d["down_mbps"] + d["up_mbps"]))[:5],
            "categories": sorted(by_cat.values(), key=lambda c: -(c["down"] + c["up"])),
            "traffic_categories": self.store.dns_breakdown(None, 1),
            "routers": [d.describe() for d in self.drivers],
            "router_setup_needed": not self.drivers and not self.options.get("demo_mode"),
            "security": self.security(),
            "dns": self.dns.stats() if self.dns else None,
            "events": self.store.events(8),
            "history": list(self.totals),
            "poll_seconds": self.current_interval(),
            "qos": {"congested": self.congested_since is not None and time.time() - self.congested_since >= 6, "log": list(self.qos_log)[-10:],
                    "throttled": [{"mac": m, "name": self.display_name(m), "kbit": v[0], "until": v[1]} for m, v in self.throttled.items()],
                    "paused": [{"mac": m, "name": self.display_name(m), "until": t} for m, t in self.paused.items() if t > time.time()]},
            "capabilities": sorted(self.capabilities()),
            "vpns": self.vpn.list() if self.vpn else [],
            "net": self._net_summary(),
            "iot": ({k: v for k, v in self.watch.overview().items() if k != "devices"} if self.watch else None),
            "alarm": self.alarm.summary() if self.alarm else None,
            "guest": self.guest.summary() if self.guest else None,
            "usage": self._usage_summary(),
            "wan_active": (self.wan.public(self.store.state["wan_active"])["name"]
                           if self.wan and self.store.state.get("wan_active") in self.wan.profiles else None),
            "local_ip": self.local_ip,
            "demo": bool(self.options.get("demo_mode")),
        }

    async def set_drivers(self, drivers: list[RouterDriver]) -> None:
        """Swap the router connections at runtime (after a login change in the app)."""
        old = self.drivers
        self.drivers = drivers
        for drv in old:
            try:
                await drv.close()
            except Exception:  # noqa: BLE001
                pass
        self._was_online = {}
        self.local_ip = _local_ip_towards(drivers[0].host if drivers else (default_gateway() or "")) or self.local_ip
        if self.vpn:
            self.vpn._sig.clear()
        asyncio.ensure_future(self.poll_once())

    # -- main loop ----------------------------------------------------------
    async def run(self) -> None:
        last_slow = 0.0
        last_purge = 0.0
        while True:
            started = time.time()
            try:
                await self.poll_once()
            except Exception:  # noqa: BLE001
                _LOGGER.exception("Poll failed")
            if self.vpn:
                try:
                    await self.vpn.reconcile()
                except Exception:  # noqa: BLE001
                    _LOGGER.exception("VPN reconcile failed")
            if started - last_slow >= 30:
                last_slow = started
                if self.dns:
                    self.store.record_dns(self.dns.drain_counts())
                self.store.flush()
                ov = self.overview()
                asyncio.ensure_future(self.ha.publish_state({
                    "down_mbps": ov["down_mbps"], "up_mbps": ov["up_mbps"], "online": ov["online"],
                    "dns_blocked": self.dns.blocked if self.dns else 0, "score": ov["security"]["score"]}))
            if started - last_purge >= 6 * 3600:
                last_purge = started
                days = int(self.store.settings.get("retention_days", 730))
                removed = await asyncio.get_running_loop().run_in_executor(None, self.store.purge, days)
                if self.netdiag:
                    self.netdiag.purge(days)
                if self.flows:
                    self.flows.purge(days)
                _LOGGER.info("Retention %d days, purged %s", days, removed)
            # Sleep in short steps so opening the app switches to live speed at once.
            while time.time() - started < self.current_interval():
                await asyncio.sleep(0.5)

    def current_interval(self) -> float:
        """Fast while someone has the app open, gentle on the router otherwise."""
        if self.subscribers:
            return max(1.0, float(self.store.settings.get("live_poll_seconds", 2)))
        return float(self.interval)

    async def poll_once(self) -> None:
        samples: dict[str, ClientSample] = {}
        for drv in self.drivers:
            try:
                if not drv.online:
                    await drv.connect()
                for s in await drv.poll():
                    prev = samples.get(s.mac)
                    if prev is None or (s.down_mbps + s.up_mbps) > (prev.down_mbps + prev.up_mbps):
                        if prev and not s.hostname:
                            s.hostname = prev.hostname
                        samples[s.mac] = s
                drv.last_error = None
                if self._was_online.get(drv.name) is False:
                    self.alert("info", "router", f"{drv.name} is back online", f"Reconnected to {drv.host}.")
                self._was_online[drv.name] = True
            except Exception as err:  # noqa: BLE001
                drv.online = False
                drv.last_error = str(err) or err.__class__.__name__
                _LOGGER.warning("Router %s: %s", drv.name, drv.last_error)
                if self._was_online.get(drv.name, True) and not self._throttle_key(f"router:{drv.name}", 900):
                    self.alert("warning", "router", f"Can't reach {drv.name}", drv.last_error)
                self._was_online[drv.name] = False

        now = time.time()
        settings = self.store.settings
        changed = False
        for mac, s in samples.items():
            category, vendor = classify.classify_device(mac, s.hostname)
            dev, created = self.store.ensure_device(mac, category=category, vendor=vendor, hostname=s.hostname)
            if created:
                changed = True
                guest_on = bool(self.guest and self.guest.g["enabled"])
                if settings.get("quarantine_new_devices") and not guest_on:
                    dev["internet_blocked"] = True
                if settings.get("alert_new_devices", True) or settings.get("quarantine_new_devices"):
                    bits = [vendor or "Unknown maker", s.connection or "", s.ip or ""]
                    if classify.is_randomized_mac(mac):
                        bits.append("private Wi-Fi address")
                    action = " It has been quarantined until you approve it." if settings.get("quarantine_new_devices") else ""
                    self.alert("warning", "new_device", f"New device: {s.hostname or mac}",
                               " · ".join(b for b in bits if b) + "." + action, mac)
            if s.hostname and dev.get("hostname") != s.hostname:
                dev["hostname"] = s.hostname
                changed = True
            if vendor and dev.get("vendor") != vendor:
                dev["vendor"] = vendor  # manufacturer from the MAC address (IEEE registry)
                changed = True
            if "category_locked" not in dev:
                # Devices from before 0.4.0: keep a type that looks hand-picked.
                dev["category_locked"] = (not created and dev.get("category") not in (None, "other", "phone", category))
            if not dev.get("category_locked") and dev.get("category") != category:
                dev["category"] = category  # auto-detected; stops once you pick a type yourself
                changed = True
            if s.internet_allowed is False and mac not in self._applied_block and not dev.get("internet_blocked") \
                    and not self.effective_blocked(mac)[0]:
                # Blocked in the router's own app/UI: adopt it instead of undoing it.
                dev["internet_blocked"] = True
                self._applied_block[mac] = True
                changed = True
            dev["last_seen"] = now
            dev["last_ip"] = s.ip
            self.live[mac] = {**s.__dict__, "online": True, "seen": now}
            if self.guest:
                self.guest.consider(mac, dev)
            if s.ip:
                self.ip_map[s.ip] = mac
        for mac, live in self.live.items():
            if mac not in samples and now - live.get("seen", 0) > max(30.0, self.interval * 2.5):
                live["online"] = False
        if changed:
            self.store.save()

        online = [m for m, l in self.live.items() if l.get("online")]
        tot_down = sum(self.live[m]["down_mbps"] for m in online)
        tot_up = sum(self.live[m]["up_mbps"] for m in online)
        self.totals.append({"t": int(now), "down": round(tot_down, 2), "up": round(tot_up, 2)})
        elapsed = min(60.0, now - self._last_poll) if self._last_poll else self.current_interval()
        self._last_poll = now
        self.store.record_traffic([(m, self.live[m]["down_mbps"], self.live[m]["up_mbps"]) for m in online
                                   if self.live[m]["down_mbps"] or self.live[m]["up_mbps"]], elapsed)

        self._check_hogs(online, now)
        self._qos(online, tot_down, now)
        await self.enforce()
        self.broadcast({"type": "tick", "t": int(now), "down": round(tot_down, 2), "up": round(tot_up, 2),
                        "online": len(online),
                        "devices": {m: [round(self.live[m]["down_mbps"], 2), round(self.live[m]["up_mbps"], 2)] for m in online}})

    def _check_hogs(self, online: list[str], now: float) -> None:
        s = self.store.settings
        thr = float(s.get("hog_threshold_mbps", 40))
        sustain = float(s.get("hog_sustain_seconds", 120))
        for mac in online:
            rate = self.live[mac]["down_mbps"] + self.live[mac]["up_mbps"]
            if rate >= thr:
                since = self.hog_since.setdefault(mac, now)
                if now - since >= sustain and not self._throttle_key(f"hog:{mac}", 3600):
                    name = self.display_name(mac)
                    pct = rate / self.wan_down * 100 if self.wan_down else 0
                    self.alert("warning", "bandwidth", f"{name} is using a lot of bandwidth",
                               f"{rate:.0f} Mbit/s for {int((now - since) // 60)} min (~{pct:.0f}% of your line).", mac)
            else:
                self.hog_since.pop(mac, None)

    def _qos(self, online: list[str], tot_down: float, now: float) -> None:
        s = self.store.settings
        for mac, (_, until) in list(self.throttled.items()):
            if until <= now:
                self.throttled.pop(mac)
                self.qos_log.append({"ts": now, "msg": f"Released throttle on {self.display_name(mac)}"})
        for mac, until in list(self.paused.items()):
            if until <= now:
                self.paused.pop(mac)
                self.qos_log.append({"ts": now, "msg": f"Resumed {self.display_name(mac)}"})
        if not s.get("qos_enabled", True) or not self.wan_down:
            self.congested_since = None
            return
        limit = self.wan_down * float(s.get("qos_congestion_pct", 85)) / 100
        if tot_down < limit:
            self.congested_since = None
            return
        if self.congested_since is None:
            self.congested_since = now
        if now - self.congested_since < 6:  # must stay full for a few seconds, not one spike
            return
        # Someone important is active? Only rebalance if a critical/high device is online and using it,
        # or if total is pegged; always prefer lowest priority, biggest user.
        cands = []
        for mac in online:
            dev = self.store.device(mac) or {}
            pr = dev.get("priority", "normal")
            if pr in ("critical", "high") or mac in self.throttled or mac in self.paused:
                continue
            rate = self.live[mac]["down_mbps"]
            if rate >= self.wan_down * 0.15:
                cands.append((PRIORITY_RANK[pr], -rate, mac, rate))
        if not cands:
            return
        # Only rebalance in favour of someone more important: a candidate is limited only if a
        # higher-priority device is actively using the line right now.
        active_ranks = [PRIORITY_RANK[(self.store.device(m) or {}).get("priority", "normal")]
                        for m in online if self.live[m]["down_mbps"] + self.live[m]["up_mbps"] >= 1]
        best_active = min(active_ranks, default=PRIORITY_RANK["normal"])
        cands = [c for c in cands if c[0] > best_active]
        if not cands:
            if not self._throttle_key("qos:saturated", 1800):
                self.qos_log.append({"ts": now, "msg": "Line is full but every heavy user has equal priority - nothing to rebalance"})
            return
        cands.sort()
        lowest = cands[0][0]
        cands = [c for c in cands if c[0] == lowest]
        action = s.get("qos_action", "notify")
        caps = self.capabilities()
        hold = float(s.get("qos_pause_minutes", 5)) * 60
        projected = tot_down
        for _, _, mac, rate in cands:
            if projected < limit:
                break
            name = self.display_name(mac)
            if action == "throttle" and "throttle" in caps:
                kbit = int(self.wan_down * float(s.get("qos_throttle_pct", 25)) / 100 * 1000)
                self.throttled[mac] = (kbit, now + hold)
                projected -= rate - kbit / 1000
                msg = f"Throttled {name} to {kbit / 1000:.0f} Mbit/s for {hold / 60:.0f} min"
            elif action == "pause" and "block_internet" in caps:
                self.paused[mac] = now + hold
                projected -= rate
                msg = f"Paused {name} for {hold / 60:.0f} min"
            else:
                msg = f"{name} is using {rate:.0f} Mbit/s while the line is congested"
                projected -= rate
            self.qos_log.append({"ts": now, "msg": msg, "mac": mac})
            if not self._throttle_key(f"qos:{mac}", 900):
                self.alert("info" if action != "notify" else "warning", "qos", "Network congested", msg, mac)

    # -- enforcement --------------------------------------------------------
    def loop_task(self, coro) -> None:
        t = asyncio.ensure_future(coro)
        self._tasks.add(t)
        t.add_done_callback(self._tasks.discard)

    def firewall_plan(self) -> FirewallPlan:
        plan = FirewallPlan(dns_ip=self.local_ip)
        if self.appblock:
            plan.app_blocks = dict(self.appblock.ip_blocks)
        for mac, dev in self.store.state["devices"].items():
            live = self.live.get(mac, {})
            ip = live.get("ip") or dev.get("last_ip")
            blocked, _ = self.effective_blocked(mac)
            if blocked:
                plan.blocked.append((mac, ip))
            if ip:
                if live.get("online"):
                    plan.accounting_ips.append(ip)
                if dev.get("port_blocks"):
                    plan.port_blocks[ip] = list(dev["port_blocks"])
                if mac in self.throttled:
                    plan.throttles[ip] = self.throttled[mac][0]
        return plan

    async def enforce(self) -> None:
        plan = None
        for drv in self.drivers:
            if not drv.online:
                continue
            if "port_block" in drv.capabilities or "throttle" in drv.capabilities:
                plan = plan or self.firewall_plan()
                ok, msg = await drv.apply_firewall(plan)
                if not ok:
                    _LOGGER.warning("Firewall apply on %s failed: %s", drv.name, msg)
                continue
            if "vpn_builtin" in drv.capabilities and self.vpn:
                await self._enforce_builtin_vpn(drv)
            if "block_internet" not in drv.capabilities:
                continue
            for mac, live in self.live.items():
                if not live.get("online") or live.get("node") != drv.name:
                    continue
                want_blocked, _ = self.effective_blocked(mac)
                allowed = live.get("internet_allowed")
                if allowed is None:  # page didn't expose the toggle: trust what we last applied
                    allowed = not self._applied_block.get(mac, False)
                if allowed == (not want_blocked):
                    continue
                if time.time() - self._enforce_attempt.get(mac, 0) < 30:
                    continue
                self._enforce_attempt[mac] = time.time()
                ok, msg = await drv.set_internet(mac, live.get("ip"), not want_blocked)
                if ok:
                    live["internet_allowed"] = not want_blocked
                    self._applied_block[mac] = want_blocked
                else:
                    _LOGGER.warning("Could not %s %s: %s", "block" if want_blocked else "unblock", mac, msg)

    async def _enforce_builtin_vpn(self, drv: RouterDriver) -> None:
        builtin = {pid for pid, p in self.vpn.profiles.items() if p["location"] == "builtin" and p.get("enabled", True)}
        for mac, live in self.live.items():
            if not live.get("online") or live.get("node") != drv.name or live.get("vpn_enabled") is None:
                continue
            dev = self.store.device(mac) or {}
            want = dev.get("vpn") in builtin
            if bool(live["vpn_enabled"]) == want:
                continue
            if time.time() - self._enforce_attempt.get(f"vpn:{mac}", 0) < 30:
                continue
            self._enforce_attempt[f"vpn:{mac}"] = time.time()
            ok, msg = await drv.set_builtin_vpn(mac, want)
            if ok:
                live["vpn_enabled"] = want
            else:
                _LOGGER.warning("Cudy VPN toggle for %s failed: %s", mac, msg)

    async def enforce_now(self, mac: str | None = None) -> None:
        if mac:
            self._enforce_attempt.pop(mac, None)
            self._enforce_attempt.pop(f"vpn:{mac}", None)
        await self.enforce()
        if self.vpn:
            await self.vpn.reconcile()
