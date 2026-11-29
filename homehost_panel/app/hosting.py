"""Hosting orchestration: client servers, routing, SFTP, mail, backups, staging."""
from __future__ import annotations

import glob
import json
import logging
import os
import re
import secrets
import shutil
import subprocess
import tarfile
import tempfile
import threading
import time

import httpx

from . import cloudflare as cf
from . import db
from .engine import get_engine

log = logging.getLogger("homehost.hosting")
DATA = db.DATA
MOCK = os.environ.get("HH_MOCK") == "1"

IMG_WP = "wordpress:php8.3-apache"
IMG_CLI = "wordpress:cli-php8.3"
IMG_DB = "mariadb:11.4"
IMG_CADDY = "caddy:2"
IMG_TUNNEL = "cloudflare/cloudflared:latest"
IMG_SFTP = "atmoz/sftp:latest"
IMG_MAIL = "ghcr.io/docker-mailserver/docker-mailserver:latest"
IMG_WEBMAIL = "roundcube/roundcubemail:latest"
IMG_ADMINER = "adminer:latest"

EDGE_NET = "hh-edge"
EDGE = "hh-edge"
TUNNEL = "hh-tunnel"
SFTP = "hh-sftp"
MAIL = "hh-mail"
WEBMAIL = "hh-webmail"
PANEL_ALIAS = "hh-panel"
WWW_UID = "33"  # www-data in the official wordpress (Debian) image

PLANS = {
    "small": {"label": "Small", "wp_mb": 512, "db_mb": 384, "cpus": 1.0, "desc": "Brochure sites, blogs"},
    "medium": {"label": "Medium", "wp_mb": 1024, "db_mb": 512, "cpus": 2.0, "desc": "Busy sites, page builders"},
    "large": {"label": "Large", "wp_mb": 2048, "db_mb": 1024, "cpus": 4.0, "desc": "WooCommerce shops"},
}

WP_EXTRA = (
    "if (isset($_SERVER['HTTP_X_FORWARDED_PROTO']) && $_SERVER['HTTP_X_FORWARDED_PROTO'] === 'https') "
    "{ $_SERVER['HTTPS'] = 'on'; }\n"
    "if (isset($_SERVER['HTTP_CF_CONNECTING_IP'])) { $_SERVER['REMOTE_ADDR'] = $_SERVER['HTTP_CF_CONNECTING_IP']; }\n"
    "define('FS_METHOD', 'direct');\n"
    "define('WP_MEMORY_LIMIT', '256M');\n"
)

_routing_lock = threading.Lock()


class HostingError(Exception):
    pass


def eng():
    return get_engine()


def hp(path):
    """Host path for a path inside this add-on container (needed for bind mounts)."""
    return eng().host_path_for(path)


def pw(n=20):
    return secrets.token_urlsafe(n)[:n]


def names(slug):
    return {"wp": f"hh-{slug}-wp", "db": f"hh-{slug}-db", "adminer": f"hh-{slug}-adminer",
            "net": f"hh-site-{slug}"}


def site_dir(slug, *parts):
    return os.path.join(DATA, "sites", slug, *parts)


def backup_dir(slug):
    return os.path.join(DATA, "backups", slug)


DOMAIN_RE = re.compile(r"^(?=.{1,253}$)(?!-)([a-z0-9-]{1,63}\.)+[a-z]{2,63}$")


def clean_domain(d: str) -> str:
    d = (d or "").strip().lower()
    d = re.sub(r"^https?://", "", d).split("/")[0].strip(".")
    if not DOMAIN_RE.match(d):
        raise HostingError(f"'{d}' is not a valid domain name")
    return d


def slugify(domain):
    base = re.sub(r"[^a-z0-9]+", "-", domain.lower()).strip("-")[:40] or "site"
    slug, i = base, 2
    while db.one("SELECT id FROM sites WHERE slug=?", (slug,)):
        slug = f"{base}-{i}"
        i += 1
    return slug


def all_hostnames(site):
    return [site["domain"]] + list(site.get("aliases") or [])


def hostname_in_use(h, exclude_site=None):
    for s in db.sites():
        if s["id"] != exclude_site and h in all_hostnames(s):
            return True
    st = db.get_settings()
    return h in {st.get("panel_domain"), st.get("webmail_domain"), st.get("mail_hostname")} - {""}


# ------------------------------------------------------------------ containers

def db_env(site):
    return {"MARIADB_ROOT_PASSWORD": site["db_root_pw"], "MARIADB_DATABASE": "wordpress",
            "MARIADB_USER": "wp", "MARIADB_PASSWORD": site["db_pw"],
            "MARIADB_AUTO_UPGRADE": "1"}


def wp_env(site):
    n = names(site["slug"])
    return {"WORDPRESS_DB_HOST": n["db"], "WORDPRESS_DB_USER": "wp", "WORDPRESS_DB_PASSWORD": site["db_pw"],
            "WORDPRESS_DB_NAME": "wordpress", "WORDPRESS_CONFIG_EXTRA": WP_EXTRA}


def write_php_ini(site):
    p = site_dir(site["slug"], "php", "homehost.ini")
    os.makedirs(os.path.dirname(p), exist_ok=True)
    mb = int(site.get("php_upload_mb") or 128)
    with open(p, "w") as f:  # write in place: the file is bind-mounted
        f.write(f"upload_max_filesize = {mb}M\npost_max_size = {mb}M\nmemory_limit = 256M\n"
                "max_execution_time = 300\nmax_input_vars = 5000\nexpose_php = Off\n")
    return p


def provision_containers(site, jl=print):
    e = eng()
    slug = site["slug"]
    n = names(slug)
    plan = PLANS.get(site["plan"], PLANS["small"])
    for d in ("html", "db", "dump"):
        os.makedirs(site_dir(slug, d), exist_ok=True)
    ini = write_php_ini(site)
    e.ensure_network(n["net"])
    e.ensure_network(EDGE_NET)
    labels = {"homehost.site": slug}

    jl("Starting database server (MariaDB)…")
    e.run(n["db"], IMG_DB, env=db_env(site), network=n["net"], mem_mb=plan["db_mb"], labels=labels,
          volumes=[(hp(site_dir(slug, "db")), "/var/lib/mysql", "rw"),
                   (hp(site_dir(slug, "dump")), "/dump", "rw")])

    jl("Starting web server (WordPress + PHP 8.3)…")
    e.run(n["wp"], IMG_WP, env=wp_env(site), network=n["net"], mem_mb=plan["wp_mb"], cpus=plan["cpus"],
          labels=labels, extra_networks=[(EDGE_NET, None)],
          volumes=[(hp(site_dir(slug, "html")), "/var/www/html", "rw"),
                   (hp(ini), "/usr/local/etc/php/conf.d/zz-homehost.ini", "ro")])
    e.connect(n["net"], e.self_name())


def wait_db(site, timeout=180):
    n = names(site["slug"])
    end = time.time() + timeout
    while time.time() < end:
        try:
            code, _ = eng().exec(n["db"], 'mariadb-admin ping -h localhost -uroot -p"$MARIADB_ROOT_PASSWORD" --silent')
            if code == 0:
                return
        except Exception:
            pass
        time.sleep(3)
    raise HostingError("Database did not become ready in time")


def wait_wp_files(site, timeout=180):
    p = site_dir(site["slug"], "html", "wp-config.php")
    end = time.time() + timeout
    while time.time() < end:
        if os.path.exists(p):
            return
        time.sleep(2)
    raise HostingError("WordPress files were not created in time (check the web server log)")


def wp_cli(site, args, check=True):
    n = names(site["slug"])
    env = dict(wp_env(site), HOME="/tmp")
    code, out = eng().run_once(
        IMG_CLI, ["wp", *args, "--path=/var/www/html", "--skip-plugins", "--skip-themes"],
        env=env, network=n["net"], user=f"{WWW_UID}:{WWW_UID}",
        volumes=[(hp(site_dir(site["slug"], "html")), "/var/www/html", "rw")])
    if check and code != 0:
        raise HostingError(f"wp-cli failed: {out.strip()[-500:]}")
    return out


def site_url(site):
    return f"https://{site['domain']}"


# ------------------------------------------------------------------ site lifecycle

def new_site_record(domain, client_id, mode, plan, aliases, staging_of=None, upload_mb=128):
    slug = slugify(domain)
    sid = db.x("""INSERT INTO sites(slug,domain,aliases,client_id,mode,plan,status,php_upload_mb,db_root_pw,db_pw,
                  sftp_user,sftp_pw,staging_of,created) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?)""",
               (slug, domain, json.dumps(aliases), client_id, mode, plan, "provisioning", upload_mb,
                pw(24), pw(24), ("sftp_" + slug.replace("-", "_"))[:30], pw(16), staging_of, time.time()))
    return db.site(sid)


def create_site(jl, site_id, install=None, actor="admin"):
    site = db.site(site_id)
    try:
        provision_containers(site, jl)
        jl("Waiting for the database to accept connections…")
        wait_db(site)
        jl("Waiting for WordPress core files…")
        wait_wp_files(site)
        if install:
            jl("Installing WordPress…")
            wp_cli(site, ["core", "install", f"--url={site_url(site)}", f"--title={install['title']}",
                          f"--admin_user={install['admin_user']}", f"--admin_password={install['admin_password']}",
                          f"--admin_email={install['admin_email']}", "--skip-email"])
            wp_cli(site, ["rewrite", "structure", "/%postname%/", "--hard"], check=False)
            db.x("UPDATE sites SET wp_admin_user=?, wp_admin_email=? WHERE id=?",
                 (install["admin_user"], install["admin_email"], site_id))
        db.x("UPDATE sites SET status='running' WHERE id=?", (site_id,))
        jl("Configuring domain routing and SSL…")
        apply_routing(jl, dns_for=all_hostnames(site))
        jl("Creating SFTP account…")
        safe(rebuild_sftp, jl)
        db.event(f"Created site {site['domain']}", actor, site_id)
        return {"site_id": site_id}
    except Exception:
        db.x("UPDATE sites SET status='error' WHERE id=?", (site_id,))
        raise


def safe(fn, jl, *a, **kw):
    try:
        return fn(*a, **kw)
    except Exception as e:
        jl(f"Warning: {e}")


def set_power(site_id, action, actor="admin"):
    site = db.site(site_id)
    n = names(site["slug"])
    e = eng()
    if action == "start":
        e.start(n["db"]); e.start(n["wp"])
        db.x("UPDATE sites SET status='running' WHERE id=?", (site_id,))
    elif action == "stop":
        e.stop(n["wp"]); e.stop(n["db"])
        db.x("UPDATE sites SET status='stopped' WHERE id=?", (site_id,))
    elif action == "restart":
        e.restart(n["db"]); e.restart(n["wp"])
        db.x("UPDATE sites SET status='running' WHERE id=?", (site_id,))
    elif action == "suspend":
        db.x("UPDATE sites SET status='suspended' WHERE id=?", (site_id,))
        apply_routing(print)
    elif action == "resume":
        e.start(n["db"]); e.start(n["wp"])
        db.x("UPDATE sites SET status='running' WHERE id=?", (site_id,))
        apply_routing(print)
    else:
        raise HostingError("unknown action")
    db.event(f"{action.title()} {site['domain']}", actor, site_id)


def rebuild_site(jl, site_id, actor="admin"):
    """Recreate containers (after plan/PHP changes). Data is kept."""
    site = db.site(site_id)
    provision_containers(site, jl)
    wait_db(site)
    db.x("UPDATE sites SET status='running' WHERE id=?", (site_id,))
    apply_routing(jl)
    db.event(f"Rebuilt server for {site['domain']}", actor, site_id)


def delete_site(jl, site_id, delete_backups=False, actor="admin"):
    site = db.site(site_id)
    if db.one("SELECT id FROM sites WHERE staging_of=?", (site_id,)):
        raise HostingError("Delete this site's staging copy first")
    e = eng()
    n = names(site["slug"])
    jl("Removing containers…")
    for c in (n["wp"], n["db"], n["adminer"]):
        e.remove(c)
    e.disconnect(n["net"], e.self_name())
    e.remove_network(n["net"])
    for mb in db.q("SELECT * FROM mailboxes WHERE site_id=?", (site_id,)):
        safe(mailbox_delete, jl, mb["id"])
    db.x("DELETE FROM sites WHERE id=?", (site_id,))
    jl("Updating routing…")
    apply_routing(jl)
    st = db.get_settings()
    if site["mode"] == "tunnel" and st.get("cf_api_token"):
        for h in all_hostnames(site):
            safe(cf.delete_record, jl, st["cf_api_token"], h)
    safe(rebuild_sftp, jl)
    jl("Deleting files and database…")
    shutil.rmtree(site_dir(site["slug"]), ignore_errors=True)
    if delete_backups:
        shutil.rmtree(backup_dir(site["slug"]), ignore_errors=True)
        db.x("DELETE FROM backups WHERE site_id=?", (site_id,))
    db.event(f"Deleted site {site['domain']}", actor, None, "warning")


def change_domain(jl, site_id, new_domain, aliases, actor="admin"):
    site = db.site(site_id)
    old = site["domain"]
    new_domain = clean_domain(new_domain)
    aliases = [clean_domain(a) for a in aliases if a.strip()]
    for h in [new_domain] + aliases:
        if hostname_in_use(h, exclude_site=site_id):
            raise HostingError(f"{h} is already used by another site")
    db.x("UPDATE sites SET domain=?, aliases=? WHERE id=?", (new_domain, json.dumps(aliases), site_id))
    if new_domain != old:
        jl(f"Rewriting URLs {old} → {new_domain} in the database…")
        site = db.site(site_id)
        wp_cli(site, ["search-replace", f"//{old}", f"//{new_domain}", "--all-tables", "--precise"], check=False)
        wp_cli(site, ["cache", "flush"], check=False)
    apply_routing(jl, dns_for=[new_domain] + aliases)
    db.event(f"Domains for {old} set to {', '.join([new_domain] + aliases)}", actor, site_id)


# ------------------------------------------------------------------ routing (Caddy + Cloudflare Tunnel)

def caddyfile(st):
    out = ["# Generated by HomeHost - changes are overwritten", "{"]
    if st.get("acme_email"):
        out.append(f"\temail {st['acme_email']}")
    if not st.get("direct_enabled"):
        out.append("\tauto_https off")
    out += ["\tservers {", "\t\ttrusted_proxies static private_ranges", "\t}", "}", ""]
    direct = bool(st.get("direct_enabled"))

    def block(hosts, mode, body):
        if mode == "direct" and direct:
            label = ", ".join(hosts)
        else:
            label = ", ".join(f"http://{h}" for h in hosts)
        out.append(label + " {")
        out.extend("\t" + line for line in body)
        out.append("}")
        out.append("")

    def proxy(target, mode):
        if mode == "direct" and direct:
            return [f"reverse_proxy {target}"]
        return [f"reverse_proxy {target} {{", "\theader_up X-Forwarded-Proto https", "}"]

    for s in db.sites():
        n = names(s["slug"])
        mode = s["mode"]
        hosts = [s["domain"]] + [a for a in s["aliases"] if a != "www." + s["domain"]]
        www = [a for a in s["aliases"] if a == "www." + s["domain"]]
        if s["status"] == "suspended":
            block(hosts + www, mode, ['header Content-Type "text/html; charset=utf-8"',
                                      'respond "<h1>Site temporarily unavailable</h1><p>Please contact the site owner.</p>" 503'])
            continue
        body = ["encode zstd gzip", "request_body {", "\tmax_size %dMB" % (int(s.get("php_upload_mb") or 128) + 8), "}"]
        body += proxy(f"{n['wp']}:80", mode)
        block(hosts, mode, body)
        if www:
            block(www, mode, [f"redir https://{s['domain']}{{uri}} permanent"])

    pmode = st.get("panel_domain_mode") or "tunnel"
    if st.get("panel_domain"):
        block([st["panel_domain"]], pmode, ["encode gzip"] + proxy(f"{PANEL_ALIAS}:8100", pmode))
    if st.get("mail_enabled") and st.get("webmail_domain"):
        block([st["webmail_domain"]], pmode, proxy(f"{WEBMAIL}:80", pmode))
    if st.get("mail_enabled") and st.get("mail_hostname") and direct:
        # gives docker-mailserver a Let's Encrypt certificate
        block([st["mail_hostname"]], "direct", ['respond "Mail server" 200'])
    out.append(":80 {\n\trespond \"HomeHost: no site is configured for this address\" 404\n}")
    return "\n".join(out) + "\n"


def ensure_edge(st):
    e = eng()
    e.ensure_network(EDGE_NET)
    e.connect(EDGE_NET, e.self_name(), aliases=[PANEL_ALIAS])
    for d in ("conf", "data", "config"):
        os.makedirs(os.path.join(DATA, "edge", d), exist_ok=True)
    sig = f"{bool(st.get('direct_enabled'))}:{st.get('http_port')}:{st.get('https_port')}"
    if e.status(EDGE) == "running" and e.label(EDGE, "homehost.sig") == sig:
        return False
    ports = {}
    if st.get("direct_enabled"):
        ports = {"80/tcp": int(st.get("http_port") or 80), "443/tcp": int(st.get("https_port") or 443),
                 "443/udp": int(st.get("https_port") or 443)}
    e.run(EDGE, IMG_CADDY, network=EDGE_NET, ports=ports, labels={"homehost.sig": sig}, mem_mb=256,
          command=["caddy", "run", "--config", "/etc/caddy/Caddyfile", "--adapter", "caddyfile"],
          volumes=[(hp(os.path.join(DATA, "edge", "conf")), "/etc/caddy", "rw"),
                   (hp(os.path.join(DATA, "edge", "data")), "/data", "rw"),
                   (hp(os.path.join(DATA, "edge", "config")), "/config", "rw")])
    return True


def tunnel_hostnames(st):
    hs = []
    for s in db.sites():
        if s["mode"] == "tunnel":
            hs += all_hostnames(s)
    pmode = st.get("panel_domain_mode") or "tunnel"
    if st.get("panel_domain") and pmode == "tunnel":
        hs.append(st["panel_domain"])
    if st.get("mail_enabled") and st.get("webmail_domain") and pmode == "tunnel":
        hs.append(st["webmail_domain"])
    return hs


def ensure_tunnel(st):
    e = eng()
    if not st.get("tunnel_token"):
        e.remove(TUNNEL)
        return
    sig = st["tunnel_id"]
    if e.status(TUNNEL) == "running" and e.label(TUNNEL, "homehost.sig") == sig:
        return
    e.run(TUNNEL, IMG_TUNNEL, network=EDGE_NET, env={"TUNNEL_TOKEN": st["tunnel_token"]},
          labels={"homehost.sig": sig}, mem_mb=256,
          command=["tunnel", "--no-autoupdate", "--metrics", "0.0.0.0:2000", "run"])


def apply_routing(jl=print, dns_for=None):
    with _routing_lock:
        st = db.get_settings()
        conf = caddyfile(st)
        os.makedirs(os.path.join(DATA, "edge", "conf"), exist_ok=True)
        path = os.path.join(DATA, "edge", "conf", "Caddyfile")
        with open(path, "w") as f:  # written before the proxy starts so it boots with a valid config
            f.write(conf)
        created = ensure_edge(st)
        code, out = 1, ""
        for _ in range(10 if created else 3):
            time.sleep(1.5 if created else 0.3)
            try:
                code, out = eng().exec(EDGE, "caddy reload --config /etc/caddy/Caddyfile --adapter caddyfile --force")
            except Exception as ex:
                code, out = 1, str(ex)
            if code == 0:
                break
        if code != 0:
            raise HostingError("Web proxy rejected the configuration: " + out.strip()[-400:])
        if st.get("tunnel_id") and st.get("cf_api_token"):
            ensure_tunnel(st)
            hosts = tunnel_hostnames(st)
            cf.put_ingress(st["cf_api_token"], st["cf_account_id"], st["tunnel_id"], hosts)
            for h in (dns_for or []):
                if h in hosts:
                    res = cf.upsert_cname(st["cf_api_token"], h, f"{st['tunnel_id']}.cfargotunnel.com")
                    jl(f"Cloudflare DNS {h}: {res}")
        if dns_for and st.get("direct_enabled") and st.get("cf_api_token"):
            ip = public_ip(st)
            direct_hosts = set()
            for s in db.sites():
                if s["mode"] == "direct":
                    direct_hosts.update(all_hostnames(s))
            for h in dns_for:
                if h in direct_hosts and ip:
                    try:
                        res = cf.upsert_record(st["cf_api_token"], h, "A", ip, proxied=False)
                        jl(f"Cloudflare DNS {h} → {ip}: {res}")
                    except cf.CFError as ex:
                        jl(f"DNS for {h} not managed by Cloudflare ({ex}) - set an A record to {ip} manually")


def setup_tunnel(name="homehost"):
    st = db.get_settings()
    if not (st.get("cf_api_token") and st.get("cf_account_id")):
        raise HostingError("Save a Cloudflare API token and account first")
    tid, token = cf.create_tunnel(st["cf_api_token"], st["cf_account_id"], f"{name}-{secrets.token_hex(3)}")
    db.set_settings({"tunnel_id": tid, "tunnel_token": token})
    apply_routing(print, dns_for=tunnel_hostnames(db.get_settings()))
    return tid


_ip_cache = {"ip": None, "ts": 0}


def public_ip(st=None):
    st = st or db.get_settings()
    if st.get("public_ip"):
        return st["public_ip"]
    if MOCK:
        return "203.0.113.10"
    if _ip_cache["ip"] and time.time() - _ip_cache["ts"] < 600:
        return _ip_cache["ip"]
    try:
        ip = httpx.get("https://api.ipify.org", timeout=8).text.strip()
        _ip_cache.update(ip=ip, ts=time.time())
        return ip
    except Exception:
        return None


def dns_instructions(site):
    st = db.get_settings()
    recs = []
    if site["mode"] == "tunnel":
        target = f"{st['tunnel_id']}.cfargotunnel.com" if st.get("tunnel_id") else "(set up the tunnel in Settings)"
        for h in all_hostnames(site):
            recs.append({"type": "CNAME", "name": h, "value": target, "note": "Proxied (orange cloud) - created automatically"})
    else:
        ip = public_ip(st) or "your public IP"
        for h in all_hostnames(site):
            recs.append({"type": "A", "name": h, "value": ip, "note": "Forward ports 80 + 443 on your router to Home Assistant"})
    return recs


# ------------------------------------------------------------------ database admin (Adminer)

def ensure_adminer(site):
    e = eng()
    n = names(site["slug"])
    if e.status(n["adminer"]) != "running":
        e.run(n["adminer"], IMG_ADMINER, network=n["net"], mem_mb=128,
              env={"ADMINER_DEFAULT_SERVER": n["db"], "ADMINER_DESIGN": "pepa-linha-dark"},
              labels={"homehost.site": site["slug"]})
        e.connect(n["net"], e.self_name())
        time.sleep(1.5)
    return f"http://{n['adminer']}:8080"


# ------------------------------------------------------------------ SFTP

def _crypt(password):
    r = subprocess.run(["openssl", "passwd", "-6", "-stdin"], input=password.encode(), capture_output=True)
    if r.returncode != 0:
        raise HostingError("openssl not available for password hashing")
    return r.stdout.decode().strip()


def rebuild_sftp():
    e = eng()
    st = db.get_settings()
    sites = [s for s in db.sites() if s.get("sftp_user")]
    base = os.path.join(DATA, "sftp")
    os.makedirs(os.path.join(base, "keys"), exist_ok=True)
    if not sites:
        e.remove(SFTP)
        return
    lines = [f"{s['sftp_user']}:{_crypt(s['sftp_pw'])}:e:{WWW_UID}:{WWW_UID}" for s in sites]
    with open(os.path.join(base, "users.conf"), "w") as f:
        f.write("\n".join(lines) + "\n")
    vols = [(hp(os.path.join(base, "users.conf")), "/etc/sftp/users.conf", "ro")]
    for k in ("ssh_host_ed25519_key", "ssh_host_rsa_key"):
        kp = os.path.join(base, "keys", k)
        if os.path.exists(kp):
            vols.append((hp(kp), f"/etc/ssh/{k}", "ro"))
    for s in sites:
        vols.append((hp(site_dir(s["slug"], "html")), f"/home/{s['sftp_user']}/wordpress", "rw"))
    port = int(st.get("sftp_port") or 2222)
    e.run(SFTP, IMG_SFTP, ports={"22/tcp": port}, volumes=vols, mem_mb=192)
    # persist generated host keys so clients don't get "host key changed" warnings
    time.sleep(2)
    for k in ("ssh_host_ed25519_key", "ssh_host_rsa_key"):
        kp = os.path.join(base, "keys", k)
        if not os.path.exists(kp) and not MOCK:
            code, out = e.exec(SFTP, f"cat /etc/ssh/{k}")
            if code == 0 and "PRIVATE KEY" in out:
                with open(kp, "w") as f:
                    f.write(out)
                os.chmod(kp, 0o600)


def set_sftp_password(site_id, new_pw):
    if len(new_pw) < 10:
        raise HostingError("Use at least 10 characters")
    db.x("UPDATE sites SET sftp_pw=? WHERE id=?", (new_pw, site_id))
    rebuild_sftp()


# ------------------------------------------------------------------ backups

def backup_site(jl, site_id, kind="manual", actor="admin"):
    site = db.site(site_id)
    n = names(site["slug"])
    os.makedirs(backup_dir(site["slug"]), exist_ok=True)
    if eng().status(n["db"]) != "running":
        eng().start(n["db"])
        wait_db(site)
    jl("Exporting database…")
    code, out = eng().exec(n["db"], 'mariadb-dump -uroot -p"$MARIADB_ROOT_PASSWORD" --single-transaction '
                                    '--routines --triggers --databases wordpress > /dump/db.sql')
    if code != 0:
        raise HostingError("Database export failed: " + out[-300:])
    stamp = time.strftime("%Y%m%d-%H%M%S")
    fn = f"{site['slug']}-{stamp}-{kind}.tar.gz"
    path = os.path.join(backup_dir(site["slug"]), fn)
    jl("Compressing files…")
    with tarfile.open(path + ".part", "w:gz", compresslevel=6) as tar:
        tar.add(site_dir(site["slug"], "html"), arcname="html")
        tar.add(site_dir(site["slug"], "dump", "db.sql"), arcname="db.sql")
        meta = json.dumps({"domain": site["domain"], "created": time.time(), "homehost": "0.1.2"}).encode()
        info = tarfile.TarInfo("homehost.json"); info.size = len(meta)
        import io
        tar.addfile(info, io.BytesIO(meta))
    os.replace(path + ".part", path)
    os.remove(site_dir(site["slug"], "dump", "db.sql"))
    size = os.path.getsize(path)
    bid = db.x("INSERT INTO backups(site_id,filename,size,kind,created) VALUES(?,?,?,?,?)",
               (site_id, fn, size, kind, time.time()))
    db.event(f"Backup of {site['domain']} ({human(size)})", actor, site_id)
    jl(f"Backup saved ({human(size)})")
    return {"backup_id": bid}


def restore_archive(jl, site_id, archive_path, actor="admin", rewrite_from=None):
    site = db.site(site_id)
    n = names(site["slug"])
    e = eng()
    tmp = tempfile.mkdtemp(dir=os.path.join(DATA, "tmp") if os.path.isdir(os.path.join(DATA, "tmp")) else None)
    try:
        jl("Unpacking backup…")
        with tarfile.open(archive_path, "r:*") as tar:
            tar.extractall(tmp, filter="data")
        src_html = os.path.join(tmp, "html")
        if not os.path.isdir(src_html) or not os.path.exists(os.path.join(tmp, "db.sql")):
            raise HostingError("This archive is not a HomeHost backup (needs html/ and db.sql)")
        old_domain = rewrite_from
        meta_p = os.path.join(tmp, "homehost.json")
        if not old_domain and os.path.exists(meta_p):
            old_domain = json.load(open(meta_p)).get("domain")
        jl("Stopping web server…")
        e.stop(n["wp"])
        jl("Replacing files…")
        html = site_dir(site["slug"], "html")
        for entry in os.listdir(html):
            p = os.path.join(html, entry)
            shutil.rmtree(p) if os.path.isdir(p) and not os.path.islink(p) else os.remove(p)
        for entry in os.listdir(src_html):
            shutil.move(os.path.join(src_html, entry), os.path.join(html, entry))
        chown_tree(html)
        jl("Importing database…")
        shutil.move(os.path.join(tmp, "db.sql"), site_dir(site["slug"], "dump", "restore.sql"))
        if e.status(n["db"]) != "running":
            e.start(n["db"])
        wait_db(site)
        code, out = e.exec(n["db"], 'mariadb -uroot -p"$MARIADB_ROOT_PASSWORD" < /dump/restore.sql')
        os.remove(site_dir(site["slug"], "dump", "restore.sql"))
        if code != 0:
            raise HostingError("Database import failed: " + out[-300:])
        # the dump keeps the original wp user password; re-grant ours
        e.exec(n["db"], 'mariadb -uroot -p"$MARIADB_ROOT_PASSWORD" -e "CREATE USER IF NOT EXISTS \'wp\'@\'%\' '
                        f'IDENTIFIED BY \'{site["db_pw"]}\'; GRANT ALL ON wordpress.* TO \'wp\'@\'%\'; FLUSH PRIVILEGES;"')
        e.start(n["wp"])
        if old_domain and old_domain != site["domain"]:
            jl(f"Rewriting URLs {old_domain} → {site['domain']}…")
            wp_cli(site, ["search-replace", f"//{old_domain}", f"//{site['domain']}", "--all-tables", "--precise"],
                   check=False)
        wp_cli(site, ["cache", "flush"], check=False)
        db.event(f"Restored {site['domain']} from {os.path.basename(archive_path)}", actor, site_id, "warning")
    finally:
        shutil.rmtree(tmp, ignore_errors=True)
        if e.status(n["wp"]) != "running":
            e.start(n["wp"])


def restore_backup(jl, backup_id, actor="admin"):
    b = db.one("SELECT * FROM backups WHERE id=?", (backup_id,))
    site = db.site(b["site_id"])
    jl("Taking a safety backup of the current site first…")
    backup_site(jl, site["id"], kind="pre-restore", actor=actor)
    restore_archive(jl, site["id"], os.path.join(backup_dir(site["slug"]), b["filename"]), actor)


def delete_backup(backup_id):
    b = db.one("SELECT * FROM backups WHERE id=?", (backup_id,))
    if not b:
        return
    site = db.site(b["site_id"])
    try:
        os.remove(os.path.join(backup_dir(site["slug"]), b["filename"]))
    except FileNotFoundError:
        pass
    db.x("DELETE FROM backups WHERE id=?", (backup_id,))


def prune_backups(site_id, keep):
    rows = db.q("SELECT id FROM backups WHERE site_id=? AND kind IN ('auto','pre-restore','pre-push') "
                "ORDER BY created DESC", (site_id,))
    for r in rows[keep:]:
        delete_backup(r["id"])


def chown_tree(path):
    if MOCK or os.geteuid() != 0:
        return
    uid = int(WWW_UID)
    for root, dirs, files in os.walk(path):
        os.chown(root, uid, uid)
        for f in files:
            try:
                os.lchown(os.path.join(root, f), uid, uid)
            except OSError:
                pass


# ------------------------------------------------------------------ staging

def sync_site(jl, src_id, dst_id, actor="admin"):
    """Copy files + database from one site to another and rewrite URLs."""
    src = db.site(src_id)
    jl(f"Snapshotting {src['domain']}…")
    res = backup_site(jl, src_id, kind="sync", actor=actor)
    b = db.one("SELECT * FROM backups WHERE id=?", (res["backup_id"],))
    path = os.path.join(backup_dir(src["slug"]), b["filename"])
    try:
        restore_archive(jl, dst_id, path, actor, rewrite_from=src["domain"])
    finally:
        delete_backup(b["id"])


def create_staging(jl, site_id, staging_domain=None, actor="admin"):
    live = db.site(site_id)
    if live.get("staging_of"):
        raise HostingError("This is already a staging site")
    if db.one("SELECT id FROM sites WHERE staging_of=?", (site_id,)):
        raise HostingError("A staging copy already exists")
    domain = clean_domain(staging_domain or f"staging.{live['domain']}")
    if hostname_in_use(domain):
        raise HostingError(f"{domain} is already in use")
    st = new_site_record(domain, live["client_id"], live["mode"], live["plan"], [], staging_of=site_id,
                         upload_mb=live.get("php_upload_mb") or 128)
    jl(f"Creating staging server {domain}…")
    create_site(jl, st["id"], install=None, actor=actor)
    sync_site(jl, site_id, st["id"], actor)
    jl("Hiding staging from search engines…")
    wp_cli(db.site(st["id"]), ["option", "update", "blog_public", "0"], check=False)
    db.event(f"Created staging copy {domain} of {live['domain']}", actor, site_id)
    return {"site_id": st["id"]}


def push_staging(jl, staging_id, actor="admin"):
    stg = db.site(staging_id)
    if not stg.get("staging_of"):
        raise HostingError("Not a staging site")
    live = db.site(stg["staging_of"])
    jl(f"Backing up live site {live['domain']} first…")
    backup_site(jl, live["id"], kind="pre-push", actor=actor)
    sync_site(jl, staging_id, live["id"], actor)
    wp_cli(db.site(live["id"]), ["option", "update", "blog_public", "1"], check=False)
    db.event(f"Pushed staging {stg['domain']} to live {live['domain']}", actor, live["id"], "warning")


# ------------------------------------------------------------------ mail (docker-mailserver + Roundcube)

def mail_cert_paths(host):
    base = os.path.join(DATA, "edge", "data", "caddy", "certificates")
    for p in glob.glob(os.path.join(base, "*", host, host + ".crt")):
        rel = os.path.relpath(p, base)
        return rel, rel[:-4] + ".key"
    return None, None


def mail_domains():
    return sorted({s["domain"] for s in db.sites() if s.get("mail_enabled")})


def ensure_mail(jl=print):
    st = db.get_settings()
    e = eng()
    if not st.get("mail_enabled"):
        e.remove(MAIL); e.remove(WEBMAIL)
        return {"status": "disabled"}
    host = st.get("mail_hostname")
    if not host:
        raise HostingError("Set a mail server hostname (e.g. mail.yourdomain.co.za) in Settings")
    if not st.get("direct_enabled"):
        raise HostingError("Mail needs direct mode (ports forwarded) - Cloudflare Tunnel cannot carry SMTP/IMAP")
    apply_routing(jl)  # makes Caddy request the mail host certificate
    crt, key = mail_cert_paths(host)
    if not crt and not MOCK:
        raise HostingError(f"Waiting for an SSL certificate for {host}. Point an A record for {host} to "
                           f"{public_ip(st) or 'your public IP'} and forward ports 80/443, then try again.")
    base = os.path.join(DATA, "mail")
    for d in ("data", "state", "logs", "config"):
        os.makedirs(os.path.join(base, d), exist_ok=True)
    env = {"OVERRIDE_HOSTNAME": host, "ENABLE_RSPAMD": "1", "ENABLE_OPENDKIM": "0", "ENABLE_OPENDMARC": "0",
           "ENABLE_POLICYD_SPF": "0", "ENABLE_AMAVIS": "0", "ENABLE_SPAMASSASSIN": "0", "ENABLE_CLAMAV": "0",
           "ENABLE_FAIL2BAN": "1", "SPOOF_PROTECTION": "1", "PERMIT_DOCKER": "none", "ONE_DIR": "1",
           "POSTMASTER_ADDRESS": f"postmaster@{(mail_domains() or [host])[0]}",
           "SSL_TYPE": "manual", "SSL_CERT_PATH": f"/certs/{crt}", "SSL_KEY_PATH": f"/certs/{key}"}
    if st.get("relay_host"):
        env.update({"RELAY_HOST": st["relay_host"], "RELAY_PORT": str(st.get("relay_port") or 587),
                    "RELAY_USER": st.get("relay_user", ""), "RELAY_PASSWORD": st.get("relay_password", "")})
    sig = json.dumps(env, sort_keys=True)
    import hashlib
    sig = hashlib.sha1(sig.encode()).hexdigest()[:12]
    if not (e.status(MAIL) == "running" and e.label(MAIL, "homehost.sig") == sig):
        jl("Starting mail server…")
        e.run(MAIL, IMG_MAIL, env=env, hostname=host, network=EDGE_NET, aliases=[host], cap_add=["NET_ADMIN"],
              labels={"homehost.sig": sig}, mem_mb=1024,
              ports={"25/tcp": 25, "465/tcp": 465, "587/tcp": 587, "993/tcp": 993},
              volumes=[(hp(os.path.join(base, "data")), "/var/mail", "rw"),
                       (hp(os.path.join(base, "state")), "/var/mail-state", "rw"),
                       (hp(os.path.join(base, "logs")), "/var/log/mail", "rw"),
                       (hp(os.path.join(base, "config")), "/tmp/docker-mailserver", "rw"),
                       (hp(os.path.join(DATA, "edge", "data", "caddy", "certificates")), "/certs", "ro")])
    if st.get("webmail_domain") and e.status(WEBMAIL) != "running":
        os.makedirs(os.path.join(DATA, "webmail"), exist_ok=True)
        jl("Starting webmail (Roundcube)…")
        e.run(WEBMAIL, IMG_WEBMAIL, network=EDGE_NET, mem_mb=256,
              env={"ROUNDCUBEMAIL_DEFAULT_HOST": f"ssl://{host}", "ROUNDCUBEMAIL_DEFAULT_PORT": "993",
                   "ROUNDCUBEMAIL_SMTP_SERVER": f"ssl://{host}", "ROUNDCUBEMAIL_SMTP_PORT": "465",
                   "ROUNDCUBEMAIL_DB_TYPE": "sqlite", "ROUNDCUBEMAIL_SKIN": "elastic"},
              volumes=[(hp(os.path.join(DATA, "webmail")), "/var/roundcube/db", "rw")])
        apply_routing(jl)
    return {"status": e.status(MAIL)}


def _mail_exec(cmd):
    e = eng()
    if e.status(MAIL) != "running":
        raise HostingError("Mail server is not running - enable it in Settings → Email")
    code, out = e.exec(MAIL, cmd)
    if code != 0:
        raise HostingError(out.strip()[-300:] or "mail command failed")
    return out


EMAIL_RE = re.compile(r"^[a-z0-9._%+-]{1,64}$")


def mailbox_create(site_id, local, password, quota_mb=1024):
    site = db.site(site_id)
    local = local.strip().lower()
    if not EMAIL_RE.match(local):
        raise HostingError("Invalid mailbox name")
    if len(password) < 10:
        raise HostingError("Use a password of at least 10 characters")
    if not site.get("mail_enabled"):
        raise HostingError("Turn on email for this domain first")
    addr = f"{local}@{site['domain']}"
    if db.one("SELECT id FROM mailboxes WHERE address=?", (addr,)):
        raise HostingError("Mailbox already exists")
    _mail_exec(["setup", "email", "add", addr, password])
    if quota_mb:
        try:
            _mail_exec(["setup", "quota", "set", addr, f"{int(quota_mb)}M"])
        except HostingError:
            pass
    db.x("INSERT INTO mailboxes(site_id,address,quota_mb,created) VALUES(?,?,?,?)",
         (site_id, addr, quota_mb, time.time()))
    return addr


def mailbox_password(mb_id, password):
    mb = db.one("SELECT * FROM mailboxes WHERE id=?", (mb_id,))
    if len(password) < 10:
        raise HostingError("Use a password of at least 10 characters")
    _mail_exec(["setup", "email", "update", mb["address"], password])


def mailbox_delete(mb_id):
    mb = db.one("SELECT * FROM mailboxes WHERE id=?", (mb_id,))
    if not mb:
        return
    try:
        _mail_exec(["setup", "email", "del", "-y", mb["address"]])
    finally:
        db.x("DELETE FROM mailboxes WHERE id=?", (mb_id,))


def dkim_value(domain):
    e = eng()
    if e.status(MAIL) != "running":
        return None
    pat = f"/tmp/docker-mailserver/rspamd/dkim/*{domain}*.public.dns.txt"
    code, out = e.exec(MAIL, f"cat {pat} 2>/dev/null")
    if code != 0 or "DKIM1" not in out:
        e.exec(MAIL, ["setup", "config", "dkim", "domain", domain])
        code, out = e.exec(MAIL, f"cat {pat} 2>/dev/null")
    parts = re.findall(r'"([^"]*)"', out)
    val = "".join(parts).strip()
    return val or None


def mail_dns(site):
    st = db.get_settings()
    host = st.get("mail_hostname") or "mail.yourdomain"
    d = site["domain"]
    recs = [{"type": "MX", "name": d, "value": host, "priority": 10},
            {"type": "TXT", "name": d, "value": f"v=spf1 mx a:{host} ~all"},
            {"type": "TXT", "name": f"_dmarc.{d}", "value": f"v=DMARC1; p=quarantine; rua=mailto:postmaster@{d}"}]
    dk = dkim_value(d) if site.get("mail_enabled") else None
    recs.append({"type": "TXT", "name": f"mail._domainkey.{d}", "value": dk or "(available once mail is running)"})
    return recs


def apply_mail_dns(site):
    st = db.get_settings()
    if not st.get("cf_api_token"):
        raise HostingError("Add a Cloudflare API token in Settings to create DNS records automatically")
    done = []
    host = st.get("mail_hostname")
    ip = public_ip(st)
    if host and ip:
        cf.upsert_record(st["cf_api_token"], host, "A", ip, proxied=False)
        done.append(f"A {host}")
    for r in mail_dns(site):
        if r["value"].startswith("("):
            continue
        cf.upsert_record(st["cf_api_token"], r["name"], r["type"], r["value"], proxied=False,
                         priority=r.get("priority"))
        done.append(f"{r['type']} {r['name']}")
    return done


# ------------------------------------------------------------------ status / stats

def human(n):
    n = float(n or 0)
    for u in ("B", "KB", "MB", "GB", "TB"):
        if n < 1024:
            return f"{n:.0f} {u}" if u == "B" else f"{n:.1f} {u}"
        n /= 1024
    return f"{n:.1f} PB"


_du_cache = {}


def dir_size(path, ttl=300):
    c = _du_cache.get(path)
    if c and time.time() - c[1] < ttl:
        return c[0]
    total = 0
    for root, _, files in os.walk(path):
        for f in files:
            try:
                total += os.lstat(os.path.join(root, f)).st_size
            except OSError:
                pass
    _du_cache[path] = (total, time.time())
    return total


def site_runtime(site):
    n = names(site["slug"])
    e = eng()
    return {"wp": e.status(n["wp"]), "db": e.status(n["db"])}


def services_status():
    st = db.get_settings()
    try:
        e = eng()
    except Exception:
        return {k: "docker unavailable" for k in ("edge", "tunnel", "sftp", "mail", "webmail")}
    return {
        "edge": e.status(EDGE),
        "tunnel": e.status(TUNNEL) if st.get("tunnel_token") else "not configured",
        "sftp": e.status(SFTP),
        "mail": e.status(MAIL) if st.get("mail_enabled") else "disabled",
        "webmail": e.status(WEBMAIL) if st.get("mail_enabled") and st.get("webmail_domain") else "disabled",
    }


# ------------------------------------------------------------------ startup + scheduler

def reconcile():
    """Bring infrastructure in line with the database after a restart."""
    e = eng()
    e.ensure_network(EDGE_NET)
    e.connect(EDGE_NET, e.self_name(), aliases=[PANEL_ALIAS])
    for s in db.sites():
        n = names(s["slug"])
        try:
            if not e.exists(n["wp"]) or not e.exists(n["db"]):
                log.warning("containers missing for %s - recreating", s["domain"])
                provision_containers(s, log.info)
            e.connect(n["net"], e.self_name())
            if s["status"] == "provisioning":
                db.x("UPDATE sites SET status='error' WHERE id=?", (s["id"],))
        except Exception as ex:
            log.error("reconcile %s: %s", s["domain"], ex)
    try:
        apply_routing(log.info)
    except Exception as ex:
        log.error("routing: %s", ex)
    if db.sites():
        try:
            rebuild_sftp()
        except Exception as ex:
            log.error("sftp: %s", ex)
    if db.setting("mail_enabled"):
        try:
            ensure_mail(log.info)
        except Exception as ex:
            log.error("mail: %s", ex)


def scheduler():
    from . import jobs
    last_run_day = None
    while True:
        try:
            st = db.get_settings()
            now = time.localtime()
            if st.get("backup_auto") and now.tm_hour == int(st.get("backup_hour") or 2) and last_run_day != now.tm_yday:
                last_run_day = now.tm_yday
                keep = int(st.get("backup_keep") or 7)
                for s in db.sites():
                    if s["status"] in ("running", "suspended"):
                        def run(jl, sid=s["id"]):
                            backup_site(jl, sid, kind="auto", actor="scheduler")
                            prune_backups(sid, keep)
                        jobs.start(f"Nightly backup {s['domain']}", run, site_id=s["id"], owner="system")
        except Exception as ex:
            log.error("scheduler: %s", ex)
        time.sleep(60)
