# Changelog

## 1.20.1 - 2026-11-29
- Location for the weather forecast, sunrise/sunset times and EskomSePush nearby reports now comes from Home Assistant's home location (Settings → System → General) instead of coordinates fixed in the code. Falls back to central Johannesburg only if Home Assistant can't be reached. New `/api/location` endpoint.
- Published to the home-cloud-apps GitHub repository, so Home Assistant offers updates straight from GitHub
- Description and project link updated; `app/package.json` version now matches the app version

## 1.20.0
- Fault and warning codes in the iOS dashboard endpoint, event log, EPS overload safety shutoff, generator fuel cost tracker, per-appliance usage with Home Assistant history view, direct webpage login, and the rest of the feature set described in README.md
