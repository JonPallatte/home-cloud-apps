# Home Cloud apps for Home Assistant

Self-hosted replacements for iCloud features, running as Home Assistant apps (add-ons) on your own hardware.

| App | Version | What it does |
|---|---|---|
| [Home Cloud](home_cloud) | 1.3.1 | One dashboard for the whole setup: app health, storage, backups, a USB storage bank with a folder per device, migrate & copy to new drives, capacity planning and savings. |
| [Find My Tracker](findmy_tracker) | 1.1.2 | Signs in to iCloud and shows where your family's Apple devices are on a map, with up to two years of history. |
| [iPhone Backup](iphone_backup) | 1.0.3 | Full encrypted iPhone backups over USB or Wi-Fi, nightly, with dated versions and restore. |
| [Calendar & Contacts](radicale) | 1.0.1 | CalDAV / CardDAV server (Radicale) for iPhone and Mac calendars and contacts, with a shared family account. |

## Screenshots

All screenshots use demo data.

| Home Cloud | Migrate & copy |
|---|---|
| ![Home Cloud overview](images/home-cloud-overview.png) | ![Migrate & copy](images/home-cloud-migrate.png) |
| **Storage bank** | **Capacity plan** |
| ![Storage bank](images/home-cloud-storage-bank.png) | ![Capacity plan](images/home-cloud-capacity-plan.png) |
| **Find My Tracker** | **iPhone Backup** |
| ![Find My Tracker](images/findmy-tracker.png) | ![iPhone Backup](images/iphone-backup.png) |
| **Calendar & Contacts** | **Apps health** |
| ![Calendar & Contacts](images/calendar-contacts.png) | ![Apps](images/home-cloud-apps.png) |

## Install

1. In Home Assistant go to **Settings → Apps → App store**, open the **⋮** menu and choose **Repositories**.
2. Add `https://github.com/JonPallatte/home-cloud-apps` and close the dialog.
3. The apps appear in the store under **Home Cloud apps**. Install, configure and start them as usual.

Each app has its own `DOCS.md` (shown on its Documentation tab) and `CHANGELOG.md`.

## Updates

Home Assistant checks this repository for new versions automatically. When an app's `version` in its `config.yaml` goes up, an **Update** button appears for it under **Settings → Apps**. To check straight away, open the App store's **⋮** menu and choose **Check for updates**.

Built for Home Assistant OS on amd64 and aarch64. These apps are personal projects, provided as-is.
