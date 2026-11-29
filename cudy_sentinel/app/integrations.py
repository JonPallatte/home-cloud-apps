"""Home Assistant notifications/events and the IEEE OUI vendor database."""

from __future__ import annotations

import asyncio
import csv
import io
import json
import logging
import os
import time
from typing import Any, Callable

import aiohttp

import classify

_LOGGER = logging.getLogger(__name__)

OUI_URL = "https://standards-oui.ieee.org/oui/oui.csv"


class HomeAssistant:
    def __init__(self, notify_service: str | None) -> None:
        self.token = os.environ.get("SENTINEL_HA_TOKEN") or os.environ.get("SUPERVISOR_TOKEN")
        self.base = os.environ.get("SENTINEL_HA_URL", "http://supervisor/core") + "/api"
        # Supervisor proxies Core's websocket at /core/websocket; a plain Core URL uses /api/websocket.
        self.ws_url = (os.environ["SENTINEL_HA_URL"].replace("http", "ws", 1) + "/api/websocket"
                       if "SENTINEL_HA_URL" in os.environ else "ws://supervisor/core/websocket")
        self.notify_service = (notify_service or "").strip()
        self._session: aiohttp.ClientSession | None = None
        self.ws_connected = False

    @property
    def available(self) -> bool:
        return bool(self.token)

    def session(self) -> aiohttp.ClientSession:
        if self._session is None or self._session.closed:
            self._session = aiohttp.ClientSession(headers={"Authorization": f"Bearer {self.token}"},
                                                  timeout=aiohttp.ClientTimeout(total=20))
        return self._session

    async def get_json(self, path: str) -> Any:
        if not self.token:
            return None
        try:
            async with self.session().get(f"{self.base}{path}") as r:
                if r.status == 200:
                    return await r.json()
        except (aiohttp.ClientError, asyncio.TimeoutError) as err:
            _LOGGER.debug("HA GET %s failed: %s", path, err)
        return None

    async def get_bytes(self, path: str, timeout: float = 10) -> bytes | None:
        if not self.token:
            return None
        try:
            async with self.session().get(f"{self.base}{path}", timeout=aiohttp.ClientTimeout(total=timeout)) as r:
                if r.status == 200:
                    return await r.read()
        except (aiohttp.ClientError, asyncio.TimeoutError) as err:
            _LOGGER.debug("HA GET %s failed: %s", path, err)
        return None

    async def call_service(self, domain: str, service: str, data: dict[str, Any], timeout: float = 15) -> bool:
        if not self.token:
            return False
        try:
            async with self.session().post(f"{self.base}/services/{domain}/{service}", json=data,
                                           timeout=aiohttp.ClientTimeout(total=timeout)) as r:
                if r.status >= 400:
                    _LOGGER.warning("HA service %s.%s -> %s %s", domain, service, r.status, (await r.text())[:200])
                return r.status < 400
        except (aiohttp.ClientError, asyncio.TimeoutError) as err:
            _LOGGER.warning("HA service %s.%s failed: %s", domain, service, err)
            return False

    async def states(self) -> list[dict[str, Any]]:
        return await self.get_json("/states") or []

    async def listen(self, on_state: Callable[[str, dict | None, dict | None], Any]) -> None:
        """Follow Home Assistant state changes over the websocket API (reconnects forever)."""
        if not self.token:
            return
        msg_id = 0
        while True:
            try:
                async with aiohttp.ClientSession() as s:
                    async with s.ws_connect(self.ws_url, heartbeat=30) as ws:
                        await ws.receive_json()  # auth_required
                        await ws.send_json({"type": "auth", "access_token": self.token})
                        if (await ws.receive_json()).get("type") != "auth_ok":
                            _LOGGER.error("Home Assistant websocket auth failed")
                            return
                        msg_id += 1
                        await ws.send_json({"id": msg_id, "type": "subscribe_events", "event_type": "state_changed"})
                        self.ws_connected = True
                        async for msg in ws:
                            if msg.type != aiohttp.WSMsgType.TEXT:
                                continue
                            data = json.loads(msg.data)
                            ev = data.get("event", {}).get("data") if data.get("type") == "event" else None
                            if ev:
                                res = on_state(ev.get("entity_id", ""), ev.get("old_state"), ev.get("new_state"))
                                if asyncio.iscoroutine(res):
                                    asyncio.ensure_future(res)
            except (aiohttp.ClientError, asyncio.TimeoutError, OSError, ValueError) as err:
                _LOGGER.debug("HA websocket dropped: %s", err)
            self.ws_connected = False
            await asyncio.sleep(10)

    async def _post(self, path: str, payload: dict[str, Any]) -> None:
        if not self.token:
            return
        try:
            async with self.session().post(f"{self.base}{path}", json=payload) as r:
                if r.status >= 400:
                    _LOGGER.warning("HA API %s -> %s", path, r.status)
        except (aiohttp.ClientError, asyncio.TimeoutError) as err:
            _LOGGER.debug("HA API call failed: %s", err)

    async def alert(self, event: dict[str, Any]) -> None:
        await self._post("/events/cudy_sentinel_alert", event)
        if event["level"] in ("warning", "critical"):
            await self._post("/services/persistent_notification/create", {
                "title": f"🛡️ {event['title']}", "message": event["message"],
                "notification_id": f"cudy_sentinel_{event['kind']}_{event.get('mac') or ''}",
            })
        if self.notify_service:
            svc = self.notify_service.replace("notify.", "")
            payload: dict[str, Any] = {"title": event["title"], "message": event["message"]}
            if event.get("image"):
                payload.setdefault("data", {})["image"] = event["image"]
            if event.get("url"):
                payload.setdefault("data", {})["url"] = event["url"]
            if event.get("critical"):
                # iPhone critical alert: sounds even on silent / Focus (needs Critical Alerts allowed in the HA app).
                payload.setdefault("data", {})["push"] = {"sound": {"name": "default", "critical": 1, "volume": 1.0},
                                                          "interruption-level": "critical"}
            elif event["level"] == "critical":
                payload.setdefault("data", {})["push"] = {"interruption-level": "time-sensitive"}
            await self._post(f"/services/notify/{svc}", payload)

    async def publish_state(self, state: dict[str, Any]) -> None:
        """Expose a few headline sensors in HA without an extra integration."""
        sensors = {
            "sensor.cudy_sentinel_download": (state["down_mbps"], {"unit_of_measurement": "Mbit/s", "friendly_name": "Network download", "icon": "mdi:download-network"}),
            "sensor.cudy_sentinel_upload": (state["up_mbps"], {"unit_of_measurement": "Mbit/s", "friendly_name": "Network upload", "icon": "mdi:upload-network"}),
            "sensor.cudy_sentinel_devices_online": (state["online"], {"friendly_name": "Devices online", "icon": "mdi:devices"}),
            "sensor.cudy_sentinel_dns_blocked": (state["dns_blocked"], {"friendly_name": "DNS queries blocked", "icon": "mdi:shield-check", "state_class": "total_increasing"}),
            "sensor.cudy_sentinel_security_score": (state["score"], {"friendly_name": "Network security score", "unit_of_measurement": "%", "icon": "mdi:shield-home"}),
        }
        for entity, (value, attrs) in sensors.items():
            await self._post(f"/states/{entity}", {"state": value, "attributes": attrs})


async def load_oui(data_dir: str) -> None:
    path = os.path.join(data_dir, "oui.csv")
    fresh = os.path.exists(path) and time.time() - os.path.getmtime(path) < 30 * 86400
    if not fresh:
        try:
            async with aiohttp.ClientSession(timeout=aiohttp.ClientTimeout(total=90)) as s:
                async with s.get(OUI_URL, headers={"User-Agent": "Mozilla/5.0 CudySentinel"}) as r:
                    if r.status == 200:
                        body = await r.read()
                        with open(path, "wb") as fh:
                            fh.write(body)
        except (aiohttp.ClientError, asyncio.TimeoutError, OSError) as err:
            _LOGGER.info("OUI download failed (using built-in table): %s", err)
    if not os.path.exists(path):
        return

    def parse() -> dict[str, str]:
        out: dict[str, str] = {}
        with open(path, encoding="utf-8", errors="ignore") as fh:
            for row in csv.reader(io.StringIO(fh.read())):
                if len(row) >= 3 and len(row[1]) == 6:
                    out[row[1].lower()] = row[2].strip()
        return out

    classify.IEEE_OUI.update(await asyncio.get_running_loop().run_in_executor(None, parse))
    _LOGGER.info("Loaded %d OUI vendor prefixes", len(classify.IEEE_OUI))
