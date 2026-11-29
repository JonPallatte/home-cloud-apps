"""Leak finder: does a device share data it shouldn't? Builds a plain-English privacy report.

Smart TVs are the usual suspects: many use "automatic content recognition" (ACR) - the
TV regularly fingerprints what's on screen (any input: antenna, HDMI, apps, even a
console or a laptop showing a website) and sends it to the maker or a partner so it can
sell viewing data and target ads. Others send detailed usage telemetry and ad requests.

This module knows the well-known services behind that, looks at everything a device
did (lookups, connections, upload vs download, packets if captured), and says what it
found, how sure it is, and how to stop it.
"""

from __future__ import annotations

import time
from typing import Any

# kind: acr (viewing data), ads, telemetry. Each entry: suffix -> (vendor, kind, explanation)
KNOWN: dict[str, tuple[str, str, str]] = {
    # Samsung
    "samsungacr.com": ("Samsung", "acr", "Samsung's automatic content recognition (ACR): fingerprints what's on screen and reports it for ads and ratings."),
    "samsungads.com": ("Samsung", "ads", "Samsung Ads: ad delivery and audience targeting built into the TV."),
    "samsungcloudsolution.com": ("Samsung", "telemetry", "Samsung TV service and usage logging."),
    "samsungcloudsolution.net": ("Samsung", "telemetry", "Samsung TV service and usage logging."),
    "samsung-com.112.2o7.net": ("Samsung", "telemetry", "Adobe analytics tracking used by Samsung."),
    # LG
    "lgtvsdp.com": ("LG", "acr", "LG's smart TV data platform: viewing information, recommendations and ads."),
    "alphonso.tv": ("LG / Alphonso", "acr", "Alphonso (owned by LG) automatic content recognition: identifies what you watch for advertisers."),
    "lgsmartad.com": ("LG", "ads", "LG Ad Solutions: ads shown on the TV and audience data."),
    "lgappstv.com": ("LG", "ads", "LG content store ad and tracking services."),
    "ngfts.lge.com": ("LG", "telemetry", "LG TV usage and diagnostics logging."),
    "lgad.cjpowercast.com": ("LG", "ads", "Advertising partner for LG TVs."),
    # Vizio
    "inscape.tv": ("Vizio Inscape", "acr", "Vizio's Inscape viewing data service (ACR)."),
    "tvinteractive.tv": ("Vizio Inscape", "acr", "Vizio's Inscape viewing data service (ACR)."),
    # Roku / TCL / Hisense
    "logs.roku.com": ("Roku", "telemetry", "Roku usage logging, including what you watch in channels."),
    "ads.roku.com": ("Roku", "ads", "Roku advertising."),
    "samba.tv": ("Samba TV", "acr", "Samba TV automatic content recognition, built into some Sony, TCL, Philips and other TVs."),
    "gracenote.com": ("Gracenote / Nielsen", "acr", "Content recognition and ratings data (Nielsen)."),
    "acrcloud.com": ("ACRCloud", "acr", "Audio/video content recognition service."),
    # Amazon / Google / Apple / Microsoft
    "device-metrics-us.amazon.com": ("Amazon", "telemetry", "Amazon device metrics (Fire TV, Echo): usage reporting."),
    "device-metrics-us-2.amazon.com": ("Amazon", "telemetry", "Amazon device metrics (Fire TV, Echo): usage reporting."),
    "amazon-adsystem.com": ("Amazon", "ads", "Amazon advertising."),
    "app-measurement.com": ("Google", "telemetry", "Google Analytics for apps (Firebase): reports app usage."),
    "firebaselogging-pa.googleapis.com": ("Google", "telemetry", "Firebase app logging."),
    "doubleclick.net": ("Google", "ads", "Google advertising (DoubleClick)."),
    "googlesyndication.com": ("Google", "ads", "Google advertising."),
    "googleadservices.com": ("Google", "ads", "Google advertising."),
    "xp.apple.com": ("Apple", "telemetry", "Apple usage analytics."),
    "iadsdk.apple.com": ("Apple", "ads", "Apple advertising."),
    "vortex.data.microsoft.com": ("Microsoft", "telemetry", "Windows / Xbox telemetry."),
    "watson.telemetry.microsoft.com": ("Microsoft", "telemetry", "Windows error and usage reporting."),
    # common trackers seen on TVs and apps
    "scorecardresearch.com": ("comScore", "telemetry", "Audience measurement tracking."),
    "imrworldwide.com": ("Nielsen", "telemetry", "Nielsen audience measurement."),
    "branch.io": ("Branch", "telemetry", "App attribution and tracking."),
    "adjust.com": ("Adjust", "telemetry", "App install and usage tracking."),
    "appsflyer.com": ("AppsFlyer", "telemetry", "App install and usage tracking."),
    "facebook.net": ("Meta", "telemetry", "Meta (Facebook) tracking pixel and app SDK."),
    "graph.facebook.com": ("Meta", "telemetry", "Meta app SDK reporting (also used by apps that aren't Facebook)."),
    "tiktokv.com": ("TikTok", "telemetry", "TikTok app reporting."),
}
KIND_LABEL = {"acr": "Viewing data (ACR)", "ads": "Advertising", "telemetry": "Usage tracking"}
TELEMETRY_WORDS = ("telemetry", "metrics", "analytics", "beacon", "collector", "tracking", "logs.", "log.", "stats.", "events.")


def flag_for(domain: str | None) -> dict[str, str] | None:
    """Known data-collection service for a domain, or None."""
    if not domain:
        return None
    d = domain.lower().rstrip(".")
    parts = d.split(".")
    for i in range(len(parts) - 1):
        suf = ".".join(parts[i:])
        if suf in KNOWN:
            vendor, kind, explain = KNOWN[suf]
            return {"vendor": vendor, "kind": kind, "label": f"{KIND_LABEL[kind]}: {vendor}", "explain": explain, "match": suf}
    return None


SEVERITY_SCORE = {"high": 30, "medium": 12, "low": 4, "info": 0}


class LeakFinder:
    def __init__(self, store, monitor) -> None:
        self.store = store
        self.monitor = monitor

    def _dns(self, mac: str, days: int) -> list[tuple]:
        cut = time.time() - days * 86400
        with self.store._lock:
            return self.store.db.execute(
                """SELECT domain, category, SUM(CASE WHEN blocked THEN 0 ELSE 1 END), SUM(CASE WHEN blocked THEN 1 ELSE 0 END),
                          MIN(ts), MAX(ts) FROM dns_log WHERE mac = ? AND ts >= ? GROUP BY domain""", (mac, cut)).fetchall()

    def _remote(self, mac: str, days: int) -> list[tuple]:
        since = time.strftime("%Y-%m-%d", time.localtime(time.time() - (days - 1) * 86400))
        with self.store._lock:
            try:
                return self.store.db.execute(
                    """SELECT remote, MAX(domain), SUM(up), SUM(down), SUM(conns), MIN(first_ts), MAX(last_ts), MAX(port)
                       FROM remote_usage WHERE mac = ? AND day >= ? GROUP BY remote""", (mac, since)).fetchall()
            except Exception:  # noqa: BLE001
                return []

    def report(self, mac: str, days: int = 7) -> dict[str, Any]:
        dev = self.store.device(mac) or {}
        name = self.monitor.display_name(mac)
        dns = self._dns(mac, days)
        remote = self._remote(mac, days)
        findings: list[dict[str, Any]] = []
        by_kind: dict[str, list[dict[str, Any]]] = {"acr": [], "ads": [], "telemetry": []}
        total_lookups = sum(r[2] + r[3] for r in dns)
        cats_bad = 0
        for domain, cat, ok, blocked, first, last in dns:
            fl = flag_for(domain)
            if fl:
                by_kind[fl["kind"]].append({"domain": domain, "vendor": fl["vendor"], "explain": fl["explain"], "sent": ok,
                                            "blocked": blocked, "first": first, "last": last})
            elif cat in ("ads", "trackers"):
                by_kind["ads" if cat == "ads" else "telemetry"].append({"domain": domain, "vendor": None, "explain": None, "sent": ok,
                                                                         "blocked": blocked, "first": first, "last": last})
            elif any(w in domain for w in TELEMETRY_WORDS):
                by_kind["telemetry"].append({"domain": domain, "vendor": None, "explain": "Name suggests usage logging.",
                                             "sent": ok, "blocked": blocked, "first": first, "last": last})
            if cat in ("ads", "trackers"):
                cats_bad += ok + blocked
        texts = {
            "acr": ("Shares what you watch", "high",
                    "This device contacts automatic content recognition (ACR) services. ACR takes regular fingerprints of whatever "
                    "is on screen, from any input (apps, antenna, HDMI devices such as a console or laptop showing a website), and "
                    "sends them away to build a viewing profile for advertisers. Turning off 'Viewing information', 'Live Plus', "
                    "'Smart Interactivity' or 'Viewer Information Services' in the TV's privacy settings stops it at the source; "
                    "blocking these addresses stops it on your network."),
            "ads": ("Fetches ads and ad tracking", "medium",
                    "Requests to advertising services. Each request typically tells the ad network the device, the app in use and "
                    "an advertising ID."),
            "telemetry": ("Reports how it's used", "low",
                          "Usage and diagnostics reporting to the maker or app analytics companies. Mostly harmless, but it does "
                          "describe how and when the device is used."),
        }
        for kind in ("acr", "ads", "telemetry"):
            items = sorted(by_kind[kind], key=lambda x: -(x["sent"] + x["blocked"]))
            if not items:
                continue
            sent = sum(x["sent"] for x in items)
            blocked = sum(x["blocked"] for x in items)
            title, sev, explain = texts[kind]
            if sent == 0:
                sev = "info"
                title = {"acr": "Tried to share what you watch - blocked", "ads": "Ad requests - all blocked",
                         "telemetry": "Usage reporting - all blocked"}[kind]
            findings.append({"kind": kind, "severity": sev, "title": title, "explain": explain, "sent": sent, "blocked": blocked,
                             "items": items[:25], "domains": [x["domain"] for x in items if x["sent"]][:50]})
        # uploads: sends more than it receives
        up_total = sum(r[2] or 0 for r in remote)
        down_total = sum(r[3] or 0 for r in remote)
        uploads = []
        for rip, domain, up, down, conns, first, last, port in remote:
            up, down = up or 0, down or 0
            if up > 2_000_000 and up > down * 1.5:
                uploads.append({"remote": rip, "domain": domain, "up": up, "down": down, "conns": conns, "first": first,
                                "last": last, "port": port, "flag": (flag_for(domain) or {}).get("label")})
        if uploads:
            uploads.sort(key=lambda x: -x["up"])
            unknown = [u for u in uploads if not u["domain"]]
            findings.append({"kind": "upload", "severity": "high" if (unknown or any(u["flag"] for u in uploads)) else "medium",
                             "title": "Sends more than it receives",
                             "explain": "These destinations received more data from the device than they sent back. That's normal "
                                        "for backups, video calls and cameras uploading clips, but unusual for a TV or smart plug. "
                                        "Check you recognise each one.",
                             "items": uploads[:15], "domains": [u["domain"] for u in uploads if u["domain"]]})
        plain = [r for r in remote if r[7] in (80, 21, 23, 8080) and (r[2] or 0) + (r[3] or 0) > 0]
        if plain:
            findings.append({"kind": "plain", "severity": "medium", "title": "Uses unencrypted connections",
                             "explain": "Data sent over plain HTTP (port 80) or Telnet/FTP can be read by anyone along the way. "
                                        "Some older TVs and cameras still send usage reports this way.",
                             "items": [{"remote": r[0], "domain": r[1], "up": r[2], "down": r[3], "port": r[7], "last": r[6]} for r in plain[:15]],
                             "domains": [r[1] for r in plain if r[1]]})
        bypass = [r for r in dns if r[1] == "dns_bypass"] + [(r[1] or r[0], None, 1, 0, r[5], r[6]) for r in remote if r[7] in (853,)]
        relay = [b for b in bypass if "icloud.com" in (b[0] or "")]
        bypass = [b for b in bypass if b not in relay]
        if relay:
            findings.append({"kind": "relay", "severity": "info", "title": "Uses iCloud Private Relay",
                             "explain": "Apple's Private Relay hides this device's browsing from your network and its provider, so "
                                        "Sentinel can't see Safari's lookups or block ads in them. It's a privacy feature, not a leak. "
                                        "Turn it off for your home Wi-Fi in Settings → Wi-Fi → (your network) → Limit IP Address "
                                        "Tracking / iCloud Private Relay if you want Sentinel to cover it.",
                             "items": [{"domain": b[0], "sent": b[2], "blocked": b[3], "last": b[5]} for b in relay[:5]], "domains": []})
        if bypass:
            findings.append({"kind": "bypass", "severity": "medium", "title": "Tries to hide its lookups",
                             "explain": "The device tried to use its own encrypted DNS (DNS-over-HTTPS, DNS-over-TLS or Apple's iCloud "
                                        "Private Relay). That hides where it connects from Sentinel and skips your ad and tracker "
                                        "blocking. On iPhones it's usually Private Relay - a privacy feature, not a leak, but it "
                                        "means Sentinel can't see that phone's lookups.",
                             "items": [{"domain": b[0], "sent": b[2], "blocked": b[3], "last": b[5]} for b in bypass[:10]], "domains": []})
        lan = [r for r in remote if r[0] and r[0].startswith(("192.168.", "10.", "172."))]
        if lan:
            findings.append({"kind": "lan", "severity": "info", "title": "Talks to other devices at home",
                             "explain": "Connections inside your network: casting, file sharing, smart-home hubs. Fine if you "
                                        "recognise them; a device scanning many others would be suspicious.",
                             "items": [{"remote": r[0], "name": self._name_for_ip(r[0]), "up": r[2], "down": r[3], "port": r[7], "last": r[6]}
                                       for r in lan[:15]], "domains": []})
        score = sum(SEVERITY_SCORE[f["severity"]] for f in findings)
        top = max((f["severity"] for f in findings), key=lambda s: SEVERITY_SCORE[s], default="info")
        kinds = {f["kind"] for f in findings if f["severity"] in ("high", "medium", "low")}
        if kinds & {"acr", "upload"} and top == "high":
            verdict = "Sharing data"
        elif kinds & {"ads", "telemetry"} and top in ("high", "medium"):
            verdict = "Some tracking"
        elif kinds & {"plain", "bypass"}:
            verdict = "Worth a look"
        elif kinds:
            verdict = "Light tracking"
        else:
            verdict = "Looks clean"
        if not dns and not remote:
            verdict = "Not enough data yet"
        return {"mac": mac, "name": name, "category": dev.get("category"), "days": days, "verdict": verdict, "level": top,
                "score": score, "findings": findings, "lookups": total_lookups, "tracking_lookups": cats_bad,
                "upload": up_total, "download": down_total, "has_connections": bool(remote),
                "blocked_domains": dev.get("block_domains", [])}

    def _name_for_ip(self, ip: str) -> str:
        mac, _d = self.monitor.client_for_ip(ip)
        return self.monitor.display_name(mac) if mac else ip

    def scan(self, days: int = 7) -> list[dict[str, Any]]:
        cut = time.time() - days * 86400
        with self.store._lock:
            macs = [r[0] for r in self.store.db.execute("SELECT DISTINCT mac FROM dns_log WHERE ts >= ? AND mac IS NOT NULL", (cut,))]
        out = []
        for mac in macs:
            r = self.report(mac, days)
            out.append({"mac": mac, "name": r["name"], "category": r["category"], "verdict": r["verdict"], "level": r["level"],
                        "score": r["score"], "headline": [f["title"] for f in r["findings"] if f["severity"] in ("high", "medium")][:2],
                        "lookups": r["lookups"]})
        return sorted(out, key=lambda x: -x["score"])

    def block(self, mac: str, domains: list[str]) -> list[str]:
        dev = self.store.device(mac)
        if dev is None:
            raise ValueError("Unknown device")
        cur = set(dev.get("block_domains", []))
        for d in domains:
            d = str(d).lower().strip().rstrip(".")
            fl = flag_for(d)
            cur.add(fl["match"] if fl else d)          # block the whole service, not just one host name
        dev["block_domains"] = sorted(cur)[:500]
        self.store.save()
        return dev["block_domains"]

    def unblock(self, mac: str, domain: str) -> list[str]:
        dev = self.store.device(mac)
        if dev is None:
            raise ValueError("Unknown device")
        dev["block_domains"] = [d for d in dev.get("block_domains", []) if d != domain]
        self.store.save()
        return dev["block_domains"]
