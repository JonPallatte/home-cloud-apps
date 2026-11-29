"""Traffic inspector: one live list of everything Sentinel sees, Wireshark-style.

Every item is a "frame" with the same fields whatever it came from:
- DNS lookups (always available - Sentinel is the network's DNS)
- New connections from connection tracking (OpenWrt router / Home Assistant gateway)
- Real packets from a packet capture (OpenWrt tcpdump or the Home Assistant host)

Display filters use a small Wireshark-like language, e.g.
    device contains "TV" and not dns
    tls.sni contains "lg" or http
    ip.dst == 34.1.1.1 && tcp.port == 443
    category == ads || blocked
"""

from __future__ import annotations

import ipaddress
import itertools
import re
import time
from collections import Counter, defaultdict, deque
from typing import Any, Callable

PROTO_COLOR = {"DNS": "dns", "mDNS": "dns", "TLS": "tls", "QUIC": "tls", "HTTP": "http", "TCP": "tcp", "UDP": "udp",
               "ICMP": "icmp", "ICMPv6": "icmp", "ARP": "arp", "SSDP": "udp", "NTP": "udp", "DHCP": "udp"}
BAD_CATS = {"ads", "trackers", "malware", "telemetry"}


def _private(ip: str | None) -> bool:
    if not ip:
        return True
    try:
        a = ipaddress.ip_address(ip)
        return a.is_private or a.is_link_local or a.is_multicast or a.is_loopback
    except ValueError:
        return True


# -- the filter language --------------------------------------------------------------------------
FIELD_ALIASES = {
    "device": "device", "dev": "device", "name": "device", "mac": "mac", "eth.addr": "mac", "eth.src": "mac",
    "ip": "ip.addr", "ip.addr": "ip.addr", "ip.src": "ip.src", "ip.dst": "ip.dst", "host": "host",
    "port": "port", "tcp.port": "tcp.port", "udp.port": "udp.port", "tcp.dstport": "dport", "udp.dstport": "dport",
    "dst.port": "dport", "dport": "dport", "src.port": "sport", "sport": "sport", "tcp.srcport": "sport",
    "domain": "domain", "dns.qry.name": "domain", "tls.sni": "domain", "tls.handshake.extensions_server_name": "domain",
    "http.host": "domain", "server": "domain", "app": "app", "category": "category", "cat": "category",
    "proto": "proto", "protocol": "proto", "frame.len": "len", "len": "len", "length": "len", "info": "info",
    "source": "source", "direction": "dir", "dir": "dir", "reason": "reason",
}
BARE = {
    "dns": lambda f: f["proto"] in ("DNS", "mDNS"), "mdns": lambda f: f["proto"] == "mDNS",
    "tcp": lambda f: f.get("l4") == "tcp" or f["proto"] in ("TCP", "TLS", "HTTP"),
    "udp": lambda f: f.get("l4") == "udp" or f["proto"] in ("UDP", "QUIC", "DNS", "mDNS", "SSDP", "NTP", "DHCP"),
    "tls": lambda f: f["proto"] == "TLS", "ssl": lambda f: f["proto"] == "TLS", "quic": lambda f: f["proto"] == "QUIC",
    "http": lambda f: f["proto"] == "HTTP", "icmp": lambda f: f["proto"] in ("ICMP", "ICMPv6"), "arp": lambda f: f["proto"] == "ARP",
    "ssdp": lambda f: f["proto"] == "SSDP", "ntp": lambda f: f["proto"] == "NTP", "dhcp": lambda f: f["proto"] == "DHCP",
    "blocked": lambda f: bool(f.get("blocked")), "ads": lambda f: f.get("category") == "ads",
    "trackers": lambda f: f.get("category") in ("trackers", "telemetry"), "tracking": lambda f: f.get("category") in BAD_CATS,
    "plain": lambda f: bool(f.get("plain")), "unencrypted": lambda f: bool(f.get("plain")),
    "leak": lambda f: bool(f.get("flag")), "flagged": lambda f: bool(f.get("flag")),
    "local": lambda f: _private(f.get("remote")), "internet": lambda f: not _private(f.get("remote")),
    "packet": lambda f: f["source"] == "packet", "conn": lambda f: f["source"] == "conn", "lookup": lambda f: f["source"] == "dns",
}
TOKEN = re.compile(r'\s*(?:(\(|\))|(&&|\|\||!=|==|>=|<=|>|<|!|~)|("(?:[^"\\]|\\.)*"|\'[^\']*\')|([A-Za-z0-9_.:\-/*]+))')


class FilterError(ValueError):
    pass


def compile_filter(text: str) -> Callable[[dict[str, Any]], bool]:
    text = (text or "").strip()
    if not text:
        return lambda f: True
    toks: list[str] = []
    pos = 0
    while pos < len(text):
        m = TOKEN.match(text, pos)
        if not m or m.end() == pos:
            raise FilterError(f"Don't understand '{text[pos:pos + 12]}'")
        toks.append(next(g for g in m.groups() if g is not None))
        pos = m.end()
        if pos < len(text) and not text[pos:].strip():
            break
    i = 0

    def peek():
        return toks[i].lower() if i < len(toks) else None

    def take():
        nonlocal i
        i += 1
        return toks[i - 1]

    def p_or():
        left = p_and()
        while peek() in ("or", "||"):
            take()
            right = p_and()
            left = (lambda a, b: lambda f: a(f) or b(f))(left, right)
        return left

    def p_and():
        left = p_not()
        while peek() in ("and", "&&"):
            take()
            right = p_not()
            left = (lambda a, b: lambda f: a(f) and b(f))(left, right)
        return left

    def p_not():
        if peek() in ("not", "!"):
            take()
            inner = p_not()
            return lambda f: not inner(f)
        return p_atom()

    def p_atom():
        if peek() is None:
            raise FilterError("The filter ends too early")
        if peek() == "(":
            take()
            e = p_or()
            if peek() != ")":
                raise FilterError("Missing )")
            take()
            return e
        word = take()
        key = word.lower()
        op = peek()
        if op in ("==", "!=", ">", "<", ">=", "<=", "contains", "matches", "~", "eq", "ne", "gt", "lt", "in"):
            take()
            if peek() is None:
                raise FilterError(f"'{word} {op}' needs a value")
            raw = take()
            val = raw[1:-1] if raw[:1] in ('"', "'") else raw
            field = FIELD_ALIASES.get(key)
            if not field:
                raise FilterError(f"Unknown field '{word}'. Try device, ip, port, domain, app, category or proto")
            return _cmp(field, {"eq": "==", "ne": "!=", "gt": ">", "lt": "<", "~": "matches"}.get(op, op), val)
        if key in BARE:
            return BARE[key]
        if key in FIELD_ALIASES:  # field present, e.g. "tls.sni"
            field = FIELD_ALIASES[key]
            return lambda f: bool(_values(f, field))
        raise FilterError(f"Unknown word '{word}'. Try dns, tls, http, blocked, ads or a field like device == \"TV\"")

    fn = p_or()
    if i != len(toks):
        raise FilterError(f"Unexpected '{toks[i]}'")
    return fn


def _values(f: dict[str, Any], field: str) -> list[Any]:
    if field == "ip.addr":
        return [x for x in (f.get("src"), f.get("dst")) if x]
    if field == "ip.src":
        return [f.get("src")] if f.get("src") else []
    if field == "ip.dst":
        return [f.get("dst")] if f.get("dst") else []
    if field == "host":
        return [x for x in (f.get("src"), f.get("dst"), f.get("domain")) if x]
    if field in ("port", "tcp.port", "udp.port"):
        if field == "tcp.port" and f.get("l4") != "tcp":
            return []
        if field == "udp.port" and f.get("l4") != "udp":
            return []
        return [x for x in (f.get("sport"), f.get("dport")) if x is not None]
    if field == "device":
        return [f.get("device") or "", f.get("mac") or ""]
    v = f.get(field)
    return [] if v is None else [v]


def _cmp(field: str, op: str, val: str):
    if op == "matches":
        try:
            rx = re.compile(val, re.I)
        except re.error as err:
            raise FilterError(f"Bad pattern: {err}") from err
        return lambda f: any(rx.search(str(x)) for x in _values(f, field))
    if op == "contains":
        v = val.lower()
        return lambda f: any(v in str(x).lower() for x in _values(f, field))
    if op == "in":
        opts = {x.strip().lower() for x in val.strip("{}").split(",")}
        return lambda f: any(str(x).lower() in opts for x in _values(f, field))
    num = None
    try:
        num = float(val)
    except ValueError:
        pass
    if op in (">", "<", ">=", "<="):
        if num is None:
            raise FilterError(f"'{op}' needs a number")
        cmp = {">": float.__gt__, "<": float.__lt__, ">=": float.__ge__, "<=": float.__le__}[op]
        return lambda f: any(isinstance(x, (int, float)) and cmp(float(x), num) for x in _values(f, field))
    v = val.lower()
    if field == "device":
        eq = lambda f: any(v == str(x).lower() for x in _values(f, field)) or v in str(f.get("device") or "").lower()  # noqa: E731
    elif field == "domain":
        eq = lambda f: any(str(x).lower() == v or str(x).lower().endswith("." + v) for x in _values(f, field))  # noqa: E731
    else:
        eq = lambda f: any(str(x).lower() == v or (num is not None and isinstance(x, (int, float)) and x == num)  # noqa: E731
                           for x in _values(f, field))
    return eq if op == "==" else (lambda f: not eq(f))


# -- the inspector ------------------------------------------------------------------------------------
class Inspector:
    def __init__(self, monitor, size: int = 20000) -> None:
        self.monitor = monitor
        self.frames: deque[dict[str, Any]] = deque(maxlen=size)
        self._ids = itertools.count(1)
        self.last_id = 0
        self.started = time.time()
        self.seen_remote: dict[tuple[str, str], float] = {}   # (mac, remote/domain) -> first seen
        self.last_lookup: dict[str, float] = {}                # mac -> last DNS lookup through Sentinel

    # -- feeding -----------------------------------------------------------------------------
    def _add(self, f: dict[str, Any]) -> dict[str, Any]:
        f["id"] = next(self._ids)
        self.last_id = f["id"]
        mac = f.get("mac")
        if mac:
            f["device"] = self.monitor.display_name(mac)
        key = (mac, f.get("domain") or f.get("remote"))
        if mac and key[1] and key not in self.seen_remote:
            self.seen_remote[key] = f["ts"]
            f["new"] = time.time() - self.started > 600     # first time this device talks to it (after warm-up)
        f["color"] = ("blocked" if f.get("blocked") else "flag" if f.get("flag") else "plain" if f.get("plain")
                      else "ads" if f.get("category") in BAD_CATS else PROTO_COLOR.get(f["proto"], "other"))
        self.frames.append(f)
        if len(self.seen_remote) > 200000:
            self.seen_remote.clear()
        return f

    def on_dns(self, mac, ip, domain, qtype, category, blocked, reason=None) -> None:
        from leaks import flag_for
        if mac:
            self.last_lookup[mac] = time.time()
        flag = flag_for(domain)
        self._add({"ts": time.time(), "source": "dns", "mac": mac, "src": ip, "dst": self.monitor.local_ip,
                   "proto": "DNS", "l4": "udp", "sport": None, "dport": 53, "len": 60 + len(domain or ""),
                   "domain": domain, "category": flag["kind"] if flag else category, "blocked": bool(blocked), "reason": reason,
                   "flag": flag["label"] if flag else None, "dir": "out",
                   "info": f"Query {qtype} {domain}{' - blocked (' + reason + ')' if blocked and reason else ' - blocked' if blocked else ''}"})

    def on_conn(self, mac: str, dev_ip: str, remote: str, proto: str, port: int, domain: str | None,
                app: str | None, category: str | None) -> None:
        from leaks import flag_for
        flag = flag_for(domain) if domain else None
        plain = proto == "tcp" and port in (80, 21, 23, 8080)
        self._add({"ts": time.time(), "source": "conn", "mac": mac, "src": dev_ip, "dst": remote, "remote": remote,
                   "proto": "TCP" if proto == "tcp" else ("QUIC" if port == 443 else "UDP"), "l4": proto,
                   "sport": None, "dport": port, "len": 0, "domain": domain, "app": app,
                   "category": flag["kind"] if flag else category, "plain": plain, "flag": flag["label"] if flag else None,
                   "dir": "out", "info": f"New connection → {domain or remote}:{port}{' (unencrypted)' if plain else ''}"})

    def on_packet(self, pk: dict[str, Any], ts: float, capture_id: str, index: int) -> dict[str, Any]:
        from leaks import flag_for
        src, dst = pk.get("src"), pk.get("dst")
        mac = None
        out = True
        for ip, is_src in ((src, True), (dst, False)):
            if ip and _private(ip) and ip != self.monitor.local_ip:
                m, _d = self.monitor.client_for_ip(ip)
                if m:
                    mac, out = m, is_src
                    break
        if not mac and pk.get("eth_src"):
            mac = pk["eth_src"] if pk["eth_src"] in self.monitor.store.state["devices"] else None
        remote = dst if out else src
        domain = pk.get("domain")
        if not domain and remote and self.monitor.flows:
            domain = self.monitor.flows.ip_domain.get(remote, (None, 0))[0]
        flag = flag_for(domain) if domain else None
        cat = None
        app = None
        if domain and self.monitor.flows:
            a = self.monitor.flows.app_for(domain)
            if a:
                app, cat = a[1], a[2]
        return self._add({"ts": ts, "source": "packet", "capture": capture_id, "index": index, "mac": mac,
                          "src": src, "dst": dst, "remote": remote, "proto": pk["proto"],
                          "l4": {"TCP": "tcp", "TLS": "tcp", "HTTP": "tcp"}.get(pk["proto"], "udp" if pk.get("ip_proto") == 17 else None),
                          "sport": pk.get("sport"), "dport": pk.get("dport"), "len": pk["len"], "domain": domain, "app": app,
                          "category": flag["kind"] if flag else cat, "plain": bool(pk.get("plain")),
                          "flag": flag["label"] if flag else None, "dir": "out" if out else "in", "info": pk.get("info", "")})

    # -- reading -------------------------------------------------------------------------------
    @staticmethod
    def public(f: dict[str, Any]) -> dict[str, Any]:
        return {k: v for k, v in f.items() if k != "raw"}

    def query(self, flt: str = "", since_id: int = 0, limit: int = 300, before_id: int | None = None) -> dict[str, Any]:
        pred = compile_filter(flt)
        out = []
        for f in reversed(self.frames):
            if f["id"] <= since_id:
                break
            if before_id and f["id"] >= before_id:
                continue
            try:
                ok = pred(f)
            except Exception:  # noqa: BLE001
                ok = False
            if ok:
                out.append(self.public(f))
                if len(out) >= limit:
                    break
        return {"frames": out, "last_id": self.last_id, "total": len(self.frames),
                "oldest": self.frames[0]["ts"] if self.frames else None}

    def get(self, fid: int) -> dict[str, Any] | None:
        for f in reversed(self.frames):
            if f["id"] == fid:
                return f
            if f["id"] < fid:
                break
        return None

    def _sel(self, flt: str, minutes: float | None) -> list[dict[str, Any]]:
        pred = compile_filter(flt)
        cut = time.time() - minutes * 60 if minutes else 0
        return [f for f in self.frames if f["ts"] >= cut and pred(f)]

    # -- statistics (Wireshark's Statistics menu) ----------------------------------------------------
    def conversations(self, flt: str = "", minutes: float | None = None) -> list[dict[str, Any]]:
        conv: dict[tuple, dict[str, Any]] = {}
        for f in self._sel(flt, minutes):
            other = f.get("domain") or f.get("remote") or f.get("dst")
            if not f.get("mac") or not other:
                continue
            k = (f["mac"], other)
            c = conv.setdefault(k, {"mac": f["mac"], "device": f.get("device"), "peer": other, "frames": 0, "bytes": 0,
                                    "first": f["ts"], "last": f["ts"], "protos": Counter(), "ports": set(), "blocked": 0,
                                    "flag": None, "category": f.get("category"), "out": 0, "in": 0})
            c["frames"] += 1
            c["bytes"] += f.get("len") or 0
            c["out" if f.get("dir") == "out" else "in"] += f.get("len") or 0
            c["last"] = max(c["last"], f["ts"])
            c["first"] = min(c["first"], f["ts"])
            c["protos"][f["proto"]] += 1
            if f.get("dport"):
                c["ports"].add(f["dport"])
            c["blocked"] += 1 if f.get("blocked") else 0
            c["flag"] = c["flag"] or f.get("flag")
        rows = []
        for c in conv.values():
            c["duration"] = c["last"] - c["first"]
            c["protos"] = [p for p, _ in c["protos"].most_common(3)]
            c["ports"] = sorted(c["ports"])[:6]
            rows.append(c)
        return sorted(rows, key=lambda r: (-r["bytes"], -r["frames"]))[:300]

    def endpoints(self, flt: str = "", minutes: float | None = None) -> list[dict[str, Any]]:
        ep: dict[str, dict[str, Any]] = {}
        for f in self._sel(flt, minutes):
            name = f.get("domain") or f.get("remote")
            if not name:
                continue
            e = ep.setdefault(name, {"name": name, "ips": set(), "devices": set(), "frames": 0, "bytes": 0, "category": f.get("category"),
                                     "flag": None, "blocked": 0, "first": f["ts"], "last": f["ts"], "local": _private(f.get("remote"))
                                     if f.get("remote") else False})
            if f.get("remote"):
                e["ips"].add(f["remote"])
            if f.get("device"):
                e["devices"].add(f["device"])
            e["frames"] += 1
            e["bytes"] += f.get("len") or 0
            e["blocked"] += 1 if f.get("blocked") else 0
            e["flag"] = e["flag"] or f.get("flag")
            e["last"] = max(e["last"], f["ts"])
        rows = [{**e, "ips": sorted(e["ips"])[:4], "devices": sorted(e["devices"])[:8], "n_devices": len(e["devices"])} for e in ep.values()]
        return sorted(rows, key=lambda r: (-r["frames"], -r["bytes"]))[:400]

    def protocols(self, flt: str = "", minutes: float | None = None) -> dict[str, Any]:
        sel = self._sel(flt, minutes)
        by_proto: dict[str, list[int]] = defaultdict(lambda: [0, 0])
        by_cat: dict[str, list[int]] = defaultdict(lambda: [0, 0])
        for f in sel:
            by_proto[f["proto"]][0] += 1
            by_proto[f["proto"]][1] += f.get("len") or 0
            c = f.get("category") or "other"
            by_cat[c][0] += 1
            by_cat[c][1] += f.get("len") or 0
        n = len(sel) or 1
        enc = sum(1 for f in sel if f["proto"] in ("TLS", "QUIC") or f.get("dport") in (443, 853))
        plain = sum(1 for f in sel if f.get("plain"))
        return {"frames": len(sel),
                "protocols": [{"proto": p, "frames": v[0], "bytes": v[1], "pct": round(v[0] * 100 / n, 1)}
                              for p, v in sorted(by_proto.items(), key=lambda x: -x[1][0])],
                "categories": [{"category": c, "frames": v[0], "bytes": v[1], "pct": round(v[0] * 100 / n, 1)}
                               for c, v in sorted(by_cat.items(), key=lambda x: -x[1][0])],
                "encrypted_pct": round(enc * 100 / n, 1), "plain": plain}

    def io_graph(self, flt: str = "", minutes: float = 10, buckets: int = 60) -> dict[str, Any]:
        now = time.time()
        width = minutes * 60 / buckets
        counts = [0] * buckets
        byts = [0] * buckets
        flagged = [0] * buckets
        for f in self._sel(flt, minutes):
            b = int((f["ts"] - (now - minutes * 60)) // width)
            if 0 <= b < buckets:
                counts[b] += 1
                byts[b] += f.get("len") or 0
                flagged[b] += 1 if (f.get("flag") or f.get("category") in BAD_CATS) else 0
        return {"start": now - minutes * 60, "width": width, "frames": counts, "bytes": byts, "flagged": flagged}

    def expert(self, flt: str = "", minutes: float | None = None) -> list[dict[str, Any]]:
        """Wireshark's Expert Info, for a home: things worth a closer look."""
        sel = self._sel(flt, minutes)
        found: dict[tuple, dict[str, Any]] = {}

        def add(sev, kind, title, explain, f, key=None):
            k = (kind, f.get("mac"), key or f.get("domain") or f.get("remote"))
            e = found.setdefault(k, {"severity": sev, "kind": kind, "title": title, "explain": explain, "device": f.get("device"),
                                     "mac": f.get("mac"), "what": key or f.get("domain") or f.get("remote"), "count": 0,
                                     "last": f["ts"], "example": f["id"]})
            e["count"] += 1
            e["last"] = max(e["last"], f["ts"])

        for f in sel:
            if f.get("flag"):
                add("warning", "leak", f["flag"], "This device is talking to a service known for collecting viewing, usage or "
                    "advertising data. See the device's privacy report for what it means and how to stop it.", f)
            if f.get("plain") and not _private(f.get("remote")):
                add("warning", "plain", "Unencrypted connection", "Anything sent here can be read by anyone along the way. "
                    "Modern apps should use HTTPS.", f)
            if f.get("category") == "malware":
                add("error", "malware", "Malware / phishing address", "Sentinel blocked a lookup for a known dangerous site. "
                    "If it repeats, the device may be infected.", f)
            if f.get("category") == "dns_bypass" or (f.get("dport") in (853,) and not f.get("blocked")):
                add("warning", "bypass", "Tried to bypass your DNS", "The device tried to use its own encrypted DNS, which would hide "
                    "its lookups from Sentinel and skip ad blocking.", f)
            if f.get("dport") in (23, 3389, 445, 6881) and not _private(f.get("remote")):
                add("warning", "port", f"Unusual port {f['dport']}", "Telnet, remote desktop, file sharing and torrents leaving your "
                    "network are worth checking.", f, key=f"{f.get('remote')}:{f['dport']}")
            if f.get("new") and f.get("category") in BAD_CATS:
                add("note", "new", "New tracker contacted", "First time this device talked to this tracker since Sentinel started.", f)
            if f.get("blocked") and f.get("category") in ("ads", "trackers"):
                add("chat", "blocked", "Tracking blocked", "Sentinel stopped this lookup, so nothing was sent.", f)
        order = {"error": 0, "warning": 1, "note": 2, "chat": 3}
        return sorted(found.values(), key=lambda e: (order[e["severity"]], -e["count"]))[:300]
