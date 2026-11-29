# Changelog

## 1.0.1 – 2026-11-29
- Published in the Home Cloud apps repository on GitHub, so Home Assistant can install and update it from there.
- Security: only the Home Assistant sidebar (ingress) can open the app.
- Runs on a python:3.12-slim image (amd64 and aarch64), like the other apps in the repo.

## 1.0.0 – 2026-11-28
- First release
- Sidebar panel (ingress) to control any climate entity: power, temperature, mode, fan, swing, preset
- Supports multiple units, e.g. two zones
- Error code decoding with Gree, Midea/TCL/Bosch, SA generic and common code sets ("auto" shows all meanings)
- Reads errors from an error sensor or from climate attributes
- HA notification and history log when an error appears or clears
- Searchable error-code reference
