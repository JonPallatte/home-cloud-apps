# Changelog

## 1.0.2
- Fix: opening Solar Matter Bridge could show Cudy Sentinel instead. Version 1.0.0 (the first zip) used the same web port as Cudy Sentinel (8099). Because both apps use host networking, Home Assistant opened whichever app held that port. 1.0.1 and later use port 8471.
- The app now stops with a clear error in its log if its web port is already taken, instead of failing silently.
- Logs its version and ports at startup.

## 1.0.1
- Moved into the Home Cloud apps repository, so Home Assistant gets updates automatically.
- Redesigned status page: live tiles for each reading, pairing QR code and setup code, dark mode.
- Status page now uses port 8471, so it doesn't clash with the other apps.
- Built on the official Node 22 Alpine image.

## 1.0.0
- First release: exposes Solar's PV, battery SOC and load sensors to Matter controllers.
- Power as Matter Electrical Sensor (0x0510) or Light Sensor; battery as Humidity Sensor or Power Source.
- Ingress web page with pairing QR code and live readings.
