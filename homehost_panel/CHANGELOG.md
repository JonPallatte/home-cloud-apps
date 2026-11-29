# Changelog

## 0.1.2 - 2026-11-29
- Published in the Home Cloud apps repository on GitHub, so Home Assistant can install and update it from there
- Documentation and screenshots added

## 0.1.1 - 2026-11-28
- Fix: connect to the Docker socket at /run/docker.sock, where Home Assistant mounts it (was failing with "No such file or directory")
- The panel retries the Docker connection by itself and starts services once it succeeds, with no add-on restart needed after fixing it
- Clearer error banner, a socket check and a "Try again" button when Docker isn't reachable
- Startup log shows which Docker socket paths exist

## 0.1.0 - 2026-11-28
First release.
- Isolated WordPress + MariaDB containers per client site, with Small/Medium/Large resource plans
- Routing through Caddy, with automatic Let's Encrypt SSL (direct mode) or Cloudflare Tunnel with automatic DNS
- New-site wizard with optional automatic WordPress install
- File manager (edit, upload, drag and drop, zip extract), Adminer database manager with auto login
- Manual, nightly and pre-change backups; restore, download and import
- Staging copies with push to live and URL rewriting
- Per-site SFTP (chrooted)
- Email hosting (docker-mailserver + Rspamd + Roundcube), mailbox management, DNS helper, outgoing relay
- Client accounts and client portal; activity log
- Responsive UI with light and dark themes
