# iPhone Backup

Full iPhone and iPad backups on your own hardware, replacing iCloud Backup. Backups use Apple's own backup format (the same as Finder and iTunes) and are stored in each device's folder in the Home Cloud storage bank.

![iPhone Backup with one iPhone backed up over Wi-Fi and one waiting to pair (demo data)](../images/iphone-backup.png)

## Install

1. In Home Assistant go to **Settings → Apps → App store → ⋮ → Repositories** and add
   `https://github.com/JonPallatte/home-cloud-apps` (once for all Home Cloud apps).
2. Find **iPhone Backup** in the store under *Home Cloud apps*, click **Install** (the first build takes a few minutes), then **Start**.
3. Turn on **Show in sidebar**.

## Before you start

- Home Cloud 1.1.0 or later with at least one drive in the **storage bank**.
- A USB cable to connect each iPhone to the Home Assistant machine **once** for pairing.

## Set up an iPhone

1. Plug the iPhone into the Home Assistant machine and unlock it.
2. Open **iPhone Backup** in the sidebar. The phone appears within a minute.
3. Press **Pair**, then on the iPhone tap **Trust** and enter its passcode.
4. Check the **Folder**. It's picked automatically when the name matches (e.g. *Alex's iPhone* → `Alex/iPhone`).
5. Press **Turn on** next to *Not encrypted* and choose a backup password. **Write the password down**: encrypted backups can't be restored without it. Encryption is what makes the backup include saved passwords, Health data and Wi-Fi settings.
6. Optional: **Wi-Fi → Turn on** so it can back up at night without the cable.
7. Press **Back up now**. The first backup copies everything and can take a while; later backups only copy what changed.

## When backups happen

- **Plugged in by USB:** straight away, if the last backup is older than the minimum gap (20 hours by default).
- **Over Wi-Fi:** during the nightly window (01:00–05:00 by default) when the iPhone is on the same network. Leaving it on charge overnight helps.
- One device at a time, to go easy on the CPU and the drives.

## Wi-Fi backups are experimental

Wi-Fi uses **netmuxd**, an open-source replacement for Apple's device service, to find iPhones on the network. It works with many iOS versions, but Apple changes these protocols without notice. If Wi-Fi backups stop working:

- switch the add-on's **muxer** option to `usbmuxd` (USB only, the most proven option), and
- back up by plugging the iPhone in, e.g. a cable from the Home Assistant machine to a bedside charger spot.

## Restoring

1. On the iPhone you're restoring to: **Settings → [your name] → Find My → turn off Find My iPhone**.
2. Connect it by USB and unlock it.
3. Press **Restore…**, choose which backup to restore from (it can be another device's, for example when moving to a new iPhone), enter the backup password, and type `RESTORE`.
4. The iPhone restarts when done. Apps then re-download from the App Store.

You can also copy `current/<UDID>` onto a Mac or PC and restore it with Finder or iTunes. The format is the same.

## Where files go

```
/media/<DRIVE>/StorageBank/<Person>/<Device>/iPhone Backup/
    current/<UDID>/                      latest backup
    versions/2026-11-29_0130/<UDID>/      dated copies
```

## Options

| Option | Meaning |
|---|---|
| `muxer` | `both` (default: usbmuxd for USB and pairing, netmuxd for Wi-Fi), `netmuxd` only, or `usbmuxd` (USB only). |
| `log_level` | `debug` shows device-service messages when troubleshooting. |

## Security

- The add-on uses host networking so it can find iPhones on Wi-Fi. Its web port only accepts requests from the Home Assistant sidebar.
- Pairing records (which let this machine talk to your iPhones) are stored in the add-on's private `/data` folder and included in Home Assistant backups. Use **Forget** plus *Settings → General → Transfer or Reset → Reset Location & Privacy* on the iPhone to revoke trust.
- The backup password is never stored. You type it when turning on encryption and when restoring.
