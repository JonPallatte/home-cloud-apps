# MBO Aircon Control (v1.0.1)

Control your WiFi aircon from a Home Assistant sidebar panel, and decode
MBO / rebadged split-unit error codes (E1–E9, F1–F5, H3–H6, P1–P8 and more).

## 1. Get the aircon into Home Assistant first

This add-on controls an existing `climate.` entity. It doesn't talk to the
aircon directly. Which integration you need depends on the phone app your MBO uses:

| Phone app the aircon uses | Home Assistant integration |
| --- | --- |
| Gree+ / EWPE Smart | Built-in **Gree Climate** integration |
| NetHome Plus / SmartHome / MSmartHome | **Midea AC LAN** (HACS: `wuwentao/midea_ac_lan`) |
| Smart Life / Tuya | Built-in **Tuya** integration (or **LocalTuya** via HACS) |
| AC Freedom (Broadlink) | **Broadlink** / HACS `ac_freedom` integrations |

Once it's added you'll have an entity like `climate.lounge`.

## 2. Configure

```yaml
code_set: auto          # auto | gree | midea | sa_generic | common
poll_seconds: 5
notify_on_error: true
units:                  # leave as [] to show every climate entity
  - entity: climate.lounge_upstairs
    name: Lounge upstairs
    error_sensor: sensor.lounge_upstairs_error_code   # optional
    code_set: gree                                    # optional per unit
```

## Error detection

The add-on looks for an error code in this order:
1. The `error_sensor` entity you configured for that unit.
2. Climate attributes named `error_code`, `error`, `fault_code`, `fault`,
   `err_code`, `malfunction` and similar (Midea AC LAN and some Tuya devices expose these).

When a new error appears, you get a Home Assistant notification and an
entry on the History tab. If your integration reports no error codes, look up
the code shown on the indoor display on the **Error codes** tab.

## Which code set is my MBO?

MBO units are rebadged, so the code meanings depend on the factory. E6 tells you which one you have:
- Indoor fan stops → `midea`
- Indoor fan runs, outdoor unit doesn't start → `gree`
- Ice on the coil or dirty filters → `sa_generic`

Code lists are compiled from factory and service-manual sources and may not
match every model. Always confirm with the unit's manual or dealer.
