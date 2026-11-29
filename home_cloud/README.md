# Home Cloud

One screen that tells you whether your self-hosted iCloud replacement is healthy, how full your drives are, whether everything is backed up, and how much you're saving.

![Home Cloud overview: alerts, CPU, memory, storage bank, backups and iCloud replacement status (demo data)](../images/home-cloud-overview.png)

![Storage bank: drives and a folder per person and device (demo data)](../images/home-cloud-storage-bank.png)

![Migrate & copy: photos moved to a bank drive, Nextcloud mirrored nightly (demo data)](../images/home-cloud-migrate.png)

## Install

1. In Home Assistant go to **Settings → Apps → App store → ⋮ → Repositories** and add
   `https://github.com/JonPallatte/home-cloud-apps` (once for all Home Cloud apps).
2. Find **Home Cloud** in the store under *Home Cloud apps*, click **Install** (the first build takes a few minutes), then **Start**.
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
