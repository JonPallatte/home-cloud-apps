"""Wrappers around the libimobiledevice command-line tools (with a mock for testing)."""
from __future__ import annotations

import logging
import os
import random
import re
import subprocess
import time
from typing import Any, Callable

log = logging.getLogger("ipb.tools")
MOCK = os.environ.get("IPB_MOCK") == "1"
WIFISYNC = os.environ.get("WIFISYNC_BIN", "/usr/local/bin/wifisync")


def _env(net: bool) -> dict[str, str] | None:
    """Wi-Fi devices are reached through netmuxd's socket when it runs beside usbmuxd."""
    addr = os.environ.get("IPB_NET_ADDR")
    if net and addr:
        return {**os.environ, "USBMUXD_SOCKET_ADDRESS": addr}
    return None


def run(cmd: list[str], timeout: int = 30, net: bool = False) -> tuple[int, str]:
    if MOCK:
        return _mock_run(cmd)
    try:
        p = subprocess.run(cmd, capture_output=True, text=True, timeout=timeout, env=_env(net))
        return p.returncode, (p.stdout + p.stderr).strip()
    except subprocess.TimeoutExpired:
        return 124, "timed out"
    except FileNotFoundError:
        return 127, f"{cmd[0]} is not installed"


def list_devices() -> dict[str, str]:
    """UDID -> 'usb' or 'wifi'. USB wins if a device shows up both ways."""
    found: dict[str, str] = {}
    for flag, transport in (("-n", "wifi"), ("-l", "usb")):
        rc, out = run(["idevice_id", flag], timeout=15, net=(transport == "wifi"))
        if rc == 0:
            for line in out.splitlines():
                udid = line.split()[0].strip() if line.strip() else ""
                if re.fullmatch(r"[0-9A-Fa-f-]{20,}", udid):
                    found[udid] = transport
    return found


def _net(transport: str) -> list[str]:
    return ["-n"] if transport == "wifi" else []


def info(udid: str, transport: str) -> dict[str, Any]:
    out: dict[str, Any] = {}
    for key in ("DeviceName", "ProductType", "ProductVersion", "DeviceClass"):
        rc, val = run(["ideviceinfo", "-u", udid, *_net(transport), "-k", key], timeout=15, net=transport == "wifi")
        if rc == 0 and val and "ERROR" not in val:
            out[key] = val.strip()
    rc, val = run(["ideviceinfo", "-u", udid, *_net(transport), "-q", "com.apple.mobile.backup", "-k", "WillEncrypt"],
                  timeout=15, net=transport == "wifi")
    if rc == 0 and val.strip() in ("true", "false"):
        out["WillEncrypt"] = val.strip() == "true"
    return out


def validate(udid: str, transport: str) -> bool:
    rc, out = run(["idevicepair", "-u", udid, *_net(transport), "validate"], timeout=20, net=transport == "wifi")
    return rc == 0 and "SUCCESS" in out


def pair(udid: str) -> tuple[bool, str]:
    rc, out = run(["idevicepair", "-u", udid, "pair"], timeout=60)
    if rc == 0 and "SUCCESS" in out:
        return True, "Paired"
    if "trust" in out.lower() or "dialog" in out.lower():
        return False, "On the iPhone, tap Trust and enter your passcode, then press Pair again."
    if "passcode" in out.lower() or "locked" in out.lower():
        return False, "Unlock the iPhone, then press Pair again."
    return False, out.splitlines()[-1] if out else "Pairing failed"


def wifi(udid: str, transport: str, action: str) -> tuple[bool, str]:
    rc, out = run([WIFISYNC, udid, action], timeout=20, net=transport == "wifi")
    return rc == 0, out.strip()


def set_encryption(udid: str, transport: str, password: str, on: bool = True) -> tuple[bool, str]:
    rc, out = run(["idevicebackup2", "-u", udid, *_net(transport), "encryption", "on" if on else "off", password],
                  timeout=120, net=transport == "wifi")
    ok = rc == 0 and "ERROR" not in out
    return ok, out.splitlines()[-1] if out else ("Done" if ok else "Failed")


PROGRESS = re.compile(r"(\d{1,3}(?:\.\d+)?)%")


def stream(cmd: list[str], on_line: Callable[[str], None], should_stop: Callable[[], bool]) -> int:
    """Run a long command, feeding each output line to on_line. Returns the exit code."""
    if MOCK:
        return _mock_stream(cmd, on_line, should_stop)
    proc = subprocess.Popen(cmd, stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True, bufsize=1,
                            env=_env("-n" in cmd))
    assert proc.stdout is not None
    buf = ""
    while True:
        ch = proc.stdout.read(1)
        if not ch:
            break
        if ch in "\r\n":
            if buf.strip():
                on_line(buf.strip())
            buf = ""
        else:
            buf += ch
        if should_stop():
            proc.terminate()
            break
    return proc.wait()


# ---------------------------------------------------------------- mock
MOCK_DEVICES = {
    "00008110-000A1B2C3D4E5F01": {"DeviceName": "Alex's iPhone", "ProductType": "iPhone17,1", "ProductVersion": "26.1",
                                  "DeviceClass": "iPhone", "WillEncrypt": True, "transport": "wifi", "paired": True},
    "00008101-000F6E5D4C3B2A02": {"DeviceName": "Sam's iPhone", "ProductType": "iPhone15,4", "ProductVersion": "26.0",
                                  "DeviceClass": "iPhone", "WillEncrypt": False, "transport": "usb", "paired": False},
}


def _mock_run(cmd: list[str]) -> tuple[int, str]:
    name = os.path.basename(cmd[0])
    udid = cmd[cmd.index("-u") + 1] if "-u" in cmd else (cmd[1] if len(cmd) > 1 else None)
    dev = MOCK_DEVICES.get(udid or "", {})
    if name == "idevice_id":
        want = "wifi" if "-n" in cmd else "usb"
        return 0, "\n".join(u for u, d in MOCK_DEVICES.items() if d["transport"] == want)
    if name == "ideviceinfo":
        if "WillEncrypt" in cmd:
            return 0, "true" if dev.get("WillEncrypt") else "false"
        return 0, str(dev.get(cmd[cmd.index("-k") + 1], ""))
    if name == "idevicepair":
        if "pair" in cmd:
            dev["paired"] = True
            return 0, f"SUCCESS: Paired with device {udid}"
        return (0, f"SUCCESS: Validated pairing with device {udid}") if dev.get("paired") else (1, "ERROR: not paired")
    if name == "wifisync":
        if cmd[-1] == "on":
            dev["wifi"] = True
        return 0, "on" if dev.get("wifi") or dev.get("transport") == "wifi" else "off"
    if name == "idevicebackup2" and "encryption" in cmd:
        dev["WillEncrypt"] = cmd[cmd.index("encryption") + 1] == "on"
        return 0, "Backup encryption has been enabled successfully."
    return 1, "unsupported in mock"


def _mock_stream(cmd: list[str], on_line: Callable[[str], None], should_stop: Callable[[], bool]) -> int:
    target = cmd[-1]
    udid = cmd[cmd.index("-u") + 1]
    folder = os.path.join(target, udid)
    os.makedirs(folder, exist_ok=True)
    on_line("Backup directory is \"%s\"" % target)
    on_line("Started \"com.apple.mobilebackup2\" service")
    for pct in range(0, 101, 5):
        if should_stop():
            return 1
        on_line(f"[{'=' * (pct // 5):<20}] {pct}% Finished")
        with open(os.path.join(folder, f"file{pct:03d}.bin"), "wb") as f:
            f.write(os.urandom(random.randint(20_000, 60_000)))
        time.sleep(0.15)
    for fn in ("Info.plist", "Manifest.plist", "Manifest.db", "Status.plist"):
        with open(os.path.join(folder, fn), "w") as f:
            f.write("mock")
    on_line("Backup Successful.")
    return 0
