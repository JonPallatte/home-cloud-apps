"""Keeps the device multiplexer running: netmuxd (USB + Wi-Fi) or usbmuxd (USB only)."""
from __future__ import annotations

import logging
import os
import subprocess
import threading
import time

from .tools import MOCK

log = logging.getLogger("ipb.muxer")
DATA = os.environ.get("DATA_DIR", "/data")


NET_ADDR = "127.0.0.1:27015"  # netmuxd's socket when running alongside usbmuxd


class Muxer:
    """`both` (default): usbmuxd owns USB (and pairs new phones), netmuxd runs beside it in
    extension mode on NET_ADDR for phones on Wi-Fi. `netmuxd` / `usbmuxd`: one service only."""

    def __init__(self, kind: str) -> None:
        self.kind = kind if kind in ("both", "netmuxd", "usbmuxd") else "both"
        self.procs: dict[str, subprocess.Popen] = {}
        self.restarts = 0
        self.started: float | None = None
        if self.kind == "both":
            os.environ["IPB_NET_ADDR"] = NET_ADDR

    @property
    def wifi_capable(self) -> bool:
        return self.kind in ("both", "netmuxd")

    def _persist_pairing(self) -> None:
        """Pair records live in /var/lib/lockdown; keep them in /data so they survive updates."""
        src, dst = "/var/lib/lockdown", os.path.join(DATA, "lockdown")
        os.makedirs(dst, mode=0o700, exist_ok=True)
        if os.path.islink(src):
            return
        if os.path.isdir(src):
            for fn in os.listdir(src):
                os.replace(os.path.join(src, fn), os.path.join(dst, fn))
            os.rmdir(src)
        os.makedirs(os.path.dirname(src), exist_ok=True)
        os.symlink(dst, src)

    def _cmds(self) -> dict[str, list[str]]:
        usb = ["usbmuxd", "-f", "-U", "root", "-v"]
        if self.kind == "usbmuxd":
            return {"usbmuxd": usb}
        if self.kind == "netmuxd":
            return {"netmuxd": ["netmuxd", "--socket-path", "/var/run/usbmuxd"]}
        host, port = NET_ADDR.split(":")
        return {"usbmuxd": usb,
                "netmuxd": ["netmuxd", "--disable-unix", "--host", host, "--port", port,
                            "--upstream-usbmuxd", "/var/run/usbmuxd"]}

    def start(self) -> None:
        if MOCK:
            self.started = time.time()
            return
        self._persist_pairing()
        self.started = time.time()
        for i, (name, cmd) in enumerate(self._cmds().items()):
            threading.Thread(target=self._loop, args=(name, cmd, i * 5), daemon=True, name=name).start()

    def _loop(self, name: str, cmd: list[str], delay: int) -> None:
        time.sleep(delay)  # netmuxd waits for usbmuxd's socket in "both" mode
        while True:
            if name == "usbmuxd" or self.kind == "netmuxd":
                try:
                    if os.path.exists("/var/run/usbmuxd"):
                        os.remove("/var/run/usbmuxd")
                except OSError:
                    pass
            log.info("Starting %s", " ".join(cmd))
            proc = subprocess.Popen(cmd, stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True)
            self.procs[name] = proc
            assert proc.stdout is not None
            for line in proc.stdout:
                log.debug("[%s] %s", name, line.rstrip())
            rc = proc.wait()
            self.restarts += 1
            log.warning("%s exited (%s); restarting in 10 s", name, rc)
            time.sleep(10)

    def status(self) -> dict:
        names = list(self._cmds())
        alive = {n: MOCK or (n in self.procs and self.procs[n].poll() is None) for n in names}
        return {"kind": self.kind, "running": all(alive.values()), "services": alive,
                "wifi": self.wifi_capable, "restarts": self.restarts}
