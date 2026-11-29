# HomeHost

HomeHost turns your Home Assistant machine into a small web host for client WordPress sites. Each client
gets an isolated "server" (their own WordPress + MariaDB containers) with a domain, free SSL, a file
manager, a database manager, backups, a staging copy, SFTP and optional email. Clients can sign in to
their own portal and manage only their sites.

## How it works

```
 Internet ──► Cloudflare Tunnel ─┐
            (no open ports)      ├─► hh-edge (Caddy) ──► hh-<site>-wp ──► hh-<site>-db
 Internet ──► ports 80/443 ──────┘   SSL + routing        WordPress        MariaDB
                                                          (one pair per client, own network)
 SFTP :2222 ──► hh-sftp (chrooted per site)
 Mail 25/465/587/993 ──► hh-mail (docker-mailserver) ◄── hh-webmail (Roundcube)
```

All data lives in this add-on's `/data` folder, so **Home Assistant backups include every site**.

```
/data/homehost.db          settings, sites, clients
/data/sites/<site>/html    WordPress files
/data/sites/<site>/db      MariaDB data
/data/backups/<site>/      .tar.gz backups (html/ + db.sql)
/data/edge, /data/mail, /data/sftp
```

## Installation

1. In Home Assistant go to **Settings → Apps → App store → ⋮ → Repositories** and add
   `https://github.com/JonPallatte/home-cloud-apps` (once for all of Jon Pallatte's apps).
2. Install **HomeHost**. The first build takes a few minutes.
3. On the app's **Info** tab, turn **Protection mode OFF**, then **Start** it. HomeHost needs the Docker API
   to create client containers, and Home Assistant only gives it access when the app *starts* with
   protection mode off. If you switch it off later, press **Restart**.
4. Turn on **Show in sidebar**.

Updates appear as normal app updates under **Settings → Apps**.

## First-time setup (Settings page)

### Option A: Cloudflare Tunnel (recommended)
No router changes, and it works behind CGNAT. Your client domains must use Cloudflare DNS (free plan is fine).

1. Create an API token at *dash.cloudflare.com → My Profile → API Tokens → Create Token → Custom*:
   - Account · **Cloudflare Tunnel** · Edit
   - Zone · **DNS** · Edit (All zones, or the zones you host)
   - Zone · **Zone** · Read
2. Paste it, click **Verify token**, then **Create tunnel**.
3. New tunnel-mode sites get their DNS (proxied CNAME) and routing set up automatically.

### Option B: Direct (port forwarding)
1. Forward TCP **80** and **443** (and UDP 443 for HTTP/3) on your router to Home Assistant.
2. Tick **Accept direct traffic**, enter your Let's Encrypt email, and save.
3. Point each domain's A record at your public IP. If the domain is on Cloudflare and a token is
   saved, HomeHost creates the A record for you.

You can mix both: choose per site.

> Ports 80/443 must be free on the host. If you run the NGINX Proxy Manager or NGINX SSL add-on on
> those ports, either stop it, use different ports here, or use tunnel mode only.

### Client portal
Set a **panel domain** (e.g. `panel.yourhosting.co.za`). Clients sign in there with the username and
password you create under **Clients**. You (the admin) always use the Home Assistant sidebar, which is
authenticated by Home Assistant itself.

## Daily use

- **New site**: domain → server size → optional automatic WordPress install. Takes about a minute
  (longer the first time, while the images download).
- **Files**: browse, edit, upload (drag and drop), extract zips, download.
- **Database**: opens Adminer already signed in to that site's database.
- **Backups**: one click, nightly automatic (keeps the last N), restore (a safety backup is taken
  first), download, or import a HomeHost archive from another server.
- **Staging**: clones the site to `staging.<domain>`, hidden from search engines. **Push to live**
  backs up live first, then copies staging over it and rewrites URLs.
- **SFTP**: one login per site, locked to that site's files. Forward the SFTP port (default 2222) to
  use it from outside. Cloudflare Tunnel doesn't carry SFTP.
- **Manage** (admin): change plan (RAM/CPU limits), upload limit, client, connection type, delete.

## Email hosting

Email works, but home internet connections are hard on mail delivery. Read this before turning it on:

- Mail **can't** use Cloudflare Tunnel. Forward **25, 465, 587, 993** to Home Assistant, and
  turn on direct mode so Caddy can get a certificate for the mail hostname.
- Many residential connections block port 25 or sit on IP ranges that Gmail/Outlook distrust.
  Ask your ISP for a **static IP** and a **reverse DNS (PTR)** record that matches your mail hostname.
- If you can't get that, set an **outgoing relay** (Brevo, Amazon SES, Mailgun). Incoming mail still
  arrives directly; outgoing mail goes through the relay and lands in inboxes.
- Per domain, add the MX, SPF, DKIM and DMARC records shown on the site's Email tab. With a
  Cloudflare token, the **Create in Cloudflare** button does it for you.
- The mail server needs about 1 GB of RAM (antivirus is off to save memory).

## Security notes

- Every client site runs in its own containers on its own Docker network. A compromised site can't
  reach another site's database.
- The admin port only accepts Home Assistant ingress traffic. The client portal has login rate limiting,
  bcrypt passwords and CSRF protection.
- Secrets (Cloudflare token, relay password) are stored in `/data` and are never sent back to the browser.
- Keep WordPress, plugins and themes updated. Use **Rebuild containers** now and then to pull newer
  PHP/MariaDB images.
- Turning protection mode off gives this add-on full Docker access on your Home Assistant host. Only
  install code you trust.

## Removing HomeHost

Client containers are created by HomeHost, not by the Supervisor, so uninstalling the add-on doesn't
stop them. Delete your sites in the panel first, or remove containers named `hh-*` with the Portainer
add-on afterwards.

## Testing without Docker


`HH_MOCK=1 HH_DEV=1 HH_DATA=/tmp/hh python3 -m app.server` runs the full UI with simulated containers
on ports 8099 (admin) and 8100 (portal).
