"""Internet health: speed tests, ping, traceroute and a connection monitor.

Everything runs on the Home Assistant machine, so results describe the line
as seen from your network (other traffic in the house affects speed tests).
Speed tests use Cloudflare's public speed-test endpoints.
"""

from __future__ import annotations

import asyncio
import ipaddress
import json
import logging
import os
import re
import shutil
import socket
import statistics
import time
from typing import Any, Callable

import aiohttp

_LOGGER = logging.getLogger(__name__)

SPEED_BASE = os.environ.get("SENTINEL_SPEED_BASE", "https://speed.cloudflare.com")
_HOST_RE = re.compile(r"^(?=.{1,253}$)[a-zA-Z0-9]([a-zA-Z0-9.-]*[a-zA-Z0-9])?$")


def valid_target(target: str) -> bool:
    target = target.strip()
    try:
        ipaddress.ip_address(target)
        return True
    except ValueError:
        return bool(_HOST_RE.match(target)) and "." in target


class NetDiag:
    def __init__(self, store, settings: Callable[[], dict], alert: Callable[..., Any],
                 broadcast: Callable[[dict], None], gateway: Callable[[], str | None]) -> None:
        self.store = store
        self.settings = settings
        self.alert = alert
        self.broadcast = broadcast
        self.gateway = gateway
        self.speed_running = False
        self.speed_progress: dict[str, Any] = {}
        self.status: dict[str, Any] = {"internet": None, "gateway": None, "targets": {}, "outage_since": None}
        self._fail_streak = 0
        self._gw_fail_streak = 0
        self.icmp_ok: bool | None = None
        self._started = time.time()
        with store._lock:
            store.db.executescript(
                """
                CREATE TABLE IF NOT EXISTS speedtests (
                    ts REAL, down REAL, up REAL, ping REAL, jitter REAL, server TEXT, isp TEXT, ip TEXT,
                    trigger TEXT, ok INTEGER, error TEXT);
                CREATE TABLE IF NOT EXISTS pings (ts INTEGER, target TEXT, avg REAL, loss REAL);
                CREATE INDEX IF NOT EXISTS pings_ts ON pings(target, ts);
                CREATE TABLE IF NOT EXISTS traceroutes (ts REAL, target TEXT, hops TEXT, ok INTEGER);
                CREATE TABLE IF NOT EXISTS outages (start REAL, end REAL, kind TEXT);
                """)
            store.db.commit()

    # -- ping -------------------------------------------------------------------
    async def ping(self, target: str, count: int = 5, interval: float = 0.25, timeout: float = 1.0) -> dict[str, Any]:
        """ICMP ping when allowed, otherwise TCP connect time (443, then 53, then 80)."""
        times: list[float] = []
        method = "icmp"
        if self.icmp_ok is not False and shutil.which("ping"):
            try:
                proc = await asyncio.create_subprocess_exec(
                    "ping", "-n", "-c", str(count), "-i", str(max(interval, 0.2)), "-W", str(max(1, int(timeout))), target,
                    stdout=asyncio.subprocess.PIPE, stderr=asyncio.subprocess.STDOUT)
                out, _ = await asyncio.wait_for(proc.communicate(), count * (interval + timeout) + 5)
                text = out.decode(errors="ignore")
                times = [float(t) for t in re.findall(r"time[=<]([\d.]+)\s*ms", text)]
                if "permission" in text.lower() or "operation not permitted" in text.lower():
                    self.icmp_ok = False
                elif times or "packet loss" in text or "packets transmitted" in text:
                    self.icmp_ok = True
                if self.icmp_ok is False:
                    times = []
            except (OSError, asyncio.TimeoutError):
                self.icmp_ok = False
        if self.icmp_ok is False:
            method = "tcp"
            times = []
            port = None
            for p in (443, 53, 80):
                for _ in range(count):
                    t0 = time.perf_counter()
                    try:
                        _r, w = await asyncio.wait_for(asyncio.open_connection(target, p), timeout + 1)
                        times.append((time.perf_counter() - t0) * 1000)
                        w.close()
                        port = p
                    except (OSError, asyncio.TimeoutError):
                        if port is None:
                            break
                    await asyncio.sleep(interval)
                if port is not None:
                    break
            method = f"tcp/{port}" if port else "tcp"
        loss = round(100 * (1 - len(times) / count), 1) if count else 100.0
        res = {"target": target, "sent": count, "received": len(times), "loss": max(0.0, loss), "method": method,
               "min": round(min(times), 1) if times else None, "avg": round(statistics.mean(times), 1) if times else None,
               "max": round(max(times), 1) if times else None,
               "jitter": round(statistics.mean(abs(a - b) for a, b in zip(times, times[1:])), 1) if len(times) > 1 else None,
               "times": [round(t, 1) for t in times], "ts": time.time()}
        return res

    # -- traceroute ---------------------------------------------------------------
    async def traceroute(self, target: str, max_hops: int = 20) -> dict[str, Any]:
        hops: list[dict[str, Any]] = []
        ok = False
        if shutil.which("traceroute"):
            try:
                proc = await asyncio.create_subprocess_exec(
                    "traceroute", "-n", "-q", "2", "-w", "1", "-m", str(max_hops), target,
                    stdout=asyncio.subprocess.PIPE, stderr=asyncio.subprocess.STDOUT)
                out, _ = await asyncio.wait_for(proc.communicate(), max_hops * 3 + 10)
                for line in out.decode(errors="ignore").splitlines():
                    m = re.match(r"^\s*(\d+)\s+(.*)$", line)
                    if not m:
                        continue
                    rest = m.group(2)
                    ip = re.search(r"(\d{1,3}(?:\.\d{1,3}){3})", rest)
                    rtts = [float(x) for x in re.findall(r"([\d.]+)\s*ms", rest)]
                    hops.append({"hop": int(m.group(1)), "ip": ip.group(1) if ip else None,
                                 "rtt": round(min(rtts), 1) if rtts else None, "lost": ip is None})
                ok = bool(hops)
            except (OSError, asyncio.TimeoutError) as err:
                hops = [{"hop": 0, "ip": None, "rtt": None, "lost": True, "error": str(err)}]
        else:
            hops = [{"hop": 0, "ip": None, "rtt": None, "lost": True, "error": "traceroute isn't installed"}]

        async def rdns(ip: str) -> str | None:
            try:
                name = await asyncio.wait_for(asyncio.get_running_loop().run_in_executor(None, socket.gethostbyaddr, ip), 1.5)
                return name[0]
            except Exception:  # noqa: BLE001
                return None

        names = await asyncio.gather(*(rdns(h["ip"]) if h.get("ip") else asyncio.sleep(0, None) for h in hops))
        for h, n in zip(hops, names):
            h["name"] = n
            if h.get("ip"):
                try:
                    h["private"] = ipaddress.ip_address(h["ip"]).is_private
                except ValueError:
                    h["private"] = False
        res = {"ts": time.time(), "target": target, "hops": hops, "ok": ok,
               "reached": bool(hops and hops[-1].get("ip") and not hops[-1].get("lost"))}
        with self.store._lock:
            self.store.db.execute("INSERT INTO traceroutes(ts, target, hops, ok) VALUES (?,?,?,?)",
                                  (res["ts"], target, json.dumps(hops), 1 if ok else 0))
            self.store.db.commit()
        return res

    def traceroute_history(self, limit: int = 20) -> list[dict[str, Any]]:
        with self.store._lock:
            rows = self.store.db.execute("SELECT ts, target, hops, ok FROM traceroutes ORDER BY ts DESC LIMIT ?", (limit,)).fetchall()
        return [{"ts": r[0], "target": r[1], "hops": json.loads(r[2]), "ok": bool(r[3])} for r in rows]

    # -- speed test ---------------------------------------------------------------
    def _progress(self, **kw) -> None:
        self.speed_progress.update(kw)
        self.broadcast({"type": "speedtest", **self.speed_progress})

    async def speedtest(self, trigger: str = "manual", seconds: float = 8.0, streams: int = 4,
                        base: str | None = None) -> dict[str, Any]:
        if self.speed_running:
            return {"ok": False, "error": "A speed test is already running"}
        self.speed_running = True
        base = (base or SPEED_BASE).rstrip("/")
        self.speed_progress = {"phase": "starting", "down": None, "up": None, "ping": None, "pct": 0}
        res: dict[str, Any] = {"ts": time.time(), "trigger": trigger, "ok": False}
        timeout = aiohttp.ClientTimeout(total=seconds * 3 + 30, sock_connect=8)
        try:
            async with aiohttp.ClientSession(timeout=timeout, headers={"User-Agent": "CudySentinel/0.4"}) as s:
                # who / where
                try:
                    async with s.get(f"{base}/meta") as r:
                        meta = await r.json(content_type=None)
                    res.update(isp=meta.get("asOrganization"), ip=meta.get("clientIp"),
                               server=" ".join(x for x in (meta.get("colo"), meta.get("city")) if x))
                except Exception:  # noqa: BLE001 - meta is optional
                    pass
                # latency
                self._progress(phase="ping", pct=5)
                lat: list[float] = []
                for _ in range(10):
                    t0 = time.perf_counter()
                    async with s.get(f"{base}/__down?bytes=0") as r:
                        await r.read()
                    lat.append((time.perf_counter() - t0) * 1000)
                lat.sort()
                core = lat[: max(3, len(lat) - 2)]
                res["ping"] = round(statistics.median(core), 1)
                res["jitter"] = round(statistics.mean(abs(a - b) for a, b in zip(lat, lat[1:])), 1)
                self._progress(ping=res["ping"], pct=12)
                res["down"] = await self._transfer(s, base, "down", seconds, streams, 12, 56)
                res["up"] = await self._transfer(s, base, "up", seconds, streams, 56, 100)
                res["ok"] = True
        except Exception as err:  # noqa: BLE001
            res["error"] = f"{err.__class__.__name__}: {err}"[:200] or "Speed test failed"
            _LOGGER.warning("Speed test failed: %s", res["error"])
        finally:
            self.speed_running = False
        self._progress(phase="done", pct=100, down=res.get("down"), up=res.get("up"), ping=res.get("ping"),
                       ok=res["ok"], error=res.get("error"))
        with self.store._lock:
            self.store.db.execute(
                "INSERT INTO speedtests(ts, down, up, ping, jitter, server, isp, ip, trigger, ok, error) VALUES (?,?,?,?,?,?,?,?,?,?,?)",
                (res["ts"], res.get("down"), res.get("up"), res.get("ping"), res.get("jitter"), res.get("server"),
                 res.get("isp"), res.get("ip"), trigger, 1 if res["ok"] else 0, res.get("error")))
            self.store.db.commit()
        self._check_speed(res)
        return res

    async def _transfer(self, s: aiohttp.ClientSession, base: str, direction: str, seconds: float, streams: int,
                        pct_from: int, pct_to: int) -> float:
        total = 0
        start = time.perf_counter()
        measured_from = start + 1.0          # ignore TCP ramp-up in the first second
        measured_bytes = 0
        stop = start + seconds
        payload = b"0" * (2 * 1024 * 1024)
        phase = "download" if direction == "down" else "upload"

        async def worker():
            nonlocal total, measured_bytes
            while time.perf_counter() < stop:
                if direction == "down":
                    async with s.get(f"{base}/__down?bytes=50000000") as r:
                        async for chunk in r.content.iter_chunked(65536):
                            n = len(chunk)
                            total += n
                            if time.perf_counter() >= measured_from:
                                measured_bytes += n
                            if time.perf_counter() >= stop:
                                break
                else:
                    t_send = time.perf_counter()
                    async with s.post(f"{base}/__up", data=payload) as r:
                        await r.read()
                    total += len(payload)
                    if t_send >= measured_from or time.perf_counter() >= measured_from:
                        measured_bytes += len(payload)

        async def reporter():
            while time.perf_counter() < stop:
                await asyncio.sleep(0.5)
                el = time.perf_counter() - measured_from
                mbps = measured_bytes * 8 / el / 1e6 if el > 0.2 else 0
                frac = min(1.0, (time.perf_counter() - start) / seconds)
                self._progress(phase=phase, live=round(mbps, 1), pct=int(pct_from + (pct_to - pct_from) * frac))

        tasks = [asyncio.create_task(worker()) for _ in range(streams)]
        rep = asyncio.create_task(reporter())
        try:
            await asyncio.wait_for(asyncio.gather(*tasks, return_exceptions=True), seconds + 20)
        except asyncio.TimeoutError:
            for t in tasks:
                t.cancel()
        rep.cancel()
        elapsed = max(0.5, min(time.perf_counter(), stop + 2) - measured_from)
        mbps = round(measured_bytes * 8 / elapsed / 1e6, 1)
        self._progress(**{direction: mbps})
        if total == 0:
            raise ConnectionError(f"No data transferred during {phase}")
        return mbps

    def _check_speed(self, res: dict[str, Any]) -> None:
        s = self.settings()
        if not res["ok"]:
            if res["trigger"] == "schedule":
                self.alert("warning", "speedtest", "Scheduled speed test failed", res.get("error") or "No result")
            return
        wan = float(s.get("_wan_down", 0) or 0)
        pct = float(s.get("speedtest_alert_pct", 50))
        if wan and res["down"] is not None and res["down"] < wan * pct / 100:
            self.alert("warning", "speedtest", "Internet is slower than it should be",
                       f"Download {res['down']:.0f} Mb/s, upload {res.get('up') or 0:.0f} Mb/s - under {pct:.0f}% of your "
                       f"{wan:.0f} Mb/s line.")

    def speed_history(self, days: int = 30, limit: int = 500) -> list[dict[str, Any]]:
        since = time.time() - days * 86400
        with self.store._lock:
            rows = self.store.db.execute(
                "SELECT ts, down, up, ping, jitter, server, isp, ip, trigger, ok, error FROM speedtests WHERE ts >= ? "
                "ORDER BY ts DESC LIMIT ?", (since, limit)).fetchall()
        keys = ["ts", "down", "up", "ping", "jitter", "server", "isp", "ip", "trigger", "ok", "error"]
        return [dict(zip(keys, r)) | {"ok": bool(r[9])} for r in rows]

    # -- connection monitor -------------------------------------------------------------
    def targets(self) -> list[str]:
        t = [x for x in self.settings().get("monitor_targets", ["1.1.1.1", "8.8.8.8"]) if valid_target(x)]
        return t or ["1.1.1.1", "8.8.8.8"]

    async def monitor_once(self) -> None:
        gw = self.gateway()
        targets = self.targets()
        jobs = [self.ping(t, count=3, interval=0.3) for t in targets]
        if gw:
            jobs.append(self.ping(gw, count=3, interval=0.3))
        results = await asyncio.gather(*jobs)
        now = int(time.time())
        rows = [(now, r["target"], r["avg"], r["loss"]) for r in results]
        with self.store._lock:
            self.store.db.executemany("INSERT INTO pings(ts, target, avg, loss) VALUES (?,?,?,?)", rows)
            self.store.db.commit()
        pub = results[: len(targets)]
        internet_up = any(r["received"] > 0 for r in pub)
        gw_res = results[len(targets)] if gw else None
        gw_up = gw_res["received"] > 0 if gw_res else None
        self.status["targets"] = {r["target"]: {"avg": r["avg"], "loss": r["loss"], "method": r["method"]} for r in results}
        self.status["gateway"] = gw_up
        self.status["gateway_ip"] = gw
        self.status["checked"] = now
        self._fail_streak = 0 if internet_up else self._fail_streak + 1
        # Two failed checks in a row (about a minute) before calling it an outage.
        if internet_up:
            if self.status.get("outage_since"):
                start = self.status["outage_since"]
                mins = (now - start) / 60
                with self.store._lock:
                    self.store.db.execute("UPDATE outages SET end = ? WHERE start = ?", (now, start))
                    self.store.db.commit()
                self.alert("info", "internet", "Internet is back",
                           f"It was down for {mins:.0f} min ({time.strftime('%H:%M', time.localtime(start))}-"
                           f"{time.strftime('%H:%M', time.localtime(now))}).")
                self.status["outage_since"] = None
            self.status["internet"] = True
        elif self._fail_streak >= 2 and not self.status.get("outage_since"):
            start = now - 30
            self.status["outage_since"] = start
            self.status["internet"] = False
            kind = "router" if gw_up is False else "internet"
            with self.store._lock:
                self.store.db.execute("INSERT INTO outages(start, end, kind) VALUES (?,?,?)", (start, None, kind))
                self.store.db.commit()
            self.alert("critical", "internet", "Internet is down" if kind == "internet" else "Can't reach your router",
                       "No answer from " + ", ".join(targets) + (f" or the router ({gw})" if kind == "router" else
                       ". The router is up, so it's the line or the ISP."))
        self.broadcast({"type": "netstatus", "status": self.status})

    def ping_history(self, seconds: int, bucket: int) -> dict[str, list[dict[str, Any]]]:
        since = int(time.time()) - seconds
        with self.store._lock:
            rows = self.store.db.execute(
                "SELECT target, (ts / ?) * ? AS b, AVG(avg), AVG(loss) FROM pings WHERE ts >= ? GROUP BY target, b ORDER BY b",
                (bucket, bucket, since)).fetchall()
        out: dict[str, list[dict[str, Any]]] = {}
        for target, b, avg, loss in rows:
            out.setdefault(target, []).append({"t": b, "avg": round(avg, 1) if avg is not None else None,
                                               "loss": round(loss or 0, 1)})
        return out

    def outages(self, days: int = 90) -> list[dict[str, Any]]:
        with self.store._lock:
            rows = self.store.db.execute("SELECT start, end, kind FROM outages WHERE start >= ? ORDER BY start DESC LIMIT 100",
                                         (time.time() - days * 86400,)).fetchall()
        return [{"start": r[0], "end": r[1], "kind": r[2], "minutes": round(((r[1] or time.time()) - r[0]) / 60, 1)} for r in rows]

    def purge(self, retention_days: int) -> None:
        cut = time.time() - retention_days * 86400
        with self.store._lock:
            for t, c in (("speedtests", "ts"), ("pings", "ts"), ("traceroutes", "ts"), ("outages", "start")):
                self.store.db.execute(f"DELETE FROM {t} WHERE {c} < ?", (cut,))  # noqa: S608 - fixed names
            self.store.db.commit()

    # -- scheduler --------------------------------------------------------------
    async def run(self) -> None:
        last_mon = 0.0
        while True:
            s = self.settings()
            now = time.time()
            if s.get("monitor_enabled", True) and now - last_mon >= 30:
                last_mon = now
                try:
                    await self.monitor_once()
                except Exception:  # noqa: BLE001
                    _LOGGER.exception("Connection monitor failed")
            hours = float(s.get("speedtest_interval_hours", 6) or 0)
            if hours > 0 and not self.speed_running and now - self._started > 300:
                last = self.speed_history(days=30, limit=1)
                last_ts = last[0]["ts"] if last else 0
                if now - last_ts >= hours * 3600 and self.status.get("internet") is not False:
                    asyncio.create_task(self.speedtest("schedule"))
            await asyncio.sleep(5)
