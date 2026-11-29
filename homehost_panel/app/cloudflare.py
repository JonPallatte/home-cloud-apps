"""Cloudflare API: remotely-managed tunnel + DNS records for client domains.

API token permissions needed:
  Account > Cloudflare Tunnel > Edit
  Zone > DNS > Edit   (All zones, or the zones you host)
  Zone > Zone > Read
"""
from __future__ import annotations

import os

import httpx

API = "https://api.cloudflare.com/client/v4"
MOCK = os.environ.get("HH_MOCK") == "1"


class CFError(Exception):
    pass


def _req(token, method, path, **kw):
    if MOCK:
        return _mock(method, path, **kw)
    r = httpx.request(method, API + path, headers={"Authorization": f"Bearer {token}"}, timeout=30, **kw)
    try:
        data = r.json()
    except Exception:
        raise CFError(f"Cloudflare returned HTTP {r.status_code}")
    if not data.get("success"):
        errs = "; ".join(e.get("message", "") for e in data.get("errors", [])) or f"HTTP {r.status_code}"
        raise CFError(errs)
    return data["result"]


def _mock(method, path, **kw):
    if path.endswith("/token"):
        return "mock-tunnel-token"
    if "cfd_tunnel" in path and method == "POST":
        return {"id": "3f6c2a9e-8b1d-4c57-9a0e-5d2b7e41c8f3", "name": kw.get("json", {}).get("name")}
    if path.startswith("/zones") and "dns_records" not in path:
        return [{"id": "mockzone", "name": "example.com"}]
    if "dns_records" in path and method == "GET":
        return []
    if path == "/user/tokens/verify":
        return {"status": "active"}
    if path == "/accounts":
        return [{"id": "mock-account", "name": "Mock Account"}]
    return {}


def verify(token):
    res = _req(token, "GET", "/user/tokens/verify")
    accounts = _req(token, "GET", "/accounts")
    return {"status": res.get("status"), "accounts": [{"id": a["id"], "name": a["name"]} for a in accounts]}


def create_tunnel(token, account_id, name="homehost"):
    t = _req(token, "POST", f"/accounts/{account_id}/cfd_tunnel",
             json={"name": name, "config_src": "cloudflare"})
    tok = _req(token, "GET", f"/accounts/{account_id}/cfd_tunnel/{t['id']}/token")
    return t["id"], tok


def put_ingress(token, account_id, tunnel_id, hostnames, service="http://hh-edge:80"):
    ingress = [{"hostname": h, "service": service, "originRequest": {}} for h in sorted(set(hostnames))]
    ingress.append({"service": "http_status:404"})
    _req(token, "PUT", f"/accounts/{account_id}/cfd_tunnel/{tunnel_id}/configurations",
         json={"config": {"ingress": ingress}})


def find_zone(token, hostname):
    parts = hostname.lower().strip(".").split(".")
    for i in range(len(parts) - 1):
        cand = ".".join(parts[i:])
        zones = _req(token, "GET", "/zones", params={"name": cand})
        if zones:
            return zones[0]["id"], zones[0]["name"]
    raise CFError(f"No Cloudflare zone found for {hostname}. Add the domain to your Cloudflare account first.")


def upsert_cname(token, hostname, target, proxied=True):
    zone_id, _ = find_zone(token, hostname)
    existing = _req(token, "GET", f"/zones/{zone_id}/dns_records", params={"name": hostname})
    body = {"type": "CNAME", "name": hostname, "content": target, "proxied": proxied, "ttl": 1,
            "comment": "Managed by HomeHost"}
    for rec in existing:
        if rec["type"] in ("A", "AAAA", "CNAME"):
            _req(token, "PUT", f"/zones/{zone_id}/dns_records/{rec['id']}", json=body)
            return "updated"
    _req(token, "POST", f"/zones/{zone_id}/dns_records", json=body)
    return "created"


def upsert_record(token, hostname, rtype, content, proxied=False, priority=None):
    zone_id, _ = find_zone(token, hostname)
    existing = _req(token, "GET", f"/zones/{zone_id}/dns_records", params={"name": hostname, "type": rtype})
    body = {"type": rtype, "name": hostname, "content": content, "proxied": proxied, "ttl": 1,
            "comment": "Managed by HomeHost"}
    if priority is not None:
        body["priority"] = priority
    if rtype == "TXT":
        # only replace TXT records of the same family (spf / dmarc / dkim)
        prefix = content.split(";")[0].split(" ")[0]
        existing = [r for r in existing if r.get("content", "").strip('"').startswith(prefix)]
    if existing:
        _req(token, "PUT", f"/zones/{zone_id}/dns_records/{existing[0]['id']}", json=body)
        return "updated"
    _req(token, "POST", f"/zones/{zone_id}/dns_records", json=body)
    return "created"


def delete_record(token, hostname):
    try:
        zone_id, _ = find_zone(token, hostname)
    except CFError:
        return
    for rec in _req(token, "GET", f"/zones/{zone_id}/dns_records", params={"name": hostname}):
        if rec["type"] in ("CNAME",) and "cfargotunnel.com" in rec.get("content", ""):
            _req(token, "DELETE", f"/zones/{zone_id}/dns_records/{rec['id']}")
