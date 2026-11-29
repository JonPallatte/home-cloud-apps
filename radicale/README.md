# Calendar & Contacts

Your own calendar and contacts server (Radicale). iPhones, iPads and Macs connect to it natively, just like iCloud, Google or Exchange.

![Calendar & Contacts web page with a calendar and an address book (demo data)](../images/calendar-contacts.png)

## Install

1. In Home Assistant go to **Settings → Apps → App store → ⋮ → Repositories** and add
   `https://github.com/JonPallatte/home-cloud-apps` (once for all Home Cloud apps).
2. Find **Calendar & Contacts** in the store under *Home Cloud apps*, click **Install** (the first build takes a few minutes), then **Start**.

## Set up

1. **Configuration** tab: set a username and a password (8+ characters) for each person.
   Optionally set the **shared account** (e.g. `family`) for a calendar you all share.
2. Start the add-on.

## Add it to an iPhone

**Settings → Apps → Calendar → Calendar Accounts → Add Account → Other → Add CalDAV Account**

- Server: `homeassistant.local:5232`, or your Home Assistant's IP. Use its Tailscale name when away from home.
- User name / Password: your account from the Configuration tab.
- Then **Advanced settings → Use SSL: off**, port `5232`. On Tailscale the connection is already encrypted.

Contacts: the same, under **Settings → Apps → Contacts → Contacts Accounts → Add Account → Other → Add CardDAV Account**.

For the **shared Family calendar**, add a second CalDAV account on each phone with the `family` login.

## Moving your data off iCloud

- **Calendars:** on icloud.com/calendar, share each calendar publicly, download the `.ics`, then import it into the new calendar in the Calendar app on a Mac, or via the web page (**Open web UI**).
- **Contacts:** on icloud.com/contacts, select all → **Export vCard**, then upload the `.vcf` from the web page into your Contacts address book.
- Then switch the default calendar and contacts account on the iPhone to the new one (Settings → Apps → Calendar/Contacts → Default…), and turn off iCloud Calendars/Contacts once everything is there.

## Home Assistant calendar

Add the **CalDAV** integration in Home Assistant with `http://<this-add-on-hostname-or-IP>:5232` to see these calendars on dashboards and in automations.

## Security

- Don't port-forward 5232 on your router. Use Tailscale for access away from home.
- Data is stored in the add-on's `/data` folder and included in Home Assistant backups.
