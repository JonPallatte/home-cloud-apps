"""Backup and restore of everything Cudy Sentinel keeps in /data.

Used to move to a new install - for example from a local add-on folder to the GitHub
repository install, which Home Assistant treats as a separate add-on with its own /data.

Included: settings and devices (state.json), history database (sentinel.db), the local
certificate authority (tls/) so the iPhone profile and passkeys keep working, and block lists.
Not included: packet captures (large, kept separately) and options.json (managed by Home
Assistant). Camera clips live in /media/cudy_sentinel and are shared between installs anyway.
"""

from __future__ import annotations

import io
import json
import logging
import os
import sqlite3
import tarfile
import tempfile
import time

_LOGGER = logging.getLogger(__name__)
INCLUDE_DIRS = ("tls", "lists")
MAX_RESTORE = 2 * 1024 ** 3


def make_backup(store, data_dir: str, version: str) -> str:
    """Write a .tar.gz to a temp file and return its path."""
    store.save()
    fd, path = tempfile.mkstemp(prefix="cudy-sentinel-backup-", suffix=".tar.gz", dir=data_dir)
    os.close(fd)
    with tarfile.open(path, "w:gz") as tar:
        meta = json.dumps({"app": "cudy_sentinel", "version": version, "created": time.time()}).encode()
        info = tarfile.TarInfo("backup.json")
        info.size = len(meta)
        info.mtime = int(time.time())
        tar.addfile(info, io.BytesIO(meta))
        tar.add(os.path.join(data_dir, "state.json"), arcname="state.json")
        # consistent copy of the live database
        db_tmp = os.path.join(data_dir, ".backup.db")
        with store._lock:
            store.db.commit()
            dst = sqlite3.connect(db_tmp)
            store.db.backup(dst)
            dst.close()
        tar.add(db_tmp, arcname="sentinel.db")
        os.remove(db_tmp)
        for d in INCLUDE_DIRS:
            p = os.path.join(data_dir, d)
            if os.path.isdir(p):
                tar.add(p, arcname=d)
    return path


def restore_backup(store, data_dir: str, upload_path: str) -> dict:
    """Validate and unpack a backup over /data. The caller restarts the add-on afterwards."""
    if os.path.getsize(upload_path) > MAX_RESTORE:
        raise ValueError("That file is too big to be a Cudy Sentinel backup")
    try:
        tar = tarfile.open(upload_path, "r:gz")
    except (tarfile.TarError, OSError) as err:
        raise ValueError("That isn't a Cudy Sentinel backup file (.tar.gz)") from err
    with tar:
        names = tar.getnames()
        if "state.json" not in names or "backup.json" not in names:
            raise ValueError("That isn't a Cudy Sentinel backup (state.json missing)")
        meta = json.load(tar.extractfile("backup.json"))
        if meta.get("app") != "cudy_sentinel":
            raise ValueError("That backup is from a different app")
        members = []
        for m in tar.getmembers():
            n = m.name
            if n.startswith("/") or ".." in n.split("/") or not (m.isfile() or m.isdir()):
                raise ValueError(f"Unsafe entry in backup: {n}")
            top = n.split("/", 1)[0]
            if top not in ("backup.json", "state.json", "sentinel.db") + INCLUDE_DIRS:
                continue
            members.append(m)
        json.load(tar.extractfile("state.json"))          # must parse
        staging = tempfile.mkdtemp(prefix=".restore-", dir=data_dir)
        for m in members:
            tar.extract(m, staging, filter="data") if hasattr(tarfile, "data_filter") else tar.extract(m, staging)
    # stop writing, then swap files in
    store.frozen = True
    with store._lock:
        try:
            store.db.close()
        except Exception:  # noqa: BLE001
            pass
        for name in ("state.json", "sentinel.db"):
            src = os.path.join(staging, name)
            if os.path.exists(src):
                os.replace(src, os.path.join(data_dir, name))
        for d in INCLUDE_DIRS:
            src = os.path.join(staging, d)
            if os.path.isdir(src):
                dst = os.path.join(data_dir, d)
                if os.path.isdir(dst):
                    for root, _dirs, files in os.walk(dst, topdown=False):
                        for f in files:
                            os.remove(os.path.join(root, f))
                        os.rmdir(root)
                os.replace(src, dst)
    _LOGGER.warning("Restored backup from version %s - restarting", meta.get("version"))
    return meta
