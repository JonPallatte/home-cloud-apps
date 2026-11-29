"""Whole-home alarm: cameras, motion, tamper/offline detection, arm modes,
alarm panels, trigger actions and recorded clips.

Cameras come from Home Assistant (camera.* entities, no passwords here) or
directly from the camera (snapshot URL + RTSP with its own login). Motion comes
from a Home Assistant motion sensor when one is linked, otherwise Sentinel
compares snapshots itself. Clips are recorded with ffmpeg from RTSP, with
Home Assistant's camera.record, or assembled from snapshots as a last resort.
Media lives in /media/cudy_sentinel so the HA app can show it in notifications.
"""

from __future__ import annotations

import asyncio
import io
import json
import logging
import os
import re
import secrets
import shutil
import time
import urllib.parse
from typing import Any

import requests
from requests.auth import HTTPBasicAuth, HTTPDigestAuth

try:
    from PIL import Image, ImageChops, ImageDraw, ImageFilter, ImageStat
except ImportError:  # pragma: no cover
    Image = None

_LOGGER = logging.getLogger(__name__)

MODES = {
    "disarmed": {"label": "Disarmed", "color": "#8e8e93"},
    "home": {"label": "Home", "color": "#0a84ff"},
    "night": {"label": "Night", "color": "#5e5ce6"},
    "away": {"label": "Away", "color": "#ff453a"},
}

# Snapshot / RTSP address patterns for common brands ({ip}, {ch} = channel).
PRESETS: dict[str, dict[str, str]] = {
    "hikvision": {"label": "Hikvision / Annke / HiLook", "snapshot": "http://{ip}/ISAPI/Streaming/channels/{ch}01/picture",
                  "rtsp": "rtsp://{ip}:554/Streaming/Channels/{ch}02", "rtsp_main": "rtsp://{ip}:554/Streaming/Channels/{ch}01", "auth": "digest"},
    "dahua": {"label": "Dahua / Imou / Amcrest", "snapshot": "http://{ip}/cgi-bin/snapshot.cgi?channel={ch}",
              "rtsp": "rtsp://{ip}:554/cam/realmonitor?channel={ch}&subtype=1", "rtsp_main": "rtsp://{ip}:554/cam/realmonitor?channel={ch}&subtype=0", "auth": "digest"},
    "reolink": {"label": "Reolink", "snapshot": "http://{ip}/cgi-bin/api.cgi?cmd=Snap&channel={ch0}&rs=sentinel&user={user}&password={password}",
                "rtsp": "rtsp://{ip}:554/h264Preview_0{ch}_sub", "rtsp_main": "rtsp://{ip}:554/h264Preview_0{ch}_main", "auth": "none"},
    "ezviz": {"label": "EZVIZ (local RTSP, password = verification code)", "snapshot": "",
              "rtsp": "rtsp://{ip}:554/h264/ch{ch}/sub/av_stream", "rtsp_main": "rtsp://{ip}:554/h264/ch{ch}/main/av_stream", "auth": "basic"},
    "tapo": {"label": "TP-Link Tapo (camera account)", "snapshot": "", "rtsp": "rtsp://{ip}:554/stream2",
             "rtsp_main": "rtsp://{ip}:554/stream1", "auth": "basic"},
    "uniview": {"label": "Uniview", "snapshot": "http://{ip}/images/snapshot.jpg", "rtsp": "rtsp://{ip}:554/unicast/c{ch}/s1/live",
                "rtsp_main": "rtsp://{ip}:554/unicast/c{ch}/s0/live", "auth": "digest"},
    "generic": {"label": "Other (enter addresses)", "snapshot": "", "rtsp": "", "rtsp_main": "", "auth": "digest"},
}
BRAND_TO_PRESET = {"Hikvision": "hikvision", "Dahua": "dahua", "Reolink": "reolink", "EZVIZ": "ezviz",
                   "TP-Link": "tapo", "Uniview": "uniview"}

SENSITIVITY = {"low": 0.02, "medium": 0.008, "high": 0.004}
MEDIA_ROOT = os.environ.get("SENTINEL_MEDIA", "/media/cudy_sentinel")


def _redact(url: str) -> str:
    return re.sub(r"(//[^:/@]+:)[^@]*@", r"\1***@", re.sub(r"(password=)[^&]*", r"\1***", url or ""))


def _with_creds(url: str, user: str, password: str) -> str:
    if not url.startswith("rtsp://") or not user or "@" in url.split("//", 1)[1].split("/", 1)[0]:
        return url
    return url.replace("rtsp://", f"rtsp://{urllib.parse.quote(user, safe='')}:{urllib.parse.quote(password, safe='')}@", 1)


def _friendly(err: Exception) -> str:
    text = str(err) or err.__class__.__name__
    low = text.lower()
    if "401" in low or "unauthorized" in low or "403" in low:
        return "The camera refused the login - check the username and password"
    if "timed out" in low or "timeout" in low:
        return "The camera didn't answer in time - check the IP address"
    if "refused" in low or "unreachable" in low or "no route" in low or "name or service" in low:
        return "Can't reach the camera at that address"
    if "404" in low:
        return "The camera doesn't have that snapshot address - try another make or enter it yourself"
    return text[:160]


class Camera:
    """Runtime state of one camera."""

    def __init__(self, cid: str, cfg: dict[str, Any]) -> None:
        self.id = cid
        self.cfg = cfg
        self.last_jpeg: bytes | None = None
        self.last_ok = 0.0
        self.fails = 0
        self.online: bool | None = None
        self.offline_alerted = False
        self.background: Any = None
        self.motion_hits = 0
        self.last_motion = 0.0
        self.last_trigger = 0.0
        self.recording = False
        self.motion_score = 0.0
        self.offline_since = 0.0
        self.last_error: str | None = None
        self.lock = asyncio.Lock()

    @property
    def name(self) -> str:
        return self.cfg.get("name") or self.id


class AlarmManager:
    def __init__(self, store, monitor, ha, demo: bool = False) -> None:
        self.store = store
        self.monitor = monitor
        self.ha = ha
        self.demo = demo
        a = store.state.setdefault("alarm", {})
        a.setdefault("mode", "disarmed")
        a.setdefault("mode_since", time.time())
        a.setdefault("cameras", {})
        a.setdefault("settings", {"actions": [], "link_panel": None, "clip_seconds": 30, "keep_days": 30,
                                  "max_gb": 10, "offline_alerts": True, "cooldown": 60})
        if demo and not a["cameras"] and not a.get("_demo_seeded"):
            a["_demo_seeded"] = True
            for i, (name, modes) in enumerate((("Front door", ["home", "night", "away"]), ("Driveway", ["night", "away"]),
                                                ("Back garden", ["night", "away"]), ("Garage", ["away"]))):
                a["cameras"][f"demo{i}"] = {"source": "demo", "name": name, "modes": modes, "motion": "auto",
                                            "sensitivity": "medium", "alert_offline": True, "record": True, "enabled": True}
        self.cams: dict[str, Camera] = {cid: Camera(cid, c) for cid, c in a["cameras"].items()}
        self.ha_states: dict[str, dict[str, Any]] = {}
        self.ffmpeg = shutil.which("ffmpeg")
        os.makedirs(os.path.join(MEDIA_ROOT, "events"), exist_ok=True)
        with store._lock:
            store.db.executescript("""
                CREATE TABLE IF NOT EXISTS alarm_events (
                    id TEXT PRIMARY KEY, ts REAL, camera TEXT, camera_name TEXT, kind TEXT, mode TEXT,
                    snaps INTEGER, clip TEXT, ack INTEGER DEFAULT 0, detail TEXT);
                CREATE INDEX IF NOT EXISTS alarm_events_ts ON alarm_events(ts);
            """)
            store.db.commit()

    # -- config --------------------------------------------------------------------
    @property
    def a(self) -> dict[str, Any]:
        return self.store.state["alarm"]

    @property
    def mode(self) -> str:
        return self.a["mode"]

    @property
    def settings(self) -> dict[str, Any]:
        return self.a["settings"]

    def armed_for(self, cam: Camera) -> bool:
        return self.mode != "disarmed" and self.mode in cam.cfg.get("modes", ["night", "away"]) and cam.cfg.get("enabled", True)

    def save_camera(self, data: dict[str, Any], cid: str | None = None) -> dict[str, Any]:
        cfg = self.build_config(data, cid)
        cid = cid or secrets.token_hex(4)
        self.a["cameras"][cid] = cfg
        if cid in self.cams:
            self.cams[cid].cfg = cfg
            self.cams[cid].background = None
        else:
            self.cams[cid] = Camera(cid, cfg)
        self.store.save()
        return self.public_camera(self.cams[cid])

    def build_config(self, data: dict[str, Any], cid: str | None = None) -> dict[str, Any]:
        """Validate a camera form; existing values (incl. the stored password) are kept when not resent."""
        cfg = dict(self.a["cameras"].get(cid, {})) if cid else {}
        if not cid and data.get("id") in self.a["cameras"]:
            cfg = dict(self.a["cameras"][data["id"]])
        src = data.get("source", cfg.get("source", "direct"))
        if src not in ("ha", "direct", "demo"):
            raise ValueError("Unknown camera source")
        cfg["source"] = src
        cfg["name"] = (str(data.get("name", cfg.get("name", ""))).strip() or "Camera")[:40]
        if src == "ha":
            ent = data.get("entity_id", cfg.get("entity_id", ""))
            if not str(ent).startswith("camera."):
                raise ValueError("Pick a Home Assistant camera")
            cfg["entity_id"] = ent
        elif src == "direct":
            preset = data.get("preset", cfg.get("preset", "generic"))
            if preset not in PRESETS:
                preset = "generic"
            cfg["preset"] = preset
            if any(k in data and data[k] and data[k] != cfg.get(k) for k in ("ip", "preset", "channel", "username", "password")):
                for k in ("snapshot_url", "rtsp_url", "rtsp_main_url"):
                    if not data.get(k):
                        cfg.pop(k, None)
            for k in ("ip", "username", "snapshot_url", "rtsp_url", "rtsp_main_url", "channel"):
                if k in data and "***" not in str(data[k]):
                    cfg[k] = str(data[k]).strip()[:300]
            if data.get("password"):
                cfg["password"] = str(data["password"])[:120]
            ip = cfg.get("ip", "")
            p = PRESETS[preset]
            ch = cfg.get("channel") or "1"
            fill = lambda tpl: tpl.format(ip=ip, ch=ch, ch0=max(0, int(ch) - 1) if ch.isdigit() else 0,  # noqa: E731
                                          user=urllib.parse.quote(cfg.get("username", "")),
                                          password=urllib.parse.quote(cfg.get("password", ""))) if tpl and ip else ""
            if not cfg.get("snapshot_url"):
                cfg["snapshot_url"] = fill(p["snapshot"])
            if not cfg.get("rtsp_url"):
                cfg["rtsp_url"] = fill(p["rtsp"])
            if not cfg.get("rtsp_main_url"):
                cfg["rtsp_main_url"] = fill(p.get("rtsp_main", ""))
            cfg["auth"] = data.get("auth", cfg.get("auth", p["auth"]))
            if not cfg.get("snapshot_url") and not cfg.get("rtsp_url"):
                raise ValueError("Enter the camera's IP address or its snapshot / RTSP address")
            if not cfg.get("snapshot_url") and not self.ffmpeg:
                raise ValueError("This camera only offers RTSP and ffmpeg isn't available")
        cfg["modes"] = [m for m in data.get("modes", cfg.get("modes", ["night", "away"])) if m in MODES and m != "disarmed"]
        cfg["motion"] = data.get("motion", cfg.get("motion", "auto"))       # auto | off | sensor entity_id
        cfg["sensitivity"] = data.get("sensitivity", cfg.get("sensitivity", "medium"))
        if cfg["sensitivity"] not in SENSITIVITY:
            cfg["sensitivity"] = "medium"
        cfg["alert_offline"] = bool(data.get("alert_offline", cfg.get("alert_offline", True)))
        cfg["record"] = bool(data.get("record", cfg.get("record", True)))
        cfg["enabled"] = bool(data.get("enabled", cfg.get("enabled", True)))
        cfg["mac"] = data.get("mac", cfg.get("mac"))
        if src == "demo":
            cfg.pop("_offline_demo", None)
        return cfg

    def delete_camera(self, cid: str) -> None:
        self.a["cameras"].pop(cid, None)
        self.cams.pop(cid, None)
        self.store.save()

    def public_camera(self, cam: Camera) -> dict[str, Any]:
        c = cam.cfg
        motion = c.get("motion", "auto")
        sensor = motion if motion not in ("auto", "off") else self._auto_sensor(cam)
        return {"id": cam.id, "name": cam.name, "source": c.get("source"), "entity_id": c.get("entity_id"),
                "preset": c.get("preset"), "ip": c.get("ip"), "username": c.get("username", ""),
                "has_password": bool(c.get("password")), "snapshot_url": _redact(c.get("snapshot_url", "")),
                "rtsp_url": _redact(c.get("rtsp_url", "")), "modes": c.get("modes", []), "motion": motion,
                "motion_sensor": sensor, "sensitivity": c.get("sensitivity", "medium"),
                "alert_offline": c.get("alert_offline", True), "record": c.get("record", True),
                "enabled": c.get("enabled", True), "online": cam.online, "last_ok": cam.last_ok or None,
                "armed": self.armed_for(cam), "last_motion": cam.last_motion or None,
                "motion_now": bool(cam.last_motion and time.time() - cam.last_motion < 15),
                "recording": cam.recording, "can_record": self._can_record(cam), "mac": c.get("mac")}

    def _auto_sensor(self, cam: Camera) -> str | None:
        """Pair camera.front_door with binary_sensor.front_door_motion and friends."""
        if cam.cfg.get("source") != "ha":
            return None
        base = cam.cfg.get("entity_id", "").split(".", 1)[-1]
        best = None
        for eid, st in self.ha_states.items():
            if not eid.startswith("binary_sensor."):
                continue
            dc = (st.get("attributes") or {}).get("device_class")
            name = eid.split(".", 1)[1]
            if dc in ("motion", "occupancy", "presence") or "motion" in name or "person" in name:
                if name.startswith(base) or base in name:
                    if best is None or "motion" in name:
                        best = eid
        return best

    def _can_record(self, cam: Camera) -> bool:
        c = cam.cfg
        return bool(self.ffmpeg) and (bool(c.get("rtsp_url")) or c.get("source") in ("ha", "demo") or bool(c.get("snapshot_url")))

    # -- snapshots ---------------------------------------------------------------------
    def _direct_snapshot_sync(self, c: dict[str, Any]) -> bytes:
        url = c.get("snapshot_url")
        user, pw = c.get("username", ""), c.get("password", "")
        if url:
            auth = None
            if user and c.get("auth") == "digest":
                auth = HTTPDigestAuth(user, pw)
            elif user and c.get("auth") == "basic":
                auth = HTTPBasicAuth(user, pw)
            s = requests.Session()
            s.trust_env = False
            r = s.get(url, auth=auth, timeout=8, verify=False)
            if r.status_code == 401 and user and c.get("auth") == "digest":
                r = s.get(url, auth=HTTPBasicAuth(user, pw), timeout=8, verify=False)
            r.raise_for_status()
            if not r.content.startswith(b"\xff\xd8") and b"JFIF" not in r.content[:64]:
                raise ValueError("The camera didn't return a JPEG image (check the snapshot address)")
            return r.content
        raise ValueError("No snapshot address")

    async def _rtsp_frame(self, c: dict[str, Any]) -> bytes:
        url = _with_creds(c.get("rtsp_url", ""), c.get("username", ""), c.get("password", ""))
        proc = await asyncio.create_subprocess_exec(
            self.ffmpeg, "-loglevel", "error", "-rtsp_transport", "tcp", "-i", url, "-frames:v", "1",
            "-q:v", "5", "-f", "image2", "pipe:1", stdout=asyncio.subprocess.PIPE, stderr=asyncio.subprocess.PIPE)
        out, err = await asyncio.wait_for(proc.communicate(), 15)
        if not out:
            raise ValueError((err.decode(errors="ignore").strip().splitlines() or ["No frame from RTSP"])[-1][:160])
        return out

    def _demo_frame(self, cam: Camera) -> bytes:
        t = time.time()
        img = Image.new("RGB", (640, 360), (24, 28, 36))
        d = ImageDraw.Draw(img)
        for y in range(0, 360, 4):
            g = 30 + int(25 * y / 360)
            d.line([(0, y), (640, y)], fill=(g, g + 8, g + 14))
        d.rectangle([40, 220, 600, 330], fill=(48, 52, 58))
        d.polygon([(320, 120), (420, 200), (220, 200)], fill=(70, 74, 82))
        d.rectangle([250, 200, 390, 320], fill=(60, 64, 72))
        d.rectangle([300, 250, 340, 320], fill=(40, 34, 30))
        # someone walks past every 90 s for 12 s
        phase = (t + hash(cam.id) % 30) % 90
        if phase < 12:
            x = int(40 + phase / 12 * 540)
            d.ellipse([x, 150, x + 40, 190], fill=(210, 180, 160))
            d.rectangle([x - 8, 190, x + 48, 300], fill=(30, 90, 160))
            d.rectangle([x - 4, 300, x + 16, 345], fill=(40, 40, 50))
            d.rectangle([x + 24, 300, x + 44, 345], fill=(40, 40, 50))
        d.rectangle([0, 0, 640, 26], fill=(0, 0, 0))
        d.text((10, 7), f"{cam.name}   {time.strftime('%Y-%m-%d %H:%M:%S')}", fill=(240, 240, 240))
        buf = io.BytesIO()
        img.save(buf, "JPEG", quality=70)
        return buf.getvalue()

    async def snapshot(self, cam: Camera) -> bytes:
        c = cam.cfg
        src = c.get("source")
        try:
            if src == "demo":
                if c.get("_offline_demo"):
                    raise ConnectionError("Demo camera unplugged")
                data = await asyncio.get_running_loop().run_in_executor(None, self._demo_frame, cam)
            elif src == "ha":
                data = await self.ha.get_bytes(f"/camera_proxy/{c['entity_id']}", timeout=10)
                if not data:
                    raise ConnectionError("Home Assistant returned no image")
            elif c.get("snapshot_url"):
                data = await asyncio.get_running_loop().run_in_executor(None, self._direct_snapshot_sync, c)
            else:
                data = await self._rtsp_frame(c)
        except Exception as err:  # noqa: BLE001
            cam.fails += 1
            cam.last_error = _friendly(err)
            raise ConnectionError(cam.last_error) from err
        cam.last_jpeg = data
        cam.last_ok = time.time()
        cam.fails = 0
        cam.last_error = None
        return data

    # -- motion by image comparison -------------------------------------------------------
    def _motion_score(self, cam: Camera, jpeg: bytes) -> float:
        img = Image.open(io.BytesIO(jpeg)).convert("L").resize((96, 54)).filter(ImageFilter.GaussianBlur(1))
        bg = cam.background
        if bg is None or bg.size != img.size:
            cam.background = img
            return 0.0
        # ignore global light changes (IR switching, clouds): equalise mean brightness first
        m_img, m_bg = ImageStat.Stat(img).mean[0], ImageStat.Stat(bg).mean[0]
        if abs(m_img - m_bg) > 3:
            img_adj = img.point(lambda p: max(0, min(255, int(p - (m_img - m_bg)))))
        else:
            img_adj = img
        diff = ImageChops.difference(img_adj, bg)
        changed = sum(diff.point(lambda p: 255 if p > 28 else 0).histogram()[255:]) / (96 * 54)
        # slowly adapt the background
        cam.background = Image.blend(bg, img, 0.25)
        if changed > 0.6:  # whole picture changed: lights / camera moved - not an intruder
            cam.background = img
            return 0.0
        return changed

    # -- events ----------------------------------------------------------------------------
    async def trigger(self, cam: Camera | None, kind: str, detail: str = "", force: bool = False) -> dict[str, Any] | None:
        now = time.time()
        if cam and not force and now - cam.last_trigger < float(self.settings.get("cooldown", 60)):
            return None
        if cam:
            cam.last_trigger = now
        eid = f"{int(now)}_{secrets.token_hex(3)}"
        folder = os.path.join(MEDIA_ROOT, "events", eid)
        os.makedirs(folder, exist_ok=True)
        snaps = 0
        if cam and cam.last_jpeg:
            with open(os.path.join(folder, "0.jpg"), "wb") as fh:
                fh.write(cam.last_jpeg)
            snaps = 1
        cname = cam.name if cam else "Alarm panel"
        with self.store._lock:
            self.store.db.execute(
                "INSERT INTO alarm_events(id, ts, camera, camera_name, kind, mode, snaps, clip, detail) VALUES (?,?,?,?,?,?,?,?,?)",
                (eid, now, cam.id if cam else None, cname, kind, self.mode, snaps, None, detail))
            self.store.db.commit()
        titles = {"motion": f"Motion: {cname}", "offline": f"Camera offline: {cname}", "panel": "Alarm panel triggered",
                  "test": f"Test alarm: {cname}", "manual": f"Recording: {cname}"}
        msg = {"motion": f"Movement while armed ({MODES[self.mode]['label']}).", "offline": detail or "It stopped responding - check power and cable.",
               "panel": detail, "test": "This is a test of your alarm notifications.", "manual": "Clip recorded from the app."}[kind]
        critical = kind in ("motion", "panel", "test") or (kind == "offline" and self.mode != "disarmed")
        if kind != "manual":
            event = self.store.add_event("critical" if critical else "warning", f"alarm_{kind}", titles[kind], msg)
            event.update(critical=critical, image=f"/media/local/cudy_sentinel/events/{eid}/0.jpg" if snaps else None)
            asyncio.ensure_future(self.monitor.ha.alert(event))
            self.monitor.broadcast({"type": "event", "event": event})
        self.monitor.broadcast({"type": "alarm", "event": {"id": eid, "kind": kind, "camera": cam.id if cam else None,
                                                             "camera_name": cname, "ts": now}})
        if kind in ("motion", "panel", "test") and self.mode != "disarmed":
            asyncio.ensure_future(self._run_actions())
        if cam:
            asyncio.ensure_future(self._capture(cam, eid, folder, kind))
        return {"id": eid}

    async def _run_actions(self) -> None:
        for ent in self.settings.get("actions", []):
            domain = ent.split(".", 1)[0]
            if domain == "script":
                await self.ha.call_service("script", "turn_on", {"entity_id": ent})
            elif domain == "alarm_control_panel":
                await self.ha.call_service("alarm_control_panel", "alarm_trigger", {"entity_id": ent})
            else:
                await self.ha.call_service("homeassistant", "turn_on", {"entity_id": ent})

    async def _capture(self, cam: Camera, eid: str, folder: str, kind: str) -> None:
        # a couple more stills
        snaps = 1 if cam.last_jpeg else 0
        for _ in range(3):
            await asyncio.sleep(1.5)
            try:
                data = await self.snapshot(cam)
            except Exception:  # noqa: BLE001
                continue
            with open(os.path.join(folder, f"{snaps}.jpg"), "wb") as fh:
                fh.write(data)
            snaps += 1
        clip = None
        if cam.cfg.get("record", True) and kind != "offline" and self._can_record(cam) and not cam.recording:
            cam.recording = True
            self.monitor.broadcast({"type": "alarm_rec", "camera": cam.id, "recording": True})
            try:
                clip = await self._record(cam, folder, int(self.settings.get("clip_seconds", 30)))
            except Exception as err:  # noqa: BLE001
                _LOGGER.warning("Recording %s failed: %s", cam.name, err)
            finally:
                cam.recording = False
                self.monitor.broadcast({"type": "alarm_rec", "camera": cam.id, "recording": False})
        with self.store._lock:
            self.store.db.execute("UPDATE alarm_events SET snaps = ?, clip = ? WHERE id = ?", (snaps, clip, eid))
            self.store.db.commit()
        self.monitor.broadcast({"type": "alarm_update", "id": eid})
        await asyncio.get_running_loop().run_in_executor(None, self.cleanup)

    async def _record(self, cam: Camera, folder: str, seconds: int) -> str | None:
        out = os.path.join(folder, "clip.mp4")
        c = cam.cfg
        if c.get("source") == "direct" and c.get("rtsp_url"):
            url = _with_creds(c.get("rtsp_main_url") or c["rtsp_url"], c.get("username", ""), c.get("password", ""))
            proc = await asyncio.create_subprocess_exec(
                self.ffmpeg, "-loglevel", "error", "-rtsp_transport", "tcp", "-i", url, "-t", str(seconds),
                "-c:v", "copy", "-an", "-movflags", "+faststart", "-y", out,
                stdout=asyncio.subprocess.DEVNULL, stderr=asyncio.subprocess.PIPE)
            _o, err = await asyncio.wait_for(proc.communicate(), seconds + 30)
            if os.path.exists(out) and os.path.getsize(out) > 1000:
                return "clip.mp4"
            _LOGGER.info("RTSP recording failed (%s), falling back to snapshots", err.decode(errors="ignore")[-160:])
        if c.get("source") == "ha":
            ha_path = f"/media/cudy_sentinel/events/{os.path.basename(folder)}/clip.mp4"
            if await self.ha.call_service("camera", "record", {"entity_id": c["entity_id"], "filename": ha_path,
                                                                 "duration": seconds, "lookback": 5}, timeout=seconds + 20):
                for _ in range(seconds + 25):
                    if os.path.exists(out) and os.path.getsize(out) > 1000:
                        await asyncio.sleep(2)
                        return "clip.mp4"
                    await asyncio.sleep(1)
        # fallback: 1 frame per second stitched into a video
        frames = os.path.join(folder, "frames")
        os.makedirs(frames, exist_ok=True)
        n = 0
        end = time.time() + seconds
        while time.time() < end:
            t0 = time.time()
            try:
                data = await self.snapshot(cam)
                with open(os.path.join(frames, f"{n:04d}.jpg"), "wb") as fh:
                    fh.write(data)
                n += 1
            except Exception:  # noqa: BLE001
                pass
            await asyncio.sleep(max(0.1, 1 - (time.time() - t0)))
        if n >= 2:
            proc = await asyncio.create_subprocess_exec(
                self.ffmpeg, "-loglevel", "error", "-framerate", "2", "-i", os.path.join(frames, "%04d.jpg"),
                "-vf", "scale=trunc(iw/2)*2:trunc(ih/2)*2", "-c:v", "libx264", "-preset", "veryfast",
                "-pix_fmt", "yuv420p", "-movflags", "+faststart", "-y", out,
                stdout=asyncio.subprocess.DEVNULL, stderr=asyncio.subprocess.DEVNULL)
            await asyncio.wait_for(proc.wait(), 120)
        shutil.rmtree(frames, ignore_errors=True)
        return "clip.mp4" if os.path.exists(out) and os.path.getsize(out) > 1000 else None

    async def record_now(self, cid: str) -> dict[str, Any] | None:
        cam = self.cams.get(cid)
        if not cam:
            return None
        try:
            await self.snapshot(cam)
        except Exception:  # noqa: BLE001
            pass
        return await self.trigger(cam, "manual", force=True)

    def cleanup(self) -> None:
        keep_days = float(self.settings.get("keep_days", 30))
        max_bytes = float(self.settings.get("max_gb", 10)) * 1024 ** 3
        root = os.path.join(MEDIA_ROOT, "events")
        cut = time.time() - keep_days * 86400
        with self.store._lock:
            old = [r[0] for r in self.store.db.execute("SELECT id FROM alarm_events WHERE ts < ?", (cut,)).fetchall()]
        for eid in old:
            self.delete_event(eid)
        # size cap: drop oldest folders first
        try:
            entries = sorted(os.listdir(root))
        except OSError:
            return
        sizes = []
        total = 0
        for e in entries:
            p = os.path.join(root, e)
            sz = sum(os.path.getsize(os.path.join(dp, f)) for dp, _dn, fs in os.walk(p) for f in fs)
            sizes.append((e, sz))
            total += sz
        for e, sz in sizes:
            if total <= max_bytes:
                break
            self.delete_event(e)
            total -= sz

    def delete_event(self, eid: str) -> None:
        if not re.match(r"^[0-9]+_[0-9a-f]+$", eid):
            return
        shutil.rmtree(os.path.join(MEDIA_ROOT, "events", eid), ignore_errors=True)
        with self.store._lock:
            self.store.db.execute("DELETE FROM alarm_events WHERE id = ?", (eid,))
            self.store.db.commit()

    def events(self, limit: int = 50, before: float | None = None, camera: str | None = None) -> list[dict[str, Any]]:
        sql = "SELECT id, ts, camera, camera_name, kind, mode, snaps, clip, ack, detail FROM alarm_events WHERE 1=1"
        args: list[Any] = []
        if before:
            sql += " AND ts < ?"
            args.append(before)
        if camera:
            sql += " AND camera = ?"
            args.append(camera)
        sql += " ORDER BY ts DESC LIMIT ?"
        args.append(limit)
        with self.store._lock:
            rows = self.store.db.execute(sql, args).fetchall()
        keys = ["id", "ts", "camera", "camera_name", "kind", "mode", "snaps", "clip", "ack", "detail"]
        return [dict(zip(keys, r)) for r in rows]

    def ack(self, eid: str | None = None) -> None:
        with self.store._lock:
            if eid:
                self.store.db.execute("UPDATE alarm_events SET ack = 1 WHERE id = ?", (eid,))
            else:
                self.store.db.execute("UPDATE alarm_events SET ack = 1")
            self.store.db.commit()

    def media_path(self, eid: str, name: str) -> str | None:
        if not re.match(r"^[0-9]+_[0-9a-f]+$", eid) or not re.match(r"^(\d\.jpg|clip\.mp4)$", name):
            return None
        p = os.path.join(MEDIA_ROOT, "events", eid, name)
        return p if os.path.exists(p) else None

    # -- modes & panels -------------------------------------------------------------------------
    async def set_mode(self, mode: str, source: str = "app") -> None:
        if mode not in MODES or mode == self.mode:
            return
        self.a["mode"] = mode
        self.a["mode_since"] = time.time()
        for cam in self.cams.values():
            cam.background = None
            cam.motion_hits = 0
        self.store.save()
        self.store.add_event("info", "alarm_mode", f"Alarm {'disarmed' if mode == 'disarmed' else 'armed: ' + MODES[mode]['label']}",
                             f"Changed from {source}.")
        self.monitor.broadcast({"type": "alarm_mode", "mode": mode})
        link = self.settings.get("link_panel")
        if link and source != "panel":
            svc = {"disarmed": "alarm_disarm", "home": "alarm_arm_home", "night": "alarm_arm_night", "away": "alarm_arm_away"}[mode]
            data: dict[str, Any] = {"entity_id": link}
            if self.settings.get("panel_code"):
                data["code"] = self.settings["panel_code"]
            await self.ha.call_service("alarm_control_panel", svc, data)

    def panels(self) -> list[dict[str, Any]]:
        out = []
        for eid, st in self.ha_states.items():
            if eid.startswith("alarm_control_panel."):
                attrs = st.get("attributes") or {}
                out.append({"entity_id": eid, "name": attrs.get("friendly_name") or eid, "state": st.get("state"),
                            "code_format": attrs.get("code_format"), "changed_by": attrs.get("changed_by"),
                            "linked": self.settings.get("link_panel") == eid})
        if self.demo and not out:
            out.append({"entity_id": "alarm_control_panel.demo_ids", "name": "IDS X64 (demo)", "state": self.a.get("_demo_panel", "disarmed"),
                        "code_format": "number", "changed_by": None, "linked": self.settings.get("link_panel") == "alarm_control_panel.demo_ids"})
        return out

    async def panel_action(self, entity_id: str, action: str, code: str | None) -> bool:
        svc = {"disarm": "alarm_disarm", "home": "alarm_arm_home", "away": "alarm_arm_away", "night": "alarm_arm_night"}.get(action)
        if not svc or not entity_id.startswith("alarm_control_panel."):
            return False
        if self.demo and entity_id.endswith("demo_ids"):
            self.a["_demo_panel"] = {"disarm": "disarmed", "home": "armed_home", "away": "armed_away", "night": "armed_night"}[action]
            await self._on_panel(entity_id, self.a["_demo_panel"])
            return True
        data: dict[str, Any] = {"entity_id": entity_id}
        if code:
            data["code"] = code
        return await self.ha.call_service("alarm_control_panel", svc, data)

    async def _on_panel(self, entity_id: str, state: str) -> None:
        if state == "triggered":
            await self.trigger(None, "panel", f"{entity_id} reports TRIGGERED.", force=True)
        if self.settings.get("link_panel") == entity_id:
            mapped = {"disarmed": "disarmed", "armed_home": "home", "armed_night": "night", "armed_away": "away",
                      "armed_vacation": "away", "armed_custom_bypass": "home"}.get(state)
            if mapped:
                await self.set_mode(mapped, source="panel")

    def ha_entities(self) -> dict[str, Any]:
        cams = [{"entity_id": e, "name": (s.get("attributes") or {}).get("friendly_name") or e, "state": s.get("state")}
                for e, s in self.ha_states.items() if e.startswith("camera.")]
        sensors = [{"entity_id": e, "name": (s.get("attributes") or {}).get("friendly_name") or e}
                   for e, s in self.ha_states.items() if e.startswith("binary_sensor.") and
                   ((s.get("attributes") or {}).get("device_class") in ("motion", "occupancy", "presence", "door", "window", "opening")
                    or "motion" in e)]
        actions = [{"entity_id": e, "name": (s.get("attributes") or {}).get("friendly_name") or e}
                   for e, s in self.ha_states.items() if e.split(".")[0] in ("siren", "script", "light", "switch", "alarm_control_panel")]
        return {"available": self.ha.available or self.demo, "connected": self.ha.ws_connected,
                "cameras": sorted(cams, key=lambda x: x["name"]), "motion_sensors": sorted(sensors, key=lambda x: x["name"]),
                "actions": sorted(actions, key=lambda x: x["name"])}

    def network_cameras(self) -> list[dict[str, Any]]:
        """Cameras seen on the network that aren't added yet, with a brand preset guess."""
        import brands
        added = {c.get("ip") for c in self.a["cameras"].values()} | {c.get("mac") for c in self.a["cameras"].values()}
        out = []
        for mac, dev in self.store.state["devices"].items():
            if dev.get("category") != "camera" or mac in added:
                continue
            ip = self.monitor.live.get(mac, {}).get("ip") or dev.get("last_ip")
            if ip in added:
                continue
            brand = brands.brand_for(dev.get("vendor"))["brand"]
            out.append({"mac": mac, "ip": ip, "name": self.monitor.display_name(mac), "brand": brand,
                        "preset": BRAND_TO_PRESET.get(brand or "", "generic")})
        return out

    def summary(self) -> dict[str, Any]:
        cams = list(self.cams.values())
        with self.store._lock:
            unacked = self.store.db.execute("SELECT COUNT(*) FROM alarm_events WHERE ack = 0 AND kind != 'manual'").fetchone()[0]
        return {"mode": self.mode, "cameras": len(cams), "offline": sum(1 for c in cams if c.online is False),
                "unacked": unacked, "first": cams[0].id if cams else None,
                "panel": next((p for p in self.panels() if p["state"] == "triggered"), None)}

    def public(self) -> dict[str, Any]:
        with self.store._lock:
            unacked = self.store.db.execute("SELECT COUNT(*) FROM alarm_events WHERE ack = 0 AND kind != 'manual'").fetchone()[0]
        return {"mode": self.mode, "mode_since": self.a.get("mode_since"), "modes": MODES,
                "cameras": [self.public_camera(c) for c in self.cams.values()],
                "panels": self.panels(), "settings": {k: v for k, v in self.settings.items() if k != "panel_code"},
                "has_panel_code": bool(self.settings.get("panel_code")), "unacked": unacked,
                "presets": {k: v["label"] for k, v in PRESETS.items()}, "ffmpeg": bool(self.ffmpeg),
                "events": self.events(12)}

    # -- loops ----------------------------------------------------------------------------------
    async def _on_ha_state(self, entity_id: str, old: dict | None, new: dict | None) -> None:
        if new is not None:
            self.ha_states[entity_id] = new
        else:
            self.ha_states.pop(entity_id, None)
        if not new:
            return
        if entity_id.startswith("alarm_control_panel.") and (old or {}).get("state") != new.get("state"):
            await self._on_panel(entity_id, new.get("state"))
            self.monitor.broadcast({"type": "alarm_panel", "entity_id": entity_id, "state": new.get("state")})
            return
        if entity_id.startswith("binary_sensor.") and new.get("state") == "on" and (old or {}).get("state") != "on":
            for cam in self.cams.values():
                sensor = cam.cfg.get("motion") if cam.cfg.get("motion") not in ("auto", "off") else self._auto_sensor(cam)
                if sensor == entity_id and cam.cfg.get("motion") != "off":
                    cam.last_motion = time.time()
                    if self.armed_for(cam):
                        try:
                            await self.snapshot(cam)
                        except Exception:  # noqa: BLE001
                            pass
                        await self.trigger(cam, "motion", f"{entity_id} detected motion")

    async def _check_camera(self, cam: Camera) -> None:
        armed = self.armed_for(cam)
        try:
            jpeg = await self.snapshot(cam)
            if cam.online is False and cam.offline_alerted:
                self.store.add_event("info", "alarm_online", f"Camera back online: {cam.name}",
                                     f"It was offline for {int((time.time() - cam.offline_since) / 60)} min.")
                self.monitor.broadcast({"type": "event", "event": self.store.events(1)[0]})
            cam.online = True
            cam.offline_alerted = False
        except Exception:  # noqa: BLE001
            if cam.online is not False:
                cam.offline_since = time.time()
            cam.online = False if cam.fails >= 3 else cam.online
            if (cam.online is False and not cam.offline_alerted and cam.cfg.get("alert_offline", True)
                    and self.settings.get("offline_alerts", True)):
                cam.offline_alerted = True
                await self.trigger(cam, "offline", f"No picture for {int(time.time() - (cam.last_ok or cam.offline_since))} s"
                                   f"{' - possible tamper while armed' if armed else ''}: {getattr(cam, 'last_error', '')}", force=True)
            return
        uses_sensor = cam.cfg.get("motion") not in ("auto", "off") or (cam.cfg.get("motion") == "auto" and self._auto_sensor(cam))
        if not armed or cam.cfg.get("motion") == "off" or uses_sensor:
            cam.background = None
            return
        score = await asyncio.get_running_loop().run_in_executor(None, self._motion_score, cam, jpeg)
        cam.motion_score = score
        if score >= SENSITIVITY[cam.cfg.get("sensitivity", "medium")]:
            cam.motion_hits += 1
            if cam.motion_hits >= 2:  # two frames in a row - filters noise and single flickers
                cam.last_motion = time.time()
                cam.motion_hits = 0
                await self.trigger(cam, "motion", f"{score * 100:.1f}% of the picture changed")
        else:
            cam.motion_hits = 0

    async def run(self) -> None:
        if self.ha.available:
            for st in await self.ha.states():
                self.ha_states[st["entity_id"]] = st
            asyncio.create_task(self.ha.listen(self._on_ha_state))
        last_check: dict[str, float] = {}
        last_cleanup = 0.0
        while True:
            now = time.time()
            jobs = []
            for cam in list(self.cams.values()):
                if not cam.cfg.get("enabled", True):
                    continue
                interval = 1.5 if self.armed_for(cam) else 20
                if now - last_check.get(cam.id, 0) >= interval and not cam.lock.locked():
                    last_check[cam.id] = now

                    async def job(c=cam):
                        async with c.lock:
                            await self._check_camera(c)
                    jobs.append(job())
            if jobs:
                await asyncio.gather(*jobs, return_exceptions=True)
            if now - last_cleanup > 3600:
                last_cleanup = now
                await asyncio.get_running_loop().run_in_executor(None, self.cleanup)
            await asyncio.sleep(0.5)

    def demo_unplug(self, cid: str, off: bool) -> None:
        cam = self.cams.get(cid)
        if cam and cam.cfg.get("source") == "demo":
            cam.cfg["_offline_demo"] = off

    def save_settings(self, data: dict[str, Any]) -> None:
        s = self.settings
        if "actions" in data:
            s["actions"] = [e for e in data["actions"] if isinstance(e, str) and "." in e][:10]
        if "link_panel" in data:
            s["link_panel"] = data["link_panel"] if (data["link_panel"] or "").startswith("alarm_control_panel.") else None
        if data.get("panel_code") is not None:
            s["panel_code"] = str(data["panel_code"])[:20] or None
        for k, lo, hi in (("clip_seconds", 5, 120), ("keep_days", 1, 730), ("max_gb", 1, 500), ("cooldown", 10, 600)):
            if k in data:
                s[k] = max(lo, min(hi, float(data[k])))
        if "offline_alerts" in data:
            s["offline_alerts"] = bool(data["offline_alerts"])
        self.store.save()


def mjpeg_boundary() -> str:
    return "sentinelframe"


def jsonable(x: Any) -> str:
    return json.dumps(x, default=str)
