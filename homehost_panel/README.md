# HomeHost

A small web host for your clients' WordPress sites, running on your Home Assistant machine. Each client gets
their own isolated "server" with a domain, free SSL, a file manager, a database manager, backups, a staging
copy, SFTP and optional email. Clients sign in to their own portal and see only their sites.

![HomeHost dashboard with five client sites shown as units in a server rack (demo data)](../images/homehost-dashboard.png)

## Install

1. In Home Assistant go to **Settings → Apps → App store → ⋮ → Repositories** and add
   `https://github.com/JonPallatte/home-cloud-apps` (once for all of Jon Pallatte's apps).
2. Find **HomeHost** in the store under *Jon Pallatte's Home Assistant apps* and click **Install** (the first build takes a few minutes).
3. On the **Info** tab switch **Protection mode** off, then **Start**. HomeHost needs the Docker API to create
   client containers, and Home Assistant only grants it when the app starts with protection mode off.
4. Turn on **Show in sidebar**, open **HomeHost → Settings** and connect Cloudflare Tunnel or direct port forwarding.

## What you get

| | |
|---|---|
| ![Site overview](../images/homehost-site.png) | ![New site wizard](../images/homehost-new-site.png) |
| **Site overview**: live resources, DNS, quick access | **New site**: domain, server size, WordPress install |
| ![File manager](../images/homehost-files.png) | ![Backups](../images/homehost-backups.png) |
| **Files**: edit, upload, drag and drop, unzip | **Backups**: nightly + manual, restore, download, import |
| ![Email](../images/homehost-email.png) | <img src="../images/homehost-client-phone.png" alt="Client portal on a phone" width="260"> |
| **Email**: mailboxes, DNS records, mail app settings | **Client portal** on a phone (dark mode) |

- One WordPress + MariaDB pair per client, each on its own private network, with Small / Medium / Large limits
- Cloudflare Tunnel (no open ports, DNS created for you) or direct mode with Let's Encrypt, chosen per site
- Adminer database manager that opens already signed in, and per-site SFTP locked to that site's files
- Staging copies with **Push to live** (backs up live first and rewrites URLs)
- Email hosting with docker-mailserver, Rspamd and Roundcube, plus an optional outgoing relay
- Client accounts, an activity log, and light and dark themes

Full setup notes (ports, Cloudflare token permissions, email requirements) are on the app's **Documentation** tab: see [DOCS.md](DOCS.md).
