# Find My Tracker

See where you and your partner are right now, how far apart you are, and look back over up to two years of location history for your Apple devices.

![Find My Tracker showing two people, their devices and battery levels on a map (demo data)](../images/findmy-tracker.png)

## Install

1. In Home Assistant go to **Settings → Apps → App store → ⋮ → Repositories** and add
   `https://github.com/JonPallatte/home-cloud-apps` (once for all Home Cloud apps).
2. Find **Find My Tracker** in the store under *Home Cloud apps*, click **Install** (the first build takes a few minutes), then **Start**.
3. Turn on **Show in sidebar**, open **Find My** → **Settings** → **Add Apple ID**.

## Signing in to iCloud

- Enter your Apple ID and password. Apple then shows a sign-in prompt on your iPhone/Mac: tap **Allow**, then type the 6-digit code into the add-on.
- Repeat for your wife's Apple ID (she approves on her own iPhone). If you are both in the same **Family Sharing** group, her devices may also appear under your Apple ID, but adding both accounts is more reliable.
- Devices must have **Find My** switched on (Settings → your name → Find My → Find My iPhone, plus **Send Last Location**).
- If you use **Advanced Data Protection**, enable **Access iCloud Data on the Web** (Settings → your name → iCloud).
- Apple IDs protected by **hardware security keys** cannot be signed in by third-party tools.
- Apple expires trusted web sessions roughly every two months. When that happens the account shows **Needs code**; tap **Sign in again** and enter the new code.

## Privacy and security

- Everything stays on your Home Assistant machine, in the add-on's `/data` folder.
- "Remember password" stores the Apple ID password in the add-on's database so it can re-sign in after a restart. Untick it if you prefer to type it each time Apple asks.
- Home Assistant backups of this add-on include the location history and stored password. Keep backups somewhere private.
- Only use this with devices of people who have agreed to be tracked.

## Options

| Option | Meaning |
|---|---|
| `app_password` | Only needed if you map port 8099 for direct access outside the HA sidebar. Leave blank otherwise. |
| `log_level` | `info` by default; `debug` for troubleshooting. |

Tracking settings (check interval, fresh-location requests, retention, address lookups) are in the app's own **Settings** tab.

## Battery and accuracy

With **Ask devices for a fresh location** on, each check asks Apple to locate every device, as the iCloud website does. Every 5 minutes is a good balance; go to 10–15 minutes if you notice battery drain. With it off, you get whatever location the device last reported to Apple.

## Storage

Each device stores at most one point per check. Two people with a few devices each, every 5 minutes for 2 years, is roughly 1–2 million rows, about 150–300 MB.

## Notes

- This uses the unofficial iCloud web API (via the `pyicloud` library), the same approach as Home Assistant's built-in iCloud integration. Apple can change it without notice.
- Find My **People** (friends sharing location in the Find My app) is not available through iCloud web, so only devices are tracked.
