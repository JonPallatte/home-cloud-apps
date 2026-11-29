# Changelog

## 1.0.3 – 2026-11-29
- Examples and demo data use neutral names.
- Published in the Home Cloud apps repository on GitHub, so Home Assistant can install and update it from there.

## 1.0.2 – 2026-11-29
- Fix: a new iPhone plugged in by USB wasn't detected, because netmuxd only lists phones that are already paired. The new default `muxer: both` runs usbmuxd for USB (it pairs new phones) with netmuxd beside it for Wi-Fi.
- The device service status now shows each service separately.

## 1.0.1 – 2026-11-29
- Fix: install failed with `apt-get: not found`. Home Assistant built the add-on on its Alpine base image instead of Debian. The Dockerfile now names its Debian base directly and detects the CPU type itself.

## 1.0.0 – 2026-11-29
- First release.
- Full iPhone/iPad backups (the same format Finder and iTunes make) into each device's storage bank folder: `StorageBank/<Person>/<Device>/iPhone Backup/`.
- Pair over USB from the web page. Folders are matched automatically from the device name (e.g. "Alex's iPhone" → Alex/iPhone).
- Backs up when an iPhone is plugged in, and nightly over home Wi-Fi (experimental) in a time window you choose.
- Encrypted backups (include passwords, Health and Wi-Fi settings), with a password you choose.
- Keeps dated copies. Unchanged files are shared between copies, so each copy only costs what changed.
- Restore over USB, to the same or a new iPhone.
- Writes `/share/iphone_backup/status.json` for the Home Cloud dashboard.
- Refuses to write when the bank drive's marker is missing, so nothing lands on the internal disk by accident.
