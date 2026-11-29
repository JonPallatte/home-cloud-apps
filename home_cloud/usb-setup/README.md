# Adding USB drives to the storage bank

Home Assistant OS doesn't mount USB hard drives for add-ons by itself. This one-time step teaches it to
mount any drive labelled **BANK…** at `/media/<LABEL>`, where Home Cloud and your other apps can use it.

## 1. Prepare each drive (once per drive)

1. Format the drive as **ext4** and give it a label starting with `BANK`, for example `BANK1`, `BANK2`, `BANK-4TB`.
   Every drive needs a different label.
   - On Linux: `sudo mkfs.ext4 -L BANK1 /dev/sdX1`. Check the device name first, because this erases the drive.
   - On Windows/Mac you can use a free partition tool that supports ext4, or boot a Linux live USB.
   - NTFS also works if you'd rather keep the drive readable on Windows. ext4 is faster and more reliable.
   - FAT32 isn't accepted, because it can't hold files over 4 GB (iPhone backups and videos are bigger).

## 2. Install the mount rule (once)

1. Format a USB stick (or a small partition on one) as FAT32 or exFAT and give it the volume label `CONFIG`.
   Copy the `udev` folder from `CONFIG/` here onto the **root** of that stick, so the stick contains
   `udev/80-storagebank-usb.rules` (not `CONFIG/udev/...`).
2. Plug the stick into the Home Assistant machine.
3. **Settings → System → Hardware → ⋮ → Import from USB.**
4. Remove the stick and **reboot the host** (Settings → System → ⋮ → Restart → Reboot system).

## 3. Add the drive to the bank

1. Plug in the BANK drive. It appears in Home Cloud under **Storage bank → New drives found**.
2. Click **Add to bank**. Home Cloud writes a small marker file to the drive and creates a folder
   for every iPhone, iPad and Mac that Find My Tracker knows about.

To grow the bank, add another BANK drive the same way. New device folders go to the drive with the most
free space, and you can move existing device folders onto the new drive from the Storage bank tab.

## Safety notes

- Unplug a bank drive only after stopping the apps that write to it.
- If a drive goes missing, Home Cloud raises an alert. Its device folders stay pointed at the
  missing drive, so nothing gets silently written to the internal disk.
- The bank spreads folders across drives. It does **not** keep two copies, so a failed drive loses the folders on it.
  Keep a second copy of anything irreplaceable.
