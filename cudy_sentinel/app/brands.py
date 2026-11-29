"""Turn IEEE manufacturer names into friendly brands with a colour and device-type hint.

The IEEE registry (bundled offline through netaddr) says "Sony Interactive
Entertainment Inc."; people want "PlayStation". Badges are simple coloured
monograms, not trademarked logos.
"""

from __future__ import annotations

import re

# (pattern on IEEE organisation name, brand, badge colour, type hint or None)
BRANDS: list[tuple[str, str, str, str | None]] = [
    (r"sony interactive", "PlayStation", "#0070d1", "console"),
    (r"nintendo", "Nintendo", "#e60012", "console"),
    (r"valve", "Valve (Steam)", "#1b2838", "console"),
    (r"^microsoft", "Microsoft", "#00a4ef", None),
    (r"apple", "Apple", "#6e6e73", "phone"),
    (r"samsung", "Samsung", "#1428a0", "phone"),
    (r"google", "Google", "#4285f4", "tv"),
    (r"huawei", "Huawei", "#cf0a2c", "phone"),
    (r"honor device", "Honor", "#0063ff", "phone"),
    (r"xiaomi|beijing xiaomi", "Xiaomi", "#ff6900", "phone"),
    (r"oneplus", "OnePlus", "#eb0028", "phone"),
    (r"guangdong oppo|oppo", "OPPO", "#1ba784", "phone"),
    (r"vivo mobile", "vivo", "#415fff", "phone"),
    (r"motorola", "Motorola", "#5c92fa", "phone"),
    (r"nokia", "Nokia", "#124191", "phone"),
    (r"realme", "realme", "#ffc915", "phone"),
    (r"transsion|tecno|infinix|itel", "Transsion", "#0a6cff", "phone"),
    (r"amazon", "Amazon", "#ff9900", "iot"),
    (r"lg electronics|lg innotek", "LG", "#a50034", "tv"),
    (r"sony", "Sony", "#000000", "tv"),
    (r"hisense", "Hisense", "#00a99d", "tv"),
    (r"tcl|shenzhen tcl", "TCL", "#e4002b", "tv"),
    (r"roku", "Roku", "#662d91", "tv"),
    (r"skyworth", "Skyworth", "#0a3d91", "tv"),
    (r"vizio", "Vizio", "#000000", "tv"),
    (r"sonos", "Sonos", "#000000", "speaker"),
    (r"bose", "Bose", "#000000", "speaker"),
    (r"harman|jbl", "JBL / Harman", "#ff3300", "speaker"),
    (r"espressif", "Espressif", "#e7352c", "iot"),
    (r"tuya", "Tuya", "#ff4800", "iot"),
    (r"shelly|allterco", "Shelly", "#4592cf", "iot"),
    (r"itead|sonoff", "Sonoff", "#20a0e0", "iot"),
    (r"signify|philips lighting", "Philips Hue", "#0065d3", "iot"),
    (r"lumi united|aqara", "Aqara", "#5c6bc0", "iot"),
    (r"ring llc", "Ring", "#1c9ad6", "camera"),
    (r"nest labs", "Google Nest", "#4285f4", "iot"),
    (r"ecobee", "ecobee", "#2a2a2a", "iot"),
    (r"broadlink", "Broadlink", "#1e88e5", "iot"),
    (r"meross", "Meross", "#00aeef", "iot"),
    (r"lifx", "LIFX", "#000000", "iot"),
    (r"wiz connected", "WiZ", "#1f3d7a", "iot"),
    (r"roborock", "Roborock", "#f5a623", "iot"),
    (r"dreame", "Dreame", "#1a1a1a", "iot"),
    (r"irobot", "iRobot", "#6cc24a", "iot"),
    (r"midea", "Midea", "#00a0e9", "iot"),
    (r"daikin", "Daikin", "#00a0e4", "iot"),
    (r"gree electric", "Gree", "#0068b7", "iot"),
    (r"hikvision", "Hikvision", "#e60012", "camera"),
    (r"dahua", "Dahua", "#e60012", "camera"),
    (r"reolink", "Reolink", "#1a73e8", "camera"),
    (r"ezviz", "EZVIZ", "#ff6a00", "camera"),
    (r"wyze", "Wyze", "#1dd0bf", "camera"),
    (r"axis communications", "Axis", "#ffcc33", "camera"),
    (r"uniview|zhejiang uniview", "Uniview", "#0067b1", "camera"),
    (r"cudy", "Cudy", "#00a0e9", "network"),
    (r"tp-link|tp link", "TP-Link", "#4acbd6", "network"),
    (r"ubiquiti", "Ubiquiti", "#006fff", "network"),
    (r"netgear", "Netgear", "#5b2d8c", "network"),
    (r"asustek", "ASUS", "#00539b", "computer"),
    (r"mikrotik|routerboard", "MikroTik", "#293239", "network"),
    (r"d-link", "D-Link", "#0099a8", "network"),
    (r"tenda", "Tenda", "#f39800", "network"),
    (r"zyxel", "Zyxel", "#0c5ba7", "network"),
    (r"mercusys", "Mercusys", "#1ab07f", "network"),
    (r"gl technologies|gl\.inet", "GL.iNet", "#00a0e9", "network"),
    (r"raspberry pi", "Raspberry Pi", "#c51a4a", "server"),
    (r"synology", "Synology", "#b5b5b6", "server"),
    (r"qnap", "QNAP", "#0066b3", "server"),
    (r"super micro", "Supermicro", "#003a70", "server"),
    (r"dell", "Dell", "#007db8", "computer"),
    (r"hewlett|hp inc", "HP", "#0096d6", "computer"),
    (r"lenovo", "Lenovo", "#e2231a", "computer"),
    (r"intel corporate|intel corp", "Intel", "#0071c5", "computer"),
    (r"micro-star|msi", "MSI", "#e4002b", "computer"),
    (r"gigabyte|giga-byte", "Gigabyte", "#ff6600", "computer"),
    (r"asrock", "ASRock", "#00a0e9", "computer"),
    (r"acer", "Acer", "#83b81a", "computer"),
    (r"framework computer", "Framework", "#f08a24", "computer"),
    (r"realtek", "Realtek", "#003b73", "computer"),
    (r"liteon|lite-on", "Lite-On", "#004b87", "computer"),
    (r"azurewave", "AzureWave", "#0072bc", "computer"),
    (r"hon hai|foxconn", "Foxconn", "#00529b", "computer"),
    (r"murata", "Murata", "#e60012", "iot"),
    (r"texas instruments", "Texas Instruments", "#cc0000", "iot"),
    (r"silicon labs", "Silicon Labs", "#d91e2a", "iot"),
    (r"nordic semi", "Nordic", "#00a9ce", "iot"),
    (r"canon", "Canon", "#cc0000", "printer"),
    (r"epson|seiko epson", "Epson", "#003399", "printer"),
    (r"brother", "Brother", "#0d2ea0", "printer"),
    (r"xerox", "Xerox", "#d52b1e", "printer"),
    (r"kyocera", "Kyocera", "#d71920", "printer"),
    (r"garmin", "Garmin", "#007cc3", "wearable"),
    (r"fitbit", "Fitbit", "#00b0b9", "wearable"),
    (r"nvidia", "NVIDIA", "#76b900", "tv"),
    (r"panasonic", "Panasonic", "#0041c0", "tv"),
    (r"sharp", "Sharp", "#e60012", "tv"),
    (r"philips", "Philips", "#0b5ed7", "tv"),
    (r"luxpower|lux power", "LuxPower", "#f7a600", "iot"),
    (r"solarman|igen tech", "Solarman", "#0a7d3b", "iot"),
    (r"growatt", "Growatt", "#e60012", "iot"),
    (r"victron", "Victron", "#005ca9", "iot"),
    (r"sunsynk|deye|ningbo deye", "Deye / Sunsynk", "#e30613", "iot"),
    (r"tesla", "Tesla", "#cc0000", "iot"),
    (r"bmw|bayerische motoren", "BMW", "#1c69d4", "iot"),
    (r"cisco|meraki", "Cisco", "#049fd9", "network"),
    (r"aruba", "Aruba", "#ff8300", "network"),
    (r"ruckus", "Ruckus", "#ff6a00", "network"),
    (r"mediatek", "MediaTek", "#f6a000", None),
    (r"qualcomm", "Qualcomm", "#3253dc", None),
    (r"broadcom", "Broadcom", "#cc092f", None),
    (r"shenzhen|hangzhou|guangzhou|zhejiang|dongguan", None, "#8e8e93", None),  # generic OEMs
]
_COMPILED = [(re.compile(p, re.I), b, c, t) for p, b, c, t in BRANDS]

_SUFFIX = re.compile(r"[,.]?\s*(co\.?,?\s*ltd\.?|ltd\.?|inc\.?|corporation|corp\.?|gmbh|limited|llc|s\.?a\.?|b\.?v\.?|ag|plc|technology|technologies|electronics|international)\b\.?", re.I)


def tidy(org: str) -> str:
    """'Shenzhen Cudy Technology Co., Ltd.' -> 'Shenzhen Cudy'"""
    name = org
    for _ in range(3):
        name = _SUFFIX.sub("", name).strip(" ,.")
    return name or org


def brand_for(vendor: str | None) -> dict[str, str | None]:
    if not vendor:
        return {"brand": None, "color": None, "hint": None}
    if vendor == "Private address":
        return {"brand": "Private address", "color": "#8e8e93", "hint": None}
    for rx, brand, color, hint in _COMPILED:
        if rx.search(vendor):
            return {"brand": brand or tidy(vendor), "color": color, "hint": hint}
    return {"brand": tidy(vendor), "color": "#8e8e93", "hint": None}


def monogram(brand: str | None) -> str:
    """One or two letters for the badge: 'Apple' -> 'A', 'Philips Hue' -> 'PH'."""
    if not brand or brand == "Private address":
        return "?"
    words = [w for w in re.split(r"[\s/()\-.]+", brand) if w and w[0].isalnum()]
    if not words:
        return brand[:1].upper()
    if len(words) >= 2 and len(words[1]) > 2:
        return (words[0][0] + words[1][0]).upper()
    return words[0][0].upper()
