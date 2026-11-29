# Changelog

## 1.3.2 – 2026-11-29
- Fix: apps without a web page (Mosquitto, Postgres, voice services) were reported as "running but not responding". They now get a plain connection check.
- Fix: apps with a self-signed HTTPS certificate (Nextcloud) were reported as not responding.
- Health checks follow each app's own web UI link, including its path and HTTP/HTTPS setting.

## 1.3.1 – 2026-11-29
- Examples use neutral names.
- Published in the Home Cloud apps repository on GitHub, so Home Assistant can install and update it from there.

## 1.3.0 – 2026-11-29
- **Migrate & copy.** A new tab moves app data from the internal disk onto a storage bank drive when you get one:
  - **Migrate** (Photos/Immich): bulk copy while Immich runs, pause it, copy the last changes, check every file, point Immich at the drive and start it. If Immich doesn't come back, it's switched back automatically.
  - **Copy once** and **Mirror** (nightly top-up at 03:00) for Nextcloud files and iPhone backups. iPhone backups go into the device's own bank folder, with their dated versions kept as hard links.
  - The original stays on the internal disk until you click **Free up** and type DELETE. **Switch back** returns the app to the original.
  - Shows sizes, free space and a time estimate before you start; refuses drives without a bank marker or without room.
- Alerts for failed jobs and failed nightly top-ups.
- Fixed the USB setup guide: the CONFIG stick needs a partition labelled `CONFIG` with the `udev` folder at its root.

## 1.2.0 – 2026-11-29
- iPhone backups on the dashboard: an "iPhone backups" tile, per-device status under Storage & backups, and alerts when a device hasn't backed up within its limit, a backup failed, encryption is off, or the iPhone Backup add-on stops reporting.
- The iCloud replacement cards now suggest the new iPhone Backup and Calendar & Contacts add-ons.
- The "how close to iCloud" score is updated for the new add-ons.

## 1.1.1 – 2026-11-28
- Fix: opening the add-on from the Home Assistant sidebar showed the locked screen or API errors instead of the app. The ingress check now uses the real connection address and ignores forwarded headers.
- Security: a forged `X-Forwarded-For` header can no longer bypass the sidebar-only / password check.

## 1.1.0 – 2026-11-28
- **Storage bank.** USB drives labelled `BANK…` join one pool. Every person's iPhone, iPad and Mac gets its own folder, `StorageBank/<Person>/<Device>`, created automatically from Find My Tracker's device list (v1.1.0 or later) or added by hand.
- New folders go to the drive with the most free space. To grow the bank, plug in a bigger drive, add it, and move folders onto it: each folder is copied, checked file by file, switched over and caught up.
- "Move everything off" empties a drive before you retire it.
- Safety: a marker file on each drive tells apps a real bank drive from an empty folder, so nothing lands on the internal disk when a drive is unplugged. Missing drives raise an alert.
- Stable paths for apps at `/share/storagebank/<Person>/<Device>`, plus a manifest at `/share/storagebank/bank.json`.
- USB mount rule and setup guide included in `usb-setup/`.
- Solar: electricity now defaults to R0, power shows as "covered by solar", and there's a link to the solar app (`/local_solar`) for ROI.
- The capacity plan uses the bank's real size once drives are added.
- Needs read/write access to `share` and `media` (previously read-only).

## 1.0.0 – 2026-11-28
- First release.
- Overview: health summary with alerts, CPU / memory / temperature, every drive's free space and forecast, last backup, monthly savings.
- iCloud replacement map: shows which iCloud features are replaced, by which add-on, and whether it's working.
- Apps: status, CPU, RAM, response time, 7-day uptime and last backup for every add-on, with Open buttons.
- Storage & backups: 90-day usage history, days-until-full forecast, off-machine backup check, network storage status.
- Capacity plan: hardware fit check, first-import and daily processing time, storage and RAM budget, money, and a weighted iCloud match score.
- Publishes sensor.home_cloud_status, drive-free sensors and sensor.home_cloud_monthly_savings to Home Assistant.
