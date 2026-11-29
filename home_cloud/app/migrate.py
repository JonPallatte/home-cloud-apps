"""Migrate & Copy: move app data from the internal disk onto a storage bank drive (or copy it there).

Every job follows the same safe order, so the original is never at risk:

1. Pre-checks: the target drive is a joined bank drive, it's online, its marker file is present,
   and it has room for the data plus a safety margin.
2. Bulk copy while the app keeps running (rsync -aH, so hard-linked iPhone backup versions stay
   hard links instead of multiplying in size).
3. The app is paused, a catch-up copy picks up anything that changed, and the copy is verified
   (file by file with checksums by default).
4. Migrate only: the app is pointed at the new folder (when Home Cloud can do that itself) and
   started again. If it doesn't come back, the old setting is restored and the job fails.
5. The original stays where it was. It is deleted only when you click "Free up" and type DELETE.

Modes:
* copy     – a verified copy on the bank drive; the app keeps using the internal disk.
* migrate  – copy, verify, switch the app over.
* mirror   – copy, then top it up every night (new and changed files; deletions are not copied).
"""
from __future__ import annotations

import json
import logging
import os
import re
import shutil
import subprocess
import threading
import time
import uuid
from typing import Any

from . import db, storagebank, supervisor

log = logging.getLogger("homecloud.migrate")

SHARE = storagebank.SHARE
MEDIA = storagebank.MEDIA
APPS_DIR = "_apps"
MARGIN = 1.05
MIRROR_HOUR = 3  # local time, after the iPhone backup window has mostly finished

SCHEMA = """
CREATE TABLE IF NOT EXISTS migrations (
    id TEXT PRIMARY KEY, target TEXT, name TEXT, mode TEXT, state TEXT, step TEXT,
    src TEXT, dest TEXT, drive_id TEXT, slug TEXT, option_key TEXT, old_value TEXT,
    verify TEXT, size INTEGER, done INTEGER, error TEXT, created INTEGER, finished INTEGER,
    original_kept INTEGER NOT NULL DEFAULT 1, last_mirror INTEGER, extra TEXT
);
"""

ACTIVE = ("queued", "running")


def init() -> None:
    assert db._conn is not None
    with db._lock:
        db._conn.executescript(SCHEMA)
        db._conn.commit()
    # A job that was running when the add-on stopped can't be trusted: mark it, and make sure the
    # app it paused is running again on its original folder.
    for j in db.q("SELECT * FROM migrations WHERE state IN ('queued','running')"):
        if j["slug"] and j["option_key"] and j["old_value"] is not None and j["step"] in ("switching", "starting"):
            _set_option(j["slug"], j["option_key"], j["old_value"])
        if j["slug"]:
            supervisor.call("POST", f"/addons/{j['slug']}/start", timeout=300)
        db.q("UPDATE migrations SET state='failed', error=?, finished=? WHERE id=?",
             ("Interrupted: Home Cloud restarted during the job. The app was left on its original folder.",
              int(time.time()), j["id"]))
    runner.start_thread()


# ---------------------------------------------------------------- what can be moved
def _addons() -> list[dict[str, Any]]:
    data = supervisor.get("/addons") or {}
    return data.get("addons", []) if isinstance(data, dict) else []


def _addon_options(slug: str) -> dict[str, Any]:
    info = supervisor.get(f"/addons/{slug}/info") or {}
    return info.get("options") or {}


def _find(pattern: str) -> dict[str, Any] | None:
    rx = re.compile(pattern, re.I)
    return next((a for a in _addons() if rx.search(a.get("slug", "")) or rx.search(a.get("name", ""))), None)


def _bank_drive_of(path: str) -> bool:
    return path.startswith(MEDIA + "/") and "/StorageBank" in path


def _usage(path: str) -> int:
    """Bytes on disk, counting hard-linked files once (like du)."""
    try:
        out = subprocess.run(["du", "-sb", path], capture_output=True, text=True, timeout=1800)
        return int(out.stdout.split()[0]) if out.returncode == 0 and out.stdout else storagebank.du(path)
    except (OSError, subprocess.SubprocessError, ValueError):
        return storagebank.du(path)


_size_cache: dict[str, tuple[float, int]] = {}


def _cached_size(path: str) -> int | None:
    hit = _size_cache.get(path)
    if hit and time.time() - hit[0] < 1800:
        return hit[1]
    return None


def _size_worker(paths: list[str]) -> None:
    for p in paths:
        if os.path.isdir(p) and _cached_size(p) is None:
            _size_cache[p] = (time.time(), _usage(p))


def targets() -> list[dict[str, Any]]:
    """App data Home Cloud knows how to copy or migrate, with its current location."""
    out: list[dict[str, Any]] = []
    im = _find(r"immich")
    if im:
        opts = _addon_options(im["slug"])
        src = opts.get("data_location") or os.path.join(SHARE, "immich")
        out.append({"key": "photos", "name": "Photos (Immich)", "slug": im["slug"], "src": src,
                    "dest_kind": "apps", "option_key": "data_location", "can_migrate": True,
                    "note": "Immich is paused while the last changes are copied, then restarted on the new drive."})
    nc = _find(r"nextcloud")
    nc_src = os.path.join(SHARE, "nextcloud")
    if nc or os.path.isdir(nc_src):
        out.append({"key": "files", "name": "Files (Nextcloud)", "slug": nc["slug"] if nc else None, "src": nc_src,
                    "dest_kind": "apps", "option_key": None, "can_migrate": False,
                    "note": "Copy or mirror only. Nextcloud keeps its data path in its own database, so switch it "
                            "with External storage pointing at the copy (see DOCS)."})
    ipb = _find(r"iphone_backup")
    ipb_root = os.path.join(SHARE, "iphone_backup", "backups")
    if os.path.isdir(ipb_root):
        for name in sorted(os.listdir(ipb_root)):
            p = os.path.join(ipb_root, name)
            if os.path.isdir(p) and not name.startswith("."):
                out.append({"key": f"iphone:{name}", "name": f"iPhone backup · {name}",
                            "slug": ipb["slug"] if ipb else None, "src": p, "dest_kind": "device",
                            "option_key": None, "can_migrate": False,
                            "note": "Goes into the device's storage bank folder. Afterwards, choose that folder for "
                                    "the iPhone in the iPhone Backup app."})
    for t in out:
        t["exists"] = os.path.isdir(t["src"])
        t["on_bank"] = _bank_drive_of(t["src"])
        t["size"] = _cached_size(t["src"]) if t["exists"] else 0
        t["busy"] = bool(db.q("SELECT 1 FROM migrations WHERE target=? AND state IN ('queued','running')", (t["key"],)))
    missing = [t["src"] for t in out if t["exists"] and t["size"] is None]
    if missing:
        threading.Thread(target=_size_worker, args=(missing,), daemon=True).start()
    return out


def _dest_for(t: dict[str, Any], drive: dict[str, Any], device_id: int | None) -> str:
    if t["dest_kind"] == "device":
        dev = next((d for d in storagebank.devices() if d["id"] == device_id), None)
        if not dev:
            raise ValueError("Choose the storage bank folder for this iPhone")
        if dev["drive_id"] != drive["id"]:
            raise ValueError(f"{dev['user']} / {dev['device']} lives on another drive. Pick that drive, "
                             "or move the folder first.")
        return os.path.join(storagebank.device_path(dev, drive), "iPhone Backup")
    key = re.sub(r"[^\w\-]", "_", t["key"])
    return os.path.join(drive["path"], storagebank.BANK_DIR, APPS_DIR, key)


def _check_drive(drive_id: str) -> dict[str, Any]:
    drive = next((d for d in storagebank.drives() if d["id"] == drive_id), None)
    if not drive:
        raise ValueError("That drive isn't in the storage bank. Add it under Storage bank first.")
    if not drive["online"] or not drive["path"]:
        raise ValueError(f"{drive['label']} is not connected")
    if not os.path.exists(os.path.join(drive["path"], storagebank.MARKER)):
        raise ValueError(f"{drive['label']} has no bank marker, so it may not be mounted. Nothing was written.")
    if drive["retiring"]:
        raise ValueError(f"{drive['label']} is being emptied")
    return drive


def preview(target: str, drive_id: str, mode: str, device_id: int | None = None) -> dict[str, Any]:
    t = next((x for x in targets() if x["key"] == target), None)
    if not t:
        raise ValueError("Unknown data set")
    if not t["exists"]:
        raise ValueError(f"{t['src']} doesn't exist yet. Nothing to copy.")
    if t["on_bank"]:
        raise ValueError("This data is already on a storage bank drive")
    if mode not in ("copy", "migrate", "mirror"):
        raise ValueError("Unknown mode")
    if mode == "migrate" and not t["can_migrate"]:
        raise ValueError(f"{t['name']} can't be switched automatically. Use Copy or Mirror.")
    drive = _check_drive(drive_id)
    dest = _dest_for(t, drive, device_id)
    size = _cached_size(t["src"])
    if size is None:
        size = _usage(t["src"])
        _size_cache[t["src"]] = (time.time(), size)
    existing = _usage(dest) if os.path.isdir(dest) else 0
    need = int(size * MARGIN) - existing + storagebank.RESERVE_BYTES
    free = drive["free"] or 0
    return {"target": t, "drive": {"id": drive["id"], "label": drive["label"], "free": free}, "dest": dest,
            "size": size, "need": max(0, need), "fits": free >= need,
            "hours": round(size / (60 * 1000 ** 2) / 3600, 1)}  # ~60 MB/s USB 3 HDD, plus checksum pass


# ---------------------------------------------------------------- jobs
def start(target: str, drive_id: str, mode: str, verify: str = "full", device_id: int | None = None) -> dict[str, Any]:
    p = preview(target, drive_id, mode, device_id)
    if not p["fits"]:
        raise ValueError(f"{p['drive']['label']} needs {p['need'] / 1e9:.0f} GB free; it has {p['drive']['free'] / 1e9:.0f} GB.")
    t = p["target"]
    if t["busy"]:
        raise ValueError(f"{t['name']} already has a job running")
    if db.q("SELECT 1 FROM migrations WHERE state IN ('queued','running') AND dest=?", (p["dest"],)):
        raise ValueError("Another job is writing to the same folder")
    jid = uuid.uuid4().hex[:8]
    db.q("INSERT INTO migrations(id, target, name, mode, state, step, src, dest, drive_id, slug, option_key, verify,"
         " size, done, created) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)",
         (jid, t["key"], t["name"], mode, "queued", "waiting", t["src"], p["dest"], drive_id, t["slug"],
          t["option_key"] if mode == "migrate" else None, "quick" if verify == "quick" else "full",
          p["size"], 0, int(time.time())))
    runner.poke()
    return job(jid)


def job(jid: str) -> dict[str, Any]:
    rows = db.q("SELECT * FROM migrations WHERE id=?", (jid,))
    if not rows:
        raise ValueError("Unknown job")
    return _public(rows[0])


def _public(r: dict[str, Any]) -> dict[str, Any]:
    r = dict(r)
    r["original_exists"] = bool(r["src"] and os.path.isdir(r["src"]))
    r["dest_online"] = bool(r["dest"] and os.path.isdir(r["dest"]))
    r["can_free"] = (r["state"] == "done" and r["mode"] == "migrate" and r["original_kept"]
                     and r["original_exists"] and r["dest_online"])
    r["can_rollback"] = (r["state"] == "done" and r["mode"] == "migrate" and bool(r["option_key"])
                         and r["original_kept"] and r["original_exists"])
    return r


def jobs(limit: int = 30) -> list[dict[str, Any]]:
    return [_public(r) for r in db.q("SELECT * FROM migrations ORDER BY created DESC LIMIT ?", (limit,))]


def cancel(jid: str) -> None:
    j = job(jid)
    if j["state"] == "queued":
        db.q("UPDATE migrations SET state='cancelled', finished=? WHERE id=?", (int(time.time()), jid))
    elif j["state"] == "running":
        runner.cancel(jid)
    elif j["mode"] == "mirror" and j["state"] == "done":
        db.q("UPDATE migrations SET state='stopped', finished=? WHERE id=?", (int(time.time()), jid))
    else:
        raise ValueError("This job isn't running")


def free_original(jid: str, confirm: str) -> dict[str, Any]:
    """Delete the internal-disk original after a finished migration. Requires typing DELETE."""
    if confirm != "DELETE":
        raise ValueError("Type DELETE to confirm")
    j = job(jid)
    if not j["can_free"]:
        raise ValueError("Only a finished migration whose new copy is online can free its original")
    src = os.path.realpath(j["src"])
    # Never delete anything outside the internal share, and never a bank drive or the share root.
    protected = {os.path.realpath(SHARE), os.path.realpath(storagebank.VIEW)}
    if not src.startswith(os.path.realpath(SHARE) + "/") or src in protected or _bank_drive_of(src) \
            or os.path.realpath(storagebank.VIEW) in src:
        raise ValueError(f"Refusing to delete {src}")
    if j["slug"] and j["option_key"]:
        cur = _addon_options(j["slug"]).get(j["option_key"])
        if cur and os.path.realpath(cur) == src:
            raise ValueError("The app is still using the original folder. Not deleting it.")
    freed = _usage(src)
    shutil.rmtree(src)
    db.q("UPDATE migrations SET original_kept=0 WHERE id=?", (jid,))
    log.info("Freed %s (%d bytes) after migration %s", src, freed, jid)
    return {"freed": freed}


def rollback(jid: str) -> dict[str, Any]:
    """Point the app back at its original folder (data written since the switch stays on the drive)."""
    j = job(jid)
    if not j["can_rollback"]:
        raise ValueError("Nothing to roll back")
    _set_option(j["slug"], j["option_key"], j["old_value"] or j["src"])
    supervisor.call("POST", f"/addons/{j['slug']}/restart", timeout=600)
    db.q("UPDATE migrations SET state='rolled_back', finished=? WHERE id=?", (int(time.time()), jid))
    return job(jid)


def _set_option(slug: str, key: str, value: Any) -> None:
    opts = _addon_options(slug)
    if not opts:
        raise RuntimeError(f"Couldn't read {slug}'s settings")
    opts[key] = value
    ok = supervisor.call("POST", f"/addons/{slug}/options", {"options": opts})
    if ok is None:
        raise RuntimeError(f"Home Assistant refused the new setting for {slug}")


class Cancelled(Exception):
    pass


class Runner:
    def __init__(self) -> None:
        self.cv = threading.Condition()
        self.proc: subprocess.Popen | None = None
        self.current: str | None = None
        self.cancel_id: str | None = None
        self.started = False

    def start_thread(self) -> None:
        if not self.started:
            self.started = True
            threading.Thread(target=self._loop, daemon=True, name="migrate").start()

    def poke(self) -> None:
        with self.cv:
            self.cv.notify()

    def cancel(self, jid: str) -> None:
        self.cancel_id = jid
        if self.current == jid and self.proc and self.proc.poll() is None:
            self.proc.terminate()

    def _loop(self) -> None:
        while True:
            row = (db.q("SELECT * FROM migrations WHERE state='queued' ORDER BY created LIMIT 1") or [None])[0]
            if row:
                self._run(row)
                continue
            if self._mirror_due():
                continue
            with self.cv:
                self.cv.wait(60)

    def _mirror_due(self) -> bool:
        lt = time.localtime()
        if lt.tm_hour != MIRROR_HOUR:
            return False
        today = int(time.mktime(time.struct_time((lt.tm_year, lt.tm_mon, lt.tm_mday, 0, 0, 0, 0, 0, -1))))
        for m in db.q("SELECT * FROM migrations WHERE mode='mirror' AND state='done' AND (last_mirror IS NULL OR last_mirror < ?)",
                      (today,)):
            db.q("UPDATE migrations SET last_mirror=? WHERE id=?", (int(time.time()), m["id"]))
            try:
                _check_drive(m["drive_id"])
                self._rsync(m, m["src"], m["dest"], [], count=False)
                db.q("UPDATE migrations SET error=NULL WHERE id=?", (m["id"],))
            except Exception as exc:  # noqa: BLE001
                log.warning("Nightly mirror of %s failed: %s", m["name"], exc)
                db.q("UPDATE migrations SET error=? WHERE id=?", (f"Last nightly top-up failed: {exc}"[:240], m["id"]))
            return True
        return False

    def _step(self, j: dict[str, Any], step: str) -> None:
        if self.cancel_id == j["id"]:
            raise Cancelled()
        db.q("UPDATE migrations SET step=? WHERE id=?", (step, j["id"]))
        log.info("%s: %s", j["name"], step)

    def _run(self, j: dict[str, Any]) -> None:
        self.current, self.cancel_id = j["id"], None
        db.q("UPDATE migrations SET state='running', error=NULL WHERE id=?", (j["id"],))
        paused = False
        try:
            self._step(j, "checking")
            drive = _check_drive(j["drive_id"])
            if not os.path.isdir(j["src"]):
                raise RuntimeError(f"{j['src']} no longer exists")
            os.makedirs(j["dest"], exist_ok=True)
            if not os.path.exists(os.path.join(drive["path"], storagebank.MARKER)):
                raise RuntimeError("The bank marker disappeared. Stopping before writing anything.")

            self._step(j, "copying")
            self._rsync(j, j["src"], j["dest"], [])

            if j["slug"] and self._state(j["slug"]) == "started":
                self._step(j, "pausing app")
                supervisor.call("POST", f"/addons/{j['slug']}/stop", timeout=300)
                paused = True

            self._step(j, "catching up")
            # Only a folder Home Cloud owns outright (the app's own _apps folder) is made an exact mirror.
            self._rsync(j, j["src"], j["dest"], ["--delete"] if j["option_key"] else [], count=False)

            self._step(j, "verifying" + (" checksums" if j["verify"] == "full" else ""))
            diff = self._verify(j)
            if diff:
                raise RuntimeError(f"Verification found {len(diff)} difference(s), e.g. {diff[0]}. "
                                   "The app is still on its original folder.")

            if j["mode"] == "migrate" and j["slug"] and j["option_key"]:
                old = _addon_options(j["slug"]).get(j["option_key"])
                db.q("UPDATE migrations SET old_value=? WHERE id=?", (old, j["id"]))
                self._step(j, "switching")
                _set_option(j["slug"], j["option_key"], j["dest"])
                self._step(j, "starting")
                supervisor.call("POST", f"/addons/{j['slug']}/start", timeout=600)
                paused = False
                if not self._wait_started(j["slug"]):
                    _set_option(j["slug"], j["option_key"], old)
                    supervisor.call("POST", f"/addons/{j['slug']}/start", timeout=600)
                    raise RuntimeError("The app didn't start on the new drive, so it was switched back. "
                                       "The copy is kept on the drive for a retry.")
            db.q("UPDATE migrations SET state='done', step='done', finished=?, last_mirror=? WHERE id=?",
                 (int(time.time()), int(time.time()) if j["mode"] == "mirror" else None, j["id"]))
        except Cancelled:
            db.q("UPDATE migrations SET state='cancelled', finished=? WHERE id=?", (int(time.time()), j["id"]))
        except Exception as exc:  # noqa: BLE001
            log.exception("Job %s failed", j["id"])
            db.q("UPDATE migrations SET state='failed', error=?, finished=? WHERE id=?",
                 (str(exc)[:400], int(time.time()), j["id"]))
        finally:
            if paused and j["slug"]:
                supervisor.call("POST", f"/addons/{j['slug']}/start", timeout=600)
            self.current, self.proc = None, None

    @staticmethod
    def _state(slug: str) -> str | None:
        info = supervisor.get(f"/addons/{slug}/info") or {}
        return info.get("state")

    def _wait_started(self, slug: str, timeout: int = 300) -> bool:
        end = time.time() + timeout
        while time.time() < end:
            st = self._state(slug)
            if st == "started":
                time.sleep(20)  # give it a moment to crash if it's going to
                return self._state(slug) == "started"
            if st == "error":
                return False
            time.sleep(5)
        return False

    def _rsync(self, j: dict[str, Any], src: str, dst: str, extra: list[str], count: bool = True) -> None:
        cmd = ["rsync", "-aH", "--numeric-ids", "--info=progress2", "--no-inc-recursive", *extra,
               src.rstrip("/") + "/", dst.rstrip("/") + "/"]
        self.proc = subprocess.Popen(cmd, stdout=subprocess.PIPE, stderr=subprocess.PIPE, text=True, bufsize=1)
        assert self.proc.stdout is not None
        buf = ""
        last = 0.0
        while True:
            ch = self.proc.stdout.read(1)
            if not ch:
                break
            if ch in "\r\n":
                m = re.match(r"\s*([\d,]+)\s+(\d+)%", buf)
                if m and count and time.time() - last > 2:
                    db.q("UPDATE migrations SET done=? WHERE id=?", (int(m.group(1).replace(",", "")), j["id"]))
                    last = time.time()
                buf = ""
            else:
                buf += ch
        rc = self.proc.wait()
        err = (self.proc.stderr.read() if self.proc.stderr else "")[-300:]
        if self.cancel_id == j["id"]:
            raise Cancelled()
        if rc not in (0, 24):  # 24 = some files vanished during the copy (normal for a live app)
            raise RuntimeError(f"Copy failed (rsync {rc}): {err.strip() or 'no details'}")
        if count:
            db.q("UPDATE migrations SET done=size WHERE id=?", (j["id"],))

    def _verify(self, j: dict[str, Any]) -> list[str]:
        """Dry-run rsync: anything it would still transfer is a difference."""
        flags = ["-c"] if j["verify"] == "full" else []
        cmd = ["rsync", "-aHn", "--itemize-changes", *flags, j["src"].rstrip("/") + "/", j["dest"].rstrip("/") + "/"]
        self.proc = subprocess.Popen(cmd, stdout=subprocess.PIPE, stderr=subprocess.PIPE, text=True)
        out, err = self.proc.communicate()
        if self.cancel_id == j["id"]:
            raise Cancelled()
        if self.proc.returncode not in (0, 24):
            raise RuntimeError(f"Verification couldn't run: {err.strip()[-200:]}")
        # Lines starting with '>' '<' 'c' 'h' would transfer or create something; '.' lines are attributes only.
        return [ln[12:] for ln in out.splitlines() if ln and ln[0] in "<>ch"]


runner = Runner()


def summary() -> dict[str, Any]:
    dl = [d for d in storagebank.drives() if d["online"] and not d["retiring"]]
    return {
        "targets": targets(), "jobs": jobs(),
        "drives": [{"id": d["id"], "label": d["label"], "free": d["free"], "total": d["total"]} for d in dl],
        "devices": [{"id": d["id"], "user": d["user"], "device": d["device"], "drive_id": d["drive_id"],
                     "online": d["online"]} for d in storagebank.devices()],
        "internal": _internal(),
    }


def _internal() -> dict[str, Any]:
    try:
        fs = os.statvfs(SHARE)
        return {"total": fs.f_blocks * fs.f_frsize, "free": fs.f_bavail * fs.f_frsize}
    except OSError:
        return {}


def alerts() -> list[dict[str, str]]:
    out = []
    now = time.time()
    for j in jobs(10):
        if j["state"] == "failed" and now - (j["finished"] or 0) < 86400:
            out.append({"level": "warning", "text": f"{j['name']}: {j['mode']} failed – {j['error']}"})
        if j["state"] == "done" and j["mode"] == "mirror" and j["error"]:
            out.append({"level": "warning", "text": f"{j['name']}: {j['error']}"})
        if j["can_free"] and now - (j["finished"] or 0) > 7 * 86400:
            out.append({"level": "info", "text": f"{j['name']} has run from the bank drive for a week. "
                                                 "You can free its original on the internal disk under Migrate & copy."})
    return out


def as_json() -> str:
    return json.dumps(summary())
