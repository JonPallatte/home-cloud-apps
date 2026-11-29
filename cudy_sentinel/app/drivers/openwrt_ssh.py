"""Driver for Cudy routers flashed with OpenWrt, controlled over SSH.

Gives the full feature set: real byte counters per device (nftables),
per-device blocking, port/protocol blocking, DNS enforcement and
bandwidth throttling for the priority engine.

Requirements on the router: OpenWrt 22.03+ (fw4/nftables). For accurate
counters and throttling, turn OFF "Software/Hardware flow offloading"
under Network > Firewall, because offloaded flows skip the forward hook.
"""

from __future__ import annotations

import asyncio
import json
import logging
import re
import time
from typing import Any

import asyncssh

from classify import normalize_mac

from .base import PORT_BLOCK_TYPES, ClientSample, FirewallPlan, RouterDriver

_LOGGER = logging.getLogger(__name__)

TABLE = "cudysentinel"

POLL_SCRIPT = r"""
echo '##LEASES'; cat /tmp/dhcp.leases 2>/dev/null
echo '##NEIGH'; ip -4 neigh show 2>/dev/null
echo '##WIFI'
for i in $(ls /sys/class/net 2>/dev/null); do
  if [ -e /sys/class/net/$i/phy80211 ]; then echo "=IF $i"; iwinfo $i assoclist 2>/dev/null; fi
done
echo '##NFT'; nft -j list chain inet cudysentinel acct 2>/dev/null || echo MISSING
echo '##END'
"""

INFO_SCRIPT = r"""
echo "model=$(cat /tmp/sysinfo/model 2>/dev/null)"
. /etc/openwrt_release 2>/dev/null; echo "firmware=$DISTRIB_DESCRIPTION"
echo "uptime=$(cut -d' ' -f1 /proc/uptime)"
echo "load=$(cut -d' ' -f1-3 /proc/loadavg)"
echo "wan_ip=$(ubus call network.interface.wan status 2>/dev/null | jsonfilter -e '@["ipv4-address"][0].address')"
echo "flow_offloading=$(uci -q get firewall.@defaults[0].flow_offloading)"
echo "flow_offloading_hw=$(uci -q get firewall.@defaults[0].flow_offloading_hw)"
"""

_WIFI_RE = re.compile(r"^([0-9A-Fa-f:]{17})\s+(-?\d+)\s*dBm")


def _set(values: list[str]) -> str:
    return "{ " + ", ".join(values) + " }"


def build_ruleset(plan: FirewallPlan) -> str:
    lines = [f"table inet {TABLE} {{}}", f"delete table inet {TABLE}", f"table inet {TABLE} {{", "  chain acct {"]
    for ip in sorted(set(plan.accounting_ips)):
        lines.append(f"    ip saddr {ip} counter")
        lines.append(f"    ip daddr {ip} counter")
    lines.append("  }")
    lines.append("  chain sentinel_fwd {")
    lines.append("    type filter hook forward priority -10; policy accept;")
    lines.append("    jump acct")
    macs = sorted({m for m, _ in plan.blocked if m})
    ips = sorted({ip for _, ip in plan.blocked if ip})
    if macs:
        lines.append(f"    ether saddr {_set(macs)} drop")
    if ips:
        lines.append(f"    ip saddr {_set(ips)} drop")
        lines.append(f"    ip daddr {_set(ips)} drop")
    for dev_ip, remotes in sorted(plan.app_blocks.items()):   # app block rules: the apps' server addresses
        if remotes:
            lines.append(f"    ip saddr {dev_ip} ip daddr {_set(remotes)} counter reject")
    for ip, kbit in sorted(plan.throttles.items()):
        kbytes = max(16, int(kbit / 8))
        lines.append(f"    ip daddr {ip} limit rate over {kbytes} kbytes/second drop")
        lines.append(f"    ip saddr {ip} limit rate over {kbytes} kbytes/second drop")
    for ip, kinds in sorted(plan.port_blocks.items()):
        for kind in kinds:
            spec = PORT_BLOCK_TYPES.get(kind)
            if not spec:
                continue
            if kind == "dns_bypass":
                if plan.dns_ip:
                    lines.append(f"    ip saddr {ip} ip daddr != {plan.dns_ip} udp dport {{ 53, 853 }} drop")
                    lines.append(f"    ip saddr {ip} ip daddr != {plan.dns_ip} tcp dport {{ 53, 853 }} drop")
                continue
            if spec.get("tcp"):
                lines.append(f"    ip saddr {ip} tcp dport {{ {spec['tcp']} }} drop")
            if spec.get("udp"):
                lines.append(f"    ip saddr {ip} udp dport {{ {spec['udp']} }} drop")
    lines.append("  }")
    lines.append("}")
    return "\n".join(lines) + "\n"


class OpenWrtSSHDriver(RouterDriver):
    kind = "openwrt_ssh"
    capabilities = {"block_internet", "port_block", "throttle", "reboot", "per_device_speed", "byte_counters", "vpn_router"}

    def __init__(self, cfg: dict[str, Any]) -> None:
        super().__init__(cfg)
        self.host = re.sub(r"^https?://", "", cfg.get("host", "192.168.1.1")).rstrip("/")
        self._conn: asyncssh.SSHClientConnection | None = None
        self._prev: dict[str, tuple[int, int]] = {}
        self._prev_ts = 0.0
        self._plan_sig: str | None = None
        self._plan: FirewallPlan | None = None
        self._lock = asyncio.Lock()
        self._info_ts = 0.0

    async def connect(self) -> None:
        kwargs: dict[str, Any] = {
            "host": self.host,
            "port": int(self.cfg.get("ssh_port") or 22),
            "username": self.cfg.get("username") or "root",
            "known_hosts": None,
        }
        if self.cfg.get("ssh_key_path"):
            kwargs["client_keys"] = [self.cfg["ssh_key_path"]]
        if self.cfg.get("password"):
            kwargs["password"] = self.cfg["password"]
        self._conn = await asyncio.wait_for(asyncssh.connect(**kwargs), timeout=15)
        self.online = True
        self.last_error = None
        self._plan_sig = None  # force re-apply after reconnect
        await self.refresh_info()

    async def _run(self, cmd: str, stdin: str | None = None) -> str:
        if self._conn is None:
            await self.connect()
        assert self._conn is not None
        try:
            res = await asyncio.wait_for(self._conn.run(cmd, input=stdin, check=False), timeout=20)
        except (asyncssh.Error, OSError, asyncio.TimeoutError):
            self._conn = None
            self.online = False
            raise
        if res.exit_status not in (0, None) and res.stderr:
            _LOGGER.debug("Command stderr: %s", res.stderr)
        return str(res.stdout or "")

    async def refresh_info(self) -> dict[str, Any]:
        self._info_ts = time.time()
        out = await self._run(INFO_SCRIPT)
        info: dict[str, Any] = {}
        for line in out.splitlines():
            if "=" in line:
                k, v = line.split("=", 1)
                info[k.strip()] = v.strip()
        warn = []
        if info.get("flow_offloading") == "1" or info.get("flow_offloading_hw") == "1":
            warn.append("Flow offloading is on: per-device stats and throttling will be inaccurate. "
                        "Turn it off under Network > Firewall.")
        info["warnings"] = warn
        self.info = info
        return info

    async def poll(self) -> list[ClientSample]:
        async with self._lock:
            out = await self._run(POLL_SCRIPT)
            if self._plan is not None and "MISSING" in out.split("##NFT", 1)[-1][:40]:
                # Router rebooted or table was flushed: push our rules again.
                self._plan_sig = None
                await self._apply(self._plan)
        if time.time() - self._info_ts > 300:
            asyncio.create_task(self.refresh_info())
        sections: dict[str, list[str]] = {}
        current = None
        for line in out.splitlines():
            if line.startswith("##"):
                current = line[2:].strip()
                sections[current] = []
            elif current:
                sections[current].append(line)

        clients: dict[str, ClientSample] = {}
        ip_to_mac: dict[str, str] = {}
        for line in sections.get("LEASES", []):
            parts = line.split()
            if len(parts) >= 4:
                mac = normalize_mac(parts[1])
                host = parts[3] if parts[3] != "*" else None
                clients[mac] = ClientSample(mac=mac, ip=parts[2], hostname=host, connection="Wired", node=self.name)
                ip_to_mac[parts[2]] = mac
        for line in sections.get("NEIGH", []):
            m = re.match(r"^(\S+) dev (\S+) lladdr (\S+) (\S+)", line)
            if not m or m.group(4) in ("FAILED", "INCOMPLETE") or not m.group(2).startswith("br-"):
                continue
            ip, mac = m.group(1), normalize_mac(m.group(3))
            if mac not in clients:
                clients[mac] = ClientSample(mac=mac, ip=ip, connection="Wired", node=self.name)
            elif not clients[mac].ip:
                clients[mac].ip = ip
            ip_to_mac[ip] = mac
        iface = None
        for line in sections.get("WIFI", []):
            if line.startswith("=IF "):
                iface = line[4:].strip()
                continue
            m = _WIFI_RE.match(line.strip())
            if m:
                mac = normalize_mac(m.group(1))
                c = clients.setdefault(mac, ClientSample(mac=mac, node=self.name))
                c.connection = f"Wi-Fi ({iface})"
                c.signal = f"{m.group(2)} dBm"

        # byte counters -> rates
        now = time.time()
        counters: dict[str, list[int]] = {}
        nft_text = "\n".join(sections.get("NFT", []))
        if nft_text.strip().startswith("{"):
            try:
                for item in json.loads(nft_text).get("nftables", []):
                    rule = item.get("rule")
                    if not rule:
                        continue
                    ip = field = None
                    nbytes = None
                    for expr in rule.get("expr", []):
                        if "match" in expr:
                            left = expr["match"].get("left", {}).get("payload", {})
                            field = left.get("field")
                            ip = expr["match"].get("right")
                        elif "counter" in expr:
                            nbytes = expr["counter"].get("bytes", 0)
                    if ip and nbytes is not None and field in ("saddr", "daddr"):
                        entry = counters.setdefault(ip, [0, 0])  # [down, up]
                        entry[0 if field == "daddr" else 1] = nbytes
            except ValueError:
                pass
        dt = now - self._prev_ts if self._prev_ts else 0
        for ip, (down_b, up_b) in counters.items():
            mac = ip_to_mac.get(ip)
            prev = self._prev.get(ip)
            if mac and mac in clients and prev and dt > 0:
                d = max(0, down_b - prev[0])
                u = max(0, up_b - prev[1])
                clients[mac].down_mbps = round(d * 8 / dt / 1e6, 2)
                clients[mac].up_mbps = round(u * 8 / dt / 1e6, 2)
            self._prev[ip] = (down_b, up_b)
        self._prev_ts = now
        self.online = True
        return list(clients.values())

    async def _apply(self, plan: FirewallPlan) -> tuple[bool, str]:
        script = build_ruleset(plan)
        sig = script
        if sig == self._plan_sig:
            return True, "unchanged"
        out = await self._run("nft -f - && echo APPLIED", stdin=script)
        if "APPLIED" not in out:
            return False, "nft rejected the ruleset (is this OpenWrt 22.03+ with fw4?)"
        self._plan_sig = sig
        self._prev = {}  # counters were reset
        self._prev_ts = 0
        return True, "applied"

    async def apply_firewall(self, plan: FirewallPlan) -> tuple[bool, str]:
        async with self._lock:
            self._plan = plan
            return await self._apply(plan)

    async def set_internet(self, mac: str, ip: str | None, allowed: bool) -> tuple[bool, str]:
        # Blocking is expressed through the firewall plan built by the monitor.
        return True, "queued in firewall plan"

    async def drop_connections(self, ip: str) -> bool:
        """Close a device's open connections so apps reconnect (and hit the new block)."""
        import ipaddress
        ip = str(ipaddress.ip_address(ip))
        out = await self._run(f"command -v conntrack >/dev/null && (conntrack -D -s {ip} >/dev/null 2>&1; "
                              f"conntrack -D -d {ip} >/dev/null 2>&1; echo DROPPED) || true")
        return "DROPPED" in out

    async def has_tcpdump(self) -> bool:
        return bool((await self._run("command -v tcpdump 2>/dev/null || true")).strip())

    async def capture_stream(self, snaplen: int, bpf: str):
        """Start tcpdump on the router's LAN bridge and return (process, binary stdout stream)."""
        import shlex
        if self._conn is None:
            await self.connect()
        assert self._conn is not None
        cmd = f"tcpdump -i br-lan -U -n -s {int(snaplen)} -w -" + (f" {shlex.quote(bpf)}" if bpf else "")
        proc = await self._conn.create_process(cmd, encoding=None)
        return proc, proc.stdout

    async def read_conntrack(self) -> str | None:
        """Connection table (needs conntrack accounting for byte counts; switched on here)."""
        try:
            if not getattr(self, "_acct_on", False):
                await self._run("sysctl -qw net.netfilter.nf_conntrack_acct=1 2>/dev/null; true")
                self._acct_on = True
            return await self._run("cat /proc/net/nf_conntrack 2>/dev/null || conntrack -L 2>/dev/null")
        except Exception:  # noqa: BLE001
            return None

    async def read_wan(self) -> dict[str, Any]:
        out = await self._run("for k in proto username password ipaddr netmask gateway dns service; do "
                              "echo \"$k=$(uci -q get network.wan.$k)\"; done")
        vals = dict(line.split("=", 1) for line in out.splitlines() if "=" in line)
        return {"type": vals.get("proto") or "dhcp", **{k: vals.get(k, "") for k in
                ("username", "password", "ipaddr", "netmask", "gateway", "dns", "service")}, "vlan": ""}

    async def set_wan(self, profile: dict[str, Any]) -> tuple[bool, str]:
        import shlex
        cmds = ["uci -q delete network.wan.username", "uci -q delete network.wan.password",
                "uci -q delete network.wan.ipaddr", "uci -q delete network.wan.netmask",
                "uci -q delete network.wan.gateway", "uci -q delete network.wan.service",
                f"uci set network.wan.proto={shlex.quote(profile['type'])}"]
        if profile["type"] == "pppoe":
            cmds += [f"uci set network.wan.username={shlex.quote(profile.get('username', ''))}",
                     f"uci set network.wan.password={shlex.quote(profile.get('password', ''))}"]
            if profile.get("service"):
                cmds.append(f"uci set network.wan.service={shlex.quote(profile['service'])}")
        elif profile["type"] == "static":
            for k in ("ipaddr", "netmask", "gateway"):
                cmds.append(f"uci set network.wan.{k}={shlex.quote(profile.get(k, ''))}")
            if profile.get("dns"):
                cmds.append(f"uci set network.wan.dns={shlex.quote(profile['dns'])}")
        cmds += ["uci commit network && echo WAN_OK", "(ifup wan >/dev/null 2>&1 &)"]
        out = await self._run("; ".join(cmds))
        return "WAN_OK" in out, out[-200:]

    async def reboot(self) -> tuple[bool, str]:
        await self._run("(sleep 1; reboot) >/dev/null 2>&1 &")
        return True, "Rebooting"

    async def close(self) -> None:
        if self._conn:
            self._conn.close()
