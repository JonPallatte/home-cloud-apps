# Home Cloud

One screen that tells you whether your self-hosted iCloud replacement is healthy, how full your drives are, whether everything is backed up, and how much you're saving.

## Install

1. Add the repository `https://github.com/JonPallatte/home-cloud-apps` under **Settings → Apps → App store → ⋮ → Repositories**.
2. Install **Home Cloud** from *Home Cloud apps*, then **Start**. Updates appear as normal app updates.
3. Turn on **Show in sidebar**.

## Storage bank (USB drives)

Add USB drives to one storage bank, with a folder for each family member's device:

```
/media/BANK1/StorageBank/Alex/iPhone
/media/BANK1/StorageBank/Sam/iPhone
/media/BANK-4TB/StorageBank/Sam/iPad
```

1. One-time setup: install the USB mount rule. See `usb-setup/README.md` in this add-on's folder.
2. Format a drive as ext4 with a label starting `BANK` and plug it in.
3. In **Storage bank**, click **Add to bank**. Folders for every iPhone, iPad and Mac that Find My Tracker knows about are created automatically.
4. To grow the bank, add a bigger BANK drive and use **Move to** (one folder) or **Move everything off** (a whole drive) to shift folders onto it.

Apps should use `/share/storagebank/<Person>/<Device>`, which always points at the right drive, or read `/share/storagebank/bank.json`.

**Why folders and not one big merged drive?** Home Assistant OS doesn't let an add-on build a merged drive that other add-ons can see. A merged drive also stalls completely when a single USB drive hiccups. Spreading whole device folders across drives avoids both problems, and a failed drive only affects the folders stored on it.

**The bank keeps one copy of each file.** Keep a second copy of anything irreplaceable, such as photos.

## Migrate & copy (moving onto a new drive)

Until a bank drive is added, apps keep their data on the internal disk. Once a drive is in the bank:

| Data | Options | What happens |
|---|---|---|
| Photos (Immich) | Migrate, Copy, Mirror | Migrate copies while Immich runs, pauses it for the last changes, checks the copy, changes Immich's `data_location` to `/media/<DRIVE>/StorageBank/_apps/photos` and starts it. If it doesn't start, the old setting is put back. |
| Files (Nextcloud) | Copy, Mirror | Nextcloud stores its data path in its database, so Home Cloud doesn't switch it. Use the copy as Nextcloud **External storage** (Local, path `/media/<DRIVE>/StorageBank/_apps/files`). |
| iPhone backups | Copy, Mirror | Copied into the device's bank folder (`…/<Person>/<Device>/iPhone Backup`), hard-linked versions kept. Then choose that folder for the iPhone in the iPhone Backup app. |

- Checks: the drive must be a joined bank drive, online, with its marker file, and have room for the data plus 5% and 5 GB.
- "Every file, with checksums" reads both copies in full; on a USB hard drive allow roughly 2× the copy time.
- Mirror tops up at 03:00 each night. Files you delete are **not** deleted from the mirror.
- The original is never deleted automatically. **Free up** asks you to type DELETE and refuses while the app still uses the original.
- **Switch back** points Immich at the original again (photos added after the switch stay on the drive).

## What each tab does

- **Overview**: one health line with anything that needs fixing, live CPU, memory and drive tiles, and a card for each iCloud feature showing which add-on replaces it.
- **Apps**: every add-on's status, resource use, response time, 7-day uptime and last backup.
- **Storage bank**: drives in the bank, new drives waiting to be added, every person's device folders with their size and drive, and folder moves with progress.
- **Storage & backups**: drive usage over 90 days, a "full in" forecast once it has a few days of readings, and whether a backup exists off this machine.
- **Capacity plan**: enter your library size and it calculates first-import time, daily processing, storage and RAM use, money saved, and how closely the setup matches iCloud. All assumptions are shown.
- **Settings**: subscriptions you're replacing, power cost, alert thresholds, and an optional Immich API key for library counts.

## Permissions and why

| Permission | Used for |
|---|---|
| `hassio_api` with `manager` role | Reading add-on status and stats, backups, host disk info and network storage. Home Cloud only reads; it never starts, stops or changes anything. The `manager` role is needed to read other add-ons' stats. |
| `homeassistant_api` | Publishing the `sensor.home_cloud_*` sensors so you can build notifications. |
| `share`, `media` (read/write), `backup` (read-only) | Measuring drives, creating the storage bank's device folders and moving them between drives. Home Cloud only writes inside `StorageBank` folders, its marker file on bank drives, and `/share/storagebank`. |

It is only reachable through the Home Assistant sidebar (ingress), so your Home Assistant login protects it.

## Sensors for automations

- `sensor.home_cloud_status`: `ok`, `warning` or `critical`, with the list of alerts as an attribute.
- `sensor.home_cloud_<drive>_free`: free GB per drive.
- `sensor.home_cloud_monthly_savings`: total of the subscriptions you've marked cancelled.

Example: notify your phone when status becomes `critical`.

## Health checks

Each add-on is checked every minute by calling its web port on Home Assistant's internal network. If an app needs a specific URL, it can be overridden later; most work automatically.
