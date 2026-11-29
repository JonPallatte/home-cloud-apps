"""Multi-VPN manager: several WireGuard / OpenVPN tunnels with per-device routing.

Three places a tunnel can run:

* "router"   - a Cudy router running OpenWrt (SSH driver). Every device can be
               routed, nothing to change on the devices.
* "gateway"  - inside this add-on on the Home Assistant machine. Works with the
               stock Cudy firmware, but each routed device must use Home
               Assistant's IP as its gateway (set a manual IP on the device).
* "builtin"  - the VPN client built into the stock Cudy firmware (one tunnel,
               configured in the Cudy app). Devices are switched on/off for it.

Routing is policy based: each tunnel gets its own routing table and every
assigned device gets an `ip rule from <device> lookup <table>`. With the kill
switch on, the table also holds a blackhole default so traffic never falls
back to the normal internet when the tunnel drops.
"""

from __future__ import annotations

import asyncio
import base64
import hashlib
import ipaddress
import logging
import os
import re
import secrets
import shutil
import time
from typing import Any

_LOGGER = logging.getLogger(__name__)

TABLE_BASE = 7100
DNS_RULE_BASE = 7150
DEV_RULE_BASE = 7200
STATE_DIR = "/tmp/cudysentinel-vpn"

WG_KEYS_INTERFACE = {"privatekey", "listenport", "fwmark"}
WG_KEYS_PEER = {"publickey", "presharedkey", "endpoint", "allowedips", "persistentkeepalive"}


class VPNConfigError(ValueError):
    pass


# ---------------------------------------------------------------------------
# Config parsing

def parse_wireguard(text: str) -> dict[str, Any]:
    section = None
    iface: dict[str, str] = {}
    peers: list[dict[str, str]] = []
    for raw in text.splitlines():
        line = raw.split("#", 1)[0].strip()
        if not line:
            continue
        if line.startswith("["):
            section = line.strip("[]").strip().lower()
            if section == "peer":
                peers.append({})
            continue
        if "=" not in line:
            continue
        key, val = (x.strip() for x in line.split("=", 1))
        if section == "interface":
            iface[key.lower()] = val
        elif section == "peer" and peers:
            peers[-1][key.lower()] = val
    if not iface.get("privatekey"):
        raise VPNConfigError("WireGuard config has no [Interface] PrivateKey")
    if not peers or not peers[0].get("publickey"):
        raise VPNConfigError("WireGuard config has no [Peer] PublicKey")
    if not iface.get("address"):
        raise VPNConfigError("WireGuard config has no Address")
    for key in ("privatekey",):
        try:
            if len(base64.b64decode(iface[key])) != 32:
                raise ValueError
        except ValueError as err:
            raise VPNConfigError("PrivateKey doesn't look like a WireGuard key") from err
    addrs = [a.strip() for a in iface["address"].split(",") if a.strip()]
    v4 = [a for a in addrs if ":" not in a]
    if not v4:
        raise VPNConfigError("Only IPv6 addresses found; an IPv4 Address is required")
    dns = [d.strip() for d in iface.get("dns", "").split(",") if _is_ip(d.strip())]
    return {
        "address": v4,
        "dns": dns,
        "mtu": int(iface.get("mtu", 1420) or 1420),
        "endpoint": peers[0].get("endpoint", ""),
        "wg_conf": _strip_wg(iface, peers),
    }


def _strip_wg(iface: dict[str, str], peers: list[dict[str, str]]) -> str:
    """Return a config `wg setconf` accepts (no Address/DNS/MTU/Table)."""
    names = {"privatekey": "PrivateKey", "listenport": "ListenPort", "fwmark": "FwMark",
             "publickey": "PublicKey", "presharedkey": "PresharedKey", "endpoint": "Endpoint",
             "allowedips": "AllowedIPs", "persistentkeepalive": "PersistentKeepalive"}
    out = ["[Interface]"] + [f"{names[k]} = {v}" for k, v in iface.items() if k in WG_KEYS_INTERFACE]
    for peer in peers:
        out.append("[Peer]")
        peer = dict(peer)
        peer.setdefault("allowedips", "0.0.0.0/0")
        peer.setdefault("persistentkeepalive", "25")
        out += [f"{names[k]} = {v}" for k, v in peer.items() if k in WG_KEYS_PEER]
    return "\n".join(out) + "\n"


def parse_openvpn(text: str) -> dict[str, Any]:
    if not re.search(r"^\s*remote\s+\S+", text, re.M):
        raise VPNConfigError("OpenVPN config has no 'remote' server line")
    needs_auth = bool(re.search(r"^\s*auth-user-pass\b", text, re.M))
    remote = re.search(r"^\s*remote\s+(\S+)(?:\s+(\d+))?", text, re.M)
    # Remove directives we control ourselves; keep inline <ca>/<cert>/<key> blocks.
    drop = re.compile(r"^\s*(dev|dev-type|daemon|log|log-append|writepid|up|down|route-up|"
                      r"script-security|auth-user-pass|redirect-gateway|user|group|management)\b.*$", re.M)
    cleaned = drop.sub("", text)
    return {
        "endpoint": f"{remote.group(1)}:{remote.group(2) or 1194}" if remote else "",
        "needs_auth": needs_auth,
        "ovpn_conf": cleaned.strip() + "\n",
        "dns": [],
    }


def _is_ip(s: str) -> bool:
    try:
        ipaddress.ip_address(s)
        return True
    except ValueError:
        return False


def _q(s: str) -> str:
    """Single-quote for sh."""
    return "'" + s.replace("'", "'\"'\"'") + "'"


def _heredoc(path: str, content: str) -> str:
    tag = "CS_EOF_" + secrets.token_hex(4)
    return f"cat > {path} <<'{tag}'\n{content.rstrip()}\n{tag}\nchmod 600 {path}"


# ---------------------------------------------------------------------------
# Script generation (shared by the gateway and the OpenWrt router)

def build_apply_script(tunnels: list[dict[str, Any]], mode: str, shield_ip: str | None) -> str:
    """tunnels: [{ifname, table, kind, parsed, profile, devices:[{ip, mac}]}]"""
    keep = " ".join(t["ifname"] for t in tunnels)
    lines = [
        "set +e",
        f"S={STATE_DIR}; mkdir -p $S; chmod 700 $S",
        "MISSING=''",
        "command -v ip >/dev/null || MISSING=\"$MISSING ip\"",
        "command -v nft >/dev/null || MISSING=\"$MISSING nft\"",
    ]
    if any(t["kind"] == "wireguard" for t in tunnels):
        lines.append("command -v wg >/dev/null || MISSING=\"$MISSING wireguard-tools\"")
    if any(t["kind"] == "openvpn" for t in tunnels):
        lines.append("command -v openvpn >/dev/null || MISSING=\"$MISSING openvpn\"")
    lines += [
        "[ -n \"$MISSING\" ] && echo \"CS_MISSING:$MISSING\"",
        # tear down tunnels that are no longer wanted
        f"KEEP=' {keep} '",
        "for i in $(ip -o link show | sed -n 's/^[0-9]*: \\(cs[wo][0-9]*\\)[:@].*/\\1/p'); do",
        "  case \"$KEEP\" in *\" $i \"*) ;; *)",
        "    [ -f $S/$i.pid ] && kill $(cat $S/$i.pid) 2>/dev/null; rm -f $S/$i.*",
        "    ip link del $i 2>/dev/null;; esac",
        "done",
        "for f in $S/cso*.pid; do [ -f \"$f\" ] || continue; i=$(basename $f .pid);",
        "  case \"$KEEP\" in *\" $i \"*) ;; *) kill $(cat $f) 2>/dev/null; rm -f $S/$i.*;; esac; done",
        # flush our policy rules (priorities 7100-7299)
        "for p in $(ip -4 rule show | sed -n 's/^\\(7[12][0-9][0-9]\\):.*/\\1/p' | sort -u); do",
        "  while ip -4 rule del priority $p 2>/dev/null; do :; done",
        "done",
    ]
    if mode == "gateway":
        lines.append("sysctl -qw net.ipv4.ip_forward=1 2>/dev/null || echo 1 > /proc/sys/net/ipv4/ip_forward")

    for t in tunnels:
        i, table, prof, p = t["ifname"], t["table"], t["profile"], t["parsed"]
        lines.append(f"# --- {prof['name']} ({t['kind']})")
        if not prof.get("enabled", True):
            lines.append(f"ip link del {i} 2>/dev/null; [ -f $S/{i}.pid ] && kill $(cat $S/{i}.pid) 2>/dev/null")
        elif t["kind"] == "wireguard":
            lines += [
                _heredoc(f"$S/{i}.conf", p["wg_conf"]),
                f"ip link show {i} >/dev/null 2>&1 || ip link add dev {i} type wireguard || echo CS_ERR:{i}:no-wireguard-kernel",
                f"wg setconf {i} $S/{i}.conf || echo CS_ERR:{i}:bad-config",
                f"ip -4 addr flush dev {i} 2>/dev/null",
            ]
            lines += [f"ip -4 addr add {a} dev {i}" for a in p["address"]]
            lines.append(f"ip link set {i} mtu {p.get('mtu', 1420)} up")
        else:
            conf_hash = hashlib.sha256((p["ovpn_conf"] + prof.get("username", "") + prof.get("password", "")).encode()).hexdigest()[:16]
            lines.append(_heredoc(f"$S/{i}.ovpn", p["ovpn_conf"]))
            auth = ""
            if prof.get("username"):
                lines.append(_heredoc(f"$S/{i}.auth", f"{prof['username']}\n{prof.get('password', '')}"))
                auth = f" --auth-user-pass $S/{i}.auth"
            lines += [
                f"if [ \"$(cat $S/{i}.hash 2>/dev/null)\" != {conf_hash} ] || ! kill -0 $(cat $S/{i}.pid 2>/dev/null) 2>/dev/null; then",
                f"  [ -f $S/{i}.pid ] && kill $(cat $S/{i}.pid) 2>/dev/null; sleep 1",
                f"  openvpn --daemon cs-{i} --config $S/{i}.ovpn --dev {i} --dev-type tun --route-nopull"
                f" --pull-filter ignore redirect-gateway --pull-filter ignore dhcp-option"
                f" --script-security 1 --writepid $S/{i}.pid --log $S/{i}.log --connect-retry-max 0{auth}",
                f"  echo {conf_hash} > $S/{i}.hash",
                "fi",
                f"for n in 1 2 3 4 5 6; do ip link show {i} >/dev/null 2>&1 && break; sleep 1; done",
            ]
        # routing table for this tunnel
        lines.append(f"ip -4 route flush table {table} 2>/dev/null")
        lines.append(f"ip link show {i} >/dev/null 2>&1 && ip -4 route replace default dev {i} table {table}")
        if prof.get("kill_switch", True):
            lines.append(f"ip -4 route replace blackhole default metric 4000 table {table}")
        for n, dev in enumerate(t["devices"]):
            prio = DEV_RULE_BASE + t["rule_offset"] + n
            lines.append(f"ip -4 rule add from {dev['ip']} lookup {table} priority {prio}")
        if prof.get("use_vpn_dns", True) and p.get("dns"):
            for n, dns in enumerate(p["dns"][:2]):
                if ":" in dns:
                    continue
                prio = DNS_RULE_BASE + t["index"] * 2 + n
                src = f"from {shield_ip} " if mode == "router" and shield_ip else ""
                lines.append(f"ip -4 rule add {src}to {dns} lookup {table} priority {prio}")

    # NAT, MSS clamping, IPv6 leak blocking and per-device counters
    nft = ["table inet cs_vpn {}", "delete table inet cs_vpn", "table inet cs_vpn {",
           "  chain acct {"]
    for t in tunnels:
        for dev in t["devices"]:
            nft.append(f"    ip saddr {dev['ip']} counter")
    nft += ["  }", "  chain vpn_fwd {", "    type filter hook forward priority -20; policy accept;",
            "    jump acct",
            "    oifname \"cs*\" tcp flags syn tcp option maxseg size set rt mtu"]
    for t in tunnels:
        if t["profile"].get("kill_switch", True):
            macs = sorted({d["mac"] for d in t["devices"] if d.get("mac")})
            if macs and mode == "router":
                nft.append(f"    ether saddr {{ {', '.join(macs)} }} meta nfproto ipv6 drop")
    nft += ["  }", "  chain vpn_nat {", "    type nat hook postrouting priority 100; policy accept;",
            "    oifname \"cs*\" masquerade", "  }", "}"]
    lines.append(_heredoc("$S/cs_vpn.nft", "\n".join(nft)))
    lines.append("nft -f $S/cs_vpn.nft || echo CS_ERR:nft")
    if mode == "router" and tunnels:
        # fw4 rejects LAN -> unknown interfaces; put our tunnels in their own zone (one-time).
        lines += [
            "if command -v uci >/dev/null && ! uci -q get firewall.csvpn >/dev/null; then",
            "  uci set firewall.csvpn=zone; uci set firewall.csvpn.name=csvpn",
            "  uci set firewall.csvpn.input=REJECT; uci set firewall.csvpn.output=ACCEPT; uci set firewall.csvpn.forward=REJECT",
            "  uci set firewall.csvpn.masq=1; uci set firewall.csvpn.mtu_fix=1",
            "  uci add_list firewall.csvpn.device='csw+'; uci add_list firewall.csvpn.device='cso+'",
            "  uci set firewall.csvpn_fwd=forwarding; uci set firewall.csvpn_fwd.src=lan; uci set firewall.csvpn_fwd.dest=csvpn",
            "  uci commit firewall; (fw4 reload || /etc/init.d/firewall reload) >/dev/null 2>&1",
            "fi",
        ]
    if mode == "gateway":
        # Docker's FORWARD policy is DROP on Home Assistant OS; let tunnel traffic through.
        lines += [
            "for IPT in iptables-nft iptables-legacy iptables; do",
            "  command -v $IPT >/dev/null || continue",
            "  $IPT -L DOCKER-USER -n >/dev/null 2>&1 || continue",
            "  $IPT -C DOCKER-USER -o cs+ -j ACCEPT 2>/dev/null || $IPT -I DOCKER-USER -o cs+ -j ACCEPT",
            "  $IPT -C DOCKER-USER -i cs+ -j ACCEPT 2>/dev/null || $IPT -I DOCKER-USER -i cs+ -j ACCEPT",
            "done",
        ]
    lines.append("echo CS_APPLIED")
    return "\n".join(lines) + "\n"


def build_teardown_script() -> str:
    return build_apply_script([], "gateway", None).replace(
        "sysctl -qw net.ipv4.ip_forward=1 2>/dev/null || echo 1 > /proc/sys/net/ipv4/ip_forward\n", "") + \
        "nft delete table inet cs_vpn 2>/dev/null\n"


STATUS_SCRIPT = r"""
for i in $(ls /sys/class/net 2>/dev/null | grep -E '^cs[wo][0-9]+$'); do
  echo "=IF $i $(cat /sys/class/net/$i/operstate) $(cat /sys/class/net/$i/statistics/rx_bytes) $(cat /sys/class/net/$i/statistics/tx_bytes)"
  case $i in csw*) wg show $i latest-handshakes 2>/dev/null | head -1 | sed 's/^/=HS /';; esac
done
for f in /tmp/cudysentinel-vpn/cso*.log; do [ -f "$f" ] && echo "=LOG $(basename $f .log) $(grep -E 'AUTH_FAILED|Initialization Sequence Completed|RESOLVE|TLS Error|Exiting' $f | tail -1)"; done
echo "=NOW $(date +%s)"
nft -j list chain inet cs_vpn acct 2>/dev/null | sed 's/^/=ACCT /'
"""


# ---------------------------------------------------------------------------

class GatewayRunner:
    """Runs scripts in the add-on (host network namespace)."""
    where = "gateway"

    def __init__(self) -> None:
        self.available = bool(shutil.which("ip") and shutil.which("nft") and os.path.exists("/dev/net/tun"))
        self.reason = None if self.available else "Gateway mode needs the add-on's network permissions (reinstall/update the add-on)."

    async def run(self, script: str) -> str:
        proc = await asyncio.create_subprocess_exec(
            "sh", "-s", stdin=asyncio.subprocess.PIPE, stdout=asyncio.subprocess.PIPE,
            stderr=asyncio.subprocess.STDOUT)
        out, _ = await asyncio.wait_for(proc.communicate(script.encode()), 60)
        return out.decode(errors="ignore")


class RouterRunner:
    where = "router"

    def __init__(self, driver) -> None:
        self.driver = driver
        self.available = True
        self.reason = None

    async def run(self, script: str) -> str:
        return await self.driver._run("sh -s", stdin=script)


class DemoRunner:
    """Pretends to run tunnels so demo mode never touches real networking."""

    def __init__(self, manager: "VPNManager", where: str) -> None:
        self.manager = manager
        self.where = where
        self.available = True
        self.reason = None
        self.start = time.time()

    async def run(self, script: str) -> str:
        if "CS_APPLIED" in script:
            return "CS_APPLIED\n"
        out = []
        el = time.time() - self.start
        for t in self.manager._tunnels_for(self.where):
            if not t["profile"].get("enabled", True):
                continue
            rx = int(el * (2_500_000 + 1_000_000 * t["index"]) * max(1, len(t["devices"])))
            out.append(f"=IF {t['ifname']} unknown {rx} {rx // 9}")
            if t["kind"] == "wireguard":
                out.append(f"=HS key {int(time.time()) - 20 - 7 * t['index']}")
            else:
                out.append(f"=LOG {t['ifname']} Initialization Sequence Completed")
        out.append(f"=NOW {int(time.time())}")
        return "\n".join(out)


class VPNManager:
    def __init__(self, store, monitor, gateway_enabled: bool, demo: bool = False) -> None:
        self.store = store
        self.monitor = monitor
        self.demo = demo
        if demo:
            self.gateway = DemoRunner(self, "gateway")
            self._demo_router = DemoRunner(self, "router")
        else:
            self.gateway = GatewayRunner() if gateway_enabled else None
        self.status: dict[str, dict[str, Any]] = {}
        self.errors: dict[str, list[str]] = {}
        self._sig: dict[str, str] = {}
        self._status_ts = 0.0
        self._lock = asyncio.Lock()
        self.store.state.setdefault("vpns", {})

    # -- profiles -----------------------------------------------------------
    @property
    def profiles(self) -> dict[str, dict[str, Any]]:
        return self.store.state["vpns"]

    def router_runner(self):
        if self.demo:
            return self._demo_router
        for drv in self.monitor.drivers:
            if "vpn_router" in drv.capabilities and drv.online:
                return RouterRunner(drv)
        return None

    def builtin_available(self) -> bool:
        return any("vpn_builtin" in d.capabilities for d in self.monitor.drivers)

    def locations(self) -> list[dict[str, Any]]:
        out = []
        has_router = self.demo or any("vpn_router" in d.capabilities for d in self.monitor.drivers)
        out.append({"id": "router", "label": "Cudy router (OpenWrt)", "available": has_router,
                    "note": "Routes any device, nothing to change on the device." if has_router else
                    "Needs a Cudy router running OpenWrt with the SSH driver."})
        out.append({"id": "gateway", "label": "Home Assistant (gateway mode)", "available": bool(self.gateway and self.gateway.available),
                    "note": "Works with stock Cudy firmware. Each routed device must use Home Assistant as its gateway."
                    if self.gateway and self.gateway.available else
                    (self.gateway.reason if self.gateway else "Turn on vpn_gateway in the add-on options.")})
        out.append({"id": "builtin", "label": "Cudy built-in VPN", "available": self.builtin_available(),
                    "note": "The single VPN set up in the Cudy app/web page. Sentinel picks which devices use it."
                    if self.builtin_available() else "Only with the stock Cudy firmware driver."})
        return out

    def add_or_update(self, data: dict[str, Any], pid: str | None = None) -> dict[str, Any]:
        prof = dict(self.profiles.get(pid, {})) if pid else {}
        if pid and not prof:
            raise VPNConfigError("Unknown VPN")
        name = str(data.get("name", prof.get("name", ""))).strip()[:40]
        if not name:
            raise VPNConfigError("Give the VPN a name")
        location = data.get("location", prof.get("location"))
        if location not in ("router", "gateway", "builtin"):
            raise VPNConfigError("Choose where the VPN runs")
        if location == "builtin" and any(p.get("location") == "builtin" for k, p in self.profiles.items() if k != pid):
            raise VPNConfigError("The Cudy built-in VPN is already added")
        kind = "builtin" if location == "builtin" else data.get("kind", prof.get("kind", "wireguard"))
        if kind not in ("wireguard", "openvpn", "builtin"):
            raise VPNConfigError("Unknown VPN type")
        config = data.get("config")
        if kind != "builtin":
            if config:
                parsed = parse_wireguard(config) if kind == "wireguard" else parse_openvpn(config)
                prof["config"] = config
            elif prof.get("config") and prof.get("kind") == kind:
                parsed = parse_wireguard(prof["config"]) if kind == "wireguard" else parse_openvpn(prof["config"])
            else:
                raise VPNConfigError("Paste or upload the VPN's config file")
            if kind == "openvpn":
                if "username" in data:
                    prof["username"] = str(data["username"])[:200]
                if data.get("password"):
                    prof["password"] = str(data["password"])[:200]
                if parsed["needs_auth"] and not prof.get("username"):
                    raise VPNConfigError("This OpenVPN config needs a username and password")
            prof["endpoint"] = parsed.get("endpoint", "")
            dns_override = [d.strip() for d in str(data.get("dns", "")).split(",") if _is_ip(d.strip())]
            if "dns" in data:
                prof["dns_override"] = dns_override
        prof.update({
            "name": name, "location": location, "kind": kind,
            "kill_switch": bool(data.get("kill_switch", prof.get("kill_switch", True))),
            "use_vpn_dns": bool(data.get("use_vpn_dns", prof.get("use_vpn_dns", True))),
            "enabled": bool(data.get("enabled", prof.get("enabled", True))),
            "country": str(data.get("country", prof.get("country", "")))[:40],
        })
        pid = pid or secrets.token_hex(4)
        prof["id"] = pid
        prof.setdefault("created", time.time())
        self.profiles[pid] = prof
        self.store.save()
        self._sig.clear()
        return self.public(pid)

    def delete(self, pid: str) -> None:
        self.profiles.pop(pid, None)
        for dev in self.store.state["devices"].values():
            if dev.get("vpn") == pid:
                dev["vpn"] = None
        self.store.save()
        self._sig.clear()

    def parsed(self, prof: dict[str, Any]) -> dict[str, Any]:
        p = parse_wireguard(prof["config"]) if prof["kind"] == "wireguard" else parse_openvpn(prof["config"])
        if prof.get("dns_override"):
            p["dns"] = prof["dns_override"]
        return p

    def public(self, pid: str) -> dict[str, Any]:
        prof = self.profiles[pid]
        devices = [m for m, d in self.store.state["devices"].items() if d.get("vpn") == pid]
        st = self.status.get(pid, {})
        dns = []
        if prof.get("kind") in ("wireguard", "openvpn") and prof.get("config"):
            try:
                dns = self.parsed(prof).get("dns", [])
            except VPNConfigError:
                pass
        return {
            "id": pid, "name": prof["name"], "kind": prof["kind"], "location": prof["location"],
            "endpoint": prof.get("endpoint", ""), "country": prof.get("country", ""),
            "kill_switch": prof.get("kill_switch", True), "use_vpn_dns": prof.get("use_vpn_dns", True),
            "enabled": prof.get("enabled", True), "username": prof.get("username", ""),
            "has_password": bool(prof.get("password")), "dns": dns,
            "devices": devices, "status": st or {"state": "pending" if devices else "idle"},
            "errors": self.errors.get(prof["location"], []),
        }

    def list(self) -> list[dict[str, Any]]:
        return [self.public(pid) for pid in sorted(self.profiles, key=lambda k: self.profiles[k].get("created", 0))]

    def dns_for_mac(self, mac: str | None) -> list[str] | None:
        """VPN DNS servers for a device routed through a tunnel (avoids DNS leaks / geo mismatch)."""
        if not mac:
            return None
        dev = self.store.device(mac) or {}
        pid = dev.get("vpn")
        prof = self.profiles.get(pid or "")
        if not prof or prof["kind"] == "builtin" or not prof.get("use_vpn_dns", True) or not prof.get("enabled", True):
            return None
        if self.status.get(pid, {}).get("state") != "connected":
            return None
        try:
            dns = [d for d in self.parsed(prof).get("dns", []) if ":" not in d]
        except VPNConfigError:
            return None
        return dns or None

    # -- reconcile ----------------------------------------------------------
    def _tunnels_for(self, location: str) -> list[dict[str, Any]]:
        tunnels = []
        offset = 0
        ids = [pid for pid in sorted(self.profiles, key=lambda k: self.profiles[k].get("created", 0))
               if self.profiles[pid]["location"] == location]
        for idx, pid in enumerate(ids[:10]):
            prof = self.profiles[pid]
            try:
                parsed = self.parsed(prof)
            except VPNConfigError as err:
                self.status[pid] = {"state": "error", "detail": str(err)}
                continue
            devices = []
            for mac, dev in self.store.state["devices"].items():
                if dev.get("vpn") != pid:
                    continue
                ip = self.monitor.live.get(mac, {}).get("ip") or dev.get("last_ip")
                if ip:
                    devices.append({"mac": mac, "ip": ip})
            prefix = "csw" if prof["kind"] == "wireguard" else "cso"
            tunnels.append({"pid": pid, "ifname": f"{prefix}{idx}", "table": TABLE_BASE + idx, "index": idx,
                            "kind": prof["kind"], "profile": prof, "parsed": parsed,
                            "devices": sorted(devices, key=lambda d: d["ip"]), "rule_offset": offset})
            offset += len(devices)
        return tunnels

    async def reconcile(self, force: bool = False) -> None:
        async with self._lock:
            for location, runner in (("router", self.router_runner()), ("gateway", self.gateway)):
                if runner is None or not getattr(runner, "available", False):
                    continue
                tunnels = self._tunnels_for(location)
                if not tunnels and not self._sig.get(location):
                    continue  # never set anything up here, nothing to tear down
                script = build_apply_script(tunnels, location, self.monitor.local_ip)
                sig = hashlib.sha256(re.sub(r"CS_EOF_[0-9a-f]+", "", script).encode()).hexdigest()
                if not force and sig == self._sig.get(location):
                    continue
                try:
                    out = await runner.run(script)
                except Exception as err:  # noqa: BLE001
                    self.errors[location] = [f"Could not apply VPN setup: {err}"]
                    continue
                errs = []
                for line in out.splitlines():
                    if line.startswith("CS_MISSING:"):
                        pkgs = line.split(":", 1)[1].strip()
                        errs.append(f"Missing on {location}: {pkgs}. " + (
                            "On OpenWrt run: opkg install kmod-wireguard wireguard-tools ip-full openvpn-openssl"
                            if location == "router" else "Update the add-on."))
                    elif line.startswith("CS_ERR:"):
                        errs.append(line[7:])
                self.errors[location] = errs
                if "CS_APPLIED" in out:
                    self._sig[location] = sig if tunnels else ""
                    _LOGGER.info("VPN routing applied on %s (%d tunnels)", location, len(tunnels))
                else:
                    _LOGGER.warning("VPN apply on %s incomplete: %s", location, out[-500:])
            await self._refresh_status()

    async def _refresh_status(self) -> None:
        if time.time() - self._status_ts < 5:
            return
        self._status_ts = time.time()
        for location, runner in (("router", self.router_runner()), ("gateway", self.gateway)):
            if runner is None or not getattr(runner, "available", False):
                continue
            tunnels = self._tunnels_for(location)
            if not tunnels:
                continue
            try:
                out = await runner.run(STATUS_SCRIPT)
            except Exception as err:  # noqa: BLE001
                for t in tunnels:
                    self.status[t["pid"]] = {"state": "error", "detail": str(err)}
                continue
            ifs: dict[str, dict[str, Any]] = {}
            logs: dict[str, str] = {}
            now = time.time()
            acct_ips: dict[str, int] = {}
            cur = None
            for line in out.splitlines():
                if line.startswith("=IF "):
                    parts = line.split()
                    cur = parts[1]
                    ifs[cur] = {"oper": parts[2] if len(parts) > 2 else "", "rx": int(parts[3]) if len(parts) > 3 else 0,
                                "tx": int(parts[4]) if len(parts) > 4 else 0}
                elif line.startswith("=HS ") and cur:
                    hs = line.split()
                    if len(hs) >= 3 and hs[2].isdigit():
                        ifs[cur]["handshake"] = int(hs[2])
                elif line.startswith("=LOG "):
                    parts = line[5:].split(" ", 1)
                    logs[parts[0]] = parts[1] if len(parts) > 1 else ""
                elif line.startswith("=NOW "):
                    try:
                        now = float(line.split()[1])
                    except (IndexError, ValueError):
                        pass
                elif line.startswith("=ACCT "):
                    for m in re.finditer(r'"right": "([\d.]+)"\}\}, \{"counter": \{"packets": (\d+)', line):
                        acct_ips[m.group(1)] = int(m.group(2))
            for t in tunnels:
                pid, i, prof = t["pid"], t["ifname"], t["profile"]
                info = ifs.get(i)
                st: dict[str, Any] = {"ifname": i, "where": location}
                if not prof.get("enabled", True):
                    st["state"] = "off"
                elif info is None:
                    log = logs.get(i, "")
                    st["state"] = "error" if "AUTH_FAILED" in log or "Exiting" in log else "connecting"
                    st["detail"] = "Wrong username or password" if "AUTH_FAILED" in log else (log[-160:] or None)
                else:
                    st.update(rx=info["rx"], tx=info["tx"])
                    prev = self.status.get(pid, {})
                    if prev.get("rx") is not None and prev.get("ts"):
                        dt = max(1.0, time.time() - prev["ts"])
                        st["down_mbps"] = round(max(0, info["rx"] - prev["rx"]) * 8 / dt / 1e6, 2)
                        st["up_mbps"] = round(max(0, info["tx"] - prev["tx"]) * 8 / dt / 1e6, 2)
                    if t["kind"] == "wireguard":
                        hs = info.get("handshake", 0)
                        st["handshake_age"] = int(now - hs) if hs else None
                        st["state"] = "connected" if hs and now - hs < 180 else "connecting"
                        if hs == 0 and t["devices"]:
                            st["detail"] = "No handshake yet - check the endpoint and keys"
                    else:
                        log = logs.get(i, "")
                        up = info["oper"] in ("up", "unknown")
                        st["state"] = "connected" if up and ("Completed" in log or not log) else "connecting"
                        if "AUTH_FAILED" in log:
                            st.update(state="error", detail="Wrong username or password")
                st["ts"] = time.time()
                st["devices_seen"] = {d["mac"]: acct_ips.get(d["ip"], 0) > 0 for d in t["devices"]}
                self.status[pid] = st
        # Cudy built-in VPN status comes from the router's own pages.
        for pid, prof in self.profiles.items():
            if prof["location"] != "builtin":
                continue
            info = {}
            for d in self.monitor.drivers:
                if "vpn_builtin" in d.capabilities:
                    info = d.info.get("vpn") or {}
            state = str(info.get("status") or info.get("vpn_status") or "").lower()
            self.status[pid] = {"state": "connected" if "connect" in state and "dis" not in state else (state or "unknown"),
                                "detail": ", ".join(f"{k}: {v}" for k, v in list(info.items())[:4]) or None,
                                "where": "builtin"}

    async def shutdown(self) -> None:
        """Remove gateway tunnels when the add-on stops so the host is left clean."""
        if not self.demo and self.gateway and self.gateway.available and self._sig.get("gateway") is not None:
            try:
                await self.gateway.run(build_teardown_script())
            except Exception:  # noqa: BLE001
                pass
