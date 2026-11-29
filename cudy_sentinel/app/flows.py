"""Who talks to what: ports per device, and a usage tracker (which apps and sites, for how long).

Sources, best first:
- Connection tracking (conntrack) - from an OpenWrt router over SSH, and from the
  Home Assistant host itself for devices routed through it (gateway / VPN mode).
  Gives ports, bytes and accurate "active" minutes.
- DNS lookups seen by the Sentinel DNS shield - works with stock Cudy firmware too.
  Tells which apps and sites each device uses; time is estimated from how often it
  looks them up.

Content itself is not read: almost all traffic is encrypted (HTTPS), so Sentinel
identifies the service (from DNS names and the address it connects to) and measures
time and data, which is what a usage tracker needs.
"""

from __future__ import annotations

import asyncio
import ipaddress
import logging
import re
import time
from collections import defaultdict
from typing import Any

from classify import curated_category
from rules import DEFAULT_GROUPS, site_of

_LOGGER = logging.getLogger(__name__)

SERVICES = {
    ("tcp", 20): "FTP data", ("tcp", 21): "FTP", ("tcp", 22): "SSH", ("tcp", 23): "Telnet", ("tcp", 25): "Email (SMTP)",
    ("udp", 53): "DNS", ("tcp", 53): "DNS", ("udp", 67): "DHCP", ("tcp", 80): "Web (HTTP)", ("udp", 123): "Time (NTP)",
    ("tcp", 110): "Email (POP3)", ("tcp", 143): "Email (IMAP)", ("tcp", 443): "Web (HTTPS)", ("udp", 443): "Web (QUIC)",
    ("tcp", 445): "Windows file sharing", ("udp", 500): "VPN (IPsec)", ("tcp", 465): "Email (SMTPS)", ("tcp", 554): "Camera stream (RTSP)",
    ("tcp", 587): "Email (submission)", ("tcp", 853): "Encrypted DNS (DoT)", ("tcp", 993): "Email (IMAPS)", ("tcp", 995): "Email (POP3S)",
    ("udp", 1194): "VPN (OpenVPN)", ("tcp", 1194): "VPN (OpenVPN)", ("udp", 1900): "Device discovery (SSDP)",
    ("tcp", 1883): "Smart home (MQTT)", ("tcp", 8883): "Smart home (MQTT TLS)", ("udp", 3478): "Calls (STUN)", ("udp", 3479): "Calls (STUN)",
    ("udp", 3480): "Calls (STUN)", ("tcp", 3389): "Remote desktop", ("udp", 3074): "Online gaming", ("tcp", 3074): "Online gaming",
    ("tcp", 3478): "PlayStation", ("tcp", 3479): "PlayStation", ("tcp", 3480): "PlayStation",
    ("udp", 4500): "VPN (IPsec NAT)", ("tcp", 5222): "Chat (XMPP / WhatsApp)", ("tcp", 5223): "Apple push", ("udp", 5353): "Device discovery (mDNS)",
    ("tcp", 5228): "Google push", ("tcp", 5938): "TeamViewer", ("tcp", 6881): "Torrent", ("udp", 6881): "Torrent",
    ("tcp", 8080): "Web (alt)", ("tcp", 8443): "Web (alt HTTPS)", ("tcp", 8123): "Home Assistant", ("udp", 51820): "VPN (WireGuard)",
    ("tcp", 27015): "Steam", ("udp", 27015): "Steam games", ("tcp", 25565): "Minecraft", ("udp", 19132): "Minecraft Bedrock",
    ("udp", 9993): "ZeroTier", ("udp", 41641): "Tailscale", ("udp", 8801): "Zoom",
}
RISKY_PORTS = {("tcp", 23): "Telnet is unencrypted and often abused", ("tcp", 3389): "Remote desktop open to the internet is risky",
               ("tcp", 6881): "Torrent traffic", ("udp", 6881): "Torrent traffic", ("tcp", 445): "File sharing leaving your network"}

# Friendly app names for domains that aren't in the user's app groups.
APPS: dict[str, tuple[str, list[str]]] = {
    "google": ("Google", ["google.com", "google.co.za", "googleusercontent.com"]),
    "gmail": ("Gmail", ["gmail.com", "mail.google.com"]),
    "spotify": ("Spotify", ["spotify.com", "scdn.co", "spotifycdn.com"]),
    "disney": ("Disney+", ["disneyplus.com", "disney-plus.net", "bamgrid.com", "dssott.com"]),
    "showmax": ("Showmax", ["showmax.com", "showmax.io"]),
    "dstv": ("DStv", ["dstv.com", "dstv.stream", "multichoice.co.za"]),
    "prime": ("Prime Video", ["primevideo.com", "aiv-cdn.net", "aiv-delivery.net", "amazonvideo.com"]),
    "apple_tv": ("Apple TV+", ["tv.apple.com", "hls.itunes.apple.com"]),
    "icloud": ("iCloud", ["icloud.com", "icloud-content.com"]),
    "steam": ("Steam", ["steampowered.com", "steamcommunity.com", "steamcontent.com", "steamserver.net"]),
    "playstation": ("PlayStation Network", ["playstation.net", "playstation.com", "sonyentertainmentnetwork.com"]),
    "xbox": ("Xbox Live", ["xboxlive.com", "xbox.com"]),
    "fortnite": ("Fortnite", ["epicgames.com", "epicgames.dev", "fortnite.com"]),
    "zoom": ("Zoom", ["zoom.us", "zoom.com"]),
    "teams": ("Microsoft Teams", ["teams.microsoft.com", "teams.live.com", "skype.com"]),
    "office": ("Microsoft 365", ["office.com", "office365.com", "outlook.com", "sharepoint.com", "onedrive.com"]),
    "discord": ("Discord", ["discord.com", "discord.gg", "discordapp.com", "discordapp.net", "discord.media"]),
    "twitch": ("Twitch", ["twitch.tv", "ttvnw.net", "jtvnw.net"]),
    "x": ("X (Twitter)", ["twitter.com", "x.com", "twimg.com"]),
    "reddit": ("Reddit", ["reddit.com", "redd.it", "redditmedia.com"]),
    "telegram": ("Telegram", ["telegram.org", "t.me"]),
    "chatgpt": ("ChatGPT", ["chatgpt.com", "openai.com", "oaiusercontent.com"]),
    "claude": ("Claude", ["claude.ai", "anthropic.com"]),
    "gemini": ("Gemini", ["gemini.google.com"]),
    "amazon": ("Amazon", ["amazon.com", "amazon.co.za"]),
    "takealot": ("Takealot", ["takealot.com"]),
    "news24": ("News24", ["news24.com"]),
    "pinterest": ("Pinterest", ["pinterest.com", "pinimg.com"]),
    "linkedin": ("LinkedIn", ["linkedin.com", "licdn.com"]),
}
# Plumbing domains that say nothing about what someone is doing.
NOISE = re.compile(r"(akamai|akadns|edgekey|edgesuite|cloudfront|fastly|cdn77|llnwd|azureedge|trafficmanager|"
                   r"apple-dns|aaplimg|push\.apple|mzstatic|gstatic|googleapis|gvt\d|1e100|doubleclick|crashlytics|"
                   r"msftncsi|msftconnecttest|windowsupdate|digicert|letsencrypt|ocsp|pki\.goog|ntp\.org|in-addr\.arpa|"
                   r"local$|home\.arpa$|lan$|captive)", re.I)
SKIP_CATS = {"ads", "trackers", "malware", "updates", "dns_bypass", "smarthome"}
ACTIVE_BYTES = 40_000        # a device moving 40 KB+ with an app in a minute is actively using it
DNS_GAP_FILL = 4             # DNS-only: lookups for the same app within 4 min count as continuous use

CT_RE = re.compile(r"^(?:ipv[46]\s+\d+\s+)?(tcp|udp)\s+\d+\s+(?:\d+\s+)?(?:([A-Z_]+)\s+)?src=(\S+) dst=(\S+) sport=(\d+) dport=(\d+)"
                   r"(?:.*? packets=\d+ bytes=(\d+))?.*?src=\S+ dst=\S+ sport=\d+ dport=\d+(?:.*? packets=\d+ bytes=(\d+))?")


def parse_conntrack(text: str) -> list[dict[str, Any]]:
    out = []
    for line in text.splitlines():
        m = CT_RE.match(line.strip())
        if not m:
            continue
        proto, state, src, dst, sport, dport, b1, b2 = m.groups()
        out.append({"proto": proto, "state": state, "src": src, "dst": dst, "sport": int(sport), "dport": int(dport),
                    "up": int(b1 or 0), "down": int(b2 or 0)})
    return out


def _private(ip: str) -> bool:
    try:
        a = ipaddress.ip_address(ip)
        return a.is_private or a.is_link_local or a.is_multicast or a.is_loopback
    except ValueError:
        return True


def service_name(proto: str, port: int) -> str:
    if (proto, port) in SERVICES:
        return SERVICES[(proto, port)]
    if 49152 <= port:
        return "Dynamic port"
    return f"{proto.upper()} {port}"


class FlowTracker:
    def __init__(self, store, monitor) -> None:
        self.store = store
        self.monitor = monitor
        self.ip_domain: dict[str, tuple[str, float]] = {}
        self._domain_app: dict[str, tuple[str, str, str | None]] = {}
        self._prev: dict[tuple, tuple[int, int]] = {}
        self.live: dict[str, list[dict[str, Any]]] = {}       # mac -> current connections
        self.has_conntrack: set[str] = set()                    # macs we get conntrack data for
        self.sources: dict[str, str] = {}
        self._minute = int(time.time() // 60)
        self._dns_hits: dict[tuple[str, str], int] = defaultdict(int)       # (mac, app) this minute
        self._bytes_app: dict[tuple[str, str], int] = defaultdict(int)
        self._ports: dict[tuple[str, str, int], list[int]] = defaultdict(lambda: [0, 0])   # (mac, proto, port) -> [conns, bytes]
        self._last_active: dict[tuple[str, str], int] = {}
        self._remote: dict[tuple[str, str], list] = {}        # (mac, remote ip) -> [domain, port, up, down, conns]       # (mac, app) -> last active minute
        self._seen_conn: set[tuple] = set()
        self._risky_alerted: dict[tuple, float] = {}
        self._labels: dict[str, tuple[str, str, str | None]] = {}
        self._baselined: set[str] = set()
        if monitor.options.get("demo_mode"):
            from drivers.demo import DEMO_REMOTES
            for ip, dom in DEMO_REMOTES.items():
                self.ip_domain[ip] = (dom, time.time() + 10 ** 9)
        with store._lock:
            store.db.executescript("""
                CREATE TABLE IF NOT EXISTS app_usage (day TEXT, mac TEXT, app TEXT, label TEXT, category TEXT,
                    minutes INTEGER DEFAULT 0, bytes INTEGER DEFAULT 0, first_ts REAL, last_ts REAL, estimated INTEGER DEFAULT 1,
                    PRIMARY KEY (day, mac, app));
                CREATE TABLE IF NOT EXISTS port_usage (day TEXT, mac TEXT, proto TEXT, port INTEGER, conns INTEGER DEFAULT 0,
                    bytes INTEGER DEFAULT 0, last_ts REAL, PRIMARY KEY (day, mac, proto, port));
                CREATE TABLE IF NOT EXISTS remote_usage (day TEXT, mac TEXT, remote TEXT, domain TEXT, port INTEGER,
                    up INTEGER DEFAULT 0, down INTEGER DEFAULT 0, conns INTEGER DEFAULT 0, first_ts REAL, last_ts REAL,
                    PRIMARY KEY (day, mac, remote));
                CREATE INDEX IF NOT EXISTS remote_usage_mac ON remote_usage(mac, day);
                CREATE INDEX IF NOT EXISTS app_usage_mac ON app_usage(mac, day);
                CREATE INDEX IF NOT EXISTS port_usage_mac ON port_usage(mac, day);
            """)
            store.db.commit()

    # -- app identification -------------------------------------------------------------
    def app_for(self, domain: str) -> tuple[str, str, str | None] | None:
        """domain -> (app id, label, category) or None for plumbing/ads."""
        d = domain.lower().rstrip(".")
        if d in self._domain_app:
            return self._domain_app[d]
        res = None
        if not NOISE.search(d):
            cat = curated_category(d)
            groups = self.store.state.get("app_groups") or DEFAULT_GROUPS
            for gid, g in groups.items():
                if any(d == x or d.endswith("." + x) for x in g.get("domains", [])):
                    res = (gid, g.get("name", gid), cat)
                    break
            if res is None:
                for aid, (label, doms) in APPS.items():
                    if any(d == x or d.endswith("." + x) for x in doms):
                        res = (aid, label, cat)
                        break
            if res is None and cat not in SKIP_CATS:
                site = site_of(d)
                if not NOISE.search(site):
                    res = (site, site, cat)
            if res and (cat in SKIP_CATS):
                res = None
        if len(self._domain_app) > 20000:
            self._domain_app.clear()
        self._domain_app[d] = res
        return res

    # -- inputs ----------------------------------------------------------------------------
    def on_dns(self, mac: str | None, domain: str, blocked: bool) -> None:
        if not mac or blocked:
            return
        app = self.app_for(domain)
        if app:
            self._dns_hits[(mac, app[0])] += 1
            self._labels[app[0]] = app

    def on_answer(self, domain: str, ips: list[str]) -> None:
        now = time.time()
        for ip in ips:
            self.ip_domain[ip] = (domain.lower().rstrip("."), now)
        if len(self.ip_domain) > 50000:
            cut = now - 3600
            self.ip_domain = {k: v for k, v in self.ip_domain.items() if v[1] > cut}

    def ingest(self, conns: list[dict[str, Any]], source: str) -> None:
        """One conntrack snapshot from a router or the HA host."""
        live: dict[str, list[dict[str, Any]]] = defaultdict(list)
        seen = set()
        for c in conns:
            # LAN device -> internet (or LAN -> LAN) as seen from the device
            if _private(c["src"]):
                dev_ip, remote, rport, up, down = c["src"], c["dst"], c["dport"], c["up"], c["down"]
            elif _private(c["dst"]):
                dev_ip, remote, rport, up, down = c["dst"], c["src"], c["sport"], c["down"], c["up"]  # inbound (port forward)
            else:
                continue
            if remote.startswith(("127.", "224.", "239.", "255.")) or remote in ("::1",):
                continue
            mac, _dev = self.monitor.client_for_ip(dev_ip)
            if not mac:
                continue
            key = (source, c["proto"], c["src"], c["sport"], c["dst"], c["dport"])
            seen.add(key)
            first_look = source not in self._baselined
            p_up, p_down = self._prev.get(key, (up, down) if first_look else (0, 0))
            d_up, d_down = max(0, up - p_up), max(0, down - p_down)
            d_bytes = d_up + d_down
            self._prev[key] = (up, down)
            new = key not in self._seen_conn and not first_look
            self._seen_conn.add(key)
            self.has_conntrack.add(mac)
            dom = self.ip_domain.get(remote, (None, 0))[0]
            app = self.app_for(dom) if dom else None
            pk = (mac, c["proto"], rport)
            self._ports[pk][0] += 1 if new else 0
            self._ports[pk][1] += d_bytes
            if app:
                self._bytes_app[(mac, app[0])] += d_bytes
                self._labels[app[0]] = app
            r = self._remote.setdefault((mac, remote), [dom, rport, 0, 0, 0])
            r[0] = r[0] or dom
            r[2] += d_up
            r[3] += d_down
            r[4] += 1 if new else 0
            if new and self.monitor.inspector:
                self.monitor.inspector.on_conn(mac, dev_ip, remote, c["proto"], rport, dom, app[1] if app else None,
                                               app[2] if app else None)
            if (c["proto"], rport) in RISKY_PORTS and new:
                self._risky(mac, c["proto"], rport, remote)
            live[mac].append({"proto": c["proto"], "remote": remote, "port": rport, "service": service_name(c["proto"], rport),
                              "domain": dom, "app": app[1] if app else None, "bytes": up + down, "state": c.get("state"),
                              "local": _private(remote)})
        self._baselined.add(source)
        for k in [k for k in self._prev if k[0] == source and k not in seen]:
            self._prev.pop(k, None)
            self._seen_conn.discard(k)
        for mac in list(self.live):
            if self.sources.get(mac) == source and mac not in live:
                self.live.pop(mac, None)
        for mac, items in live.items():
            items.sort(key=lambda x: -x["bytes"])
            self.live[mac] = items[:60]
            self.sources[mac] = source

    def _risky(self, mac: str, proto: str, port: int, remote: str) -> None:
        k = (mac, proto, port)
        if time.time() - self._risky_alerted.get(k, 0) < 86400:
            return
        self._risky_alerted[k] = time.time()
        self.monitor.alert("warning", "risky_port", f"{self.monitor.display_name(mac)}: {service_name(proto, port)}",
                           f"{RISKY_PORTS[(proto, port)]} - connected to {remote} on {proto.upper()} {port}.", mac)

    # -- per-minute roll-up -------------------------------------------------------------------
    def flush_minute(self, force: bool = False) -> None:
        minute = int(time.time() // 60)
        if minute == self._minute and not force:
            return
        m = self._minute
        self._minute = minute
        ts = m * 60
        day = time.strftime("%Y-%m-%d", time.localtime(ts))
        rows_app = []
        keys = set(self._dns_hits) | set(self._bytes_app)
        for key in keys:
            mac, aid = key
            b = self._bytes_app.get(key, 0)
            accurate = mac in self.has_conntrack
            active = b >= ACTIVE_BYTES if accurate else self._dns_hits.get(key, 0) > 0
            if not active and not (accurate and self._dns_hits.get(key, 0) > 2 and b > 5000):
                if b:
                    rows_app.append((day, mac, aid, 0, b, ts, int(not accurate)))
                continue
            mins = 1
            last = self._last_active.get(key)
            if last is not None and not accurate and 1 < m - last <= DNS_GAP_FILL:
                mins += m - last - 1            # fill short gaps between lookups
            self._last_active[key] = m
            rows_app.append((day, mac, aid, mins, b, ts, int(not accurate)))
        port_rows = [(day, mac, proto, port, v[0], v[1], ts) for (mac, proto, port), v in self._ports.items() if v[0] or v[1]]
        remote_rows = [(day, mac, rip, v[0], v[1], v[2], v[3], v[4], ts, ts) for (mac, rip), v in self._remote.items() if v[2] or v[3] or v[4]]
        self._remote.clear()
        self._dns_hits.clear()
        self._bytes_app.clear()
        self._ports.clear()
        if not rows_app and not port_rows and not remote_rows:
            return
        with self.store._lock:
            for day_, mac, aid, mins, b, t, est in rows_app:
                label, cat = self._labels.get(aid, (aid, aid, None))[1:]
                self.store.db.execute(
                    """INSERT INTO app_usage(day, mac, app, label, category, minutes, bytes, first_ts, last_ts, estimated)
                       VALUES (?,?,?,?,?,?,?,?,?,?) ON CONFLICT(day, mac, app) DO UPDATE SET
                       minutes = minutes + excluded.minutes, bytes = bytes + excluded.bytes,
                       last_ts = CASE WHEN excluded.minutes > 0 THEN excluded.last_ts ELSE last_ts END,
                       estimated = MIN(estimated, excluded.estimated)""",
                    (day_, mac, aid, label, cat, mins, b, t, t, est))
            self.store.db.executemany(
                """INSERT INTO port_usage(day, mac, proto, port, conns, bytes, last_ts) VALUES (?,?,?,?,?,?,?)
                   ON CONFLICT(day, mac, proto, port) DO UPDATE SET conns = conns + excluded.conns,
                   bytes = bytes + excluded.bytes, last_ts = excluded.last_ts""", port_rows)
            self.store.db.executemany(
                """INSERT INTO remote_usage(day, mac, remote, domain, port, up, down, conns, first_ts, last_ts)
                   VALUES (?,?,?,?,?,?,?,?,?,?) ON CONFLICT(day, mac, remote) DO UPDATE SET
                   domain = COALESCE(excluded.domain, domain), up = up + excluded.up, down = down + excluded.down,
                   conns = conns + excluded.conns, last_ts = excluded.last_ts""", remote_rows)
            self.store.db.commit()

    # -- queries ---------------------------------------------------------------------------------
    @staticmethod
    def _days(days: int) -> str:
        return time.strftime("%Y-%m-%d", time.localtime(time.time() - (days - 1) * 86400))

    def usage(self, mac: str | None = None, days: int = 1, limit: int = 50) -> dict[str, Any]:
        since = self._days(days)
        args: list[Any] = [since]
        where = "day >= ? AND minutes > 0"
        if mac:
            where += " AND mac = ?"
            args.append(mac)
        with self.store._lock:
            apps = self.store.db.execute(
                f"""SELECT app, MAX(label), MAX(category), SUM(minutes), SUM(bytes), MAX(last_ts), MIN(estimated), COUNT(DISTINCT mac)
                    FROM app_usage WHERE {where} GROUP BY app ORDER BY SUM(minutes) DESC LIMIT ?""", args + [limit]).fetchall()
            devs = [] if mac else self.store.db.execute(
                f"""SELECT mac, SUM(minutes), SUM(bytes), COUNT(DISTINCT app) FROM app_usage WHERE {where}
                    GROUP BY mac ORDER BY SUM(minutes) DESC LIMIT 40""", args).fetchall()
        return {
            "days": days, "accurate": bool(self.has_conntrack) and (not mac or mac in self.has_conntrack),
            "apps": [{"app": a, "label": lab, "category": cat, "minutes": mins, "bytes": b, "last": last,
                      "estimated": bool(est), "devices": nd} for a, lab, cat, mins, b, last, est, nd in apps],
            "devices": [{"mac": m, "name": self.monitor.display_name(m), "minutes": mins, "bytes": b, "apps": na}
                        for m, mins, b, na in devs],
            "total_minutes": sum(a[3] for a in apps),
        }

    def app_detail(self, app: str, days: int = 7) -> dict[str, Any]:
        since = self._days(days)
        with self.store._lock:
            rows = self.store.db.execute(
                """SELECT mac, SUM(minutes), SUM(bytes), MAX(last_ts), MIN(first_ts) FROM app_usage
                   WHERE app = ? AND day >= ? AND minutes > 0 GROUP BY mac ORDER BY SUM(minutes) DESC""", (app, since)).fetchall()
            per_day = self.store.db.execute(
                "SELECT day, SUM(minutes) FROM app_usage WHERE app = ? AND day >= ? GROUP BY day ORDER BY day", (app, since)).fetchall()
            label = self.store.db.execute("SELECT MAX(label), MAX(category) FROM app_usage WHERE app = ?", (app,)).fetchone()
        return {"app": app, "label": label[0] or app, "category": label[1],
                "devices": [{"mac": m, "name": self.monitor.display_name(m), "minutes": mins, "bytes": b, "last": last, "first": first}
                            for m, mins, b, last, first in rows],
                "per_day": [{"day": d, "minutes": mins} for d, mins in per_day]}

    def ports(self, mac: str | None = None, days: int = 1) -> dict[str, Any]:
        since = self._days(days)
        args: list[Any] = [since]
        where = "day >= ?"
        if mac:
            where += " AND mac = ?"
            args.append(mac)
        with self.store._lock:
            rows = self.store.db.execute(
                f"""SELECT proto, port, SUM(conns), SUM(bytes), COUNT(DISTINCT mac), MAX(last_ts), GROUP_CONCAT(DISTINCT mac)
                    FROM port_usage WHERE {where} GROUP BY proto, port ORDER BY SUM(bytes) DESC LIMIT 100""", args).fetchall()
        return {"days": days, "available": bool(self.has_conntrack), "sources": sorted(set(self.sources.values())),
                "ports": [{"proto": p, "port": port, "service": service_name(p, port), "conns": c, "bytes": b,
                           "devices": nd, "last": last, "risky": RISKY_PORTS.get((p, port)),
                           "macs": [{"mac": m, "name": self.monitor.display_name(m)} for m in (macs or "").split(",")[:12] if m]}
                          for p, port, c, b, nd, last, macs in rows]}

    def connections(self, mac: str) -> list[dict[str, Any]]:
        return self.live.get(mac, [])

    def purge(self, keep_days: int) -> None:
        cut = time.strftime("%Y-%m-%d", time.localtime(time.time() - keep_days * 86400))
        with self.store._lock:
            self.store.db.execute("DELETE FROM app_usage WHERE day < ?", (cut,))
            self.store.db.execute("DELETE FROM port_usage WHERE day < ?", (cut,))
            self.store.db.execute("DELETE FROM remote_usage WHERE day < ?", (cut,))
            self.store.db.commit()

    # -- loop --------------------------------------------------------------------------------------
    def _local_conntrack(self) -> str | None:
        for p in ("/proc/net/nf_conntrack", "/proc/net/ip_conntrack"):
            try:
                with open(p) as fh:
                    return fh.read()
            except OSError:
                continue
        return None

    async def run(self) -> None:
        loop = asyncio.get_running_loop()
        while True:
            try:
                for drv in list(self.monitor.drivers):
                    reader = getattr(drv, "read_conntrack", None)
                    if reader is None:
                        continue
                    text = await reader()
                    if text:
                        self.ingest(parse_conntrack(text), f"router:{getattr(drv, 'name', 'router')}")
                text = await loop.run_in_executor(None, self._local_conntrack)
                if text:
                    self.ingest(parse_conntrack(text), "homeassistant")
                self.flush_minute()
            except Exception:  # noqa: BLE001
                _LOGGER.exception("flow tracking failed")
            await asyncio.sleep(10)
