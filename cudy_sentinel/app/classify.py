"""Device and domain classification helpers."""

from __future__ import annotations

import functools
import re

DEVICE_CATEGORIES = {
    "phone": "Phones & Tablets",
    "computer": "Computers",
    "tv": "TV & Streaming",
    "console": "Game Consoles",
    "iot": "Smart Home",
    "camera": "Cameras",
    "network": "Network Gear",
    "server": "Servers",
    "speaker": "Speakers & Audio",
    "printer": "Printers",
    "wearable": "Wearables",
    "other": "Other",
}

PRIORITIES = ["critical", "high", "normal", "low"]

# The IEEE registry ships with the add-on through netaddr (no download needed).
try:
    import netaddr
except ImportError:  # pragma: no cover
    netaddr = None

OUI_TABLE: dict[str, tuple[str, str]] = {}

HOSTNAME_RULES: list[tuple[re.Pattern[str], str]] = [
    (re.compile(r"iphone|ipad|android|galaxy|pixel|redmi|huawei|oppo|vivo|oneplus|phone|sm-[a-z]\d", re.I), "phone"),
    (re.compile(r"macbook|imac|mac-?mini|desktop|laptop|-pc\b|^pc-|windows|thinkpad|surface|ubuntu|fedora|win-?\w+", re.I), "computer"),
    (re.compile(r"ps[345]|playstation|xbox|nintendo|switch|steamdeck|steam-deck", re.I), "console"),
    (re.compile(r"appletv|apple-tv|chromecast|firetv|fire-tv|roku|bravia|webos|lgtv|samsungtv|\btv\b|-tv|tv-|shield|androidtv|tizen|hisense|vidaa", re.I), "tv"),
    (re.compile(r"cam|ipc|nvr|dvr|doorbell|reolink|hikvision|ezviz|dahua|tapo-c|ring-", re.I), "camera"),
    (re.compile(r"printer|epson|canon|brother|deskjet|laserjet|officejet|^hp[0-9a-f]{6}|mfc-|xerox", re.I), "printer"),
    (re.compile(r"sonos|homepod|bose|jbl|soundbar|speaker|echo-?dot|nest-?(mini|audio)", re.I), "speaker"),
    (re.compile(r"watch|galaxy-?fit|garmin|fitbit|band-|amazfit", re.I), "wearable"),
    (re.compile(r"esp|shelly|sonoff|tuya|tasmota|echo|alexa|nest|google-home|hue|wled|plug|bulb|light|sensor|thermostat|smartlife|inverter|lux|dongle|robot|vacuum|roborock|dreame|aircon|daikin|midea", re.I), "iot"),
    (re.compile(r"homeassistant|home-assistant|hassio|nas|synology|qnap|unraid|truenas|server|proxmox|raspberrypi|pi-hole|docker", re.I), "server"),
    (re.compile(r"cudy|router|mesh|extender|repeater|switch-|ap-|unifi|deco|tplink", re.I), "network"),
]


def normalize_mac(mac: str | None) -> str:
    if not mac:
        return ""
    clean = re.sub(r"[^0-9a-fA-F]", "", mac).lower()
    if len(clean) != 12:
        return mac.lower()
    return ":".join(clean[i:i + 2] for i in range(0, 12, 2))


def is_randomized_mac(mac: str) -> bool:
    """Locally administered bit set: phones' 'private Wi-Fi address'."""
    try:
        first = int(normalize_mac(mac).split(":")[0], 16)
    except (ValueError, IndexError):
        return False
    return bool(first & 0x02)


# Full IEEE registry, loaded at runtime from /data (see oui.py). Takes priority
# over the small built-in table above.
IEEE_OUI: dict[str, str] = {}

VENDOR_RULES: list[tuple[re.Pattern[str], str]] = [
    (re.compile(r"sony interactive|nintendo|valve", re.I), "console"),
    (re.compile(r"espressif|tuya|shelly|allterco|itead|sonoff|signify|philips light|ecobee|nest labs|amazon tech|lumi united|aqara|broadlink|wiz|lifx|meross|xiaomi communications|hangzhou|shenzhen|seeed", re.I), "iot"),
    (re.compile(r"hikvision|dahua|reolink|ezviz|axis comm|uniview|wyze|arlo|ring llc", re.I), "camera"),
    (re.compile(r"roku|lg electronics|hisense|tcl|vizio|skyworth|sharp|panasonic|nvidia", re.I), "tv"),
    (re.compile(r"cudy|tp-?link|ubiquiti|netgear|asustek|mikrotik|zyxel|huawei device|d-link|tenda|mercusys|gl technologies", re.I), "network"),
    (re.compile(r"raspberry|synology|qnap|super micro|supermicro", re.I), "server"),
    (re.compile(r"intel|dell|hewlett|lenovo|micro-star|msi|gigabyte|asrock|realtek|liteon|azurewave|hon hai|framework", re.I), "computer"),
    (re.compile(r"apple|samsung|oneplus|oppo|vivo|motorola|google|xiaomi|huawei|honor|nothing tech", re.I), "phone"),
    (re.compile(r"microsoft", re.I), "computer"),
]


@functools.lru_cache(maxsize=4096)
def lookup_vendor(mac: str) -> tuple[str | None, str | None]:
    """(IEEE organisation name, category hint) for a MAC address."""
    norm = normalize_mac(mac)
    if is_randomized_mac(norm):
        return "Private address", None
    key = norm.replace(":", "")[:6]
    vendor = IEEE_OUI.get(key)
    if not vendor and netaddr is not None:
        try:
            vendor = netaddr.EUI(norm).oui.registration().org
        except Exception:  # noqa: BLE001 - unregistered prefix
            vendor = None
    if not vendor:
        return None, None
    import brands
    hint = brands.brand_for(vendor)["hint"]
    if not hint:
        for pattern, cat in VENDOR_RULES:
            if pattern.search(vendor):
                hint = cat
                break
    return vendor, hint


def classify_device(mac: str, hostname: str | None) -> tuple[str, str | None]:
    """Return (category, vendor). Host name wins, then the manufacturer."""
    vendor, vendor_cat = lookup_vendor(mac)
    if hostname:
        for pattern, cat in HOSTNAME_RULES:
            if pattern.search(hostname):
                return cat, vendor
    if vendor_cat:
        return vendor_cat, vendor
    if vendor == "Private address":
        return "phone", vendor  # phones and tablets use private Wi-Fi addresses
    return "other", vendor


# ---------------------------------------------------------------------------
# Domain categories used for traffic insight and per-device blocking.

TRAFFIC_CATEGORIES = {
    "ads": {"label": "Ads", "icon": "megaphone", "color": "#ff9f0a"},
    "trackers": {"label": "Trackers", "icon": "eye", "color": "#ff6b6b"},
    "malware": {"label": "Malware & Phishing", "icon": "bug", "color": "#ff3b30"},
    "adult": {"label": "Adult", "icon": "lock", "color": "#af52de"},
    "gambling": {"label": "Gambling", "icon": "dice", "color": "#bf5af2"},
    "social": {"label": "Social Media", "icon": "people", "color": "#0a84ff"},
    "streaming": {"label": "Video Streaming", "icon": "play", "color": "#ff375f"},
    "gaming": {"label": "Gaming", "icon": "gamepad", "color": "#30d158"},
    "messaging": {"label": "Messaging & Calls", "icon": "chat", "color": "#64d2ff"},
    "cloud": {"label": "Cloud & Work", "icon": "cloud", "color": "#5e5ce6"},
    "smarthome": {"label": "Smart Home & IoT", "icon": "house", "color": "#ffd60a"},
    "updates": {"label": "OS & App Updates", "icon": "arrow", "color": "#8e8e93"},
    "dns_bypass": {"label": "Encrypted DNS bypass (DoH)", "icon": "shield", "color": "#ff453a"},
    "other": {"label": "Other", "icon": "globe", "color": "#636366"},
}

# Categories that can be blocked per device by the DNS shield.
BLOCKABLE = ["ads", "trackers", "malware", "adult", "gambling", "social", "streaming",
             "gaming", "messaging", "dns_bypass"]

# Curated suffix lists. Large lists (ads, malware, adult, gambling) come from
# downloaded blocklists; these give insight + blocking for service groups.
CURATED: dict[str, list[str]] = {
    "social": [
        "facebook.com", "fbcdn.net", "facebook.net", "instagram.com", "cdninstagram.com",
        "tiktok.com", "tiktokcdn.com", "tiktokv.com", "byteoversea.com", "ibytedtos.com", "musical.ly",
        "snapchat.com", "sc-cdn.net", "snapkit.co", "twitter.com", "x.com", "twimg.com",
        "reddit.com", "redd.it", "redditmedia.com", "pinterest.com", "pinimg.com",
        "linkedin.com", "licdn.com", "threads.net", "tumblr.com", "bsky.app",
    ],
    "streaming": [
        "netflix.com", "nflxvideo.net", "nflximg.net", "nflxext.com", "nflxso.net",
        "youtube.com", "googlevideo.com", "ytimg.com", "youtu.be", "youtube-nocookie.com",
        "twitch.tv", "ttvnw.net", "jtvnw.net", "disneyplus.com", "dssott.com", "bamgrid.com",
        "primevideo.com", "aiv-cdn.net", "aiv-delivery.net", "showmax.com", "dstv.com", "dstv.stream",
        "hbomax.com", "max.com", "spotify.com", "scdn.co", "spotifycdn.com", "deezer.com",
        "apple-tv.apple.com", "tv.apple.com", "hulu.com", "kick.com", "vimeo.com", "dailymotion.com",
    ],
    "gaming": [
        "playstation.net", "playstation.com", "sonyentertainmentnetwork.com", "xboxlive.com",
        "xbox.com", "steampowered.com", "steamcommunity.com", "steamcontent.com", "steamserver.net",
        "epicgames.com", "epicgames.dev", "unrealengine.com", "roblox.com", "rbxcdn.com",
        "riotgames.com", "leagueoflegends.com", "ea.com", "origin.com", "blizzard.com",
        "battle.net", "rockstargames.com", "nintendo.net", "nintendo.com", "minecraft.net",
        "mojang.com", "supercell.com", "activision.com", "callofduty.com", "ubisoft.com",
        "fortnite.com", "garena.com", "pubg.com",
    ],
    "messaging": [
        "whatsapp.com", "whatsapp.net", "telegram.org", "t.me", "signal.org", "discord.com",
        "discord.gg", "discordapp.com", "discordapp.net", "messenger.com", "zoom.us", "skype.com",
        "teams.microsoft.com", "slack.com", "viber.com",
    ],
    "cloud": [
        "office.com", "office365.com", "microsoftonline.com", "sharepoint.com", "outlook.com",
        "live.com", "onedrive.com", "google.com", "googleapis.com", "gstatic.com", "gmail.com",
        "dropbox.com", "icloud.com", "github.com", "githubusercontent.com", "atlassian.net",
        "mimecast.com", "amazonaws.com", "cloudfront.net", "azure.com", "notion.so", "anthropic.com",
        "claude.ai", "openai.com",
    ],
    "smarthome": [
        "home-assistant.io", "nabu.casa", "tuya.com", "tuyaeu.com", "tuyaus.com", "smartlife.com",
        "shelly.cloud", "ewelink.cc", "coolkit.cc", "meethue.com", "nest.com", "ring.com",
        "alexa.amazon.com", "amazonalexa.com", "ezvizlife.com", "hik-connect.com", "reolink.com",
        "solarmanpv.com", "luxpowertek.com", "tplinkcloud.com", "mi.com", "xiaomi.net", "aqara.com",
    ],
    "updates": [
        "windowsupdate.com", "update.microsoft.com", "delivery.mp.microsoft.com", "mzstatic.com",
        "swcdn.apple.com", "mesu.apple.com", "itunes.apple.com", "apps.apple.com", "play.googleapis.com",
        "dl.google.com", "gvt1.com", "download.nvidia.com", "steamcontent.com",
    ],
    "dns_bypass": [
        "dns.google", "cloudflare-dns.com", "one.one.one.one", "dns.quad9.net", "doh.opendns.com",
        "dns.adguard-dns.com", "doh.cleanbrowsing.org", "dns.nextdns.io", "mozilla.cloudflare-dns.com",
        "doh.mullvad.net", "use-application-dns.net", "dns.controld.com", "doh.dns.sb",
    ],
    "trackers": [
        "doubleclick.net", "google-analytics.com", "googletagmanager.com", "app-measurement.com",
        "scorecardresearch.com", "hotjar.com", "mixpanel.com", "segment.io", "amplitude.com",
        "branch.io", "appsflyer.com", "adjust.com", "crashlytics.com", "graph.facebook.com",
        "samsungads.com", "lgtvsdp.com", "smartclip.net", "alexametrics.com",
    ],
}

# Built-in fallback ad list (used until the big lists finish downloading).
CURATED["ads"] = [
    "googlesyndication.com", "googleadservices.com", "adservice.google.com", "adnxs.com",
    "ads.yahoo.com", "taboola.com", "outbrain.com", "criteo.com", "criteo.net", "pubmatic.com",
    "rubiconproject.com", "openx.net", "moatads.com", "amazon-adsystem.com", "adcolony.com",
    "unityads.unity3d.com", "applovin.com", "inmobi.com", "ads.tiktok.com", "ads-api.tiktok.com",
    "mopub.com", "adsrvr.org", "casalemedia.com", "smartadserver.com", "zedo.com",
]

# Downloaded lists, refreshed daily.
BLOCKLIST_SOURCES = {
    "ads": [
        "https://raw.githubusercontent.com/StevenBlack/hosts/master/hosts",
        "https://raw.githubusercontent.com/hagezi/dns-blocklists/main/wildcard/pro-onlydomains.txt",
    ],
    "malware": [
        "https://urlhaus.abuse.ch/downloads/hostfile/",
        "https://raw.githubusercontent.com/hagezi/dns-blocklists/main/wildcard/tif.medium-onlydomains.txt",
    ],
    "dns_bypass": [
        "https://raw.githubusercontent.com/hagezi/dns-blocklists/main/wildcard/doh-onlydomains.txt",
    ],
    "adult": ["https://raw.githubusercontent.com/StevenBlack/hosts/master/alternates/porn-only/hosts"],
    "gambling": ["https://raw.githubusercontent.com/StevenBlack/hosts/master/alternates/gambling-only/hosts"],
}

_SUFFIX_INDEX: dict[str, str] = {}
for _cat, _domains in CURATED.items():
    for _d in _domains:
        _SUFFIX_INDEX.setdefault(_d, _cat)


def iter_suffixes(domain: str):
    parts = domain.rstrip(".").lower().split(".")
    for i in range(len(parts) - 1):
        yield ".".join(parts[i:])


def curated_exact(suffix: str) -> str | None:
    return _SUFFIX_INDEX.get(suffix)


def curated_category(domain: str) -> str | None:
    for suffix in iter_suffixes(domain):
        cat = _SUFFIX_INDEX.get(suffix)
        if cat:
            return cat
    return None
