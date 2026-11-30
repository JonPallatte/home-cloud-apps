const express = require('express');
const path = require('path');
const fs = require('fs');
const jpeg = require('jpeg-js');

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
  if (value === undefined) return res.json(null);
  res.json({ key: req.params.key, value });
});
app.post('/api/storage/:key', (req, res) => {
  const store = loadStore();
  store[req.params.key] = req.body.value;
  saveStore(store);
  res.json({ key: req.params.key, value: req.body.value });
});

app.post('/api/client-error', (req, res) => {
  console.error('--- Frontend error report ---');
  console.error(req.body);
  res.json({ ok: true });
});

// --- Home Assistant REST proxy - the frontend never holds the SUPERVISOR_TOKEN itself ---
app.get('/api/ha/states/:entity_id', async (req, res) => {
  const token = process.env.SUPERVISOR_TOKEN;
  if (!token) return res.status(500).json({ error: 'No SUPERVISOR_TOKEN available' });
  try {
    const r = await fetch(`http://supervisor/core/api/states/${req.params.entity_id}`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    if (!r.ok) return res.status(r.status).json({ error: `HA returned ${r.status}` });
    res.json(await r.json());
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

app.get('/api/ha/all-states', async (req, res) => {
  const token = process.env.SUPERVISOR_TOKEN;
  if (!token) return res.status(500).json({ error: 'No SUPERVISOR_TOKEN available' });
  try {
    const r = await fetch('http://supervisor/core/api/states', { headers: { Authorization: `Bearer ${token}` } });
    if (!r.ok) return res.status(r.status).json({ error: `HA returned ${r.status}` });
    const data = await r.json();
    res.json(data.map((s) => ({ entity_id: s.entity_id, state: s.state, friendly_name: (s.attributes && s.attributes.friendly_name) || s.entity_id })));
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

async function fetchEntityState(token, entityId) {
  if (!entityId) return null;
  try {
    const r = await fetch(`http://supervisor/core/api/states/${entityId}`, { headers: { Authorization: `Bearer ${token}` } });
    if (!r.ok) return null;
    const data = await r.json();
    const n = Number(data.state);
    return Number.isFinite(n) ? n : null;
  } catch (e) {
    return null;
  }
}

// --- Timezone, for correct day boundaries in history ---
let cachedTimezone = null;
async function getHaTimezone(token) {
  if (cachedTimezone) return cachedTimezone;
  try {
    const r = await fetch('http://supervisor/core/api/config', { headers: { Authorization: `Bearer ${token}` } });
    if (!r.ok) return 'UTC';
    const data = await r.json();
    cachedTimezone = data.time_zone || 'UTC';
    return cachedTimezone;
  } catch (e) {
    return 'UTC';
  }
}
function localDateString(tz, date) {
  return new Intl.DateTimeFormat('en-CA', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit' }).format(date);
}

// --- Water parameter history ---
// A rolling time series, not a daily aggregate - these parameters matter as a trend/stability
// picture (discus care sources consistently emphasize stability over hitting an exact number),
// not a single daily total the way kWh figures are. Capped by sample count; at the 15-minute
// cadence this runs on, the cap works out to a little over 7 days.
const WATER_HISTORY_FILE = '/data/water-history.json';
const WATER_HISTORY_MAX_SAMPLES = 700;
const WATER_PARAM_KEYS = ['temperature', 'ph', 'orp', 'tds', 'ec', 'salt', 'cf', 'proportion'];

function loadWaterHistory() {
  try {
    return JSON.parse(fs.readFileSync(WATER_HISTORY_FILE, 'utf8'));
  } catch (e) {
    return [];
  }
}
function saveWaterHistory(data) {
  fs.mkdirSync(path.dirname(WATER_HISTORY_FILE), { recursive: true });
  fs.writeFileSync(WATER_HISTORY_FILE, JSON.stringify(data));
}

app.get('/api/water-history', (req, res) => {
  res.json(loadWaterHistory());
});

async function sampleWaterParams() {
  const token = process.env.SUPERVISOR_TOKEN;
  if (!token) return;
  const store = loadStore();
  let config;
  try {
    config = JSON.parse(store['water-entity-config'] || '{}');
  } catch (e) {
    return;
  }
  if (!config.entities) return;

  const sample = { time: new Date().toISOString() };
  let anyValue = false;
  for (const key of WATER_PARAM_KEYS) {
    const entityId = config.entities[key];
    if (!entityId) continue;
    const value = await fetchEntityState(token, entityId);
    if (value !== null) anyValue = true;
    sample[key] = value;
  }
  if (!anyValue) return; // nothing configured or everything unavailable - don't log an empty sample

  const history = loadWaterHistory();
  history.push(sample);
  const trimmed = history.length > WATER_HISTORY_MAX_SAMPLES ? history.slice(history.length - WATER_HISTORY_MAX_SAMPLES) : history;
  saveWaterHistory(trimmed);
}

setInterval(() => {
  sampleWaterParams().catch((e) => console.error('Water param sample error:', e.message));
}, 15 * 60 * 1000);
setTimeout(() => sampleWaterParams().catch((e) => console.error('Water param sample error:', e.message)), 8000);

// --- Camera-based activity level (a crude motion/activity proxy, NOT a validated swim-pattern
// health classifier - see the README for why that distinction matters) ---
//
// Fetches a JPEG snapshot via Home Assistant's camera_proxy endpoint, decodes it with a pure-JS
// decoder (jpeg-js - deliberately not a native module like sharp, which would need prebuilt
// binaries per architecture and is a real risk specifically on armv7), downsamples to a coarse
// grid, and compares that grid to the previous sample's grid. The sum of per-cell brightness
// difference is the "activity score" for that interval - more change between frames means more
// movement happened, nothing more specific than that is actually being measured.
const ACTIVITY_HISTORY_FILE = '/data/activity-history.json';
const ACTIVITY_HISTORY_MAX_SAMPLES = 700;
const ACTIVITY_GRID_COLS = 32;
const ACTIVITY_GRID_ROWS = 24;
let lastActivityGrid = null; // kept in memory only - not worth persisting a whole grid to disk

function computeGrid(jpegBuffer) {
  const img = jpeg.decode(jpegBuffer, { maxMemoryUsageInMB: 512 });
  const { width, height, data } = img; // data is RGBA
  const grid = new Array(ACTIVITY_GRID_COLS * ACTIVITY_GRID_ROWS).fill(0);
  const cellW = width / ACTIVITY_GRID_COLS;
  const cellH = height / ACTIVITY_GRID_ROWS;
  for (let gy = 0; gy < ACTIVITY_GRID_ROWS; gy++) {
    for (let gx = 0; gx < ACTIVITY_GRID_COLS; gx++) {
      const x0 = Math.floor(gx * cellW), x1 = Math.floor((gx + 1) * cellW);
      const y0 = Math.floor(gy * cellH), y1 = Math.floor((gy + 1) * cellH);
      let sum = 0, count = 0;
      // Sampling every few pixels rather than every single one within the cell - plenty of
      // signal for a coarse activity grid without decoding cost scaling with full resolution.
      for (let y = y0; y < y1; y += 2) {
        for (let x = x0; x < x1; x += 2) {
          const idx = (y * width + x) * 4;
          sum += (data[idx] + data[idx + 1] + data[idx + 2]) / 3; // grayscale brightness
          count++;
        }
      }
      grid[gy * ACTIVITY_GRID_COLS + gx] = count > 0 ? sum / count : 0;
    }
  }
  return grid;
}

function gridDifference(a, b) {
  let total = 0;
  for (let i = 0; i < a.length; i++) total += Math.abs(a[i] - b[i]);
  return total / a.length; // average per-cell brightness change
}

function loadActivityHistory() {
  try {
    return JSON.parse(fs.readFileSync(ACTIVITY_HISTORY_FILE, 'utf8'));
  } catch (e) {
    return [];
  }
}
function saveActivityHistory(data) {
  fs.mkdirSync(path.dirname(ACTIVITY_HISTORY_FILE), { recursive: true });
  fs.writeFileSync(ACTIVITY_HISTORY_FILE, JSON.stringify(data));
}

app.get('/api/activity-history', (req, res) => {
  res.json(loadActivityHistory());
});

async function sampleActivity() {
  const token = process.env.SUPERVISOR_TOKEN;
  if (!token) return;
  const store = loadStore();
  const cameraEntity = store['camera-entity'];
  if (!cameraEntity) return;

  try {
    const r = await fetch(`http://supervisor/core/api/camera_proxy/${cameraEntity}`, { headers: { Authorization: `Bearer ${token}` } });
    if (!r.ok) return;
    const buffer = Buffer.from(await r.arrayBuffer());
    const grid = computeGrid(buffer);
    if (lastActivityGrid) {
      const score = gridDifference(lastActivityGrid, grid);
      const history = loadActivityHistory();
      history.push({ time: new Date().toISOString(), score: Math.round(score * 100) / 100 });
      const trimmed = history.length > ACTIVITY_HISTORY_MAX_SAMPLES ? history.slice(history.length - ACTIVITY_HISTORY_MAX_SAMPLES) : history;
      saveActivityHistory(trimmed);
    }
    lastActivityGrid = grid;
  } catch (e) {
    console.error('Activity sample error:', e.message);
  }
}

// Every 60s - frequent enough to actually capture meaningful swimming activity, not so frequent
// that it's decoding full frames constantly on what may be modest hardware.
setInterval(() => {
  sampleActivity().catch((e) => console.error('Activity sample error:', e.message));
}, 60 * 1000);
setTimeout(() => sampleActivity().catch((e) => console.error('Activity sample error:', e.message)), 10000);

// --- Backup & restore - built in from the start this time, rather than retrofitted later ---
const DATA_FILES = [
  '/data/storage.json',
  '/data/water-history.json',
  '/data/activity-history.json',
];
app.get('/api/export-all-data', (req, res) => {
  const bundle = { exportedAt: new Date().toISOString() };
  DATA_FILES.forEach((file) => {
    try {
      bundle[path.basename(file)] = JSON.parse(fs.readFileSync(file, 'utf8'));
    } catch (e) {
      // file doesn't exist yet - fine, just omit it
    }
  });
  res.setHeader('Content-Disposition', `attachment; filename="fish-monitor-backup-${new Date().toISOString().slice(0, 10)}.json"`);
  res.json(bundle);
});
app.post('/api/import-all-data', express.json({ limit: '20mb' }), (req, res) => {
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
  console.log(`Fish Monitor server listening on port ${PORT}`);
});
