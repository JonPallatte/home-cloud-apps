# Changelog

## 1.1.2 – 2026-11-29
- Demo mode uses neutral example people and places instead of real ones.
- Published in the Home Cloud apps repository on GitHub, so Home Assistant can install and update it from there.

## 1.1.1 – 2026-11-28
- Fix: opening the add-on from the Home Assistant sidebar showed the locked screen or API errors instead of the app. The ingress check now uses the real connection address and ignores forwarded headers.
- Security: a forged `X-Forwarded-For` header can no longer bypass the sidebar-only / password check.

## 1.1.0 – 2026-11-28
- Shares the device list (names, owners and device types, never locations) at `/share/findmy_tracker/devices.json`, so Home Cloud's storage bank can create a folder for each person's iPhone, iPad and Mac.
- Needs access to the `share` folder for this.

## 1.0.0 – 2026-11-28
- First release.
- Sign in to iCloud (one or more Apple IDs, Family Sharing aware) with 2FA from the web UI.
- Live map with each person's latest location, accuracy, battery and distance apart.
- History: today / yesterday / 7 days / custom range, multi-person tracks, replay slider, stop detection.
- CSV and GPX export.
- 2-year retention (configurable 3 months – 3 years), automatic clean-up.
- Runs in the Home Assistant sidebar (ingress); optional password-protected direct port.
