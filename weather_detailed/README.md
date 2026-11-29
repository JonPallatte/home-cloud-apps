# Weather

Detailed weather app, Apple Weather-inspired design, 1-year history,
publishes to Home Assistant.

## Data source

Open-Meteo (free, no API key): current conditions, hourly (next 48h),
and daily (next 10 days) forecast, plus air quality (US AQI, PM2.5,
PM10, CO, NO2, O3, SO2). Location auto-detected from Home Assistant's
own configured home zone by default; overridable with manual
coordinates in Settings.

## History

A one-time pull of the last ~365 days from Open-Meteo's historical
archive (reanalysis data, not a forecast - back to 1940 if you ever
wanted further back than a year). The archive publishes with a 1-2
day lag while observations get quality-checked, so the backfill
stops a few days back rather than reaching all the way to today.
An ongoing sampler, running a few times a day, commits each new day's
actual summary (from the regular forecast API, which does include
today) once that day has finished - extending history forward
without waiting on the archive. The backfill never overwrites a day
the ongoing sampler already recorded.

## Publishing to Home Assistant

Temperature, feels-like, humidity, condition code, wind speed,
pressure, today's UV index and precipitation, sunrise/sunset, and air
quality index are published as real sensor entities
(`sensor.weather_app_*`) every 15 minutes - usable by any other
automation or dashboard. Solar's own forecast feature could be
pointed at these instead of (or alongside) its own direct Open-Meteo
call, if wanted.

## Everything else

Same conventions as the rest of this app family: full export/restore
built in from the start, and WMO weather codes (Open-Meteo's own
documented standard) rather than a guessed icon mapping.
