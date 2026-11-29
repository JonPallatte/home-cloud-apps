# Power Dashboard

A dashboard for a Luxpower inverter with Hubble batteries. It shows live battery and solar figures, forecasts the day's generation, runs automation rules for big loads, warns about EskomSePush load shedding and tracks payback.

## Setup

1. Install and start the app, then open **Power Dashboard** from the sidebar.
2. Under **Connect to Home Assistant**, type your Luxpower integration's entity prefix (for example `luxpower_inverter`), choose **Auto-fill**, then **Test connection**. If your entities are named differently, open the individual entity fields and pick each one.
3. Optional: paste your EskomSePush API token and search for your suburb to get load-shedding alerts.

Until it's connected, the dashboard runs on built-in sample figures.

## Mobile app access

Port 8300 on your Home Assistant gives direct API access for the iOS app. Copy the API key from the app's **System** tab; requests without it are refused.

## Moving from a zip install

If you installed an earlier version from a zip (a local app), Home Assistant treats this GitHub version as a separate app with its own storage. Before switching, open **System → Backup & restore → Export backup** in the old one, install this one, then use **Restore from backup**. Uninstall the old one once everything looks right.
