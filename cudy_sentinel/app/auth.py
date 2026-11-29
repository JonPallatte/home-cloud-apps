"""Direct-link sign-in: a simple password plus Face ID / Touch ID passkeys."""

from __future__ import annotations

import base64
import hashlib
import hmac
import json
import logging
import secrets
import time
from typing import Any

from webauthn import (generate_authentication_options, generate_registration_options, options_to_json,
                      verify_authentication_response, verify_registration_response)
from webauthn.helpers.structs import (AuthenticatorSelectionCriteria, PublicKeyCredentialDescriptor,
                                      ResidentKeyRequirement, UserVerificationRequirement)

_LOGGER = logging.getLogger(__name__)

MAX_SESSION_DAYS = 30


def b64u(data: bytes) -> str:
    return base64.urlsafe_b64encode(data).rstrip(b"=").decode()


def b64u_dec(text: str) -> bytes:
    return base64.urlsafe_b64decode(text + "=" * (-len(text) % 4))


def _hash_pw(password: str, salt: bytes | None = None) -> str:
    salt = salt or secrets.token_bytes(16)
    digest = hashlib.scrypt(password.encode(), salt=salt, n=2 ** 14, r=8, p=1, dklen=32)
    return f"scrypt${b64u(salt)}${b64u(digest)}"


def _check_pw(password: str, stored: str) -> bool:
    try:
        _, salt, digest = stored.split("$")
        return hmac.compare_digest(_hash_pw(password, b64u_dec(salt)).split("$")[2], digest)
    except ValueError:
        return False


class Auth:
    def __init__(self, store, bootstrap_password: str | None, hostname: str, port: int) -> None:
        self.store = store
        self.hostname = hostname
        self.port = port
        a = store.state.setdefault("auth", {})
        a.setdefault("passkeys", [])
        a.setdefault("sessions", {})
        a.setdefault("user_id", b64u(secrets.token_bytes(16)))
        a.setdefault("lock_after_minutes", 60)
        if bootstrap_password and not a.get("password_hash"):
            a["password_hash"] = _hash_pw(bootstrap_password)
            store.save()
        self._challenges: dict[str, tuple[str, float]] = {}   # challenge(b64u) -> (purpose, expiry)
        self._fails: dict[str, list[float]] = {}

    @property
    def a(self) -> dict[str, Any]:
        return self.store.state["auth"]

    @property
    def rp_id(self) -> str:
        return self.hostname

    def origins(self) -> list[str]:
        port = "" if self.port == 443 else f":{self.port}"
        return [f"https://{self.hostname}{port}"]

    @property
    def enabled(self) -> bool:
        return bool(self.a.get("password_hash"))

    # -- password -------------------------------------------------------------
    def set_password(self, password: str) -> None:
        if len(password) < 4:
            raise ValueError("Use at least 4 characters")
        self.a["password_hash"] = _hash_pw(password)
        self.a["sessions"] = {}   # sign everyone out
        self.store.save()

    def disable(self) -> None:
        self.a["password_hash"] = None
        self.a["sessions"] = {}
        self.store.save()

    def throttled(self, ip: str) -> bool:
        now = time.time()
        recent = [t for t in self._fails.get(ip, []) if now - t < 300]
        self._fails[ip] = recent
        return len(recent) >= 6

    def check_password(self, password: str, ip: str) -> bool:
        if self.throttled(ip) or not self.enabled:
            return False
        ok = _check_pw(password, self.a["password_hash"])
        if not ok:
            self._fails.setdefault(ip, []).append(time.time())
        return ok

    # -- sessions -------------------------------------------------------------
    def new_session(self, device: str, method: str) -> str:
        token = secrets.token_urlsafe(32)
        key = hashlib.sha256(token.encode()).hexdigest()
        now = time.time()
        self.a["sessions"][key] = {"created": now, "last": now, "device": device[:120], "method": method}
        # keep the newest 20
        if len(self.a["sessions"]) > 20:
            for k in sorted(self.a["sessions"], key=lambda k: self.a["sessions"][k]["last"])[:-20]:
                self.a["sessions"].pop(k, None)
        self.store.save()
        return token

    def valid(self, token: str | None) -> bool:
        if not token or not self.enabled:
            return False
        key = hashlib.sha256(token.encode()).hexdigest()
        sess = self.a["sessions"].get(key)
        if not sess:
            return False
        now = time.time()
        idle = float(self.a.get("lock_after_minutes", 60)) * 60
        if now - sess["created"] > MAX_SESSION_DAYS * 86400 or (idle > 0 and now - sess["last"] > idle):
            self.a["sessions"].pop(key, None)
            return False
        if now - sess["last"] > 30:
            sess["last"] = now
        return True

    def end_session(self, token: str | None) -> None:
        if token:
            self.a["sessions"].pop(hashlib.sha256(token.encode()).hexdigest(), None)
            self.store.save()

    def sign_out_everywhere(self) -> None:
        self.a["sessions"] = {}
        self.store.save()

    # -- passkeys (Face ID) -----------------------------------------------------
    def _challenge(self, purpose: str) -> bytes:
        now = time.time()
        self._challenges = {k: v for k, v in self._challenges.items() if v[1] > now}
        ch = secrets.token_bytes(32)
        self._challenges[b64u(ch)] = (purpose, now + 300)
        return ch

    def _take_challenge(self, credential: dict[str, Any], purpose: str) -> bytes:
        client = json.loads(b64u_dec(credential["response"]["clientDataJSON"]))
        ch = client.get("challenge", "")
        entry = self._challenges.pop(ch, None)
        if not entry or entry[0] != purpose or entry[1] < time.time():
            raise ValueError("This sign-in request expired. Try again.")
        return b64u_dec(ch)

    def registration_options(self, device_name: str) -> str:
        opts = generate_registration_options(
            rp_id=self.rp_id, rp_name="Cudy Sentinel", user_name="owner", user_display_name="Cudy Sentinel owner",
            user_id=b64u_dec(self.a["user_id"]), challenge=self._challenge("register"),
            authenticator_selection=AuthenticatorSelectionCriteria(
                resident_key=ResidentKeyRequirement.REQUIRED, user_verification=UserVerificationRequirement.REQUIRED),
            exclude_credentials=[PublicKeyCredentialDescriptor(id=b64u_dec(p["id"])) for p in self.a["passkeys"]],
        )
        return options_to_json(opts)

    def register(self, credential: dict[str, Any], device_name: str) -> dict[str, Any]:
        challenge = self._take_challenge(credential, "register")
        v = verify_registration_response(credential=credential, expected_challenge=challenge,
                                         expected_rp_id=self.rp_id, expected_origin=self.origins(),
                                         require_user_verification=True)
        pk = {"id": b64u(v.credential_id), "public_key": b64u(v.credential_public_key),
              "sign_count": v.sign_count, "name": device_name[:60] or "iPhone", "created": time.time(), "last_used": None}
        self.a["passkeys"] = [p for p in self.a["passkeys"] if p["id"] != pk["id"]] + [pk]
        self.store.save()
        return {k: pk[k] for k in ("id", "name", "created")}

    def authentication_options(self) -> str:
        opts = generate_authentication_options(
            rp_id=self.rp_id, challenge=self._challenge("login"),
            user_verification=UserVerificationRequirement.REQUIRED,
            allow_credentials=[PublicKeyCredentialDescriptor(id=b64u_dec(p["id"])) for p in self.a["passkeys"]],
        )
        return options_to_json(opts)

    def authenticate(self, credential: dict[str, Any], ip: str) -> bool:
        if self.throttled(ip):
            return False
        challenge = self._take_challenge(credential, "login")
        pk = next((p for p in self.a["passkeys"] if p["id"] == credential.get("id")), None)
        if pk is None:
            self._fails.setdefault(ip, []).append(time.time())
            return False
        v = verify_authentication_response(credential=credential, expected_challenge=challenge,
                                           expected_rp_id=self.rp_id, expected_origin=self.origins(),
                                           credential_public_key=b64u_dec(pk["public_key"]),
                                           credential_current_sign_count=pk.get("sign_count", 0),
                                           require_user_verification=True)
        pk["sign_count"] = v.new_sign_count
        pk["last_used"] = time.time()
        self.store.save()
        return True

    def remove_passkey(self, pid: str) -> None:
        self.a["passkeys"] = [p for p in self.a["passkeys"] if p["id"] != pid]
        self.store.save()

    def public(self) -> dict[str, Any]:
        return {
            "enabled": self.enabled,
            "lock_after_minutes": self.a.get("lock_after_minutes", 60),
            "passkeys": [{"id": p["id"], "name": p["name"], "created": p["created"], "last_used": p.get("last_used")}
                         for p in self.a["passkeys"]],
            "sessions": len(self.a["sessions"]),
        }
