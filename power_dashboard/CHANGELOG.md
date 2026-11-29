# Changelog

## 4.3.2 - 2026-11-29
- Location for the weather forecast, sunrise/sunset times and EskomSePush nearby reports now comes from Home Assistant's home location (Settings → System → General) instead of coordinates fixed in the code. Falls back to central Johannesburg only if Home Assistant can't be reached. New `/api/location` endpoint.

## 4.3.1 - 2026-11-29
- Published to the home-cloud-apps GitHub repository, so Home Assistant now offers updates straight from GitHub
- Project link now points to the GitHub repository
- `app/package.json` version now matches the app version
- No changes to the dashboard itself; slug stays `power_dashboard_beta`

## 4.3.0
- Last version installed from a zip before moving to GitHub
