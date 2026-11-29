"""Background jobs with progress logs the UI can poll."""
from __future__ import annotations

import logging
import threading
import time
import traceback
import uuid

log = logging.getLogger("homehost.jobs")
_jobs: dict[str, dict] = {}
_lock = threading.Lock()
# one long-running operation per site at a time
_site_locks: dict[int, threading.Lock] = {}


class JobLog:
    def __init__(self, job):
        self.job = job

    def __call__(self, msg):
        log.info("[job %s] %s", self.job["id"][:8], msg)
        self.job["log"].append({"ts": time.time(), "msg": str(msg)})
        self.job["step"] = str(msg)


def start(title, fn, *args, site_id=None, owner=None, **kwargs) -> dict:
    jid = uuid.uuid4().hex
    job = {"id": jid, "title": title, "status": "running", "log": [], "step": "Queued",
           "site_id": site_id, "owner": owner, "started": time.time(), "finished": None,
           "error": None, "result": None}
    with _lock:
        _jobs[jid] = job
        # prune old jobs
        if len(_jobs) > 200:
            for k in sorted(_jobs, key=lambda k: _jobs[k]["started"])[:50]:
                if _jobs[k]["status"] != "running":
                    _jobs.pop(k, None)

    def runner():
        lk = _site_locks.setdefault(site_id, threading.Lock()) if site_id else None
        jl = JobLog(job)
        try:
            if lk:
                if not lk.acquire(blocking=False):
                    jl("Waiting for another task on this site to finish…")
                    lk.acquire()
            job["result"] = fn(jl, *args, **kwargs)
            job["status"] = "done"
            jl("Finished")
        except Exception as e:
            job["status"] = "error"
            job["error"] = str(e)
            jl(f"Error: {e}")
            log.error("job %s failed\n%s", title, traceback.format_exc())
        finally:
            job["finished"] = time.time()
            if lk and lk.locked():
                lk.release()

    threading.Thread(target=runner, daemon=True, name=f"job-{title}").start()
    return job


def get(jid):
    return _jobs.get(jid)


def active():
    return [j for j in _jobs.values() if j["status"] == "running"]


def recent(limit=30):
    return sorted(_jobs.values(), key=lambda j: j["started"], reverse=True)[:limit]
