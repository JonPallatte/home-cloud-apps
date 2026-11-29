# Contributing

Thanks for helping! This repository holds several Home Assistant add-ons, one per folder. The notes below are for **Cudy Sentinel** (`cudy_sentinel/`).

## Run it on your computer (no router needed)

```bash
cd cudy_sentinel
pip install -r requirements.txt
mkdir -p /tmp/sentinel && echo '{"demo_mode": true, "dns_port": 5353}' > /tmp/sentinel/options.json
cd app
SENTINEL_DATA=/tmp/sentinel SENTINEL_MEDIA=/tmp/sentinel/media SENTINEL_DEV=1 SENTINEL_PORTAL_PORT=8080 python3 main.py
```

Open http://localhost:8099. Demo mode simulates a Cudy network with devices, cameras, guests and traffic.
`SENTINEL_DEV=1` skips the sign-in so you can work on the UI.

## Layout

| Path | What |
|---|---|
| `cudy_sentinel/app/main.py` | Start-up and wiring |
| `cudy_sentinel/app/monitor.py` | Polling, devices, alerts, priority |
| `cudy_sentinel/app/dns_shield.py` | DNS filtering |
| `cudy_sentinel/app/alarm.py` | Cameras, motion, clips, alarm panels |
| `cudy_sentinel/app/guest.py` | Guest Wi-Fi and the sign-in page |
| `cudy_sentinel/app/drivers/` | Cudy stock firmware, OpenWrt and demo drivers |
| `cudy_sentinel/app/web.py` | HTTP API |
| `cudy_sentinel/app/static/` | The app (plain JS and CSS, no build step) |

## Screenshots and the in-app guide

Screenshots live in `images/cudy-sentinel/`, and `cudy_sentinel/README.md` uses them by their GitHub address, so they also show inside Home Assistant. The in-app User guide (`app/static/guide.html`) is generated from `cudy_sentinel/README.md`:

```bash
python3 tools/build_guide.py
```

Run it after changing the README or screenshots, and commit the result.

## Releasing an update

Bump `version` in the add-on's `config.yaml` (and `VERSION` in `cudy_sentinel/app/web.py`), add a CHANGELOG entry, and push to `main`. Home Assistant installs that have this repository added will offer the update.

## Pull requests

- One change per pull request, with a short description and a screenshot for UI changes.
- Bump `version` in `cudy_sentinel/config.yaml` and the meta version in `app/web.py`, and add a CHANGELOG entry.
- Keep the iPhone look: system font, iOS spacing, light and dark mode.
- Never commit passwords, router logins, tokens or real MAC addresses.
- `python3 -m pyflakes cudy_sentinel/app/*.py` and `node --check cudy_sentinel/app/static/app.js` should pass.

By contributing you agree your work is released under the GPL-3.0.
