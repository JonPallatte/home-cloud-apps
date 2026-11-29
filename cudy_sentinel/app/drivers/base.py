"""Driver interface shared by all router backends."""

from __future__ import annotations

from dataclasses import dataclass, field
from typing import Any

# Port/protocol based traffic types the firewall-capable drivers can block.
PORT_BLOCK_TYPES = {
    "torrent": {"label": "BitTorrent / P2P", "tcp": "6881-6999, 51413", "udp": "6881-6999, 51413"},
    "quic": {"label": "QUIC (HTTP/3)", "udp": "443"},
    "vpn": {"label": "VPN tunnels", "tcp": "1194, 1723", "udp": "1194, 51820, 500, 4500"},
    "remote_access": {"label": "Remote desktop / SSH out", "tcp": "22, 23, 3389, 5900"},
    "email_smtp": {"label": "Outbound mail (spam bots)", "tcp": "25, 465, 587"},
    "dns_bypass": {"label": "Force DNS through Sentinel", "special": True},
}


@dataclass
class ClientSample:
    mac: str
    ip: str | None = None
    hostname: str | None = None
    down_mbps: float = 0.0
    up_mbps: float = 0.0
    connection: str | None = None   # "2.4G", "5G", "Wired", ...
    signal: str | None = None
    online_time: str | None = None
    internet_allowed: bool | None = None
    vpn_enabled: bool | None = None   # Cudy built-in VPN toggle for this device
    node: str | None = None          # router (driver) that reported it - used for enforcement
    ap: str | None = None            # router or mesh satellite the device is actually connected to


@dataclass
class FirewallPlan:
    """Desired firewall state pushed to drivers that support it."""
    blocked: list[tuple[str, str | None]] = field(default_factory=list)       # (mac, ip)
    port_blocks: dict[str, list[str]] = field(default_factory=dict)            # ip -> [types]
    throttles: dict[str, int] = field(default_factory=dict)                    # ip -> kbit/s
    dns_ip: str | None = None
    accounting_ips: list[str] = field(default_factory=list)
    app_blocks: dict[str, list[str]] = field(default_factory=dict)             # device ip -> app server ips


class RouterDriver:
    kind = "base"
    capabilities: set[str] = set()

    def __init__(self, cfg: dict[str, Any]) -> None:
        self.cfg = cfg
        self.name = cfg.get("name") or cfg.get("host") or "Router"
        self.host = cfg.get("host", "")
        self.online = False
        self.last_error: str | None = None
        self.info: dict[str, Any] = {}

    async def connect(self) -> None:
        raise NotImplementedError

    async def poll(self) -> list[ClientSample]:
        raise NotImplementedError

    async def refresh_info(self) -> dict[str, Any]:
        return self.info

    async def set_internet(self, mac: str, ip: str | None, allowed: bool) -> tuple[bool, str]:
        return False, "Not supported by this router driver"

    async def apply_firewall(self, plan: FirewallPlan) -> tuple[bool, str]:
        return False, "Not supported by this router driver"

    async def set_builtin_vpn(self, mac: str, enabled: bool) -> tuple[bool, str]:
        return False, "Not supported by this router driver"

    async def read_wan(self) -> dict[str, Any]:
        """Current internet (WAN) connection settings, including the PPPoE login."""
        raise NotImplementedError("This router driver can't read the internet connection settings")

    async def set_wan(self, profile: dict[str, Any]) -> tuple[bool, str]:
        return False, "This router driver can't change the internet connection"

    async def reboot(self) -> tuple[bool, str]:
        return False, "Not supported by this router driver"

    async def close(self) -> None:
        return None

    def describe(self) -> dict[str, Any]:
        return {
            "name": self.name,
            "host": self.host,
            "kind": self.kind,
            "online": self.online,
            "error": self.last_error,
            "capabilities": sorted(self.capabilities),
            "info": self.info,
        }
