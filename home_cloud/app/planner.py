"""Hardware-fit and capacity calculations.

All performance numbers are estimates. They scale reference costs, measured on a modern
4-core desktop, by your CPU's clock speed and an efficiency penalty for low-power chips.
The assumptions are returned with every result so the UI can show its working.
"""
from __future__ import annotations

import re
from typing import Any

GB = 1000 ** 3
MB = 1000 ** 2

# Reference CPU-core-seconds on a modern ~3.5 GHz desktop core.
REF_GHZ = 3.5
REF_COST = {
    "thumbs": 0.5,       # per photo: metadata, thumbnail, preview
    "clip": 1.0,         # per photo: smart search embedding
    "faces": 0.9,        # per photo: face detection + recognition
    "video_sec": 1.0,    # per second of video: HEVC decode + H.264 720p encode
    "video_thumb": 1.5,  # per video: poster frame + metadata
}
LOW_POWER = re.compile(r"\b(GX-|G-T|Atom|Celeron\s*[JN]|Pentium\s*[JN]|A[46]-\d|E[12]-\d|N[1-9]\d{2,3}\b|J\d{4})", re.I)

# Typical memory in MB at peak (busy, models loaded).
RAM_MB = [
    ("Home Assistant OS + Core + Supervisor", 1500, None),
    ("Immich server", 700, "photos"),
    ("Immich machine learning", 1500, "ml"),
    ("Immich Postgres + Redis", 550, "photos"),
    ("Nextcloud + database", 600, "files"),
    ("Vaultwarden", 60, "passwords"),
    ("Radicale", 50, "calendar"),
    ("Tailscale", 60, "remote"),
    ("Find My Tracker", 120, "findmy"),
    ("iPhone Backup (during a backup)", 250, "backup"),
    ("Home Cloud", 70, None),
]

ASSUME = {
    "photo_mb": 3.0,            # iPhone HEIC photo
    "video_mb_per_sec": 0.75,   # ~6 Mbit/s 1080p HEVC
    "thumb_mb_per_asset": 0.45,  # Immich thumbnail + preview
    "transcode_mb_per_sec": 0.35,  # Immich default 720p H.264 target
    "system_base_gb": 40,        # HAOS, add-on images, HA database
    "efficiency": 0.85,          # share of CPU Immich actually gets while busy
}

# Apple iCloud+ plans in South Africa (ZAR / month), support.apple.com/108047
ICLOUD_ZA = [(50, 14.99), (200, 59.99), (2000, 199.99), (6000, 599.99), (12000, 1199.99)]

PARITY = [
    # feature, weight, score, note
    ("Photos library & phone upload", 30, 90, "Immich: background upload, faces, search, albums, sharing. Edits made on the iPhone don't sync back."),
    ("iPhone/iPad backups", 20, 65, "Full encrypted backups with dated copies and restore from the iPhone Backup add-on. Wi-Fi backups are experimental, and restoring needs a USB cable."),
    ("Files / iCloud Drive", 15, 70, "Nextcloud shows in the Files app. No automatic Desktop & Documents sync like a Mac on iCloud."),
    ("Passwords & passkeys", 10, 85, "Bitwarden autofill and passkeys on iOS. Wi-Fi passwords and some Apple-only items stay in iCloud Keychain."),
    ("Calendar & contacts", 10, 90, "Calendar & Contacts add-on: native iOS CalDAV/CardDAV, plus a shared Family account. Invitations to people outside the family are more basic."),
    ("Find My", 5, 60, "Viewing and history only. It still needs the free iCloud account underneath."),
    ("Email", 5, 0, "Not recommended to self-host. Keep iCloud Mail on the free 5 GB tier."),
    ("Messages, Health, Keychain sync", 5, 0, "Apple-only. These stay on the free iCloud tier."),
]


def _x86_64_v2(flags: set[str]) -> bool:
    need = {"cx16", "lahf_lm", "popcnt", "sse4_1", "sse4_2", "ssse3"}
    return need <= flags or {"popcnt", "sse4_2", "ssse3", "cx16"} <= flags


def hardware(cpu: dict[str, Any], mem_total: int) -> dict[str, Any]:
    cores, ghz = cpu.get("cores") or 1, (cpu.get("mhz") or 2000) / 1000
    low_power = bool(LOW_POWER.search(cpu.get("model", "")))
    ipc_penalty = 1.8 if low_power else 1.0
    per_core = (REF_GHZ / max(ghz, 0.5)) * ipc_penalty      # slower per core than reference
    flags = set(cpu.get("flags") or [])
    ram_gb = mem_total / 1024 ** 3 if mem_total else 0
    checks = [
        {"name": "CPU instruction level (x86-64-v2, needed by Immich v3+ machine learning)",
         "result": "pass" if _x86_64_v2(flags) else "fail",
         "detail": "Supported" if _x86_64_v2(flags) else "Not supported: turn Immich machine learning off"},
        {"name": "CPU cores (Immich: minimum 2, recommended 4)",
         "result": "pass" if cores >= 4 else "warn" if cores >= 2 else "fail",
         "detail": f"{cores} cores at up to {ghz:.1f} GHz" + (" (low-power embedded chip)" if low_power else "")},
        {"name": "RAM (Immich: minimum 6 GB, recommended 8 GB)",
         "result": "pass" if ram_gb >= 7.5 else "warn" if ram_gb >= 5.5 else "fail",
         "detail": f"{ram_gb:.1f} GB"},
        {"name": "AES-NI (fast encryption for HTTPS and backups)",
         "result": "pass" if "aes" in flags else "warn", "detail": "Yes" if "aes" in flags else "No"},
    ]
    return {"model": cpu.get("model"), "cores": cores, "ghz": ghz, "low_power": low_power,
            "slowdown_vs_reference": round(per_core * 4 / cores, 1), "per_core": per_core,
            "ram_gb": round(ram_gb, 1), "checks": checks}


def plan(p: dict[str, Any], hw: dict[str, Any], apps: list[dict[str, Any]],
         settings: dict[str, Any]) -> dict[str, Any]:
    cores, per_core = hw["cores"], hw["per_core"]
    workers = max(1.0, cores * ASSUME["efficiency"])
    photos, videos = int(p["photos"]), int(p["videos"])
    vid_secs = videos * float(p["avg_video_seconds"])
    ml = bool(p["ml_enabled"])
    transcode = bool(p["transcode_hevc"])

    def wall(core_seconds: float) -> float:
        return core_seconds * per_core / workers

    photo_cost = REF_COST["thumbs"] + (REF_COST["clip"] + REF_COST["faces"] if ml else 0)
    t_photos = wall(photos * photo_cost)
    t_vthumbs = wall(videos * (REF_COST["video_thumb"] + (REF_COST["clip"] + REF_COST["faces"] if ml else 0)))
    t_transcode = wall(vid_secs * REF_COST["video_sec"]) if transcode else 0.0
    initial = t_photos + t_vthumbs + t_transcode

    npd, nvd = float(p["new_photos_per_day"]), float(p["new_videos_per_day"])
    daily = wall(npd * photo_cost + nvd * REF_COST["video_thumb"]
                 + (nvd * p["avg_video_seconds"] * REF_COST["video_sec"] if transcode else 0))

    # ---- storage
    lib = float(p["library_gb"]) * GB
    thumbs = (photos + videos) * ASSUME["thumb_mb_per_asset"] * MB
    transcoded = vid_secs * ASSUME["transcode_mb_per_sec"] * MB if transcode else 0
    phone = float(p["phones"]) * float(p["phone_backup_gb"]) * GB * max(1, int(p["backup_versions"]))
    files = float(p["files_gb"]) * GB
    data_needed = lib + phone + files
    system_needed = ASSUME["system_base_gb"] * GB + thumbs + transcoded + (photos + videos) * 0.02 * MB
    yearly = 365 * (npd * ASSUME["photo_mb"] + nvd * p["avg_video_seconds"] * ASSUME["video_mb_per_sec"]) * MB
    yearly_thumbs = 365 * (npd + nvd) * ASSUME["thumb_mb_per_asset"] * MB
    data_cap = float(p["data_drive_gb"]) * GB
    sys_cap = float(p["system_drive_gb"]) * GB
    years_data = (data_cap * 0.9 - data_needed) / yearly if yearly > 0 else None
    years_sys = (sys_cap * 0.9 - system_needed) / yearly_thumbs if yearly_thumbs > 0 else None

    # ---- RAM
    present = {a["category"] for a in apps if a.get("category")}
    measured = {a["category"]: (a.get("mem") or 0) for a in apps if a.get("category") and a.get("mem")}
    ram_rows = []
    for name, mb, cat in RAM_MB:
        if cat == "ml" and not ml:
            continue
        cat_key = "photos" if cat == "ml" else cat
        ram_rows.append({"name": name, "mb": mb, "installed": cat is None or cat_key in present,
                         "measured_mb": round(measured[cat_key] / MB) if cat in measured and cat != "ml" else None})
    ram_peak = sum(r["mb"] for r in ram_rows)
    ram_total = hw["ram_gb"] * 1024

    # ---- money
    cur = settings.get("currency", "R")
    subs = settings.get("subscriptions") or []
    cancelled = sum(float(s.get("monthly") or 0) for s in subs if s.get("cancelled"))
    planned = sum(float(s.get("monthly") or 0) for s in subs)
    power_kwh = float(settings.get("power_watts") or 0) * 730 / 1000
    power_cost = power_kwh * float(settings.get("power_rate") or 0)
    total_gb = (data_needed + thumbs) / GB
    tier = next(((g, price) for g, price in ICLOUD_ZA if g >= total_gb), ICLOUD_ZA[-1])

    parity_score = sum(w * s for _, w, s, _ in PARITY) / sum(w for _, w, _, _ in PARITY)

    return {
        "time": {
            "initial_hours": round(initial / 3600, 1),
            "photos_hours": round(t_photos / 3600, 1),
            "video_hours": round((t_vthumbs + t_transcode) / 3600, 1),
            "transcode_hours": round(t_transcode / 3600, 1),
            "transcode_saved_hours": round(wall(vid_secs * REF_COST["video_sec"]) / 3600, 1) if not transcode else 0,
            "daily_minutes": round(daily / 60, 1),
            "seconds_per_photo": round(wall(photo_cost), 2),
        },
        "storage": {
            "library_gb": round(lib / GB), "phone_backups_gb": round(phone / GB), "files_gb": round(files / GB),
            "thumbs_gb": round(thumbs / GB, 1), "transcoded_gb": round(transcoded / GB, 1),
            "data_needed_gb": round(data_needed / GB), "data_drive_gb": round(data_cap / GB),
            "data_percent": round(100 * data_needed / data_cap, 1) if data_cap else None,
            "system_needed_gb": round(system_needed / GB), "system_drive_gb": round(sys_cap / GB),
            "system_percent": round(100 * system_needed / sys_cap, 1) if sys_cap else None,
            "growth_gb_per_year": round(yearly / GB),
            "years_until_data_full": round(years_data, 1) if years_data is not None else None,
            "years_until_system_full": round(years_sys, 1) if years_sys is not None else None,
            "second_copy_gb": round((lib + files) / GB),
        },
        "ram": {"rows": ram_rows, "peak_mb": ram_peak, "total_mb": round(ram_total),
                "percent": round(100 * ram_peak / ram_total, 1) if ram_total else None},
        "money": {"currency": cur, "cancelled_monthly": round(cancelled, 2),
                  "planned_monthly": round(planned, 2), "power_kwh_month": round(power_kwh, 1),
                  "power_monthly": round(power_cost, 2), "solar": float(settings.get("power_rate") or 0) == 0,
                  "solar_url": settings.get("solar_url") or "",
                  "net_monthly": round(planned - power_cost, 2), "net_yearly": round((planned - power_cost) * 12),
                  "icloud_tier_gb": tier[0], "icloud_tier_price": tier[1], "total_data_gb": round(total_gb)},
        "parity": {"score": round(parity_score), "rows": [
            {"feature": f, "weight": w, "score": s, "note": n} for f, w, s, n in PARITY]},
        "assumptions": {**ASSUME, "ref_cost_core_seconds": REF_COST, "ref_ghz": REF_GHZ,
                        "cpu_slowdown_per_core": round(per_core, 2), "parallel_workers": round(workers, 2)},
    }
