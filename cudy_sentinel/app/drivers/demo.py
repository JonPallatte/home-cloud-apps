"""Simulated router so the UI can be explored without real hardware."""

from __future__ import annotations

import math
import random
import time
from typing import Any

from .base import ClientSample, FirewallPlan, RouterDriver

DEMO_DEVICES = [
    ("a4:83:e7:11:22:01", "Alex-iPhone", "5G", 6),
    ("f0:18:98:33:44:02", "Sam-iPhone", "5G", 4),
    ("3c:22:fb:55:66:03", "Alex-MacBook-Pro", "5G", 9),
    ("00:d9:d1:aa:bb:04", "PS5", "Wired", 8),
    ("3c:22:fb:12:34:05", "Living-Room-AppleTV", "5G", 12),
    ("24:0a:c4:01:02:06", "shelly-plug-geyser", "2.4G", 0.02),
    ("24:0a:c4:01:02:07", "esp-aircon-lounge", "2.4G", 0.01),
    ("bc:ad:28:9a:8b:08", "Hikvision-Gate-Cam", "Wired", 4),
    ("b8:27:eb:44:55:09", "homeassistant", "Wired", 1.5),
    ("24:0a:c4:77:88:10", "LuxPower-Dongle", "2.4G", 0.05),
    ("84:28:59:13:57:11", "Echo-Kitchen", "2.4G", 0.3),
    ("ac:5a:f0:24:68:12", "LG-webOS-TV", "5G", 5),
    ("80:af:ca:10:20:13", "Cudy-Mesh-Bedroom", "Wired", 0.1),
    ("da:7c:02:9e:1f:14", "Pixel-Guest", "5G", 3),
    ("1c:90:ff:aa:01:20", "Aquarium-Heater-Plug", "2.4G", 0.01),
    ("1c:90:ff:aa:01:21", "Aquarium-Pump-Plug", "2.4G", 0.01),
    ("f0:f6:c1:3a:2b:22", "Sonos-Lounge", "5G", 1.2),
]
FLAKY = "1c:90:ff:aa:01:21"  # demo: the pump plug drops off after 2 minutes to show offline alerts
LATE_DEVICE = ("2e:51:7a:c3:d4:99", None, "2.4G", 2)
GUEST_DEVICES = [("6a:12:9c:44:5e:31", "Sarahs-iPhone", "5G", 1.5), ("72:0b:31:8d:e2:32", "Galaxy-S24", "5G", 2.2)]
GUEST_SINCE: float | None = None  # demo: guests start arriving after guest mode is switched on
_INDEX = {m: i for i, (m, *_rest) in enumerate(DEMO_DEVICES + [LATE_DEVICE] + GUEST_DEVICES)}


class DemoDriver(RouterDriver):
    kind = "demo"
    capabilities = {"block_internet", "port_block", "throttle", "reboot", "per_device_speed", "mesh", "vpn_builtin"}

    def __init__(self, cfg: dict[str, Any]) -> None:
        super().__init__(cfg)
        self.start = time.time()
        self.blocked: set[str] = set()
        self.throttles: dict[str, int] = {}
        self.vpn_on: set[str] = set()
        self.info = {
            "model": "Cudy WR3000 (demo)",
            "system": {"firmware": "2.3.9-20251020", "uptime": "6 days"},
            "wan": {"public_ip": "102.66.10.24", "protocol": "DHCP"},
            "vpn": {"status": "Connected", "protocol": "WireGuard", "server": "za.surfshark.com"},
            "mesh_nodes": [dict(n, firmware="2.3.9") for n in DEMO_MESH],
        }
        self.main_ap_name = "Lounge"

    async def connect(self) -> None:
        self.online = True

    async def read_conntrack(self) -> str | None:
        """Fake connection table, so ports and the usage tracker have data in demo mode."""
        ct = self.__dict__.setdefault("_ct", {})
        lines = []
        slot = int(time.time() // 420)                 # each device changes activity every 7 minutes
        for mac, host, _conn, base in DEMO_DEVICES:
            ip = f"192.168.10.{100 + _INDEX[mac]}"
            kind = _demo_kind(host)
            acts = DEMO_ACTIVITY[kind]
            idle = (slot + _INDEX[mac]) % 5 == 4 and kind not in ("camera", "iot")
            act = list(acts[(slot + _INDEX[mac]) % len(acts)])
            if kind == "tv" and "lg" in (host or "").lower():
                act += ["ACR", "ADHTTP"]          # the TV quietly reports what's on screen
            for j, target in enumerate(act):
                if target == "ACR":
                    key = (mac, "34.120.1.10", 443)
                    up, down = ct.get(key, (0, 0))
                    ct[key] = (up + random.randint(120_000, 260_000), down + random.randint(8_000, 20_000))
                    lines.append(f"ipv4 2 tcp 6 300 ESTABLISHED src={ip} dst=34.120.1.10 sport=44321 dport=443 packets=1 bytes={ct[key][0]} "
                                 f"src=34.120.1.10 dst=41.1.1.1 sport=443 dport=44321 packets=1 bytes={ct[key][1]} mark=0 use=1")
                    continue
                if target == "ADHTTP":
                    key = (mac, "34.120.1.12", 80)
                    up, down = ct.get(key, (0, 0))
                    ct[key] = (up + random.randint(4_000, 9_000), down + random.randint(1_000, 3_000))
                    lines.append(f"ipv4 2 tcp 6 300 ESTABLISHED src={ip} dst=34.120.1.12 sport=44400 dport=80 packets=1 bytes={ct[key][0]} "
                                 f"src=34.120.1.12 dst=41.1.1.1 sport=80 dport=44400 packets=1 bytes={ct[key][1]} mark=0 use=1")
                    continue
                if target == "UDP3074":
                    rip, proto, dport = "45.60.1.20", "udp", 3074
                else:
                    rip, proto, dport = _BY_DOMAIN[target], "tcp", 443
                key = (mac, rip, dport)
                rate = 0 if idle else max(0.02, base) * 1e6 / 8 * 10 * (0.6 if j else 1) * random.uniform(0.5, 1.2)
                up, down = ct.get(key, (0, 0))
                ct[key] = (up + int(rate * 0.08), down + int(rate))
                sport = 40000 + (hash(key) % 20000)
                lines.append(f"ipv4 2 {proto} {6 if proto == 'tcp' else 17} 300 {'ESTABLISHED ' if proto == 'tcp' else ''}"
                             f"src={ip} dst={rip} sport={sport} dport={dport} packets=1 bytes={ct[key][0]} "
                             f"src={rip} dst=41.1.1.1 sport={dport} dport={sport} packets=1 bytes={ct[key][1]} mark=0 use=1")
        return "\n".join(lines)

    async def poll(self) -> list[ClientSample]:
        t = time.time() - self.start
        devices = list(DEMO_DEVICES)
        if t > 45:
            devices.append(LATE_DEVICE)
        out = []
        if t > 120:
            devices = [d for d in devices if d[0] != FLAKY]
        if GUEST_SINCE:
            devices += GUEST_DEVICES[: min(len(GUEST_DEVICES), int((time.time() - GUEST_SINCE) // 15))]
        for i, (mac, host, conn, base) in enumerate(devices):
            ip = f"192.168.10.{100 + _INDEX.get(mac, i)}"
            wave = 0.5 + 0.5 * math.sin(t / (20 + i * 3) + i)
            down = base * (0.25 + wave) * random.uniform(0.8, 1.2)
            if host == "PS5" and (t // 90) % 2 == 1:
                down = 78 * random.uniform(0.9, 1.1)  # big game download every other 90s
            if mac in self.blocked:
                down = 0
            if ip in self.throttles:
                down = min(down, self.throttles[ip] / 1000)
            up = down * random.uniform(0.05, 0.25)
            out.append(ClientSample(
                mac=mac, ip=ip, hostname=host, down_mbps=round(down, 2), up_mbps=round(up, 2),
                connection=conn, signal=None if conn == "Wired" else f"-{random.randint(42, 70)} dBm",
                online_time=f"{int(t // 60)}m", internet_allowed=mac not in self.blocked, node=self.name,
                ap=_demo_ap(host, _INDEX.get(mac, 0)),
                vpn_enabled=mac in self.vpn_on,
            ))
        return out

    async def set_internet(self, mac: str, ip: str | None, allowed: bool) -> tuple[bool, str]:
        (self.blocked.discard if allowed else self.blocked.add)(mac)
        return True, "ok"

    async def apply_firewall(self, plan: FirewallPlan) -> tuple[bool, str]:
        self.blocked = {m for m, _ in plan.blocked}
        self.throttles = dict(plan.throttles)
        return True, "applied"

    async def read_wan(self) -> dict[str, Any]:
        return dict(getattr(self, "_wan", {"type": "pppoe", "username": "user@myisp.co.za", "password": "demo-secret",
                                          "ipaddr": "", "netmask": "", "gateway": "", "dns": "", "service": "", "vlan": ""}))

    async def set_wan(self, profile: dict[str, Any]) -> tuple[bool, str]:
        self._wan = {k: profile.get(k, "") for k in ("type", "username", "password", "ipaddr", "netmask", "gateway", "dns", "service", "vlan")}
        return True, "Configuration applied."

    async def set_builtin_vpn(self, mac: str, enabled: bool) -> tuple[bool, str]:
        (self.vpn_on.add if enabled else self.vpn_on.discard)(mac)
        return True, "ok"

    async def reboot(self) -> tuple[bool, str]:
        return True, "Demo router pretends to reboot"


# Demo connection tracking: public addresses for a few services, and what each device "does".
DEMO_REMOTES = {
    "157.240.1.35": "graph.facebook.com", "157.240.1.60": "web.whatsapp.com", "157.240.1.63": "i.instagram.com",
    "35.186.224.25": "api.spotify.com", "142.250.74.14": "www.youtube.com", "142.250.74.15": "googlevideo.com",
    "23.246.2.14": "nflxvideo.net", "23.246.2.15": "www.netflix.com", "104.18.2.1": "showmax.com",
    "52.94.236.248": "teams.microsoft.com", "160.79.104.10": "claude.ai", "140.82.121.4": "github.com",
    "23.32.10.5": "np.playstation.net", "23.32.10.6": "playstation.net", "13.33.1.1": "epicgames.com",
    "161.117.1.2": "hik-connect.com", "3.121.1.1": "a1.tuyaeu.com", "17.253.1.1": "gateway.icloud.com",
    "104.244.42.1": "x.com", "52.22.1.1": "www.tiktok.com",
    "34.120.1.10": "lgtvsdp.com", "34.120.1.11": "alphonso.tv", "34.120.1.12": "info.lgsmartad.com",
}
_BY_DOMAIN = {v: k for k, v in DEMO_REMOTES.items()}
DEMO_ACTIVITY = {
    "phone": [["web.whatsapp.com", "i.instagram.com"], ["www.youtube.com", "googlevideo.com"], ["www.tiktok.com"],
              ["api.spotify.com", "web.whatsapp.com"], ["x.com", "graph.facebook.com"]],
    "computer": [["teams.microsoft.com", "claude.ai"], ["github.com", "claude.ai"], ["www.youtube.com", "googlevideo.com"]],
    "console": [["np.playstation.net", "UDP3074"], ["epicgames.com", "UDP3074"], ["playstation.net"]],
    "tv": [["nflxvideo.net", "www.netflix.com"], ["showmax.com"], ["googlevideo.com", "www.youtube.com"]],
    "camera": [["hik-connect.com"]], "iot": [["a1.tuyaeu.com"]],
}


DEMO_MESH = [{"mac": "80:af:ca:10:20:31", "name": "Upstairs", "model": "Cudy M1800", "status": "online", "ip": "192.168.10.2"},
             {"mac": "80:af:ca:10:20:32", "name": "Garage", "model": "Cudy M1200", "status": "online", "ip": "192.168.10.3"}]


def _demo_ap(host: str | None, idx: int) -> str:
    h = (host or "").lower()
    if any(k in h for k in ("cam-garage", "driveway", "pump", "heater", "aquarium")):
        return "Garage"
    if any(k in h for k in ("ps5", "macbook", "sam-", "bedroom", "pixel")):
        return "Upstairs"
    return "Lounge"


def _demo_kind(host: str | None) -> str:
    h = (host or "").lower()
    if "iphone" in h or "galaxy" in h or "pixel" in h:
        return "phone"
    if "macbook" in h:
        return "computer"
    if "ps5" in h:
        return "console"
    if "tv" in h:
        return "tv"
    if "cam" in h:
        return "camera"
    return "iot"


DEMO_LOOKUPS = {
    "phone": ["i.instagram.com", "graph.facebook.com", "web.whatsapp.com", "app-measurement.com", "api.spotify.com",
              "googleads.g.doubleclick.net", "www.tiktok.com", "gateway.icloud.com", "mask.icloud.com", "x.com"],
    "computer": ["github.com", "outlook.office365.com", "claude.ai", "www.google.com", "teams.microsoft.com",
                 "www.youtube.com", "googlevideo.com", "dns.google", "pagead2.googlesyndication.com", "mimecast.com"],
    "console": ["playstation.net", "np.playstation.net", "store.playstation.com", "rockstargames.com", "epicgames.com",
                "telemetry.playstation.net", "www.youtube.com"],
    "tv": ["www.netflix.com", "nflxvideo.net", "showmax.com", "googlevideo.com", "lgtvsdp.com", "alphonso.tv",
           "ngfts.lge.com", "info.lgsmartad.com", "lgtvsdp.com", "smartclip.net", "disneyplus.com"],
    "iot": ["a1.tuyaeu.com", "shelly.cloud", "time.google.com", "alexa.amazon.com", "luxpowertek.com"],
    "camera": ["hik-connect.com", "ezvizlife.com", "x7k2q9vbz3lpw8.com"],
    "server": ["github.com", "home-assistant.io", "nabu.casa", "registry-1.docker.io"],
}


async def demo_dns_loop(monitor) -> None:
    """Feed the DNS shield realistic lookups for the simulated devices."""
    import asyncio
    shield = monitor.dns
    if shield is None:
        return
    while True:
        for ip, mac in list(monitor.ip_map.items()):
            dev = monitor.store.device(mac) or {}
            pool = DEMO_LOOKUPS.get(dev.get("category") or "", DEMO_LOOKUPS["iot"])
            if dev.get("category") == "tv" and "lg" not in (dev.get("hostname") or "").lower():
                pool = [d for d in pool if "lg" not in d and "alphonso" not in d]   # only the LG set reports to LG
            for _ in range(random.randint(0, 3)):
                shield.account(random.choice(pool), 1, ip)
        await asyncio.sleep(3)
