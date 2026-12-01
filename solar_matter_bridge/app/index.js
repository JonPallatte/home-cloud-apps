/**
 * Solar Matter Bridge
 *
 * Reads Solar's Home Assistant sensors and publishes them as a Matter bridge
 * so Apple Home (or any Matter controller) can show them.
 *
 *  - Power sensors (W)   -> Matter Electrical Sensor (0x0510) with Electrical
 *                           Power Measurement, or a Light Sensor "number tile".
 *  - Battery SOC (%)     -> Matter Humidity Sensor (shows a % tile), or
 *                           Electrical Sensor + Power Source battery level.
 */
import fs from "node:fs";
import http from "node:http";
import { Environment, ServerNode, Endpoint, VendorId } from "@matter/main";
import { AggregatorEndpoint } from "@matter/main/endpoints/aggregator";
import { ElectricalSensorEndpoint } from "@matter/main/endpoints/electrical-sensor";
import { HumiditySensorDevice } from "@matter/main/devices/humidity-sensor";
import { LightSensorDevice } from "@matter/main/devices/light-sensor";
import { BridgedDeviceBasicInformationServer } from "@matter/main/behaviors/bridged-device-basic-information";
import { PowerTopologyServer } from "@matter/main/behaviors/power-topology";
import { ElectricalPowerMeasurementServer } from "@matter/main/behaviors/electrical-power-measurement";
import { PowerSourceServer } from "@matter/main/behaviors/power-source";
import { ElectricalPowerMeasurement, PowerSource } from "@matter/main/clusters";
import { MeasurementType } from "@matter/main/types";
import QRCode from "qrcode";

// ---------------------------------------------------------------- config ---

const APP_VERSION = process.env.APP_VERSION ?? "dev";
const OPTIONS_FILE = process.env.OPTIONS_FILE ?? "/data/options.json";
const DEFAULT_ENTITIES = [
    { entity_id: "sensor.solar_app_pv_total_power", name: "Solar PV Total", kind: "power" },
    { entity_id: "sensor.solar_app_pv1_power", name: "Solar PV1", kind: "power" },
    { entity_id: "sensor.solar_app_pv2_power", name: "Solar PV2", kind: "power" },
    { entity_id: "sensor.solar_app_battery_soc", name: "Battery", kind: "battery" },
    { entity_id: "sensor.solar_app_load_power", name: "House Load", kind: "power" },
];

function loadOptions() {
    let opts = {};
    try {
        opts = JSON.parse(fs.readFileSync(OPTIONS_FILE, "utf8"));
    } catch {
        log(`v${APP_VERSION}: no options file at ${OPTIONS_FILE}, using defaults`);
    }
    return {
        bridgeName: opts.bridge_name || "Solar Bridge",
        powerAs: opts.power_display === "light_sensor" ? "light_sensor" : "electrical_sensor",
        batteryAs: opts.battery_display === "power_source" ? "power_source" : "humidity_sensor",
        pollSeconds: Math.max(5, Number(opts.poll_interval_seconds) || 15),
        port: Number(opts.matter_port) || 5541,
        passcode: Number(opts.passcode) || 20202024,
        discriminator: Number(opts.discriminator) || 3841,
        entities: Array.isArray(opts.entities) && opts.entities.length ? opts.entities : DEFAULT_ENTITIES,
        haUrl: process.env.HA_URL ?? "http://supervisor/core",
        haToken: process.env.HA_TOKEN ?? process.env.SUPERVISOR_TOKEN,
        storagePath: process.env.STORAGE_PATH ?? "/data/matter",
        webPort: Number(process.env.WEB_PORT) || 8471,
    };
}

function log(...args) {
    console.log(new Date().toISOString(), "[solar-matter-bridge]", ...args);
}

// ------------------------------------------------------- HA state reader ---

async function fetchState(cfg, entityId) {
    const res = await fetch(`${cfg.haUrl}/api/states/${entityId}`, {
        headers: { Authorization: `Bearer ${cfg.haToken}`, "Content-Type": "application/json" },
    });
    if (!res.ok) throw new Error(`HTTP ${res.status} for ${entityId}`);
    const body = await res.json();
    const value = Number.parseFloat(body.state);
    if (!Number.isFinite(value)) return { value: null, unit: body.attributes?.unit_of_measurement };
    return { value, unit: body.attributes?.unit_of_measurement };
}

/** Normalise power readings to watts (Solar publishes W, but kW is handled too). */
function toWatts(value, unit) {
    if (value === null) return null;
    return unit && unit.toLowerCase() === "kw" ? value * 1000 : value;
}

// -------------------------------------------------- Matter value helpers ---

const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));

/** Illuminance cluster encodes lux as 10000*log10(lux)+1. We feed watts in as "lux". */
const wattsToIlluminance = w => (w === null ? null : w <= 0 ? 0 : clamp(Math.round(10000 * Math.log10(w) + 1), 1, 0xfffe));
/** Humidity cluster encodes % * 100. */
const percentToHumidity = p => (p === null ? null : clamp(Math.round(p * 100), 0, 10000));
/** Power Source battery percent is 0..200 (half-percent steps). */
const percentToBatPercent = p => (p === null ? null : clamp(Math.round(p * 2), 0, 200));

const PowerMeasurementServer = ElectricalPowerMeasurementServer.with("AlternatingCurrent");
const NodePowerTopologyServer = PowerTopologyServer.with("NodeTopology");
const BatteryPowerSourceServer = PowerSourceServer.with("Battery");

function bridgedInfo(entity, index) {
    return {
        nodeLabel: entity.name.slice(0, 32),
        productName: entity.name.slice(0, 32),
        productLabel: entity.name.slice(0, 64),
        vendorName: "Home Assistant",
        serialNumber: `solar-${index}-${entity.entity_id}`.slice(0, 32),
        uniqueId: `u-${entity.entity_id}`.slice(0, 32),
        reachable: true,
    };
}

function endpointId(entity) {
    return entity.entity_id.replace(/[^a-zA-Z0-9]/g, "_");
}

/** Build one bridged Matter endpoint for a Solar entity. Returns {endpoint, update(value)}. */
function buildEndpoint(cfg, entity, index) {
    const id = endpointId(entity);
    const info = bridgedInfo(entity, index);

    if (entity.kind === "battery") {
        if (cfg.batteryAs === "power_source") {
            const endpoint = new Endpoint(
                ElectricalSensorEndpoint.with(
                    BridgedDeviceBasicInformationServer,
                    NodePowerTopologyServer,
                    BatteryPowerSourceServer,
                ),
                {
                    id,
                    bridgedDeviceBasicInformation: info,
                    powerSource: {
                        status: PowerSource.PowerSourceStatus.Active,
                        order: 0,
                        description: "Home battery",
                        batPercentRemaining: null,
                        batChargeLevel: PowerSource.BatChargeLevel.Ok,
                        batReplacementNeeded: false,
                        batReplaceability: PowerSource.BatReplaceability.NotReplaceable,
                        endpointList: [],
                    },
                },
            );
            return {
                endpoint,
                update: async pct => {
                    const level =
                        pct === null || pct > 30
                            ? PowerSource.BatChargeLevel.Ok
                            : pct > 10
                              ? PowerSource.BatChargeLevel.Warning
                              : PowerSource.BatChargeLevel.Critical;
                    await endpoint.set({
                        powerSource: { batPercentRemaining: percentToBatPercent(pct), batChargeLevel: level },
                    });
                },
            };
        }
        const endpoint = new Endpoint(HumiditySensorDevice.with(BridgedDeviceBasicInformationServer), {
            id,
            bridgedDeviceBasicInformation: info,
            relativeHumidityMeasurement: { measuredValue: null, minMeasuredValue: 0, maxMeasuredValue: 10000 },
        });
        return {
            endpoint,
            update: async pct => {
                await endpoint.set({ relativeHumidityMeasurement: { measuredValue: percentToHumidity(pct) } });
            },
        };
    }

    // power
    if (cfg.powerAs === "light_sensor") {
        const endpoint = new Endpoint(LightSensorDevice.with(BridgedDeviceBasicInformationServer), {
            id,
            bridgedDeviceBasicInformation: info,
            illuminanceMeasurement: { measuredValue: null, minMeasuredValue: 1, maxMeasuredValue: 0xfffe },
        });
        return {
            endpoint,
            update: async w => {
                await endpoint.set({ illuminanceMeasurement: { measuredValue: wattsToIlluminance(w) } });
            },
        };
    }

    const endpoint = new Endpoint(
        ElectricalSensorEndpoint.with(BridgedDeviceBasicInformationServer, NodePowerTopologyServer, PowerMeasurementServer),
        {
            id,
            bridgedDeviceBasicInformation: info,
            electricalPowerMeasurement: {
                powerMode: ElectricalPowerMeasurement.PowerMode.Ac,
                numberOfMeasurementTypes: 1,
                accuracy: [
                    {
                        measurementType: MeasurementType.ActivePower,
                        measured: true,
                        minMeasuredValue: -100_000_000, // -100 kW in mW
                        maxMeasuredValue: 100_000_000,
                        accuracyRanges: [{ rangeMin: -100_000_000, rangeMax: 100_000_000, fixedMax: 10_000 }],
                    },
                ],
                activePower: null,
            },
        },
    );
    return {
        endpoint,
        update: async w => {
            await endpoint.set({
                electricalPowerMeasurement: { activePower: w === null ? null : Math.round(w * 1000) },
            });
        },
    };
}

// ----------------------------------------------------------- web (QR) UI ---

const ICONS = {
    sun: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/></svg>',
    battery: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><rect x="2" y="7" width="17" height="10" rx="2"/><path d="M22 11v2"/><path d="M6 10v4M9.5 10v4M13 10v4"/></svg>',
    home: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 11l9-7 9 7"/><path d="M5 10v10h14V10"/><path d="M13 13l-2 3h3l-2 3"/></svg>',
};

function readingIcon(r) {
    if (r.kind === "battery") return ["battery", "#34c759"];
    if (/load|house|home|consum/i.test(r.entity_id + r.name)) return ["home", "#0a84ff"];
    return ["sun", "#ff9f0a"];
}

function matterTypeLabel(cfg, kind) {
    if (kind === "battery") return cfg.batteryAs === "power_source" ? "Battery level (Power Source)" : "Percentage tile (Humidity Sensor)";
    return cfg.powerAs === "light_sensor" ? "Number tile (Light Sensor)" : "Power meter (Electrical Sensor)";
}

function formatValue(r) {
    if (r.value === null || r.value === undefined) return '<span class="na">—</span>';
    if (r.kind === "battery") return `${Math.round(r.value)}<small>%</small>`;
    return Math.abs(r.value) >= 1000
        ? `${(r.value / 1000).toFixed(2)}<small>kW</small>`
        : `${Math.round(r.value)}<small>W</small>`;
}

function startWebUi(cfg, getStatus) {
    const server = http.createServer(async (req, res) => {
        const s = getStatus();
        if (req.url?.endsWith("status.json")) {
            res.writeHead(200, { "Content-Type": "application/json", "Cache-Control": "no-store" });
            res.end(JSON.stringify(s, null, 2));
            return;
        }
        const qrSvg =
            s.qrPairingCode && !s.commissioned
                ? await QRCode.toString(s.qrPairingCode, { type: "svg", margin: 0, width: 220, color: { dark: "#1c1c1e", light: "#ffffff" } })
                : "";
        const tiles = s.readings
            .map(r => {
                const [icon, color] = readingIcon(r);
                const bar =
                    r.kind === "battery" && r.value !== null
                        ? `<div class="bar"><span style="width:${Math.max(0, Math.min(100, r.value))}%;background:${color}"></span></div>`
                        : "";
                return `<div class="tile">
  <div class="tile-head"><span class="ico" style="color:${color};background:${color}1f">${ICONS[icon]}</span>
  <span class="state ${r.error ? "bad" : "ok"}">${r.error ? esc(r.error) : "Live"}</span></div>
  <div class="name">${esc(r.name)}</div>
  <div class="value">${formatValue(r)}</div>${bar}
  <div class="meta"><code>${esc(r.entity_id)}</code><br>Apple Home: ${esc(matterTypeLabel(cfg, r.kind))}</div>
</div>`;
            })
            .join("");
        const pairing = s.commissioned
            ? `<div class="card pair"><div class="pair-ok"><span class="dot"></span><div><h2>Paired</h2>
<p>Connected to ${s.fabrics} Matter controller${s.fabrics === 1 ? "" : "s"}. Readings update every ${cfg.pollSeconds} seconds.</p>
<p class="hint">To add another controller, open the bridge in Apple Home → Accessory Settings → <b>Turn On Pairing Mode</b>.</p></div></div></div>`
            : `<div class="card pair"><div class="qr">${qrSvg}</div><div><h2>Pair with Apple Home</h2>
<ol><li>Open the <b>Home</b> app and tap <b>+</b> → <b>Add Accessory</b>.</li><li>Scan this code.</li><li>Tap <b>Add Anyway</b> at the "Uncertified Accessory" prompt.</li></ol>
<p class="hint">Or enter the setup code</p><div class="code">${esc(formatManual(s.manualPairingCode))}</div></div></div>`;
        res.writeHead(200, { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store" });
        res.end(`<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Solar Matter Bridge</title>
<style>
:root{--bg:#f2f2f7;--card:#fff;--text:#1c1c1e;--muted:#6e6e73;--line:#e5e5ea}
@media (prefers-color-scheme:dark){:root{--bg:#000;--card:#1c1c1e;--text:#f5f5f7;--muted:#98989d;--line:#2c2c2e}}
*{box-sizing:border-box}body{margin:0;font-family:-apple-system,BlinkMacSystemFont,"Inter","Segoe UI",Roboto,sans-serif;background:var(--bg);color:var(--text)}
header{display:flex;align-items:center;justify-content:space-between;padding:22px 32px;background:var(--card);border-bottom:1px solid var(--line)}
header h1{font-size:22px;margin:0;font-weight:650}header .sub{color:var(--muted);font-size:14px;margin-top:2px}
.pill{padding:7px 14px;border-radius:999px;font-size:14px;font-weight:600}
.pill.ok{background:#34c7591f;color:#248a3d}.pill.wait{background:#ff9f0a24;color:#c93400}
main{padding:28px 32px;max-width:1500px;margin:0 auto}
.grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(270px,1fr));gap:18px;margin-bottom:22px}
.tile,.card{background:var(--card);border-radius:20px;padding:22px;box-shadow:0 1px 2px #0000000d,0 4px 18px #00000008}
.tile-head{display:flex;justify-content:space-between;align-items:center}
.ico{width:46px;height:46px;border-radius:14px;display:grid;place-items:center}.ico svg{width:26px;height:26px}
.state{font-size:12px;font-weight:600;padding:4px 10px;border-radius:999px}.state.ok{background:#34c7591a;color:#248a3d}.state.bad{background:#ff3b301a;color:#d70015}
.name{margin-top:18px;font-size:16px;color:var(--muted);font-weight:500}
.value{font-size:46px;font-weight:700;letter-spacing:-1px;margin-top:4px}.value small{font-size:20px;font-weight:600;color:var(--muted);margin-left:4px;letter-spacing:0}
.na{color:var(--muted)}
.bar{height:8px;border-radius:99px;background:var(--line);margin-top:10px;overflow:hidden}.bar span{display:block;height:100%;border-radius:99px}
.meta{margin-top:16px;padding-top:14px;border-top:1px solid var(--line);font-size:13px;color:var(--muted);line-height:1.6}
code{font-family:ui-monospace,SFMono-Regular,Menlo,monospace;font-size:12.5px}
.pair{display:flex;gap:32px;align-items:center}.pair h2{margin:0 0 10px;font-size:20px}.pair ol{margin:0 0 14px;padding-left:20px;line-height:1.9;font-size:15px}
.qr{background:#fff;padding:16px;border-radius:16px;border:1px solid var(--line);line-height:0}
.code{font-size:30px;font-weight:700;letter-spacing:3px;font-family:ui-monospace,Menlo,monospace}
.hint{color:var(--muted);font-size:14px;margin:6px 0}
.pair-ok{display:flex;gap:18px;align-items:flex-start}.pair-ok p{margin:0 0 6px;font-size:15px}
.dot{width:14px;height:14px;border-radius:50%;background:#34c759;margin-top:7px;box-shadow:0 0 0 6px #34c75926}
footer{color:var(--muted);font-size:13px;text-align:center;padding:4px 0 26px}
@media (max-width:640px){header,main{padding-left:16px;padding-right:16px}.pair{flex-direction:column;align-items:flex-start}}
</style></head><body>
<header><div><h1>Solar Matter Bridge</h1><div class="sub">${esc(cfg.bridgeName)} · ${s.readings.length} accessories over Matter</div></div>
<span class="pill ${s.commissioned ? "ok" : "wait"}">${s.commissioned ? "Paired" : "Waiting to pair"}</span></header>
<main><div class="grid">${tiles}</div>${pairing}</main>
<footer>v${APP_VERSION} · refreshes automatically</footer>
<script>setTimeout(()=>location.reload(),${Math.max(10, cfg.pollSeconds) * 1000});</script>
</body></html>`);
    });
    server.on("error", err => {
        if (err.code === "EADDRINUSE") {
            log(
                `ERROR: port ${cfg.webPort} is already used by another app on this machine. ` +
                    "Because this app uses host networking, Home Assistant would open that other app's page instead of this one. " +
                    "Stop the other app (or the old local copy of Solar Matter Bridge) and restart this one.",
            );
        } else {
            log(`ERROR: web UI could not start on port ${cfg.webPort}:`, err.message);
        }
        process.exit(1);
    });
    server.listen(cfg.webPort, () => log(`Web UI on port ${cfg.webPort}`));
}

function formatManual(code) {
    if (!code) return "starting…";
    const c = String(code);
    return c.length === 11 ? `${c.slice(0, 4)}-${c.slice(4, 7)}-${c.slice(7)}` : c;
}

const esc = s => String(s).replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);

// ------------------------------------------------------------------ main ---

async function main() {
    const cfg = loadOptions();
    log(`Solar Matter Bridge v${APP_VERSION} starting (web UI port ${cfg.webPort}, Matter port ${cfg.port})`);
    if (!cfg.haToken) log("WARNING: no SUPERVISOR_TOKEN/HA_TOKEN set — Home Assistant reads will fail");

    Environment.default.vars.set("storage.path", cfg.storagePath);

    const server = await ServerNode.create({
        id: "solar-matter-bridge",
        network: { port: cfg.port },
        commissioning: { passcode: cfg.passcode, discriminator: cfg.discriminator },
        productDescription: { name: cfg.bridgeName, deviceType: AggregatorEndpoint.deviceType },
        basicInformation: {
            vendorName: "Home Assistant",
            vendorId: VendorId(0xfff1),
            softwareVersion: 1,
            softwareVersionString: "1.0.0",
            hardwareVersion: 1,
            hardwareVersionString: "1.0",
            nodeLabel: cfg.bridgeName.slice(0, 32),
            productName: "Solar Matter Bridge",
            productLabel: "Solar Matter Bridge",
            productId: 0x8000,
            serialNumber: "SMB-0001",
            uniqueId: "solar-matter-bridge",
        },
    });

    const aggregator = new Endpoint(AggregatorEndpoint, { id: "solar" });
    await server.add(aggregator);

    const devices = [];
    for (const [i, entity] of cfg.entities.entries()) {
        const kind = entity.kind === "battery" ? "battery" : "power";
        const e = { ...entity, kind, name: entity.name || entity.entity_id };
        const built = buildEndpoint(cfg, e, i);
        await aggregator.add(built.endpoint);
        devices.push({ entity: e, ...built, last: { value: null, unit: null, error: "waiting" } });
        log(`Exposed ${e.entity_id} as ${kind === "battery" ? cfg.batteryAs : cfg.powerAs}`);
    }

    const poll = async () => {
        for (const d of devices) {
            try {
                const { value, unit } = await fetchState(cfg, d.entity.entity_id);
                const v = d.entity.kind === "battery" ? value : toWatts(value, unit);
                await d.update(v);
                d.last = { value: v === null ? null : Math.round(v * 10) / 10, unit: d.entity.kind === "battery" ? "%" : "W", error: v === null ? "unavailable" : null };
                await d.endpoint.set({ bridgedDeviceBasicInformation: { reachable: v !== null } });
            } catch (err) {
                d.last = { ...d.last, error: String(err.message ?? err) };
            }
        }
    };

    startWebUi(cfg, () => {
        const c = server.state.commissioning;
        return {
            commissioned: c.commissioned,
            fabrics: Object.keys(c.fabrics ?? {}).length,
            qrPairingCode: c.pairingCodes?.qrPairingCode,
            manualPairingCode: c.pairingCodes?.manualPairingCode,
            readings: devices.map(d => ({ name: d.entity.name, entity_id: d.entity.entity_id, kind: d.entity.kind, ...d.last })),
        };
    });

    await poll();
    setInterval(() => poll().catch(err => log("poll error", err)), cfg.pollSeconds * 1000);

    await server.start();

    const { qrPairingCode, manualPairingCode } = server.state.commissioning.pairingCodes;
    if (!server.state.commissioning.commissioned) {
        log("Not paired yet. Open the add-on Web UI for the QR code, or use manual code:", manualPairingCode, "QR:", qrPairingCode);
    } else {
        log("Bridge already paired — running.");
    }
}

main().catch(err => {
    console.error(err);
    process.exit(1);
});
