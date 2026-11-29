"""Packet capture, like pressing the shark fin in Wireshark.

Where packets can be captured:
- "router": a Cudy running OpenWrt, over SSH with tcpdump (sees every device's internet traffic).
- "homeassistant": the Home Assistant machine itself (sees traffic routed through it in gateway/VPN
  mode, every device's DNS lookups to Sentinel, and broadcasts such as mDNS/SSDP from TVs).
- "demo": generated packets in demo mode.

Each capture is saved as a standard .pcap file (opens in Wireshark) and decoded into the
inspector's live list.
"""

from __future__ import annotations

import asyncio
import logging
import os
import random
import re
import secrets
import shutil
import time
from typing import Any

import pkt

_LOGGER = logging.getLogger(__name__)
MAX_SECONDS = 600
MAX_PACKETS = 50000
BPF_SAFE = re.compile(r"^[A-Za-z0-9 .:/()!&|<>=\-]*$")


class Capture:
    def __init__(self, cid: str, target: str | None, ip: str | None, source: str, bpf: str, seconds: int,
                 snaplen: int, path: str) -> None:
        self.id = cid
        self.target = target
        self.ip = ip
        self.source = source
        self.bpf = bpf
        self.seconds = seconds
        self.snaplen = snaplen
        self.path = path
        self.started = time.time()
        self.ended: float | None = None
        self.packets = 0
        self.bytes = 0
        self.error: str | None = None
        self.task: asyncio.Task | None = None
        self.offsets: list[int] = []       # file offset of each record, for the detail view
        self.linktype = pkt.LINKTYPE_ETHERNET

    def public(self, monitor) -> dict[str, Any]:
        return {"id": self.id, "target": self.target, "device": monitor.display_name(self.target) if self.target else "All devices",
                "source": self.source, "filter": self.bpf, "seconds": self.seconds, "started": self.started, "ended": self.ended,
                "running": self.ended is None, "packets": self.packets, "bytes": self.bytes, "error": self.error,
                "size": os.path.getsize(self.path) if os.path.exists(self.path) else 0}


class CaptureManager:
    def __init__(self, store, monitor, data_dir: str, demo: bool = False) -> None:
        self.store = store
        self.monitor = monitor
        self.demo = demo
        self.dir = os.path.join(data_dir, "captures")
        os.makedirs(self.dir, exist_ok=True)
        self.caps: dict[str, Capture] = {}
        self.tcpdump = shutil.which("tcpdump")
        self._router_tcpdump: dict[str, bool] = {}
        self._load_old()

    def _load_old(self) -> None:
        for fn in sorted(os.listdir(self.dir))[-30:]:
            if fn.endswith(".pcap"):
                cid = fn[:-5]
                path = os.path.join(self.dir, fn)
                c = Capture(cid, None, None, "saved", "", 0, 0, path)
                c.started = c.ended = os.path.getmtime(path)
                try:
                    with open(path, "rb") as fh:
                        lt, pk = pkt.read_pcap(fh)
                    c.packets = len(pk)
                    c.bytes = sum(len(d) for _t, d, _o in pk)
                    c.linktype = lt
                    off = 24
                    for _t, d, _o in pk:
                        c.offsets.append(off)
                        off += 16 + len(d)
                except (OSError, ValueError):
                    continue
                self.caps[cid] = c

    # -- what's possible here ----------------------------------------------------------------
    async def sources(self) -> list[dict[str, Any]]:
        out = []
        if self.demo:
            out.append({"id": "demo", "label": "Demo network", "ok": True, "sees": "Generated packets for the demo devices."})
        for drv in self.monitor.drivers:
            if getattr(drv, "capture_stream", None) is None:
                continue
            name = getattr(drv, "name", "router")
            ok = self._router_tcpdump.get(name)
            if ok is None:
                try:
                    ok = await drv.has_tcpdump()
                except Exception:  # noqa: BLE001
                    ok = False
                self._router_tcpdump[name] = ok
            out.append({"id": f"router:{name}", "label": f"Router: {name}", "ok": ok,
                        "sees": "Every device's traffic to and from the internet.",
                        "fix": None if ok else "Install tcpdump on the router: opkg update && opkg install tcpdump-mini"})
        out.append({"id": "homeassistant", "label": "Home Assistant", "ok": bool(self.tcpdump),
                    "sees": "Traffic routed through Home Assistant (gateway / VPN mode), every device's DNS lookups, and "
                            "broadcasts like device announcements. With stock Cudy firmware, other traffic goes straight "
                            "through the router and can't be seen here.",
                    "fix": None if self.tcpdump else "tcpdump is missing from the add-on"})
        return out

    # -- running ----------------------------------------------------------------------------------
    async def start(self, target: str | None, source: str | None, bpf: str = "", seconds: int = 60,
                    full: bool = False) -> Capture:
        if any(c.ended is None for c in self.caps.values()):
            raise ValueError("A capture is already running - stop it first")
        bpf = (bpf or "").strip()
        if not BPF_SAFE.match(bpf):
            raise ValueError("The capture filter has characters that aren't allowed")
        seconds = max(5, min(MAX_SECONDS, int(seconds or 60)))
        srcs = {s["id"]: s for s in await self.sources()}
        if not source:
            source = next((sid for sid, s in srcs.items() if s["ok"] and sid != "homeassistant"), None) or "homeassistant"
        if source not in srcs or not srcs[source]["ok"]:
            raise ValueError(srcs.get(source, {}).get("fix") or "That capture source isn't available")
        ip = None
        if target:
            live = self.monitor.live.get(target) or {}
            ip = live.get("ip") or (self.store.device(target) or {}).get("last_ip")
            if not ip and source != "demo":
                raise ValueError("That device isn't online right now")
        parts = []
        if ip:
            parts.append(f"host {ip}")
        if bpf:
            parts.append(f"({bpf})")
        full_bpf = " and ".join(parts)
        cid = time.strftime("%Y%m%d-%H%M%S-") + secrets.token_hex(2)
        cap = Capture(cid, target, ip, source, full_bpf, seconds, 65535 if full else 512, os.path.join(self.dir, cid + ".pcap"))
        self.caps[cid] = cap
        cap.task = asyncio.create_task(self._run(cap))
        self.monitor.broadcast({"type": "capture", "id": cid, "running": True})
        self.cleanup()
        return cap

    def stop(self, cid: str) -> None:
        cap = self.caps.get(cid)
        if cap and cap.task and cap.ended is None:
            cap.task.cancel()

    async def _run(self, cap: Capture) -> None:
        reader = pkt.PcapReader()
        fh = open(cap.path, "wb")
        wrote_header = False
        deadline = cap.started + cap.seconds
        proc = None

        def handle(chunk: bytes) -> None:
            nonlocal wrote_header
            for ts, data, orig in reader.feed(chunk):
                if not wrote_header:
                    cap.linktype = reader.linktype or pkt.LINKTYPE_ETHERNET
                    fh.write(pkt.pcap_header(cap.linktype, cap.snaplen))
                    wrote_header = True
                cap.offsets.append(fh.tell())
                fh.write(pkt.pcap_record(ts, data, orig))
                cap.packets += 1
                cap.bytes += orig
                try:
                    self.monitor.inspector.on_packet(pkt.decode(cap.linktype, data), ts, cap.id, cap.packets - 1)
                except Exception:  # noqa: BLE001
                    _LOGGER.debug("decode failed", exc_info=True)

        try:
            if cap.source == "demo":
                async for chunk in self._demo_stream(cap):
                    handle(chunk)
                    self._progress(cap)
                    if time.time() > deadline or cap.packets >= MAX_PACKETS:
                        break
            else:
                if cap.source == "homeassistant":
                    cmd = [self.tcpdump, "-i", "any", "-U", "-n", "-s", str(cap.snaplen), "-w", "-"]
                    if cap.bpf:
                        cmd += cap.bpf.split()
                    proc = await asyncio.create_subprocess_exec(*cmd, stdout=asyncio.subprocess.PIPE, stderr=asyncio.subprocess.PIPE)
                    stream = proc.stdout
                else:
                    name = cap.source.split(":", 1)[1]
                    drv = next(d for d in self.monitor.drivers if getattr(d, "name", "router") == name)
                    proc, stream = await drv.capture_stream(cap.snaplen, cap.bpf)
                while time.time() < deadline and cap.packets < MAX_PACKETS:
                    try:
                        chunk = await asyncio.wait_for(stream.read(65536), timeout=max(0.5, deadline - time.time()))
                    except asyncio.TimeoutError:
                        break
                    if not chunk:
                        break
                    handle(chunk)
                    self._progress(cap)
                if cap.packets == 0 and proc is not None and getattr(proc, "stderr", None) is not None:
                    try:
                        err = await asyncio.wait_for(proc.stderr.read(400), 1)
                        msg = err.decode(errors="ignore") if isinstance(err, bytes) else str(err)
                        if "permission" in msg.lower() or "operation not permitted" in msg.lower():
                            cap.error = "Not allowed to capture - the add-on needs the NET_RAW permission"
                        elif msg.strip() and "listening on" not in msg:
                            cap.error = msg.strip().splitlines()[-1][:200]
                    except (asyncio.TimeoutError, Exception):  # noqa: BLE001
                        pass
        except asyncio.CancelledError:
            pass
        except Exception as err:  # noqa: BLE001
            cap.error = str(err)[:200] or err.__class__.__name__
            _LOGGER.warning("Capture %s failed: %s", cap.id, cap.error)
        finally:
            if proc is not None:
                try:
                    proc.terminate()
                except (ProcessLookupError, OSError, AttributeError):
                    pass
            if not wrote_header:
                fh.write(pkt.pcap_header(cap.linktype, cap.snaplen))
            fh.close()
            cap.ended = time.time()
            self.monitor.broadcast({"type": "capture", "id": cap.id, "running": False, "packets": cap.packets})

    def _progress(self, cap: Capture) -> None:
        now = time.time()
        if now - getattr(cap, "_last_note", 0) >= 1:
            cap._last_note = now
            self.monitor.broadcast({"type": "capture", "id": cap.id, "running": True, "packets": cap.packets})

    async def _demo_stream(self, cap: Capture):
        """Packets for demo devices, including a TV quietly reporting to ACR / ad services."""
        from drivers.demo import DEMO_DEVICES, _INDEX, DEMO_ACTIVITY, _demo_kind
        gw = "11:22:33:44:55:66"
        devs = [(m, h) for m, h, _c, _b in DEMO_DEVICES if not cap.target or m == cap.target]
        seq = 1
        while True:
            chunk = b""
            for _ in range(random.randint(8, 18)):
                mac, host = random.choice(devs)
                ip = f"192.168.10.{100 + _INDEX[mac]}"
                kind = _demo_kind(host)
                targets = [t for act in DEMO_ACTIVITY[kind] for t in act if t != "UDP3074"]
                if kind == "tv" and "lg" in (host or "").lower():
                    targets += ["lgtvsdp.com", "alphonso.tv", "ngfts.lge.com", "info.lgsmartad.com"] * 2
                dom = random.choice(targets)
                rip = f"34.{100 + len(dom) % 50}.{sum(map(ord, dom)) % 250}.{len(dom)}"
                if self.monitor.flows:
                    self.monitor.flows.on_answer(dom, [rip])
                sport = 40000 + random.randint(0, 20000)
                r = random.random()
                if r < 0.25:
                    frame = pkt.build(mac, gw, ip, self.monitor.local_ip or "192.168.10.5", "udp", sport, 53, pkt.dns_query(dom, seq & 0xFFFF))
                elif r < 0.45:
                    frame = pkt.build(mac, gw, ip, rip, "tcp", sport, 443, pkt.tls_client_hello(dom), seq=seq)
                elif dom == "info.lgsmartad.com" and r < 0.6:
                    body = b'{"device":"webOS","adId":"' + secrets.token_hex(8).encode() + b'","channel":"HDMI1","app":"live"}'
                    frame = pkt.build(mac, gw, ip, rip, "tcp", sport, 80, b"POST /ad/v2/impression HTTP/1.1\r\nHost: info.lgsmartad.com\r\n"
                                      b"User-Agent: webOS TV\r\nContent-Type: application/json\r\nContent-Length: "
                                      + str(len(body)).encode() + b"\r\n\r\n" + body, seq=seq)
                else:
                    frame = pkt.build(mac, gw, ip, rip, "tcp", sport, 443, b"\x17\x03\x03" + os.urandom(random.randint(40, 400)), seq=seq)
                if not chunk and seq == 1:
                    chunk += pkt.pcap_header()
                chunk += pkt.pcap_record(time.time(), frame)
                seq += 1
            yield chunk
            await asyncio.sleep(0.4)

    # -- reading back ------------------------------------------------------------------------------
    def packet(self, cid: str, index: int) -> dict[str, Any] | None:
        cap = self.caps.get(cid)
        if not cap or index < 0 or index >= len(cap.offsets):
            return None
        with open(cap.path, "rb") as fh:
            fh.seek(cap.offsets[index])
            hdr = fh.read(16)
            if len(hdr) < 16:
                return None
            import struct
            sec, usec, incl, orig = struct.unpack("<IIII", hdr)
            data = fh.read(incl)
        d = pkt.decode(cap.linktype, data)
        d.pop("payload_preview", None)
        d.pop("dns", None)
        return {"ts": sec + usec / 1e6, "orig_len": orig, "captured": incl, "decoded": d, "hex": pkt.hexdump(data, 1024)}

    def list(self) -> list[dict[str, Any]]:
        return [c.public(self.monitor) for c in sorted(self.caps.values(), key=lambda c: -c.started)]

    def path(self, cid: str) -> str | None:
        c = self.caps.get(cid)
        return c.path if c and os.path.exists(c.path) else None

    def delete(self, cid: str) -> None:
        c = self.caps.pop(cid, None)
        if c:
            if c.task and c.ended is None:
                c.task.cancel()
            try:
                os.remove(c.path)
            except OSError:
                pass

    def cleanup(self, keep: int = 30, max_mb: int = 500) -> None:
        done = sorted((c for c in self.caps.values() if c.ended), key=lambda c: c.started)
        total = sum(os.path.getsize(c.path) for c in done if os.path.exists(c.path))
        while done and (len(done) > keep or total > max_mb * 1024 * 1024):
            c = done.pop(0)
            total -= os.path.getsize(c.path) if os.path.exists(c.path) else 0
            self.delete(c.id)
