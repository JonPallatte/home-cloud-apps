"""Device registry, scheduling, backups, versions and status export."""
from __future__ import annotations

import json
import logging
import os
import re
import shutil
import sqlite3
import subprocess
import threading
import time
from datetime import datetime
from typing import Any

from . import tools

log = logging.getLogger("ipb.engine")
DATA = os.environ.get("DATA_DIR", "/data")
SHARE = os.environ.get("SHARE_ROOT", "/share")
BANK_MANIFEST = os.path.join(SHARE, "storagebank", "bank.json")
STATUS_FILE = os.path.join(SHARE, "iphone_backup", "status.json")
FALLBACK_ROOT = os.path.join(SHARE, "iphone_backup", "backups")
BACKUP_DIR_NAME = "iPhone Backup"

DEFAULTS = {
    "window_start": 1, "window_end": 5,          # nightly window, local hours
    "min_hours_between": 20,                     # don't back up more often than this
    "backup_on_plug_in": True,                   # USB: back up as soon as it's plugged in (if due)
    "versions": 2,                               # extra dated copies kept besides the latest
    "allow_internal_disk": False,                # fall back to the HA disk when no bank folder
    "stale_days": 3,                             # warn when no successful backup for this long
}

_lock = threading.RLock()
_conn: sqlite3.Connection | None = None


def db_init() -> None:
    global _conn
    os.makedirs(DATA, exist_ok=True)
    _conn = sqlite3.connect(os.path.join(DATA, "iphone_backup.db"), check_same_thread=False, timeout=30)
    _conn.row_factory = sqlite3.Row
    _conn.executescript("""
        PRAGMA journal_mode=WAL;
        CREATE TABLE IF NOT EXISTS devices (
            udid TEXT PRIMARY KEY, name TEXT, model TEXT, ios TEXT, device_class TEXT,
            paired INTEGER DEFAULT 0, wifi INTEGER, encrypted INTEGER,
            bank_user TEXT, bank_device TEXT, enabled INTEGER DEFAULT 1,
            last_seen INTEGER, transport TEXT, last_success INTEGER, last_attempt INTEGER,
            last_error TEXT, last_size INTEGER, last_duration INTEGER, first_seen INTEGER
        );
        CREATE TABLE IF NOT EXISTS history (
            id INTEGER PRIMARY KEY AUTOINCREMENT, udid TEXT, started INTEGER, finished INTEGER,
            ok INTEGER, transport TEXT, size INTEGER, message TEXT
        );
        CREATE TABLE IF NOT EXISTS settings (key TEXT PRIMARY KEY, value TEXT);
    """)
    _conn.commit()


def q(sql: str, p: tuple | list = ()) -> list[dict[str, Any]]:
    assert _conn is not None
    with _lock:
        cur = _conn.execute(sql, p)
        rows = [dict(r) for r in cur.fetchall()]
        _conn.commit()
        return rows


def settings() -> dict[str, Any]:
    s = dict(DEFAULTS)
    for r in q("SELECT key, value FROM settings"):
        try:
            s[r["key"]] = json.loads(r["value"])
        except ValueError:
            pass
    return s


def set_settings(body: dict[str, Any]) -> dict[str, Any]:
    for k, v in body.items():
        if k not in DEFAULTS:
            continue
        v = bool(v) if isinstance(DEFAULTS[k], bool) else max(0, min(int(v), 23 if "window" in k else 365))
        q("INSERT INTO settings(key, value) VALUES(?, ?) ON CONFLICT(key) DO UPDATE SET value=excluded.value",
          (k, json.dumps(v)))
    return settings()


# ---------------------------------------------------------------- storage bank
def bank() -> dict[str, Any]:
    try:
        with open(BANK_MANIFEST, encoding="utf-8") as f:
            return json.load(f)
    except (OSError, ValueError):
        return {"devices": [], "drives": []}


def _strip_owner(name: str) -> tuple[str | None, str]:
    m = re.match(r"^(.+?)[’']s\s+(.+)$", name or "")
    return (m.group(1).strip(), m.group(2).strip()) if m else (None, name or "")


def guess_bank_folder(name: str) -> tuple[str | None, str | None]:
    """'Alex's iPhone' -> ('Alex', 'iPhone') when that folder exists in the bank."""
    owner, dev = _strip_owner(name)
    entries = bank().get("devices", [])
    for e in entries:
        if owner and e["user"].lower() == owner.lower() and e["device"].lower() == dev.lower():
            return e["user"], e["device"]
    for e in entries:  # same owner, same kind of device
        if owner and e["user"].lower() == owner.lower() and e["device"].split()[0].lower() == dev.split()[0].lower():
            return e["user"], e["device"]
    return None, None


def destination(dev: dict[str, Any]) -> tuple[str | None, str]:
    """Where this device's backups go, or (None, reason)."""
    s = settings()
    if dev.get("bank_user") and dev.get("bank_device"):
        entry = next((e for e in bank().get("devices", []) if e["user"] == dev["bank_user"]
                      and e["device"] == dev["bank_device"]), None)
        if not entry:
            return None, f"Storage bank folder {dev['bank_user']}/{dev['bank_device']} no longer exists"
        if not entry.get("online") or not entry.get("path"):
            return None, f"The drive holding {dev['bank_user']}/{dev['bank_device']} is not connected"
        path = entry["path"]
        drive_root = path.split("/StorageBank/")[0]
        if not os.path.exists(os.path.join(drive_root, ".storagebank.json")):
            return None, "Bank drive marker missing: the drive may be unplugged. Not writing to the internal disk."
        return os.path.join(path, BACKUP_DIR_NAME), "bank"
    if s["allow_internal_disk"]:
        safe = re.sub(r"[^\w \-]", "", dev.get("name") or dev["udid"]).strip() or dev["udid"]
        return os.path.join(FALLBACK_ROOT, safe), "internal"
    return None, "Choose a storage bank folder for this device"


# ---------------------------------------------------------------- jobs
class Runner:
    def __init__(self) -> None:
        self.job: dict[str, Any] | None = None
        self.recent: list[dict[str, Any]] = []
        self.stop_flag = False
        self.lock = threading.Lock()

    def busy(self) -> bool:
        return bool(self.job and self.job["state"] == "running")

    def start(self, kind: str, udid: str, **kw: Any) -> dict[str, Any]:
        with self.lock:
            if self.busy():
                raise RuntimeError(f"Busy: {self.job['label']}")
            dev = (q("SELECT * FROM devices WHERE udid=?", (udid,)) or [None])[0]
            if not dev:
                raise RuntimeError("Unknown device")
            label = f"{'Backing up' if kind == 'backup' else 'Restoring'} {dev['name'] or udid}"
            self.job = {"kind": kind, "udid": udid, "label": label, "state": "running", "pct": 0.0,
                        "started": int(time.time()), "log": [], "message": ""}
            self.stop_flag = False
            target = self._backup if kind == "backup" else self._restore
            threading.Thread(target=self._wrap, args=(target, dev, kw), daemon=True).start()
            return self.job

    def cancel(self) -> None:
        self.stop_flag = True

    def _wrap(self, fn, dev: dict[str, Any], kw: dict[str, Any]) -> None:
        job = self.job
        assert job is not None
        try:
            fn(dev, job, **kw)
            job["state"] = "done"
        except Exception as exc:  # noqa: BLE001
            log.exception("%s failed", job["label"])
            job["state"], job["message"] = "failed", str(exc)[:300]
        job["finished"] = int(time.time())
        self.recent = ([dict(job, log=job["log"][-30:])] + self.recent)[:10]
        export_status()

    def _line(self, job: dict[str, Any], line: str) -> None:
        m = tools.PROGRESS.search(line)
        if m:
            job["pct"] = min(100.0, float(m.group(1)))
        else:
            job["log"] = (job["log"] + [line])[-200:]
        if "passcode" in line.lower():
            job["message"] = "Unlock the iPhone and enter its passcode if it asks."

    def _backup(self, dev: dict[str, Any], job: dict[str, Any]) -> None:
        udid = dev["udid"]
        root, kind = destination(dev)
        q("UPDATE devices SET last_attempt=? WHERE udid=?", (int(time.time()), udid))
        if not root:
            self._fail(dev, job, kind)
        current = os.path.join(root, "current")
        os.makedirs(current, exist_ok=True)
        transport = dev["transport"] or "usb"
        job["message"] = f"Backing up over {'Wi-Fi' if transport == 'wifi' else 'USB'} to " + \
            (f"{dev['bank_user']}/{dev['bank_device']}" if kind == "bank" else "the Home Assistant disk")
        cmd = ["idevicebackup2", "-u", udid, *(["-n"] if transport == "wifi" else []), "backup", current]
        start = time.time()
        rc = tools.stream(cmd, lambda l: self._line(job, l), lambda: self.stop_flag)
        if self.stop_flag:
            self._fail(dev, job, "Cancelled")
        if rc != 0 or not any("Backup Successful" in l for l in job["log"]):
            self._fail(dev, job, _explain(job["log"]) or f"Backup failed (exit {rc})")
        size = _du(os.path.join(current, udid))
        job["pct"] = 100.0
        job["message"] = "Saving a dated copy…"
        make_version(root, int(settings()["versions"]))
        now = int(time.time())
        q("UPDATE devices SET last_success=?, last_error=NULL, last_size=?, last_duration=? WHERE udid=?",
          (now, size, int(now - start), udid))
        q("INSERT INTO history(udid, started, finished, ok, transport, size, message) VALUES(?,?,?,?,?,?,?)",
          (udid, int(start), now, 1, transport, size, "OK"))
        job["message"] = "Backup finished (" + (f"{size / 1e9:.1f} GB" if size >= 1e9 else f"{size / 1e6:.0f} MB") + ")"

    def _restore(self, dev: dict[str, Any], job: dict[str, Any], source_udid: str, password: str = "") -> None:
        src_dev = (q("SELECT * FROM devices WHERE udid=?", (source_udid,)) or [None])[0]
        if not src_dev:
            raise RuntimeError("Unknown source backup")
        root, kind = destination(src_dev)
        if not root or not os.path.isdir(os.path.join(root, "current", source_udid)):
            raise RuntimeError("No completed backup found for that device")
        if dev["transport"] != "usb":
            raise RuntimeError("Connect the iPhone you are restoring to with a USB cable")
        cmd = ["idevicebackup2", "-u", dev["udid"], "-s", source_udid, "restore", "--system", "--settings"]
        if password:
            cmd += ["--password", password]
        cmd.append(os.path.join(root, "current"))
        job["message"] = "Restoring. Keep the iPhone connected and unlocked; it will restart when done."
        rc = tools.stream(cmd, lambda l: self._line(job, l), lambda: self.stop_flag)
        if rc != 0 or not any("Restore Successful" in l or "restore successful" in l.lower() for l in job["log"]):
            raise RuntimeError(_explain(job["log"]) or f"Restore failed (exit {rc})")
        job["message"] = "Restore finished. The iPhone is restarting."

    def _fail(self, dev: dict[str, Any], job: dict[str, Any], msg: str) -> None:
        now = int(time.time())
        q("UPDATE devices SET last_error=? WHERE udid=?", (msg, dev["udid"]))
        q("INSERT INTO history(udid, started, finished, ok, transport, size, message) VALUES(?,?,?,?,?,?,?)",
          (dev["udid"], job["started"], now, 0, dev["transport"], None, msg))
        raise RuntimeError(msg)


def _explain(lines: list[str]) -> str | None:
    text = " ".join(lines).lower()
    if "find my" in text or "findmy" in text:
        return "Turn off Find My on the iPhone before restoring."
    if "passcode" in text or "locked" in text:
        return "The iPhone was locked. Unlock it and try again."
    if "no space" in text or "enospc" in text:
        return "The drive ran out of space."
    if "could not connect" in text or "no device found" in text or "not found" in text:
        return "Lost connection to the iPhone."
    for line in reversed(lines):
        if "error" in line.lower():
            return line[:200]
    return None


def _du(path: str) -> int:
    total = 0
    for root, _d, files in os.walk(path):
        for fn in files:
            try:
                total += os.lstat(os.path.join(root, fn)).st_size
            except OSError:
                pass
    return total


def make_version(root: str, keep: int) -> None:
    """Dated copies of the latest backup. Unchanged files are hard links to the previous copy,
    so each extra copy only costs the files that changed. The 'current' folder never shares
    files with a copy, so the next backup can't alter an older one."""
    if keep <= 0:
        return
    vdir = os.path.join(root, "versions")
    os.makedirs(vdir, exist_ok=True)
    existing = sorted(d for d in os.listdir(vdir) if re.fullmatch(r"\d{4}-\d{2}-\d{2}_\d{4}", d))
    name = datetime.now().strftime("%Y-%m-%d_%H%M")
    dest = os.path.join(vdir, name)
    cmd = ["rsync", "-a", "--delete"]
    if existing:
        cmd.append(f"--link-dest={os.path.join(vdir, existing[-1])}")
    cmd += [os.path.join(root, "current") + "/", dest + "/"]
    if tools.MOCK and not shutil.which("rsync"):
        shutil.copytree(os.path.join(root, "current"), dest, dirs_exist_ok=True)
    else:
        subprocess.run(cmd, check=True, capture_output=True)
    for old in sorted(d for d in os.listdir(vdir) if re.fullmatch(r"\d{4}-\d{2}-\d{2}_\d{4}", d))[:-keep]:
        shutil.rmtree(os.path.join(vdir, old), ignore_errors=True)


def versions(dev: dict[str, Any]) -> list[str]:
    root, _ = destination(dev)
    if not root:
        return []
    try:
        return sorted((d for d in os.listdir(os.path.join(root, "versions"))
                       if re.fullmatch(r"\d{4}-\d{2}-\d{2}_\d{4}", d)), reverse=True)
    except OSError:
        return []


runner = Runner()


# ---------------------------------------------------------------- discovery & schedule
class Scheduler:
    def __init__(self) -> None:
        self.present: dict[str, str] = {}
        self.wake = threading.Event()
        self.last_scan = 0

    def start(self) -> None:
        threading.Thread(target=self._loop, daemon=True, name="scheduler").start()

    def poke(self) -> None:
        self.wake.set()

    def _loop(self) -> None:
        while True:
            try:
                self.scan()
                self.maybe_backup()
                export_status()
            except Exception:  # noqa: BLE001
                log.exception("Scheduler cycle failed")
            self.wake.wait(60)
            self.wake.clear()

    def scan(self) -> None:
        if runner.busy():
            return  # don't poke devices mid-backup
        now = int(time.time())
        prev = self.present
        self.present = tools.list_devices()
        for udid, transport in self.present.items():
            row = (q("SELECT * FROM devices WHERE udid=?", (udid,)) or [None])[0]
            needs_info = not row or not row["name"] or udid not in prev or now - (row["last_seen"] or 0) > 3600
            if not row:
                q("INSERT INTO devices(udid, first_seen) VALUES(?, ?)", (udid, now))
            q("UPDATE devices SET last_seen=?, transport=? WHERE udid=?", (now, transport, udid))
            if needs_info:
                paired = tools.validate(udid, transport)
                inf = tools.info(udid, transport) if paired or transport == "usb" else {}
                upd = {"paired": 1 if paired else 0}
                if inf.get("DeviceName"):
                    upd.update(name=inf["DeviceName"], model=inf.get("ProductType"), ios=inf.get("ProductVersion"),
                               device_class=inf.get("DeviceClass"))
                if "WillEncrypt" in inf:
                    upd["encrypted"] = 1 if inf["WillEncrypt"] else 0
                if paired:
                    ok, st = tools.wifi(udid, transport, "status")
                    if ok:
                        upd["wifi"] = 1 if st == "on" else 0
                sets = ", ".join(f"{k}=?" for k in upd)
                q(f"UPDATE devices SET {sets} WHERE udid=?", (*upd.values(), udid))
                row = q("SELECT * FROM devices WHERE udid=?", (udid,))[0]
                if row["name"] and not row["bank_user"]:
                    u, d = guess_bank_folder(row["name"])
                    if u:
                        q("UPDATE devices SET bank_user=?, bank_device=? WHERE udid=?", (u, d, udid))
        for udid in set(prev) - set(self.present):
            q("UPDATE devices SET transport=NULL WHERE udid=?", (udid,))
        self.last_scan = now

    def maybe_backup(self) -> None:
        if runner.busy():
            return
        s = settings()
        hour = datetime.now().hour
        ws, we = int(s["window_start"]), int(s["window_end"])
        in_window = (ws <= hour < we) if ws <= we else (hour >= ws or hour < we)
        now = time.time()
        for dev in q("SELECT * FROM devices WHERE enabled=1 AND paired=1 AND transport IS NOT NULL"):
            due = now - (dev["last_success"] or 0) > float(s["min_hours_between"]) * 3600
            retry_ok = now - (dev["last_attempt"] or 0) > 1800  # don't hammer after a failure
            if not (due and retry_ok):
                continue
            if in_window or (dev["transport"] == "usb" and s["backup_on_plug_in"]):
                if destination(dev)[0]:
                    log.info("Starting scheduled backup of %s", dev["name"])
                    runner.start("backup", dev["udid"])
                    return


scheduler = Scheduler()


# ---------------------------------------------------------------- status for Home Cloud
def device_rows() -> list[dict[str, Any]]:
    out = []
    for d in q("SELECT * FROM devices ORDER BY name"):
        dest, why = destination(d)
        d["destination"] = dest
        d["destination_kind"] = why if dest else None
        d["destination_problem"] = None if dest else why
        d["versions"] = versions(d) if dest else []
        out.append(d)
    return out


def export_status() -> None:
    s = settings()
    now = time.time()
    devs = device_rows()
    out = {"version": 1, "updated": int(now), "stale_days": s["stale_days"], "running": runner.job if runner.busy() else None,
           "devices": [{
               "udid": d["udid"], "name": d["name"], "model": d["model"], "ios": d["ios"],
               "folder": f"{d['bank_user']}/{d['bank_device']}" if d["bank_user"] else None,
               "paired": bool(d["paired"]), "wifi": bool(d["wifi"]), "encrypted": bool(d["encrypted"]),
               "connected": d["transport"], "last_success": d["last_success"], "last_error": d["last_error"],
               "size": d["last_size"], "versions": len(d["versions"]), "enabled": bool(d["enabled"]),
               "stale": bool(d["enabled"]) and (not d["last_success"] or now - d["last_success"] > s["stale_days"] * 86400),
           } for d in devs]}
    try:
        os.makedirs(os.path.dirname(STATUS_FILE), exist_ok=True)
        tmp = STATUS_FILE + ".tmp"
        with open(tmp, "w", encoding="utf-8") as f:
            json.dump(out, f, indent=2)
        os.replace(tmp, STATUS_FILE)
    except OSError as exc:
        log.debug("status export failed: %s", exc)
