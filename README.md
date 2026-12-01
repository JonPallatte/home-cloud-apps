# Jon Pallatte's Home Assistant apps

Self-hosted replacements for iCloud features, network security for Cudy routers, aircon control, solar and battery dashboards, solar readings in Apple Home, aquarium monitoring, detailed weather, and web hosting for client websites, running as Home Assistant apps (add-ons) on your own hardware.

[![Add this repository to your Home Assistant](https://my.home-assistant.io/badges/supervisor_add_addon_repository.svg)](https://my.home-assistant.io/redirect/supervisor_add_addon_repository/?repository_url=https%3A%2F%2Fgithub.com%2FJonPallatte%2Fhome-cloud-apps)

| App | Version | What it does |
|---|---|---|
| [Home Cloud](home_cloud) | 1.3.2 | One dashboard for the whole setup: app health, storage, backups, a USB storage bank with a folder per device, migrate & copy to new drives, capacity planning and savings. |
| [Find My Tracker](findmy_tracker) | 1.1.2 | Signs in to iCloud and shows where your family's Apple devices are on a map, with up to two years of history. |
| [iPhone Backup](iphone_backup) | 1.0.3 | Full encrypted iPhone backups over USB or Wi-Fi, nightly, with dated versions and restore. |
| [Calendar & Contacts](radicale) | 1.0.1 | CalDAV / CardDAV server (Radicale) for iPhone and Mac calendars and contacts, with a shared family account. |
| [Cudy Sentinel](cudy_sentinel) | 0.8.1 | Security, privacy and control for Cudy routers: Wireshark-style traffic inspector and packet capture, a leak finder for TVs that share what you watch, ad and app blocking, usage tracker, home network map, camera alarm, guest Wi-Fi codes, VPNs per device and ISP switching. |
| [MBO Aircon Control](mbo_aircon) | 1.0.1 | Control your WiFi aircon(s) from the sidebar and decode MBO / rebadged split error codes, with alerts and an error history. |
| [HomeHost](homehost_panel) | 0.1.2 | Web hosting panel (a mini cPanel): an isolated WordPress server per client with domains, SSL, files, database, backups, staging, SFTP, email and a client portal. |
| [Power Dashboard](power_dashboard) | 4.3.2 | Solar and battery dashboard for a Luxpower inverter with Hubble batteries: live flow, generation forecast, load automation, load-shedding alerts and payback tracking. |
| [Solar](solar) | 1.20.1 | The most complete solar and battery dashboard: decoded Luxpower fault and warning codes, event log, usage, clipping and battery history, per-appliance usage, EPS overload shutoff, generator fuel tracking and an API for the Solar iOS app. ([version history](docs/solar-version-history.md)) |
| [Solar Matter Bridge](solar_matter_bridge) | 1.0.2 | Shows solar PV power, battery charge and house load in Apple Home over Matter, with live tiles and a pairing QR code in the sidebar. |
| [Fish Monitor](fish_monitor) | 1.0.1 | Discus aquarium water parameters (temperature, pH, ORP, TDS, EC, salt) with safe-range colouring and trends, plus a camera-based activity level. |
| [Weather](weather_detailed) | 1.0.1 | Apple Weather-style forecast with hourly and 10-day views, air quality, a year of history, and `sensor.weather_app_*` entities for automations. |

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

### Cudy Sentinel

| Overview | Traffic inspector | Privacy report | Home map |
|---|---|---|---|
| ![Overview](images/cudy-sentinel/overview.png) | ![Traffic inspector](images/cudy-sentinel/traffic-tv.png) | ![Privacy report](images/cudy-sentinel/privacy-report.png) | ![Home map](images/cudy-sentinel/map.png) |
| **Alarm & cameras** | **Usage tracker** | **Guest Wi-Fi** | **Leak finder** |
| ![Alarm](images/cudy-sentinel/alarm.png) | ![Usage](images/cudy-sentinel/usage.png) | ![Guest Wi-Fi](images/cudy-sentinel/guest.png) | ![Leaks](images/cudy-sentinel/leaks.png) |

All Cudy Sentinel screens, with a feature-by-feature tour: [cudy_sentinel/README.md](cudy_sentinel/README.md).

### MBO Aircon Control

| Units | Error codes |
|---|---|
| ![MBO Aircon Control](images/mbo-aircon.png) | ![Aircon error codes](images/mbo-aircon-error-codes.png) |

### HomeHost

| Dashboard | Client site |
|---|---|
| ![HomeHost dashboard](images/homehost-dashboard.png) | ![HomeHost site overview](images/homehost-site.png) |
| **File manager** | **Backups** |
| ![HomeHost files](images/homehost-files.png) | ![HomeHost backups](images/homehost-backups.png) |

More screens, including email, the new-site wizard and the client portal on a phone: [homehost_panel/README.md](homehost_panel/README.md).

### Power Dashboard

| Overview | Battery & flow | Loads & automation |
|---|---|---|
| ![Power Dashboard overview](images/power-dashboard-overview.png) | ![Battery and flow](images/power-dashboard-battery-flow.png) | ![Loads and automation](images/power-dashboard-loads.png) |

### Solar

| Overview | Battery & flow | Loads & automation |
|---|---|---|
| ![Solar overview](images/solar-overview.png) | ![Solar battery and flow](images/solar-battery-flow.png) | ![Solar loads and automation](images/solar-loads.png) |

### Fish Monitor

| Water parameters | Activity level |
|---|---|
| ![Fish Monitor](images/fish-monitor.png) | ![Fish Monitor activity](images/fish-monitor-activity.png) |

### Weather

| Now | Past year |
|---|---|
| ![Weather](images/weather.png) | ![Weather history](images/weather-history.png) |

### Solar Matter Bridge

| Live readings | Pairing |
|---|---|
| ![Solar Matter Bridge](images/solar-matter-bridge.png) | ![Solar Matter Bridge pairing](images/solar-matter-bridge-pairing.png) |

## Other apps

These apps aren't Home Assistant apps, so they don't appear in the Home Assistant App store. Each folder has its own README with build steps.

| App | Version | What it does |
|---|---|---|
| [VoIP Phone](apps/voip-phone-ios) | 1.0.0 (build 1) | iPhone SIP softphone with CallKit. Codecs switch automatically between Wi-Fi (HD Opus/G.722) and mobile data (low-bitrate Opus, G.729). |
| [Solar iOS](apps/solar-ios) | 1.1.0 | Read-only iPhone companion for the Solar app: live dashboard, history charts and the event log. SwiftUI source files; see its README for the Xcode setup. |

![VoIP Phone](images/voip-phone.png)

*VoIP Phone screens are a UI preview with demo data, not a capture from a device.*

## Install

1. Tap **Add repository** above, or in Home Assistant go to **Settings → Apps → App store**, open the **⋮** menu and choose **Repositories**.
2. Add `https://github.com/JonPallatte/home-cloud-apps` and close the dialog.
3. The apps appear in the store under **Jon Pallatte's Home Assistant apps**. Install, configure and start them as usual.

Each app has its own `DOCS.md` (shown on its Documentation tab) and `CHANGELOG.md`.

## Updates

Home Assistant checks this repository for new versions automatically. When an app's `version` in its `config.yaml` goes up, an **Update** button appears for it under **Settings → Apps**. To check straight away, open the App store's **⋮** menu and choose **Check for updates**.

## Moving an app from a local folder to this repository

If you installed an app by copying its folder into `/addons`, Home Assistant treats the version from this repository as a separate app with its own storage.

**HomeHost:** if the local copy has no sites yet, just uninstall it, delete `/addons/homehost_panel`, then install HomeHost from this repository and turn its Protection mode off. If it already has sites, take a backup of each site, download them, and use **Import archive** on the new install.

**Power Dashboard:** in the old copy go to **System → Backup & restore → Export backup**, stop it, install Power Dashboard from this repository, then use **Restore from backup** in the new one. Uninstall the old copy once your figures look right.

For Cudy Sentinel:

1. In the old (local) Cudy Sentinel, go to **Settings → Download a backup**.
2. **Stop** the old app. Both use the same network ports, so only one can run at a time.
3. Install Cudy Sentinel from this repository and start it.
4. In the new one, go to **Settings → Restore from a backup** and choose the file. It restarts with your routers, rules, passkeys and history back. Camera clips are in Home Assistant's media folder and carry over by themselves.
5. Once you're happy, uninstall the local app and delete its folder from `/addons`.

The backup contains the app's security keys, so keep the file somewhere private.

## Contributing

Issues and pull requests are welcome. See [CONTRIBUTING.md](CONTRIBUTING.md).

Built for Home Assistant OS on amd64 and aarch64. These apps are personal projects, provided as-is.

Cudy Sentinel is GPL-3.0 (see its folder). Cudy is a trademark of its owner; Cudy Sentinel is independent and not affiliated with Cudy.
