const express = require('express');
const path = require('path');
const fs = require('fs');

const app = express();
app.use(express.json({ limit: '5mb' }));

// --- Storage ---
const STORE_FILE = '/data/storage.json';
function loadStore() {
  try {
    return JSON.parse(fs.readFileSync(STORE_FILE, 'utf8'));
  } catch (e) {
    return {};
  }
}
function saveStore(store) {
  fs.mkdirSync(path.dirname(STORE_FILE), { recursive: true });
  fs.writeFileSync(STORE_FILE, JSON.stringify(store));
}
app.get('/api/storage/:key', (req, res) => {
  const store = loadStore();
  const value = store[req.params.key];
  res.json(value === undefined ? null : { key: req.params.key, value });
});
app.post('/api/storage/:key', (req, res) => {
  const store = loadStore();
  store[req.params.key] = req.body.value;
  saveStore(store);
  res.json({ key: req.params.key, value: req.body.value });
});

app.post('/api/client-error', (req, res) => {
  console.error('--- Frontend error report ---', req.body);
  res.json({ ok: true });
});

// --- Location - auto-detected from Home Assistant's own configured home zone, with a manual
// override available since not everyone's HA location is set, or a person might want a
// different location's weather than where the HA server itself is configured. ---
let cachedHaLocation = null;
async function getHaHomeLocation(token) {
  if (cachedHaLocation) return cachedHaLocation;
  try {
    const r = await fetch('http://supervisor/core/api/config', { headers: { Authorization: `Bearer ${token}` } });
    if (!r.ok) return null;
    const data = await r.json();
    cachedHaLocation = { latitude: data.latitude, longitude: data.longitude, timezone: data.time_zone, elevation: data.elevation };
    return cachedHaLocation;
  } catch (e) {
    return null;
  }
}

async function resolveLocation() {
  const store = loadStore();
  let override;
  try {
    override = JSON.parse(store['location-override'] || 'null');
  } catch (e) {
    override = null;
  }
  if (override && override.latitude != null && override.longitude != null) {
    return { ...override, source: 'manual' };
  }
  const token = process.env.SUPERVISOR_TOKEN;
  if (token) {
    const haLoc = await getHaHomeLocation(token);
    if (haLoc && haLoc.latitude != null && haLoc.longitude != null) {
      return { ...haLoc, source: 'home_assistant' };
    }
  }
  return null;
}

app.get('/api/location', async (req, res) => {
  const loc = await resolveLocation();
  res.json(loc);
});
app.post('/api/location', (req, res) => {
  const { latitude, longitude } = req.body || {};
  const store = loadStore();
  if (latitude == null || longitude == null) {
    delete store['location-override'];
  } else {
    store['location-override'] = JSON.stringify({ latitude, longitude });
  }
  saveStore(store);
  res.json({ ok: true });
});

// --- Forecast - current conditions, hourly (next 48h), daily (next 10 days), plus air quality,
// from Open-Meteo's free, keyless APIs. Cached briefly server-side so the frontend can poll
// without hammering Open-Meteo on every page view. ---
let forecastCache = { data: null, fetchedAt: 0, lat: null, lon: null };
const FORECAST_CACHE_MS = 10 * 60 * 1000;

const HOURLY_VARS = ['temperature_2m', 'relative_humidity_2m', 'dew_point_2m', 'apparent_temperature', 'precipitation_probability', 'precipitation', 'weather_code', 'surface_pressure', 'cloud_cover', 'visibility', 'wind_speed_10m', 'wind_direction_10m', 'wind_gusts_10m', 'uv_index'];
const DAILY_VARS = ['weather_code', 'temperature_2m_max', 'temperature_2m_min', 'apparent_temperature_max', 'apparent_temperature_min', 'sunrise', 'sunset', 'uv_index_max', 'precipitation_sum', 'precipitation_probability_max', 'wind_speed_10m_max', 'wind_gusts_10m_max', 'wind_direction_10m_dominant'];
const CURRENT_VARS = ['temperature_2m', 'relative_humidity_2m', 'apparent_temperature', 'is_day', 'precipitation', 'rain', 'showers', 'snowfall', 'weather_code', 'cloud_cover', 'pressure_msl', 'surface_pressure', 'wind_speed_10m', 'wind_direction_10m', 'wind_gusts_10m'];

async function fetchForecast(lat, lon, timezone) {
  const now = Date.now();
  if (forecastCache.data && now - forecastCache.fetchedAt < FORECAST_CACHE_MS && forecastCache.lat === lat && forecastCache.lon === lon) {
    return forecastCache.data;
  }
  const url = `https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lon}&timezone=${encodeURIComponent(timezone || 'auto')}` +
    `&current=${CURRENT_VARS.join(',')}&hourly=${HOURLY_VARS.join(',')}&daily=${DAILY_VARS.join(',')}&forecast_days=10&forecast_hours=48`;
  const aqUrl = `https://air-quality-api.open-meteo.com/v1/air-quality?latitude=${lat}&longitude=${lon}&current=us_aqi,pm10,pm2_5,carbon_monoxide,nitrogen_dioxide,ozone,sulphur_dioxide&timezone=${encodeURIComponent(timezone || 'auto')}`;

  const [fRes, aqRes] = await Promise.all([fetch(url), fetch(aqUrl)]);
  if (!fRes.ok) throw new Error(`Open-Meteo forecast returned ${fRes.status}`);
  const forecast = await fRes.json();
  const airQuality = aqRes.ok ? await aqRes.json() : null;

  const data = { forecast, airQuality, fetchedAt: new Date().toISOString() };
  forecastCache = { data, fetchedAt: now, lat, lon };
  return data;
}

app.get('/api/weather', async (req, res) => {
  const loc = await resolveLocation();
  if (!loc) return res.status(400).json({ error: 'No location available - set one in Settings, or check that Home Assistant has a home zone configured.' });
  try {
    const data = await fetchForecast(loc.latitude, loc.longitude, loc.timezone);
    res.json({ ...data, location: loc });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

// --- Publishing to Home Assistant as real sensor entities, so any other automation or
// dashboard (Solar included, if pointed at these) can use this data without depending on this
// app's own frontend being open. ---
async function publishHaEntity(token, entityId, state, attributes) {
  try {
    await fetch(`http://supervisor/core/api/states/${entityId}`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ state, attributes }),
    });
  } catch (e) {
    console.error(`Failed to publish ${entityId}:`, e.message);
  }
}

async function publishWeatherToHa() {
  const token = process.env.SUPERVISOR_TOKEN;
  if (!token) return;
  const loc = await resolveLocation();
  if (!loc) return;
  let data;
  try {
    data = await fetchForecast(loc.latitude, loc.longitude, loc.timezone);
  } catch (e) {
    console.error('Publish-to-HA fetch error:', e.message);
    return;
  }
  const cur = data.forecast.current || {};
  const today = (data.forecast.daily && data.forecast.daily.time && data.forecast.daily.time[0]) ? 0 : null;
  const aq = (data.airQuality && data.airQuality.current) || {};

  await publishHaEntity(token, 'sensor.weather_app_temperature', cur.temperature_2m, { unit_of_measurement: '°C', friendly_name: 'Weather App Temperature', device_class: 'temperature' });
  await publishHaEntity(token, 'sensor.weather_app_feels_like', cur.apparent_temperature, { unit_of_measurement: '°C', friendly_name: 'Weather App Feels Like', device_class: 'temperature' });
  await publishHaEntity(token, 'sensor.weather_app_humidity', cur.relative_humidity_2m, { unit_of_measurement: '%', friendly_name: 'Weather App Humidity', device_class: 'humidity' });
  await publishHaEntity(token, 'sensor.weather_app_condition_code', cur.weather_code, { friendly_name: 'Weather App Condition Code' });
  await publishHaEntity(token, 'sensor.weather_app_wind_speed', cur.wind_speed_10m, { unit_of_measurement: 'km/h', friendly_name: 'Weather App Wind Speed', device_class: 'wind_speed' });
  await publishHaEntity(token, 'sensor.weather_app_pressure', cur.pressure_msl, { unit_of_measurement: 'hPa', friendly_name: 'Weather App Pressure', device_class: 'pressure' });
  if (today != null && data.forecast.daily) {
    await publishHaEntity(token, 'sensor.weather_app_uv_index_today', data.forecast.daily.uv_index_max[today], { friendly_name: 'Weather App UV Index Today' });
    await publishHaEntity(token, 'sensor.weather_app_precipitation_today', data.forecast.daily.precipitation_sum[today], { unit_of_measurement: 'mm', friendly_name: 'Weather App Precipitation Today', device_class: 'precipitation' });
    await publishHaEntity(token, 'sensor.weather_app_sunrise', data.forecast.daily.sunrise[today], { friendly_name: 'Weather App Sunrise' });
    await publishHaEntity(token, 'sensor.weather_app_sunset', data.forecast.daily.sunset[today], { friendly_name: 'Weather App Sunset' });
  }
  if (aq.us_aqi != null) {
    await publishHaEntity(token, 'sensor.weather_app_air_quality_index', aq.us_aqi, { friendly_name: 'Weather App Air Quality Index (US AQI)' });
  }
}

setInterval(() => {
  publishWeatherToHa().catch((e) => console.error('Publish weather error:', e.message));
}, 15 * 60 * 1000);
setTimeout(() => publishWeatherToHa().catch((e) => console.error('Publish weather error:', e.message)), 12000);

// --- Historical weather: a one-time 1-year backfill from Open-Meteo's archive (reanalysis data,
// back to 1940 - see https://open-meteo.com/en/docs/historical-weather-api), plus an ongoing
// daily sampler that keeps extending history forward. These are deliberately separate: the
// archive has a published 1-2 day lag while observations get quality-checked, so relying on it
// alone for "today" would mean today's entry is often missing for a day or two. The ongoing
// sampler instead takes today's actual summary from the regular forecast data (which does
// include today) once the day is done, so history keeps growing without waiting on the archive.
const WEATHER_HISTORY_FILE = '/data/weather-history.json';
const BACKFILL_STATUS_FILE = '/data/backfill-status.json';

function loadWeatherHistory() {
  try {
    return JSON.parse(fs.readFileSync(WEATHER_HISTORY_FILE, 'utf8'));
  } catch (e) {
    return {}; // { [date]: { tempMax, tempMin, precipitation, weatherCode, windMax, uvMax } }
  }
}
function saveWeatherHistory(data) {
  fs.mkdirSync(path.dirname(WEATHER_HISTORY_FILE), { recursive: true });
  fs.writeFileSync(WEATHER_HISTORY_FILE, JSON.stringify(data));
}
function loadBackfillStatus() {
  try {
    return JSON.parse(fs.readFileSync(BACKFILL_STATUS_FILE, 'utf8'));
  } catch (e) {
    return { state: 'not_started' }; // 'not_started' | 'running' | 'done' | 'error'
  }
}
function saveBackfillStatus(data) {
  fs.mkdirSync(path.dirname(BACKFILL_STATUS_FILE), { recursive: true });
  fs.writeFileSync(BACKFILL_STATUS_FILE, JSON.stringify(data));
}

app.get('/api/weather-history', (req, res) => {
  res.json({ history: loadWeatherHistory(), backfillStatus: loadBackfillStatus() });
});

async function runBackfill() {
  const loc = await resolveLocation();
  if (!loc) {
    saveBackfillStatus({ state: 'error', error: 'No location available.' });
    return;
  }
  saveBackfillStatus({ state: 'running', startedAt: new Date().toISOString() });
  try {
    const end = new Date();
    end.setDate(end.getDate() - 3); // archive lag - don't ask for days it likely can't answer yet
    const start = new Date(end);
    start.setDate(start.getDate() - 365);
    const fmt = (d) => d.toISOString().slice(0, 10);

    const url = `https://archive-api.open-meteo.com/v1/archive?latitude=${loc.latitude}&longitude=${loc.longitude}` +
      `&start_date=${fmt(start)}&end_date=${fmt(end)}&timezone=${encodeURIComponent(loc.timezone || 'auto')}` +
      `&daily=weather_code,temperature_2m_max,temperature_2m_min,precipitation_sum,wind_speed_10m_max,uv_index_max`;

    const r = await fetch(url);
    if (!r.ok) throw new Error(`Open-Meteo archive returned ${r.status}`);
    const data = await r.json();
    if (!data.daily || !data.daily.time) throw new Error('Archive response had no daily data.');

    const history = loadWeatherHistory();
    data.daily.time.forEach((date, i) => {
      // Never overwrite a day the ongoing sampler already recorded - the archive is a backfill
      // for gaps, not an authority that should replace a value this app already has.
      if (history[date]) return;
      history[date] = {
        tempMax: data.daily.temperature_2m_max[i],
        tempMin: data.daily.temperature_2m_min[i],
        precipitation: data.daily.precipitation_sum[i],
        weatherCode: data.daily.weather_code[i],
        windMax: data.daily.wind_speed_10m_max[i],
        uvMax: data.daily.uv_index_max ? data.daily.uv_index_max[i] : null,
        source: 'archive',
      };
    });
    saveWeatherHistory(history);
    saveBackfillStatus({ state: 'done', completedAt: new Date().toISOString(), daysFetched: data.daily.time.length });
  } catch (e) {
    saveBackfillStatus({ state: 'error', error: e.message });
  }
}

app.post('/api/weather-history/backfill', (req, res) => {
  const status = loadBackfillStatus();
  if (status.state === 'running') return res.json({ ok: true, alreadyRunning: true });
  runBackfill().catch((e) => saveBackfillStatus({ state: 'error', error: e.message }));
  res.json({ ok: true, started: true });
});

async function sampleTodayIntoHistory() {
  const loc = await resolveLocation();
  if (!loc) return;
  let data;
  try {
    data = await fetchForecast(loc.latitude, loc.longitude, loc.timezone);
  } catch (e) {
    return;
  }
  const daily = data.forecast.daily;
  if (!daily || !daily.time) return;
  const tz = loc.timezone || 'UTC';
  const yesterday = new Intl.DateTimeFormat('en-CA', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(Date.now() - 24 * 3600 * 1000));

  // Only commit a day once it's actually finished (yesterday or earlier in the daily array),
  // using the forecast API's own daily aggregate for that date - this is today's actual summary
  // once the day is over, not a forecast guess.
  const idx = daily.time.indexOf(yesterday);
  if (idx === -1) return;
  const history = loadWeatherHistory();
  if (history[yesterday]) return; // already have it (possibly from the archive backfill)
  history[yesterday] = {
    tempMax: daily.temperature_2m_max[idx],
    tempMin: daily.temperature_2m_min[idx],
    precipitation: daily.precipitation_sum[idx],
    weatherCode: daily.weather_code[idx],
    windMax: daily.wind_speed_10m_max[idx],
    uvMax: daily.uv_index_max ? daily.uv_index_max[idx] : null,
    source: 'observed',
  };
  saveWeatherHistory(history);
}

setInterval(() => {
  sampleTodayIntoHistory().catch((e) => console.error('Weather history sample error:', e.message));
}, 6 * 3600 * 1000); // a few times a day is plenty - this is committing yesterday's finished summary, not live data
setTimeout(() => sampleTodayIntoHistory().catch((e) => console.error('Weather history sample error:', e.message)), 20000);

// --- Backup & restore, built in from the start ---
const DATA_FILES = ['/data/storage.json', '/data/weather-history.json', '/data/backfill-status.json'];
app.get('/api/export-all-data', (req, res) => {
  const bundle = { exportedAt: new Date().toISOString() };
  DATA_FILES.forEach((file) => {
    try {
      bundle[path.basename(file)] = JSON.parse(fs.readFileSync(file, 'utf8'));
    } catch (e) {}
  });
  res.setHeader('Content-Disposition', `attachment; filename="weather-app-backup-${new Date().toISOString().slice(0, 10)}.json"`);
  res.json(bundle);
});
app.post('/api/import-all-data', (req, res) => {
  const bundle = req.body;
  const restored = [];
  DATA_FILES.forEach((file) => {
    const key = path.basename(file);
    if (bundle[key] !== undefined) {
      fs.mkdirSync(path.dirname(file), { recursive: true });
      fs.writeFileSync(file, JSON.stringify(bundle[key]));
      restored.push(key);
    }
  });
  res.json({ ok: true, restored });
});

// --- Serve the built frontend for everything else ---
const distPath = path.join(__dirname, 'dist');
app.use(express.static(distPath));
app.use((req, res) => {
  res.sendFile(path.join(distPath, 'index.html'));
});

const PORT = 8099;
app.listen(PORT, '0.0.0.0', () => {
  console.log(`Weather app server listening on port ${PORT}`);
});
