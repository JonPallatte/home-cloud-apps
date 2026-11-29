"""Cudy Sentinel - Home Assistant add-on entry point."""

from __future__ import annotations

import asyncio
import json
import logging
import os
import signal
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

from aiohttp import web  # noqa: E402

from dns_shield import DNSShield  # noqa: E402
from drivers import build_driver  # noqa: E402
from integrations import HomeAssistant, load_oui  # noqa: E402
from monitor import Monitor  # noqa: E402
from store import Store  # noqa: E402
from vpn import VPNManager  # noqa: E402
from auth import Auth  # noqa: E402
from tls import LocalTLS  # noqa: E402
from rules import Rules  # noqa: E402
from netdiag import NetDiag  # noqa: E402
from wan import WanManager  # noqa: E402
from watch import IoTWatch  # noqa: E402
from alarm import AlarmManager  # noqa: E402
from guest import GuestManager, PORTAL_HOST  # noqa: E402
from flows import FlowTracker  # noqa: E402
from inspector import Inspector  # noqa: E402
from leaks import LeakFinder  # noqa: E402
from capture import CaptureManager  # noqa: E402
from appblock import AppBlocker  # noqa: E402
from homemap import HomeMap  # noqa: E402
from web import build_app  # noqa: E402

DATA_DIR = os.environ.get("SENTINEL_DATA", "/data")


def load_options() -> dict:
    path = os.path.join(DATA_DIR, "options.json")
    if os.path.exists(path):
        with open(path, encoding="utf-8") as fh:
            return json.load(fh)
    return {"demo_mode": True, "routers": [{"name": "Demo router", "host": "192.168.10.1"}]}


def router_configs(options: dict, store: Store) -> list[dict]:
    """Routers saved from the app win; otherwise use add-on options that have a login."""
    if options.get("demo_mode"):
        return options.get("routers") or [{"name": "Demo router", "host": "192.168.10.1"}]
    if store.state.get("routers"):
        return store.state["routers"]
    return [r for r in options.get("routers") or []
            if r.get("password") or r.get("ssh_key_path")]


async def main() -> None:
    options = load_options()
    logging.basicConfig(
        level=getattr(logging, str(options.get("log_level", "info")).upper(), logging.INFO),
        format="%(asctime)s %(levelname)s %(name)s: %(message)s",
    )
    log = logging.getLogger("cudy_sentinel")
    demo = bool(options.get("demo_mode"))
    store = Store(DATA_DIR)
    drivers = [build_driver(r, demo) for r in router_configs(options, store)]
    if not drivers:
        log.warning("No router login yet - open the app and sign in to your Cudy router")
    log.info("Starting Cudy Sentinel with %d router(s)%s", len(drivers), " [DEMO MODE]" if demo else "")

    ha = HomeAssistant(options.get("notify_service"))
    monitor = Monitor(options, store, ha, drivers)
    monitor.rules = Rules(store)

    def router_ip() -> str | None:
        from monitor import default_gateway
        if monitor.drivers:
            host = monitor.drivers[0].host.split("://")[-1].split("/")[0].split(":")[0]
            if host and not monitor.options.get("demo_mode"):
                return host
        return default_gateway()

    monitor.netdiag = NetDiag(store, lambda: {**store.settings, "_wan_down": monitor.wan_down}, monitor.alert,
                              monitor.broadcast, router_ip)
    monitor.wan = WanManager(store, monitor)
    monitor.watch = IoTWatch(store, monitor)
    monitor.alarm = AlarmManager(store, monitor, ha, demo)
    monitor.guest = GuestManager(store, monitor)
    monitor.vpn = VPNManager(store, monitor, bool(options.get("vpn_gateway", True)), demo)

    if options.get("dns_enabled", True):
        shield = DNSShield(DATA_DIR, options.get("upstream_dns") or ["1.1.1.1"],
                           lambda: store.settings, monitor.client_for_ip, monitor.alert)
        monitor.dns = shield
        shield.upstream_for = monitor.vpn.dns_for_mac
        def _on_query(*args):
            store.log_dns(*args)
            if monitor.inspector is not None:
                monitor.inspector.on_dns(*args)
        shield.on_query = _on_query
        shield.rules = monitor.rules
        shield.guest_hook = monitor.guest.dns_answer
        await shield.start(int(options.get("dns_port", 53)))

    asyncio.create_task(load_oui(DATA_DIR))
    if demo and monitor.dns:
        from drivers.demo import demo_dns_loop
        asyncio.create_task(demo_dns_loop(monitor))

    # Direct link: https://<local_hostname>:<direct_port> with password + Face ID.
    hostname = str(options.get("local_hostname") or "sentinel.home.arpa").strip().lower()
    direct_port = int(options.get("direct_port") or 8443)
    auth = Auth(store, options.get("direct_access_password") or None, hostname, direct_port)
    tls = None
    ssl_ctx = None
    try:
        tls = LocalTLS(DATA_DIR, hostname, monitor.local_ip, options.get("tls_certfile"), options.get("tls_keyfile"))
        ssl_ctx = await asyncio.get_running_loop().run_in_executor(None, tls.ssl_context)
    except Exception as err:  # noqa: BLE001
        log.error("HTTPS for the direct link is unavailable: %s", err)
        tls = None
    if monitor.dns:
        monitor.dns.local_records[hostname] = lambda: monitor.local_ip
        monitor.dns.local_records[PORTAL_HOST] = lambda: monitor.local_ip

    app = build_app(monitor, options, lambda: [build_driver(r, demo) for r in router_configs(options, store)],
                    auth=auth, tls=tls, direct_port=direct_port)
    runner = web.AppRunner(app, access_log=None)
    await runner.setup()
    port = int(os.environ.get("SENTINEL_PORT", 8099))
    await web.TCPSite(runner, "0.0.0.0", port).start()
    log.info("Web UI on port %d (open it from the Home Assistant sidebar)", port)
    if ssl_ctx is not None:
        try:
            await web.TCPSite(runner, "0.0.0.0", direct_port, ssl_context=ssl_ctx).start()
            log.info("Direct link: https://%s:%d (also https://%s:%d)", hostname, direct_port, monitor.local_ip, direct_port)
        except OSError as err:
            log.error("Could not open port %d for the direct link: %s", direct_port, err)
    loop = asyncio.get_running_loop()
    stop = asyncio.Event()
    for sig in (signal.SIGTERM, signal.SIGINT):
        loop.add_signal_handler(sig, stop.set)
    runner_task = asyncio.create_task(monitor.run())
    asyncio.create_task(monitor.netdiag.run())
    asyncio.create_task(monitor.watch.run())
    asyncio.create_task(monitor.alarm.run())
    asyncio.create_task(monitor.guest.run())
    await monitor.guest.start_portal(int(os.environ.get("SENTINEL_PORTAL_PORT") or store.state["guest"].get("portal_port")
                                         or options.get("guest_portal_port") or 80))
    monitor.flows = FlowTracker(store, monitor)
    monitor.inspector = Inspector(monitor)
    monitor.leaks = LeakFinder(store, monitor)
    monitor.capture = CaptureManager(store, monitor, DATA_DIR, demo)
    monitor.appblock = AppBlocker(store, monitor)
    monitor.homemap = HomeMap(store, monitor)
    asyncio.create_task(monitor.appblock.run())
    if monitor.dns:
        monitor.dns.on_lookup = monitor.flows.on_dns
        monitor.dns.on_answer = monitor.flows.on_answer
    asyncio.create_task(monitor.flows.run())
    await stop.wait()
    log.info("Stopping: removing VPN tunnels created on this machine")
    runner_task.cancel()
    store.flush(force=True)
    await monitor.vpn.shutdown()
    await runner.cleanup()


if __name__ == "__main__":
    asyncio.run(main())
