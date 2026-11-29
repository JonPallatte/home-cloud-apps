"""Storage bank: a set of USB drives managed as one pool, with a folder per user device.

Home Assistant OS does not let one add-on mount a pooled filesystem that other add-ons can see.
So the bank is pooled at the folder level instead of the filesystem level:

* Each drive is mounted by the host under /media/<LABEL> (see the udev rule shipped with this add-on).
* A drive joins the bank when Home Cloud writes a marker file (.storagebank.json) to its root.
  The marker is how every app can tell a real, mounted bank drive from an empty folder left behind
  when a drive is unplugged, so nothing is ever written to the internal disk by mistake.
* Every user device gets one folder, placed on the drive with the most free space:
      /media/<DRIVE>/StorageBank/<User>/<Device>/
* A symlink view under /share/storagebank/<User>/<Device> and a manifest at
  /share/storagebank/bank.json give apps one stable place to find each device's folder.
* A device folder can be moved to another drive, e.g. after adding a bigger one, without changing
  its path in the symlink view or the manifest.
"""
from __future__ import annotations

import json
import logging
import os
import re
import shutil
import threading
import time
import uuid
from typing import Any

from . import db

log = logging.getLogger("homecloud.bank")

MEDIA = os.environ.get("MEDIA_ROOT", "/media")
SHARE = os.environ.get("SHARE_ROOT", "/share")
VIEW = os.path.join(SHARE, "storagebank")
MANIFEST = os.path.join(VIEW, "bank.json")
FINDMY_DEVICES = os.path.join(SHARE, "findmy_tracker", "devices.json")
MARKER = ".storagebank.json"
BANK_DIR = "StorageBank"
TEST_DIRS_ARE_MOUNTS = os.environ.get("BANK_TEST_DIRS_ARE_MOUNTS") == "1"
RESERVE_BYTES = 5 * 1000 ** 3  # always leave this much free on a drive

SCHEMA = """
CREATE TABLE IF NOT EXISTS bank_drives (
    id TEXT PRIMARY KEY, label TEXT, joined INTEGER, last_seen INTEGER,
    total INTEGER, used INTEGER, retiring INTEGER NOT NULL DEFAULT 0, sort INTEGER NOT NULL DEFAULT 0
);
CREATE TABLE IF NOT EXISTS bank_devices (
    id INTEGER PRIMARY KEY AUTOINCREMENT, user TEXT NOT NULL, device TEXT NOT NULL, kind TEXT,
    drive_id TEXT, created INTEGER, source TEXT, size INTEGER, size_ts INTEGER,
    UNIQUE(user, device)
);
"""

_lock = threading.RLock()


def init() -> None:
    assert db._conn is not None
    with db._lock:
        db._conn.executescript(SCHEMA)
        db._conn.commit()


def safe_name(s: str) -> str:
    s = re.sub(r"[^\w \-'’.()]", "", str(s), flags=re.UNICODE).strip().strip(".")
    return re.sub(r"\s+", " ", s)[:60] or "Unnamed"


# ---------------------------------------------------------------- drives
def _is_mount(path: str) -> bool:
    if TEST_DIRS_ARE_MOUNTS:
        return os.path.isdir(path)
    try:
        return os.path.ismount(path) or os.stat(path).st_dev != os.stat(MEDIA).st_dev
    except OSError:
        return False


def _fstype(path: str) -> str | None:
    try:
        with open("/proc/self/mounts", encoding="utf-8") as f:
            for line in f:
                parts = line.split()
                if len(parts) > 2 and parts[1] == path:
                    return parts[2]
    except OSError:
        pass
    return "test" if TEST_DIRS_ARE_MOUNTS else None


def _read_marker(path: str) -> dict[str, Any] | None:
    try:
        with open(os.path.join(path, MARKER), encoding="utf-8") as f:
            return json.load(f)
    except (OSError, ValueError):
        return None


def scan() -> list[dict[str, Any]]:
    """Every drive Home Cloud can see under /media, joined or not."""
    out = []
    try:
        names = sorted(os.listdir(MEDIA))
    except OSError:
        names = []
    for name in names:
        path = os.path.join(MEDIA, name)
        if name.startswith(".") or not os.path.isdir(path) or not _is_mount(path):
            continue
        try:
            fs = os.statvfs(path)
        except OSError:
            continue
        total = fs.f_blocks * fs.f_frsize
        free = fs.f_bavail * fs.f_frsize
        if TEST_DIRS_ARE_MOUNTS and os.path.exists(os.path.join(path, ".fake_size")):
            with open(os.path.join(path, ".fake_size"), encoding="utf-8") as f:
                total, used_fake = (int(x) for x in f.read().split())
            free = total - used_fake - du(os.path.join(path, BANK_DIR)) if os.path.isdir(os.path.join(path, BANK_DIR)) else total - used_fake
        marker = _read_marker(path)
        out.append({"label": name, "path": path, "total": total, "free": free, "used": total - free,
                    "fstype": _fstype(path), "marker": marker,
                    "writable": os.access(path, os.W_OK)})
    return out


def drives() -> list[dict[str, Any]]:
    """Joined drives with live status (online / missing)."""
    seen = {d["marker"]["id"]: d for d in scan() if d["marker"]}
    rows = db.q("SELECT * FROM bank_drives ORDER BY sort, joined")
    now = int(time.time())
    out = []
    for r in rows:
        live = seen.get(r["id"])
        if live:
            db.q("UPDATE bank_drives SET last_seen=?, total=?, used=?, label=? WHERE id=?",
                 (now, live["total"], live["used"], live["label"], r["id"]))
        out.append({**r, "online": bool(live), "path": live["path"] if live else None,
                    "label": live["label"] if live else r["label"],
                    "total": live["total"] if live else r["total"], "used": live["used"] if live else r["used"],
                    "free": live["free"] if live else None, "fstype": live["fstype"] if live else None,
                    "retiring": bool(r["retiring"])})
    return out


def join(label: str) -> dict[str, Any]:
    with _lock:
        d = next((x for x in scan() if x["label"] == label), None)
        if not d:
            raise ValueError(f"No mounted drive called {label} under /media")
        if not d["writable"]:
            raise ValueError(f"{label} is read-only. Check the file system (ext4 recommended).")
        if d["fstype"] in ("vfat", "msdos"):
            raise ValueError(f"{label} is FAT32, which can't hold files over 4 GB. Format it as ext4.")
        marker = d["marker"] or {"id": uuid.uuid4().hex[:12], "joined": int(time.time()), "version": 1}
        marker["label"] = label
        with open(os.path.join(d["path"], MARKER), "w", encoding="utf-8") as f:
            json.dump(marker, f, indent=2)
        os.makedirs(os.path.join(d["path"], BANK_DIR), exist_ok=True)
        n = db.q("SELECT COUNT(*) AS n FROM bank_drives")[0]["n"]
        db.q("INSERT INTO bank_drives(id, label, joined, last_seen, total, used, sort) VALUES(?,?,?,?,?,?,?) "
             "ON CONFLICT(id) DO UPDATE SET label=excluded.label, retiring=0",
             (marker["id"], label, marker["joined"], int(time.time()), d["total"], d["used"], n))
        log.info("Drive %s joined the storage bank (%s)", label, marker["id"])
    sync()
    return marker


def forget(drive_id: str) -> None:
    """Remove a drive from the bank. Only allowed when no device folders live on it."""
    if db.q("SELECT 1 FROM bank_devices WHERE drive_id=?", (drive_id,)):
        raise ValueError("Move or empty this drive's device folders first.")
    db.q("DELETE FROM bank_drives WHERE id=?", (drive_id,))


# ---------------------------------------------------------------- devices
def device_path(dev: dict[str, Any], drive: dict[str, Any]) -> str:
    return os.path.join(drive["path"], BANK_DIR, safe_name(dev["user"]), safe_name(dev["device"]))


def _pick_drive(need: int = 0, exclude: str | None = None) -> dict[str, Any] | None:
    cands = [d for d in drives() if d["online"] and not d["retiring"] and d["id"] != exclude
             and (d["free"] or 0) - RESERVE_BYTES > need]
    return max(cands, key=lambda d: d["free"], default=None)


def add_device(user: str, device: str, kind: str = "", source: str = "manual") -> dict[str, Any]:
    user, device = safe_name(user), safe_name(device)
    with _lock:
        existing = db.q("SELECT * FROM bank_devices WHERE user=? AND device=?", (user, device))
        if existing:
            return existing[0]
        drive = _pick_drive()
        db.q("INSERT INTO bank_devices(user, device, kind, drive_id, created, source) VALUES(?,?,?,?,?,?)",
             (user, device, kind, drive["id"] if drive else None, int(time.time()), source))
        row = db.q("SELECT * FROM bank_devices WHERE user=? AND device=?", (user, device))[0]
    sync()
    return row


def remove_device(dev_id: int) -> None:
    """Forget a device. Its files stay on the drive; nothing is deleted."""
    db.q("DELETE FROM bank_devices WHERE id=?", (dev_id,))
    sync()


def devices() -> list[dict[str, Any]]:
    dmap = {d["id"]: d for d in drives()}
    out = []
    for r in db.q("SELECT * FROM bank_devices ORDER BY user, device"):
        d = dmap.get(r["drive_id"])
        out.append({**r, "drive_label": d["label"] if d else None, "online": bool(d and d["online"]),
                    "path": device_path(r, d) if d and d["online"] else None,
                    "last_path": os.path.join(MEDIA, d["label"], BANK_DIR, safe_name(r["user"]), safe_name(r["device"]))
                    if d else None,
                    "view_path": os.path.join(VIEW, safe_name(r["user"]), safe_name(r["device"]))})
    return out


def _owner_strip(name: str, person: str | None) -> str:
    if person:
        name = re.sub(rf"^{re.escape(person)}[’']s\s+", "", name, flags=re.I)
    return name


def import_findmy(kinds: list[str]) -> int:
    """Create a folder for every Find My device of the chosen kinds (iPhone, iPad, Mac)."""
    try:
        with open(FINDMY_DEVICES, encoding="utf-8") as f:
            data = json.load(f)
    except (OSError, ValueError):
        return 0
    added = 0
    want = [k.lower() for k in kinds]
    for d in data.get("devices", []):
        cls = (d.get("device_class") or "").lower()
        kind = "mac" if cls.startswith("mac") or cls in ("imac", "macbookpro", "macbookair") else cls
        if kind not in want or d.get("hidden"):
            continue
        person = d.get("person") or "Unassigned"
        name = _owner_strip(d.get("name") or d.get("display_name") or cls, person)
        if not db.q("SELECT 1 FROM bank_devices WHERE user=? AND device=?", (safe_name(person), safe_name(name))):
            add_device(person, name, kind, source="findmy")
            added += 1
    return added


def sync() -> None:
    """Create missing folders, place unplaced devices, refresh the symlink view and manifest."""
    with _lock:
        dlist = drives()
        dmap = {d["id"]: d for d in dlist}
        for r in db.q("SELECT * FROM bank_devices WHERE drive_id IS NULL"):
            drive = _pick_drive()
            if drive:
                db.q("UPDATE bank_devices SET drive_id=? WHERE id=?", (drive["id"], r["id"]))
        devs = devices()
        for dev in devs:
            d = dmap.get(dev["drive_id"])
            if d and d["online"]:
                # Only ever create folders on a drive whose marker we just verified.
                os.makedirs(device_path(dev, d), exist_ok=True)
        _write_view(devs, dlist)


def _write_view(devs: list[dict[str, Any]], dlist: list[dict[str, Any]]) -> None:
    try:
        os.makedirs(VIEW, exist_ok=True)
    except OSError:
        return
    for dev in devs:
        link = dev["view_path"]
        os.makedirs(os.path.dirname(link), exist_ok=True)
        # Keep pointing at the drive even while it's unplugged. A dangling link fails loudly,
        # whereas a missing link would let an app create a folder on the internal disk.
        target = dev["path"] or dev["last_path"]
        try:
            if os.path.islink(link):
                if target and os.readlink(link) == target:
                    continue
                os.unlink(link)
            elif os.path.exists(link):
                continue  # a real folder someone created; leave it alone
            if target:
                os.symlink(target, link)
        except OSError as exc:
            log.debug("Symlink %s: %s", link, exc)
    manifest = {
        "version": 1, "updated": int(time.time()),
        "about": "Written by the Home Cloud add-on. 'path' is where each device's files really live; "
                 "write only when 'online' is true and the drive's marker file exists.",
        "marker_file": MARKER,
        "drives": [{"id": d["id"], "label": d["label"], "online": d["online"], "path": d["path"],
                    "total": d["total"], "free": d["free"]} for d in dlist],
        "devices": [{"user": x["user"], "device": x["device"], "kind": x["kind"], "drive": x["drive_label"],
                     "online": x["online"], "path": x["path"], "view_path": x["view_path"]} for x in devs],
    }
    tmp = MANIFEST + ".tmp"
    with open(tmp, "w", encoding="utf-8") as f:
        json.dump(manifest, f, indent=2)
    os.replace(tmp, MANIFEST)


def du(path: str) -> int:
    total = 0
    for root, _dirs, files in os.walk(path):
        for fn in files:
            try:
                total += os.lstat(os.path.join(root, fn)).st_size
            except OSError:
                pass
    return total


def refresh_sizes(max_age: int = 3600) -> None:
    now = int(time.time())
    for dev in devices():
        if dev["path"] and (not dev["size_ts"] or now - dev["size_ts"] > max_age):
            db.q("UPDATE bank_devices SET size=?, size_ts=? WHERE id=?", (du(dev["path"]), now, dev["id"]))


# ---------------------------------------------------------------- moving folders between drives
class Mover:
    def __init__(self) -> None:
        self.jobs: list[dict[str, Any]] = []
        self.q: list[dict[str, Any]] = []
        self.cv = threading.Condition()
        threading.Thread(target=self._loop, daemon=True, name="bank-mover").start()

    def queue_move(self, dev_id: int, to_drive: str | None = None) -> dict[str, Any]:
        dev = next((d for d in devices() if d["id"] == dev_id), None)
        if not dev:
            raise ValueError("Unknown device")
        if any(j["device_id"] == dev_id and j["state"] in ("queued", "running") for j in self.jobs):
            raise ValueError("This device is already being moved")
        job = {"id": uuid.uuid4().hex[:8], "device_id": dev_id, "name": f"{dev['user']} / {dev['device']}",
               "from": dev["drive_id"], "to": to_drive, "state": "queued", "done": 0, "total": None,
               "error": None, "queued": int(time.time())}
        with self.cv:
            self.jobs.append(job)
            self.jobs = self.jobs[-30:]
            self.cv.notify()
        return job

    def empty_drive(self, drive_id: str) -> int:
        db.q("UPDATE bank_drives SET retiring=1 WHERE id=?", (drive_id,))
        n = 0
        for dev in devices():
            if dev["drive_id"] == drive_id:
                self.queue_move(dev["id"])
                n += 1
        return n

    def _loop(self) -> None:
        while True:
            with self.cv:
                job = next((j for j in self.jobs if j["state"] == "queued"), None)
                if not job:
                    self.cv.wait(30)
                    continue
                job["state"] = "running"
            try:
                self._run(job)
                job["state"] = "done"
            except Exception as exc:  # noqa: BLE001
                log.exception("Move failed")
                job["state"], job["error"] = "failed", str(exc)[:200]
            job["finished"] = int(time.time())

    def _run(self, job: dict[str, Any]) -> None:
        dev = next(d for d in devices() if d["id"] == job["device_id"])
        dmap = {d["id"]: d for d in drives()}
        src_drive = dmap.get(dev["drive_id"])
        if not src_drive or not src_drive["online"]:
            raise RuntimeError("The source drive is not connected")
        src = device_path(dev, src_drive)
        size = du(src) if os.path.isdir(src) else 0
        job["total"] = size
        dst_drive = dmap.get(job["to"]) if job["to"] else _pick_drive(int(size * 1.05), exclude=src_drive["id"])
        if not dst_drive or not dst_drive["online"]:
            raise RuntimeError("No other connected drive has enough free space")
        if (dst_drive["free"] or 0) - RESERVE_BYTES < size * 1.05:
            raise RuntimeError(f"{dst_drive['label']} doesn't have enough free space")
        job["to"], job["to_label"] = dst_drive["id"], dst_drive["label"]
        final = device_path(dev, dst_drive)
        tmp = os.path.join(os.path.dirname(final), f".incoming-{safe_name(dev['device'])}-{job['id']}")
        os.makedirs(tmp, exist_ok=True)

        # 1. Copy everything.
        self._copy_tree(src, tmp, job)
        # 2. Verify: same files, same sizes.
        if _listing(src) - _listing(tmp):
            raise RuntimeError("Verification failed: some files did not copy. The original is untouched.")
        # 3. Switch over: new uploads go to the new drive from here on.
        if os.path.exists(final):
            os.rename(final, final + f".old-{job['id']}")
        os.rename(tmp, final)
        db.q("UPDATE bank_devices SET drive_id=?, size=?, size_ts=? WHERE id=?",
             (dst_drive["id"], size, int(time.time()), dev["id"]))
        sync()
        # 4. Catch-up: anything written to the old folder during the copy.
        self._copy_tree(src, final, job, only_new=True)
        # 5. Remove the old copy.
        shutil.rmtree(src, ignore_errors=True)
        log.info("Moved %s from %s to %s", job["name"], src_drive["label"], dst_drive["label"])

    @staticmethod
    def _copy_tree(src: str, dst: str, job: dict[str, Any], only_new: bool = False) -> None:
        for root, dirs, files in os.walk(src):
            rel = os.path.relpath(root, src)
            tdir = os.path.join(dst, rel) if rel != "." else dst
            os.makedirs(tdir, exist_ok=True)
            for fn in files:
                s, t = os.path.join(root, fn), os.path.join(tdir, fn)
                st = os.lstat(s)
                if only_new and os.path.lexists(t) and os.lstat(t).st_size == st.st_size \
                        and int(os.lstat(t).st_mtime) >= int(st.st_mtime):
                    continue
                if os.path.islink(s):
                    if os.path.lexists(t):
                        os.unlink(t)
                    os.symlink(os.readlink(s), t)
                else:
                    shutil.copy2(s, t)
                if not only_new:
                    job["done"] += st.st_size


def _listing(path: str) -> set[tuple[str, int]]:
    out = set()
    for root, _d, files in os.walk(path):
        for fn in files:
            p = os.path.join(root, fn)
            try:
                out.add((os.path.relpath(p, path), os.lstat(p).st_size))
            except OSError:
                pass
    return out


mover = Mover()


# ---------------------------------------------------------------- summary & alerts
def summary(settings: dict[str, Any]) -> dict[str, Any]:
    dl = drives()
    online = [d for d in dl if d["online"]]
    joined_ids = {d["id"] for d in dl}
    candidates = [d for d in scan() if not d["marker"] or d["marker"].get("id") not in joined_ids]
    devs = devices()
    findmy_available = os.path.exists(FINDMY_DEVICES)
    return {
        "drives": dl, "candidates": candidates, "devices": devs, "jobs": mover.jobs[-10:],
        "total": sum(d["total"] or 0 for d in online), "used": sum(d["used"] or 0 for d in online),
        "free": sum(d["free"] or 0 for d in online),
        "findmy_available": findmy_available,
        "auto_create": settings.get("bank_auto_create", True),
        "kinds": settings.get("bank_device_kinds", ["iphone", "ipad", "mac"]),
        "view": VIEW, "manifest": MANIFEST,
    }


def alerts(s: dict[str, Any]) -> list[dict[str, str]]:
    out = []
    for d in s["drives"]:
        if not d["online"]:
            n = sum(1 for x in s["devices"] if x["drive_id"] == d["id"])
            out.append({"level": "critical", "text": f"Storage bank drive {d['label']} is not connected"
                        + (f" ({n} device folder{'s' if n != 1 else ''} offline)" if n else "")})
        elif d["total"] and d["used"] / d["total"] > 0.9:
            out.append({"level": "warning", "text": f"Storage bank drive {d['label']} is {100 * d['used'] / d['total']:.0f}% full"})
    unplaced = [x for x in s["devices"] if not x["drive_id"]]
    if unplaced and s["drives"]:
        out.append({"level": "warning", "text": f"{len(unplaced)} device folder(s) waiting for a drive with free space"})
    for j in s["jobs"]:
        if j["state"] == "failed" and time.time() - j.get("finished", 0) < 86400:
            out.append({"level": "warning", "text": f"Moving {j['name']} failed: {j['error']}"})
    for c in s["candidates"]:
        out.append({"level": "info", "text": f"New drive {c['label']} ({c['total'] / 1e12:.1f} TB) found. Add it in Storage bank."})
    return out
