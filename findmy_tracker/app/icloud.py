"""iCloud / Find My account handling built on pyicloud."""
from __future__ import annotations

import logging
import os
import re
import threading
import time
from typing import Any

from pyicloud import PyiCloudService
from pyicloud.exceptions import (
    PyiCloudAccountLockedException,
    PyiCloudException,
    PyiCloudFailedLoginException,
    PyiCloudNoDevicesException,
)

from . import db

log = logging.getLogger("findmy.icloud")

COOKIE_ROOT = os.path.join(db.DATA_DIR, "icloud_sessions")


def _cookie_dir(apple_id: str) -> str:
    safe = re.sub(r"[^a-zA-Z0-9_.-]", "_", apple_id.lower())
    path = os.path.join(COOKIE_ROOT, safe)
    os.makedirs(path, exist_ok=True)
    os.chmod(path, 0o700)
    return path


def _guess_owner(name: str | None, prs_id: str | None, user_info: dict[str, Any] | None) -> str | None:
    """Work out whose device this is (Family Sharing aware)."""
    info = user_info or {}
    if prs_id:
        member = (info.get("membersInfo") or {}).get(prs_id)
        if member and member.get("firstName"):
            return member["firstName"].strip()
    if name:
        m = re.match(r"^(.+?)[’']s\s", name)
        if m:
            return m.group(1).strip()
    if info.get("firstName"):
        return info["firstName"].strip()
    return None


class Account:
    """One Apple ID. Holds the live pyicloud session and its login state."""

    def __init__(self, apple_id: str):
        self.apple_id = apple_id
        self.api: PyiCloudService | None = None
        self.state = "logged_out"  # logged_out | needs_2fa | ok | error
        self.error: str | None = None
        self.delivery: str | None = None
        self.lock = threading.RLock()

    # -------------------------------------------------------------- login
    def login(self, password: str | None) -> str:
        with self.lock:
            self.error = None
            try:
                self.api = PyiCloudService(
                    self.apple_id,
                    password,
                    cookie_directory=_cookie_dir(self.apple_id),
                    with_family=True,
                    refresh_interval=None,  # we poll ourselves
                    locate=False,
                )
            except PyiCloudAccountLockedException:
                return self._fail("Apple has locked this account. Unlock it at iforgot.apple.com.")
            except PyiCloudFailedLoginException:
                return self._fail("Apple ID or password is incorrect.")
            except PyiCloudException as exc:
                return self._fail(f"Login failed: {exc}")
            except Exception as exc:  # noqa: BLE001
                log.exception("Unexpected login error")
                return self._fail(f"Login failed: {exc}")

            if self.api.requires_2fa or self.api.requires_2sa:
                if self.api.two_factor_delivery_method == "security_key":
                    return self._fail(
                        "This Apple ID uses hardware security keys, which this add-on cannot "
                        "complete. Remove security keys or use another Apple ID."
                    )
                try:
                    self.api.request_2fa_code()
                except Exception as exc:  # noqa: BLE001
                    log.warning("Could not trigger 2FA prompt: %s", exc)
                self.delivery = self.api.two_factor_delivery_method
                self.state = "needs_2fa"
                self._save_status()
                return self.state

            self.state = "ok"
            self._save_status(ok=True)
            return self.state

    def verify_2fa(self, code: str) -> str:
        with self.lock:
            if not self.api or self.state != "needs_2fa":
                return self._fail("No login waiting for a code. Sign in again.")
            try:
                ok = self.api.validate_2fa_code(code.strip())
            except Exception as exc:  # noqa: BLE001
                return self._fail(f"Code check failed: {exc}")
            if not ok:
                self.error = "That code was not accepted. Try again."
                return self.state
            if not self.api.is_trusted_session:
                try:
                    self.api.trust_session()
                except Exception:  # noqa: BLE001
                    pass
            self.state = "ok"
            self.error = None
            self._save_status(ok=True)
            return self.state

    def resume(self) -> None:
        """Re-use stored cookies (and stored password) after a restart."""
        row = db.one("SELECT password FROM accounts WHERE apple_id=?", (self.apple_id,))
        self.login(row["password"] if row else None)
        if self.state == "needs_2fa":
            # Session expired; ask the user instead of hammering Apple.
            self.error = "Apple needs a new verification code. Open Settings to re-verify."
            self._save_status()

    def _fail(self, msg: str) -> str:
        self.state = "error"
        self.error = msg
        self._save_status()
        log.warning("[%s] %s", self.apple_id, msg)
        return self.state

    def _save_status(self, ok: bool = False) -> None:
        if ok:
            db.execute(
                "UPDATE accounts SET status=?, last_error=NULL, last_ok=? WHERE apple_id=?",
                (self.state, int(time.time() * 1000), self.apple_id),
            )
        else:
            db.execute(
                "UPDATE accounts SET status=?, last_error=? WHERE apple_id=?",
                (self.state, self.error, self.apple_id),
            )

    # -------------------------------------------------------------- polling
    def poll(self, locate: bool) -> list[dict[str, Any]]:
        """Return a list of normalised device snapshots."""
        with self.lock:
            if self.state != "ok" or not self.api:
                return []
            try:
                manager = self.api.devices
                manager.refresh(locate=locate)
                if locate:
                    # Apple fills in fresh fixes over a few seconds.
                    time.sleep(8)
                    manager.refresh(locate=False)
            except PyiCloudNoDevicesException:
                return []
            except PyiCloudException as exc:
                msg = str(exc)
                log.warning("[%s] poll failed: %s", self.apple_id, msg)
                if "auth" in msg.lower() or "421" in msg or "450" in msg or "2fa" in msg.lower():
                    self.state = "needs_2fa" if self.api.requires_2fa else "error"
                    self.error = "Session expired. Sign in again in Settings."
                    self._save_status()
                return []

            user_info = dict(manager.user_info or {})
            out = []
            for dev in manager:
                data = dict(dev.data)
                loc = data.get("location") or None
                out.append({
                    "id": data.get("id"),
                    "account": self.apple_id,
                    "name": data.get("name"),
                    "display_name": data.get("deviceDisplayName") or data.get("modelDisplayName"),
                    "device_class": data.get("deviceClass"),
                    "owner_guess": _guess_owner(data.get("name"), data.get("prsId"), user_info),
                    "battery": data.get("batteryLevel"),
                    "battery_status": data.get("batteryStatus"),
                    "location": loc,
                })
            return out


class AccountRegistry:
    def __init__(self) -> None:
        self.accounts: dict[str, Account] = {}
        self.lock = threading.RLock()

    def get(self, apple_id: str) -> Account:
        key = apple_id.strip().lower()
        with self.lock:
            if key not in self.accounts:
                self.accounts[key] = Account(key)
            return self.accounts[key]

    def load_saved(self) -> None:
        for row in db.rows("SELECT apple_id FROM accounts"):
            acc = self.get(row["apple_id"])
            try:
                acc.resume()
            except Exception:  # noqa: BLE001
                log.exception("Resume failed for %s", row["apple_id"])

    def add(self, apple_id: str, password: str, remember: bool) -> Account:
        key = apple_id.strip().lower()
        db.execute(
            "INSERT INTO accounts(apple_id, password, created) VALUES(?, ?, ?) "
            "ON CONFLICT(apple_id) DO UPDATE SET password=excluded.password",
            (key, password if remember else None, int(time.time() * 1000)),
        )
        acc = self.get(key)
        acc.login(password)
        return acc

    def remove(self, apple_id: str) -> None:
        key = apple_id.strip().lower()
        with self.lock:
            acc = self.accounts.pop(key, None)
        if acc and acc.api:
            try:
                acc.api.logout()
            except Exception:  # noqa: BLE001
                pass
        db.execute("DELETE FROM accounts WHERE apple_id=?", (key,))
        cdir = _cookie_dir(key)
        for f in os.listdir(cdir):
            try:
                os.remove(os.path.join(cdir, f))
            except OSError:
                pass

    def status(self) -> list[dict[str, Any]]:
        saved = {r["apple_id"]: r for r in db.rows(
            "SELECT apple_id, status, last_error, last_ok, password IS NOT NULL AS remembered FROM accounts")}
        out = []
        for key, row in saved.items():
            acc = self.accounts.get(key)
            out.append({
                "apple_id": key,
                "state": acc.state if acc else row["status"],
                "error": (acc.error if acc else None) or row["last_error"],
                "last_ok": row["last_ok"],
                "remembered": bool(row["remembered"]),
                "delivery": acc.delivery if acc else None,
            })
        return out


registry = AccountRegistry()
