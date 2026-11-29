"""DNS shield: ad blocking, category filtering per device, and DNS insight.

Point your router's DHCP "DNS server" at the Home Assistant machine's IP and
every device on the network resolves through here.
"""

from __future__ import annotations

import asyncio
import collections
import logging
import math
import os
import re
import struct
import time
from typing import Any, Callable

import aiohttp
from dnslib import AAAA, QTYPE, RCODE, RR, A, DNSRecord

import classify

_LOGGER = logging.getLogger(__name__)

_HOSTS_LINE = re.compile(r"^\s*(?:0\.0\.0\.0|127\.0\.0\.1|::1?)?\s*([a-z0-9][a-z0-9._-]*\.[a-z]{2,})\s*$", re.I)
_SKIP = {"localhost", "localhost.localdomain", "local", "broadcasthost", "0.0.0.0"}


def _entropy(label: str) -> float:
    if not label:
        return 0.0
    counts = collections.Counter(label)
    n = len(label)
    return -sum(c / n * math.log2(c / n) for c in counts.values())


def parse_list(text: str) -> set[str]:
    out: set[str] = set()
    for raw in text.splitlines():
        line = raw.split("#", 1)[0].strip()
        if not line or line.startswith("!"):
            continue
        if line.startswith("||") and line.endswith("^"):  # adblock syntax
            line = line[2:-1]
        m = _HOSTS_LINE.match(line)
        if m:
            dom = m.group(1).lower().rstrip(".")
            if dom not in _SKIP:
                out.add(dom)
    return out


def _write_lines(path: str, items: set[str]) -> None:
    tmp = path + ".tmp"
    with open(tmp, "w", encoding="utf-8") as fh:
        fh.write("\n".join(items))
    os.replace(tmp, path)


class Blocklists:
    def __init__(self, data_dir: str) -> None:
        self.dir = os.path.join(data_dir, "lists")
        os.makedirs(self.dir, exist_ok=True)
        self.sets: dict[str, set[str]] = {}
        self.meta: dict[str, dict[str, Any]] = {}

    def load_cached(self) -> None:
        for cat in classify.BLOCKLIST_SOURCES:
            path = os.path.join(self.dir, f"{cat}.txt")
            if os.path.exists(path):
                with open(path, encoding="utf-8") as fh:
                    self.sets[cat] = set(fh.read().split())
                self.meta[cat] = {"count": len(self.sets[cat]), "updated": os.path.getmtime(path)}

    async def refresh(self) -> None:
        timeout = aiohttp.ClientTimeout(total=120)
        async with aiohttp.ClientSession(timeout=timeout) as session:
            for cat, urls in classify.BLOCKLIST_SOURCES.items():
                merged: set[str] = set()
                for url in urls:
                    try:
                        async with session.get(url) as resp:
                            if resp.status == 200:
                                merged |= await asyncio.get_running_loop().run_in_executor(
                                    None, parse_list, await resp.text(errors="ignore"))
                            else:
                                _LOGGER.warning("Blocklist %s returned HTTP %s", url, resp.status)
                    except (aiohttp.ClientError, asyncio.TimeoutError) as err:
                        _LOGGER.warning("Could not download %s: %s", url, err)
                if merged:
                    self.sets[cat] = merged
                    self.meta[cat] = {"count": len(merged), "updated": time.time()}
                    path = os.path.join(self.dir, f"{cat}.txt")
                    await asyncio.get_running_loop().run_in_executor(None, _write_lines, path, merged)
                    _LOGGER.info("Blocklist %s: %d domains", cat, len(merged))

    def category(self, domain: str) -> str | None:
        suffixes = list(classify.iter_suffixes(domain))
        malware = self.sets.get("malware")
        if malware and any(s in malware for s in suffixes):
            return "malware"
        # Most specific suffix wins, so ads.example-tv.com beats example-tv.com.
        for suffix in suffixes:
            cur = classify.curated_exact(suffix)
            if cur:
                return cur
            for cat in ("adult", "gambling", "dns_bypass", "ads"):
                s = self.sets.get(cat)
                if s and suffix in s:
                    return cat
        return None


class _Cache:
    def __init__(self, size: int = 5000) -> None:
        self.data: collections.OrderedDict[tuple, tuple[float, bytes]] = collections.OrderedDict()
        self.size = size

    def get(self, key: tuple) -> bytes | None:
        hit = self.data.get(key)
        if not hit:
            return None
        if hit[0] < time.time():
            self.data.pop(key, None)
            return None
        self.data.move_to_end(key)
        return hit[1]

    def put(self, key: tuple, raw: bytes, ttl: int) -> None:
        self.data[key] = (time.time() + max(5, min(ttl, 3600)), raw)
        self.data.move_to_end(key)
        while len(self.data) > self.size:
            self.data.popitem(last=False)


class _UpstreamProto(asyncio.DatagramProtocol):
    def __init__(self, fut: asyncio.Future) -> None:
        self.fut = fut

    def datagram_received(self, data: bytes, addr) -> None:
        if not self.fut.done():
            self.fut.set_result(data)

    def error_received(self, exc) -> None:
        if not self.fut.done():
            self.fut.set_exception(exc)


class DNSShield:
    def __init__(self, data_dir: str, upstreams: list[str], settings: Callable[[], dict],
                 resolve_client: Callable[[str], tuple[str | None, dict | None]],
                 on_alert: Callable[..., Any]) -> None:
        self.blocklists = Blocklists(data_dir)
        self.upstreams = [u.strip() for u in upstreams if u.strip()] or ["1.1.1.1"]
        self.settings = settings
        self.resolve_client = resolve_client
        self.on_alert = on_alert
        self.cache = _Cache()
        self.log: collections.deque[dict] = collections.deque(maxlen=800)
        self.total = 0
        self.blocked = 0
        self.top_blocked: collections.Counter[str] = collections.Counter()
        self.top_domains: collections.Counter[str] = collections.Counter()
        self.pending_counts: dict[tuple[str, str], list[int]] = {}
        self.client_qps: collections.Counter[str] = collections.Counter()
        self._alerted: dict[tuple[str, str], float] = {}
        self._dga: dict[str, collections.deque] = {}
        self.running = False
        self.error: str | None = None
        self.port = 53
        self.upstream_for: Callable[[str | None], list[str] | None] | None = None
        self.on_query: Callable[..., None] | None = None   # persistent log (2-year history)
        self.local_records: dict[str, Callable[[], str | None]] = {}
        self.guest_hook: Callable[[str | None, str], str | None] | None = None
        self.on_lookup: Callable[[str | None, str, bool], None] | None = None   # usage tracker
        self.on_answer: Callable[[str, list[str]], None] | None = None          # IP -> name, for connections
        self.rules = None            # rules.Rules - scheduled app/site blocking
        self._last_rule: str | None = None
        self._last_rule_obj: dict | None = None
        self._last_reason: str | None = None  # name -> current IP (split DNS)

    # -- policy -------------------------------------------------------------
    def _label(self, cat: str) -> str:
        return classify.TRAFFIC_CATEGORIES.get(cat, {}).get("label", cat.replace("_", " ").title())

    def decide(self, domain: str, mac: str | None, dev: dict | None) -> tuple[bool, str, bool]:
        """Return (blocked, category, nxdomain). Sets self._last_reason when blocked."""
        s = self.settings()
        self._last_reason = None
        d = domain.lower().rstrip(".")
        suffixes = set(classify.iter_suffixes(d)) | {d}
        allow = {x.lower() for x in s.get("custom_allowlist", [])}
        if suffixes & allow:
            return False, classify.curated_category(d) or "other", False
        if s.get("block_doh") and d == "use-application-dns.net":
            self._last_reason = "DNS bypass protection"
            return True, "dns_bypass", True
        cat = self.blocklists.category(d) or "other"
        if self.rules is not None:
            rule = self.rules.match_rule(d, mac)
            if rule:
                self._last_rule = rule["name"]
                self._last_rule_obj = rule
                self._last_reason = f"Rule: {rule['name']}"
                return True, cat, False
        custom = {x.lower() for x in s.get("custom_blocklist", [])}
        if suffixes & custom:
            self._last_reason = "Your block list"
            return True, cat if cat != "other" else "custom", False
        if dev and dev.get("block_domains") and suffixes & set(dev["block_domains"]):
            self._last_reason = "Blocked for this device (privacy report)"
            return True, cat if cat != "other" else "custom", False
        if dev and dev.get("internet_blocked"):
            self._last_reason = "Internet off for this device"
            return True, cat, False
        blocked_cats: set[str] = set()
        if s.get("adblock_enabled", True):
            blocked_cats |= set(s.get("global_blocked_categories", []))
        else:
            blocked_cats |= {c for c in s.get("global_blocked_categories", []) if c not in ("ads", "trackers")}
        if s.get("block_doh"):
            blocked_cats.add("dns_bypass")
        if dev:
            if not dev.get("adblock", True):
                blocked_cats -= {"ads", "trackers"}
            blocked_cats |= set(dev.get("blocked_categories", []))
        blocked_cats.add("malware")  # always on
        if cat in blocked_cats:
            dev_only = dev and cat in set(dev.get("blocked_categories", [])) and cat not in set(s.get("global_blocked_categories", []))
            self._last_reason = ("Blocked for this device: " if dev_only else "") + self._label(cat)
            return True, cat, False
        return False, cat, False

    # -- request handling ---------------------------------------------------
    async def handle(self, data: bytes, client_ip: str, tcp: bool = False) -> bytes | None:
        try:
            req = DNSRecord.parse(data)
        except Exception:  # noqa: BLE001 - malformed packet
            return None
        if not req.questions:
            return None
        q = req.questions[0]
        qname = str(q.qname).rstrip(".")
        qtype = q.qtype
        local = self.local_records.get(qname.lower())
        if self.guest_hook is not None:
            gmac, _gdev = self.resolve_client(client_ip)
            gip = self.guest_hook(gmac, qname)
            if gip:
                local = lambda: gip  # noqa: E731 - guest sign-in page
        if local is not None:  # e.g. sentinel.home.arpa -> Home Assistant
            reply = req.reply()
            ip = local()
            if ip and qtype in (QTYPE.A, QTYPE.ANY):
                reply.add_answer(RR(q.qname, QTYPE.A, rdata=A(ip), ttl=300))
            reply.header.aa = 1
            return reply.pack()
        blocked, cat, nx = self.account(qname, qtype, client_ip)
        if blocked:
            reply = req.reply()
            if nx:
                reply.header.rcode = RCODE.NXDOMAIN
            elif qtype == QTYPE.A:
                reply.add_answer(RR(q.qname, QTYPE.A, rdata=A("0.0.0.0"), ttl=60))
            elif qtype == QTYPE.AAAA:
                reply.add_answer(RR(q.qname, QTYPE.AAAA, rdata=AAAA("::"), ttl=60))
            else:
                reply.header.rcode = RCODE.NXDOMAIN
            return reply.pack()
        mac, dev = self.resolve_client(client_ip)
        upstreams = self.upstream_for(mac) if self.upstream_for else None
        ckey = (qname.lower(), qtype, ",".join(upstreams) if upstreams else "")
        cached = self.cache.get(ckey)
        if cached:
            return data[:2] + cached[2:]
        raw = await self._forward(data, tcp, upstreams)
        if raw is None:
            reply = req.reply()
            reply.header.rcode = RCODE.SERVFAIL
            return reply.pack()
        try:
            resp = DNSRecord.parse(raw)
            if resp.header.rcode == RCODE.NXDOMAIN:
                self._dga_check(mac, dev, qname, client_ip)
            ttl = min((rr.ttl for rr in resp.rr), default=60)
            if self.on_answer:
                ips = [str(rr.rdata) for rr in resp.rr if rr.rtype in (QTYPE.A, QTYPE.AAAA)]
                if ips:
                    self.on_answer(qname, ips)
            if resp.header.rcode in (RCODE.NOERROR, RCODE.NXDOMAIN) and not resp.header.tc:
                self.cache.put(ckey, raw, ttl)
        except Exception:  # noqa: BLE001
            pass
        return raw

    def account(self, qname: str, qtype: int, client_ip: str) -> tuple[bool, str, bool]:
        """Apply policy and record stats for one lookup."""
        mac, dev = self.resolve_client(client_ip)
        self._last_rule = None
        self._last_rule_obj = None
        blocked, cat, nx = self.decide(qname, mac, dev)
        reason = self._last_reason if blocked else None
        self.total += 1
        self.client_qps[mac or client_ip] += 1
        key = (mac or client_ip, cat)
        cnt = self.pending_counts.setdefault(key, [0, 0])
        cnt[0] += 1
        entry = {"ts": time.time(), "ip": client_ip, "mac": mac,
                 "name": (dev or {}).get("name") or (dev or {}).get("hostname") or client_ip,
                 "domain": qname, "type": QTYPE.get(qtype, str(qtype)), "category": cat, "blocked": blocked,
                 "rule": self._last_rule if blocked else None, "reason": reason,
                 "dev_category": (dev or {}).get("category"),
                 "category_label": self._label(cat)}
        self.log.append(entry)
        if self.on_query:
            self.on_query(mac, client_ip, qname.lower(), entry["type"], cat, blocked, reason)
        if self.on_lookup:
            try:
                self.on_lookup(mac, qname, blocked)
            except Exception:  # noqa: BLE001
                pass
        if blocked:
            self.blocked += 1
            cnt[1] += 1
            self.top_blocked[qname] += 1
            if cat == "malware":
                self._threat(mac, dev, qname, client_ip)
            rule = self._last_rule_obj
            if rule and rule.get("notify") and not self._rate_limited((mac or client_ip, "rule:" + rule["id"]), 1800):
                self.on_alert("warning", "blocked_attempt", f"{entry['name']} tried {rule['apps']}",
                              f"Blocked by \"{rule['name']}\" ({qname}).", mac)
        else:
            self.top_domains[qname] += 1
            if len(self.top_domains) > 20000:
                self.top_domains = collections.Counter(dict(self.top_domains.most_common(5000)))
        return blocked, cat, nx

    async def _forward(self, data: bytes, tcp: bool, upstreams: list[str] | None = None) -> bytes | None:
        loop = asyncio.get_running_loop()
        ups = upstreams or self.upstreams
        attempts = [(u, True) for u in ups] if tcp else []
        attempts += [(u, False) for u in ups]
        for upstream, use_tcp in attempts:
            host, _, port = upstream.partition(":")
            port_i = int(port or 53)
            try:
                if use_tcp:
                    reader, writer = await asyncio.wait_for(asyncio.open_connection(host, port_i), 3)
                    writer.write(struct.pack("!H", len(data)) + data)
                    await writer.drain()
                    ln = struct.unpack("!H", await asyncio.wait_for(reader.readexactly(2), 3))[0]
                    raw = await asyncio.wait_for(reader.readexactly(ln), 3)
                    writer.close()
                    return raw
                fut = loop.create_future()
                transport, _ = await loop.create_datagram_endpoint(
                    lambda: _UpstreamProto(fut), remote_addr=(host, port_i))
                try:
                    transport.sendto(data)
                    return await asyncio.wait_for(fut, 2.5)
                finally:
                    transport.close()
            except (OSError, asyncio.TimeoutError, asyncio.IncompleteReadError):
                continue
        return None

    # -- security heuristics ------------------------------------------------
    def _rate_limited(self, key: tuple[str, str], seconds: int = 3600) -> bool:
        now = time.time()
        if now - self._alerted.get(key, 0) < seconds:
            return True
        self._alerted[key] = now
        return False

    def _threat(self, mac, dev, domain, ip) -> None:
        if not self.settings().get("threat_alerts", True):
            return
        if self._rate_limited((mac or ip, domain)):
            return
        name = (dev or {}).get("name") or (dev or {}).get("hostname") or ip
        self.on_alert("critical", "threat", f"Threat blocked on {name}",
                      f"{name} tried to reach {domain}, a known malware/phishing domain. "
                      "The request was blocked. If this keeps happening the device may be infected.", mac)

    def _dga_check(self, mac, dev, domain, ip) -> None:
        if not self.settings().get("dga_alerts", True):
            return
        label = domain.split(".")[0]
        if len(label) < 12 or _entropy(label) < 3.5:
            return
        dq = self._dga.setdefault(mac or ip, collections.deque(maxlen=60))
        now = time.time()
        dq.append(now)
        recent = [t for t in dq if now - t < 600]
        if len(recent) >= 25 and not self._rate_limited((mac or ip, "dga"), 6 * 3600):
            name = (dev or {}).get("name") or (dev or {}).get("hostname") or ip
            self.on_alert("warning", "dga", f"Suspicious DNS pattern on {name}",
                          f"{name} looked up {len(recent)} random-looking domains that don't exist in 10 "
                          "minutes. Malware uses this to find its control servers.", mac)

    def drain_counts(self) -> dict[tuple[str, str], list[int]]:
        counts, self.pending_counts = self.pending_counts, {}
        return counts

    def stats(self) -> dict[str, Any]:
        return {
            "running": self.running, "error": self.error, "port": self.port,
            "total": self.total, "blocked": self.blocked,
            "pct": round(self.blocked / self.total * 100, 1) if self.total else 0,
            "top_blocked": self.top_blocked.most_common(15),
            "top_domains": self.top_domains.most_common(15),
            "lists": self.blocklists.meta,
            "upstreams": self.upstreams,
        }

    # -- servers ------------------------------------------------------------
    async def start(self, port: int) -> None:
        self.port = port
        self.blocklists.load_cached()
        loop = asyncio.get_running_loop()
        shield = self

        class UDPProto(asyncio.DatagramProtocol):
            def connection_made(self, transport):
                self.transport = transport

            def datagram_received(self, data, addr):
                async def run():
                    resp = await shield.handle(data, addr[0])
                    if resp:
                        if len(resp) > 1232:  # avoid fragmentation, client retries on TCP
                            try:
                                r = DNSRecord.parse(resp)
                                r.rr = []
                                r.header.tc = 1
                                resp = r.pack()
                            except Exception:  # noqa: BLE001
                                pass
                        self.transport.sendto(resp, addr)
                asyncio.ensure_future(run())

        async def tcp_handler(reader: asyncio.StreamReader, writer: asyncio.StreamWriter):
            peer = writer.get_extra_info("peername")[0]
            try:
                while True:
                    ln = struct.unpack("!H", await asyncio.wait_for(reader.readexactly(2), 10))[0]
                    data = await reader.readexactly(ln)
                    resp = await shield.handle(data, peer, tcp=True)
                    if resp:
                        writer.write(struct.pack("!H", len(resp)) + resp)
                        await writer.drain()
            except (asyncio.IncompleteReadError, asyncio.TimeoutError, ConnectionError):
                pass
            finally:
                writer.close()

        try:
            await loop.create_datagram_endpoint(UDPProto, local_addr=("0.0.0.0", port))
            await asyncio.start_server(tcp_handler, "0.0.0.0", port)
            self.running = True
            _LOGGER.info("DNS shield listening on port %d", port)
        except OSError as err:
            self.error = (f"Port {port} is in use (is AdGuard Home or Pi-hole running?). "
                          f"Change dns_port or stop the other DNS add-on. ({err})")
            _LOGGER.error(self.error)
            return
        asyncio.create_task(self._refresh_loop())

    async def _refresh_loop(self) -> None:
        while True:
            meta = self.blocklists.meta
            stale = any(cat not in meta or time.time() - meta[cat].get("updated", 0) > 86400
                        for cat in classify.BLOCKLIST_SOURCES)
            if stale:
                await self.blocklists.refresh()
            await asyncio.sleep(3600)
