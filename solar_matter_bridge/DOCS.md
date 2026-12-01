# Solar Matter Bridge

Publishes Solar's Home Assistant sensors to Apple Home (or Google Home, Alexa, or any other Matter controller) as a Matter bridge.

| Solar entity | Default Matter type | What Apple Home shows |
|---|---|---|
| `sensor.solar_app_pv_total_power` | Electrical Sensor (0x0510) | Power reading, iOS/tvOS 27+ |
| `sensor.solar_app_pv1_power` | Electrical Sensor (0x0510) | Power reading, iOS/tvOS 27+ |
| `sensor.solar_app_pv2_power` | Electrical Sensor (0x0510) | Power reading, iOS/tvOS 27+ |
| `sensor.solar_app_battery_soc` | Humidity Sensor (0x0307) | A **%** tile on the Home screen |
| `sensor.solar_app_load_power` | Electrical Sensor (0x0510) | Power reading, iOS/tvOS 27+ |

## Requirements

- An Apple TV or HomePod set up as your home hub (Apple needs one for Matter).
- IPv6 enabled on your network and in Home Assistant (Settings → System → Network).
- iOS/tvOS 27 or later to see power readings from Electrical Sensors.

## Pairing

1. Start the app, then open **Solar Matter** in the sidebar (or **Open Web UI**).
2. In the Home app, tap **+ → Add Accessory** and scan the QR code. You can also type the 11-digit code.
3. Accept the "Uncertified Accessory" warning. This is normal for home-made Matter bridges.

> Change `passcode` from the default **before** you pair. To change it later, stop the app, uninstall it (this deletes its pairing data), reinstall, and pair again.

## Options

- **power_display**
  - `electrical_sensor` (default) is a real Matter power measurement.
  - `light_sensor` is a fallback number tile that works on any iOS version. The value is in watts but Apple labels it "lux".
- **battery_display**
  - `humidity_sensor` (default) shows SOC as a % tile.
  - `power_source` reports a true battery level. Apple only shows it inside the accessory's details and in low-battery alerts.
- **entities**: add or remove sensors. `kind` is `power` (W or kW, converted automatically) or `battery` (%).

After changing options, restart the app. Removing or adding entities changes the accessories in Apple Home.

## Troubleshooting

**Opening the app shows a different app (for example Cudy Sentinel).** This app uses host networking, so its page is served on port 8471 of the Home Assistant machine. If another app already uses that port, Home Assistant opens that app's page instead. Version 1.0.0 (the first zip, installed as a *local* app) used port 8099, which clashes with Cudy Sentinel. Uninstall the local copy and install Solar Matter Bridge from this repository. From 1.0.2 the app stops with an error in its **Log** tab if its port is taken.

## Known limitations

- Apple Home has no concept of solar *generation*. PV shown as an Electrical Sensor may be counted as consumption in the Energy view's whole-home total. If that's misleading, switch `power_display` to `light_sensor`, or remove the PV entities and keep only load power as an Electrical Sensor.
- Bridged accessories add to the whole-home Energy total but don't get their own line item in Apple's Energy view.
- Classic HomeKit (the HomeKit Bridge integration) can't carry power data at all. That's why this uses Matter.
- If an entity is `unavailable`, its accessory shows "No Response" until a value comes back.
