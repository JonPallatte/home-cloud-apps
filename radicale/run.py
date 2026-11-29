"""Calendar & Contacts add-on: writes Radicale's config and users, then starts Radicale."""
import json
import logging
import os
import re
import sys

import bcrypt

DATA = os.environ.get("DATA_DIR", "/data")
COLLECTIONS = os.path.join(DATA, "collections")
USERS_FILE = os.path.join(DATA, "users")
CONFIG_FILE = os.path.join(DATA, "radicale.conf")
PORT = int(os.environ.get("RADICALE_PORT", "5232"))

logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(message)s")
log = logging.getLogger("calendar-contacts")


def options() -> dict:
    try:
        with open(os.path.join(DATA, "options.json"), encoding="utf-8") as f:
            return json.load(f)
    except (OSError, ValueError):
        return {}


def valid_user(name: str) -> bool:
    return bool(re.fullmatch(r"[A-Za-z0-9._-]{1,40}", name or ""))


def ensure_collection(user: str, name: str, props: dict) -> None:
    path = os.path.join(COLLECTIONS, "collection-root", user, name)
    if os.path.exists(os.path.join(path, ".Radicale.props")):
        return
    os.makedirs(path, exist_ok=True)
    with open(os.path.join(path, ".Radicale.props"), "w", encoding="utf-8") as f:
        json.dump(props, f)
    log.info("Created %s/%s", user, name)


def main() -> None:
    opts = options()
    users = [u for u in opts.get("users", []) if u.get("username")]
    shared = opts.get("shared_account") or {}
    if shared.get("username") and shared.get("password"):
        users.append({**shared, "_shared": True})
    if not users:
        log.error("Add at least one user in the add-on Configuration tab, then restart.")
        sys.exit(1)

    lines, seen = [], set()
    for u in users:
        name, pw = str(u.get("username", "")).strip(), str(u.get("password", ""))
        if not valid_user(name):
            log.error("Skipping user %r: use letters, numbers, dot, dash or underscore only", name)
            continue
        if len(pw) < 8:
            log.error("Skipping user %s: password must be at least 8 characters", name)
            continue
        if name.lower() in seen:
            continue
        seen.add(name.lower())
        lines.append(f"{name}:{bcrypt.hashpw(pw.encode(), bcrypt.gensalt()).decode()}")
        color = "#30d158ff" if u.get("_shared") else "#257de0ff"
        ensure_collection(name, "calendar", {
            "tag": "VCALENDAR", "D:displayname": "Family" if u.get("_shared") else "Calendar",
            "C:supported-calendar-component-set": "VEVENT,VTODO", "ICAL:calendar-color": color})
        ensure_collection(name, "contacts", {
            "tag": "VADDRESSBOOK", "D:displayname": "Family contacts" if u.get("_shared") else "Contacts"})
    if not lines:
        sys.exit(1)

    tmp = USERS_FILE + ".tmp"
    with open(tmp, "w", encoding="utf-8") as f:
        f.write("\n".join(lines) + "\n")
    os.chmod(tmp, 0o600)
    os.replace(tmp, USERS_FILE)

    with open(CONFIG_FILE, "w", encoding="utf-8") as f:
        f.write(f"""[server]
hosts = 0.0.0.0:{PORT}
max_connections = 20
max_content_length = 100000000
timeout = 60

[auth]
type = htpasswd
htpasswd_filename = {USERS_FILE}
htpasswd_encryption = bcrypt
delay = 2

[rights]
type = owner_only

[storage]
filesystem_folder = {COLLECTIONS}

[web]
type = internal

[logging]
level = {opts.get('log_level', 'info')}
mask_passwords = True
""")
    log.info("Starting Radicale for %d account(s) on port %d", len(lines), PORT)
    os.execvp(sys.executable, [sys.executable, "-m", "radicale", "--config", CONFIG_FILE])


if __name__ == "__main__":
    main()
