const express = require('express');
const path = require('path');
const fs = require('fs');

const crypto = require('crypto');
const WebSocket = require('ws');

const app = express();
// Default Express JSON body limit is 100kb - fine for every other request this app makes,
// but a full data export/import bundle (months of daily history, hourly samples, etc.
// accumulated over time) can genuinely exceed that, so the limit is raised here instead of
// discovering this as a silent "request too large" failure on someone's real import attempt.
app.use(express.json({ limit: '20mb' }));

const DATA_FILE = '/data/storage.json';

function loadStore() {
  try {
    return JSON.parse(fs.readFileSync(DATA_FILE, 'utf8'));
  } catch (e) {
    return {};
  }
}

function saveStore(store) {
  fs.mkdirSync(path.dirname(DATA_FILE), { recursive: true });
  fs.writeFileSync(DATA_FILE, JSON.stringify(store));
}

// --- External API access (for the iOS app, or any client that isn't the ingress-served web UI) ---
// Ingress only ever proxies from Home Assistant's own internal IP (172.30.32.2 - this is
// Home Assistant's own documented, fixed address for this, not something guessed) - a request
// arriving from anywhere else has bypassed Home Assistant's login entirely, so it needs its
// own check instead. The key is generated once and persisted, not hardcoded, so it's unique
// per install.
function getOrCreateApiKey() {
  const store = loadStore();
  if (store['ios-api-key']) return store['ios-api-key'];
  const key = crypto.randomBytes(24).toString('hex');
  store['ios-api-key'] = key;
  saveStore(store);
  return key;
}

const INGRESS_SOURCE_IP = '172.30.32.2';

// --- Direct-access login (password-based, for viewing this as a plain webpage without going
// through Home Assistant at all) ---
//
// Security choices made here, and why:
// - Passwords are hashed with scrypt (Node's built-in, no native module to compile across
//   aarch64/amd64/armv7 - bcrypt would need a native build per architecture). A random salt per
//   password, and a constant-time comparison on verify so a timing side-channel can't leak how
//   much of the hash matched.
// - Sessions are a random 32-byte token held in memory (not written to /data) mapping to an
//   expiry - a token is useless without the running server's own in-memory map, and a restart
//   simply requires signing in again rather than something sensitive sitting on disk.
// - The password can only ever be SET or CHANGED through ingress (i.e., from inside Home
//   Assistant's own already-authenticated session) - never via an existing session cookie or the
//   iOS app's API key. Those are lower-trust paths; letting either of them escalate to changing
//   the credential itself would defeat the point of separating them.
// - Login attempts are rate-limited per source IP (5 tries, then a cooldown) - a basic, real
//   guard against a brute-force script without needing a heavier library for a single-user app.
// - The session cookie is HttpOnly (JavaScript can't read it, so XSS can't steal it) and
//   SameSite=Strict (the browser won't send it on a cross-site request, so CSRF can't ride on
//   it). Secure is added only when the request actually arrived over HTTPS - set unconditionally,
//   the cookie would silently never be sent over a plain Tailscale HTTP connection, which is a
//   realistic way to access this.

function hashPassword(password) {
  const salt = crypto.randomBytes(16).toString('hex');
  const hash = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${hash}`;
}

function verifyPassword(password, stored) {
  if (!stored) return false;
  const [salt, hash] = stored.split(':');
  if (!salt || !hash) return false;
  const hashBuffer = Buffer.from(hash, 'hex');
  const candidateBuffer = crypto.scryptSync(password, salt, 64);
  if (hashBuffer.length !== candidateBuffer.length) return false;
  return crypto.timingSafeEqual(hashBuffer, candidateBuffer);
}

const sessions = new Map(); // token -> { expires }
const SESSION_DURATION_MS = 30 * 24 * 60 * 60 * 1000; // 30 days

function createSession() {
  const token = crypto.randomBytes(32).toString('hex');
  sessions.set(token, { expires: Date.now() + SESSION_DURATION_MS });
  return token;
}
function validateSession(token) {
  if (!token) return false;
  const session = sessions.get(token);
  if (!session) return false;
  if (Date.now() > session.expires) {
    sessions.delete(token);
    return false;
  }
  return true;
}

const loginAttempts = new Map(); // ip -> { count, lockedUntil }
const MAX_LOGIN_ATTEMPTS = 5;
const LOGIN_LOCKOUT_MS = 60 * 1000;

function loginRateLimited(ip) {
  const entry = loginAttempts.get(ip);
  if (!entry || !entry.lockedUntil) return false;
  return Date.now() < entry.lockedUntil;
}
function recordFailedLogin(ip) {
  const entry = loginAttempts.get(ip) || { count: 0, lockedUntil: 0 };
  entry.count += 1;
  if (entry.count >= MAX_LOGIN_ATTEMPTS) {
    entry.lockedUntil = Date.now() + LOGIN_LOCKOUT_MS;
    entry.count = 0;
  }
  loginAttempts.set(ip, entry);
}
function recordSuccessfulLogin(ip) {
  loginAttempts.delete(ip);
}

// No cookie-parsing dependency - the format this needs to read is simple enough (`a=b; c=d`)
// that a tiny parser here is more auditable than pulling in a package for it.
function parseCookies(req) {
  const header = req.headers.cookie;
  const out = {};
  if (!header) return out;
  header.split(';').forEach((pair) => {
    const idx = pair.indexOf('=');
    if (idx === -1) return;
    out[pair.slice(0, idx).trim()] = decodeURIComponent(pair.slice(idx + 1).trim());
  });
  return out;
}

const LOGIN_PAGE_HTML = `<!DOCTYPE html>
<html><head><meta name="viewport" content="width=device-width, initial-scale=1">
<title>Solar - Sign in</title>
<style>
  body { font-family: -apple-system, system-ui, sans-serif; background: #12161B; color: #fff; display: flex; align-items: center; justify-content: center; min-height: 100vh; min-height: 100dvh; margin: 0; }
  form { background: #1C222B; padding: 32px; border-radius: 16px; width: min(90vw, 340px); }
  h1 { font-size: 20px; margin: 0 0 20px; }
  input { width: 100%; box-sizing: border-box; padding: 12px; border-radius: 8px; border: 1px solid #333; background: #12161B; color: #fff; font-size: 16px; margin-bottom: 12px; }
  button { width: 100%; padding: 12px; border-radius: 8px; border: none; background: #F5A623; color: #000; font-weight: 700; font-size: 15px; cursor: pointer; }
  #err { color: #FF6B6B; font-size: 13px; margin-bottom: 12px; min-height: 16px; }
</style></head>
<body>
<form id="f">
  <h1>Solar</h1>
  <div id="err"></div>
  <input type="password" id="pw" placeholder="Password" autofocus required>
  <button type="submit">Sign in</button>
</form>
<script>
document.getElementById('f').addEventListener('submit', async (e) => {
  e.preventDefault();
  const err = document.getElementById('err');
  err.textContent = '';
  try {
    const res = await fetch('/api/auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ password: document.getElementById('pw').value }),
    });
    const data = await res.json();
    if (res.ok) {
      window.location.href = '/';
    } else {
      err.textContent = data.error || 'Sign in failed.';
    }
  } catch (e) {
    err.textContent = 'Could not reach the server.';
  }
});
</script>
</body></html>`;

app.post('/api/auth/login', (req, res) => {
  const ip = (req.ip || req.socket.remoteAddress || '').replace('::ffff:', '');
  if (loginRateLimited(ip)) {
    return res.status(429).json({ error: 'Too many attempts - wait a minute and try again.' });
  }
  const store = loadStore();
  const storedHash = store['direct-access-password-hash'];
  if (!storedHash) {
    return res.status(400).json({ error: 'No password has been set yet - set one from inside Home Assistant first (System settings).' });
  }
  const { password } = req.body || {};
  if (!password || !verifyPassword(password, storedHash)) {
    recordFailedLogin(ip);
    return res.status(401).json({ error: 'Incorrect password.' });
  }
  recordSuccessfulLogin(ip);
  const token = createSession();
  const secure = req.secure || req.headers['x-forwarded-proto'] === 'https';
  res.setHeader('Set-Cookie', `solar_session=${token}; HttpOnly; SameSite=Strict; Max-Age=${Math.floor(SESSION_DURATION_MS / 1000)}; Path=/${secure ? '; Secure' : ''}`);
  res.json({ ok: true });
});

app.post('/api/auth/logout', (req, res) => {
  const cookies = parseCookies(req);
  if (cookies.solar_session) sessions.delete(cookies.solar_session);
  res.setHeader('Set-Cookie', 'solar_session=; HttpOnly; SameSite=Strict; Max-Age=0; Path=/');
  res.json({ ok: true });
});

app.get('/api/auth/status', (req, res) => {
  const store = loadStore();
  res.json({ passwordSet: !!store['direct-access-password-hash'] });
});

// Deliberately separate from the main gate below, and stricter: only genuine ingress traffic
// (Home Assistant's own already-authenticated session) can set or change this password - not an
// existing direct-access session, and not the iOS app's API key. See the block comment above.
app.post('/api/auth/set-password', (req, res) => {
  const sourceIp = (req.ip || req.socket.remoteAddress || '').replace('::ffff:', '');
  if (sourceIp !== INGRESS_SOURCE_IP) {
    return res.status(403).json({ error: 'The direct-access password can only be set from inside the Home Assistant web UI.' });
  }
  const { password } = req.body || {};
  if (!password || password.length < 8) {
    return res.status(400).json({ error: 'Password must be at least 8 characters.' });
  }
  const store = loadStore();
  store['direct-access-password-hash'] = hashPassword(password);
  saveStore(store);
  sessions.clear(); // changing the password invalidates every existing direct-access session
  res.json({ ok: true });
});

function requireApiKeyUnlessIngress(req, res, next) {
  if (req.path === '/api/auth/login' || req.path === '/api/auth/status') return next(); // must be reachable pre-auth
  const sourceIp = (req.ip || req.socket.remoteAddress || '').replace('::ffff:', '');
  if (sourceIp === INGRESS_SOURCE_IP) return next(); // genuine ingress traffic - HA already authenticated this user
  const providedKey = req.headers['x-api-key'];
  const realKey = getOrCreateApiKey();
  if (providedKey && providedKey === realKey) return next();
  const cookies = parseCookies(req);
  if (validateSession(cookies.solar_session)) return next();

  // Not authenticated by any of the three paths above. A browser asking for a page gets a login
  // form; anything else (the API itself, fetch calls) gets a plain 401 rather than an HTML page
  // it can't do anything useful with.
  const wantsHtml = (req.headers.accept || '').includes('text/html');
  if (wantsHtml && req.method === 'GET') {
    return res.status(401).type('html').send(LOGIN_PAGE_HTML);
  }
  res.status(401).json({ error: 'Not signed in.' });
}

app.use(requireApiKeyUnlessIngress);

// Lets the web UI display the key (reached via ingress, so this itself needs no key) so you
// can copy it into the iOS app once, during its own setup.
app.get('/api/ios-api-key', (req, res) => {
  res.json({ key: getOrCreateApiKey() });
});

// One consolidated call for the iOS app's main dashboard, rather than it making several
// separate requests for the same screen - better for a native app's battery/network use than
// how the web frontend (already loaded, many small fetches are fine) does it. Returns the raw
// live readings plus the same ready-to-display figures (days buffer) the web app itself shows,
// computed the identical way, so the iOS app doesn't need to reimplement that logic itself.
// Deliberately phase 1 scope - payback and battery-life years depend on several more settings
// (system cost, electricity price, a degradation-cycle curve) not worth replicating server-side
// yet; those stay a web-only figure for now.
app.get('/api/ios-dashboard', async (req, res) => {
  const token = process.env.SUPERVISOR_TOKEN;
  if (!token) return res.status(500).json({ error: 'No SUPERVISOR_TOKEN available.' });
  const store = loadStore();
  let haLive, settings;
  try {
    haLive = JSON.parse(store['ha-live-config'] || '{}');
  } catch (e) {
    haLive = {};
  }
  try {
    settings = JSON.parse(store['system-settings'] || '{}');
  } catch (e) {
    settings = {};
  }
  if (!haLive.useLiveHa || !haLive.haConfig) {
    return res.status(400).json({ error: 'Live Home Assistant data is not configured in Solar yet.' });
  }
  const cfg = haLive.haConfig;

  const [pv1Power, pv2Power, batterySoc, batteryDischargePower, batteryChargePower, batteryTemperature,
    loadPower, gridImportPower, gridExportPower, pvTodayTotal, faultNum, warningNum] = await Promise.all([
    fetchEntityState(token, cfg.pv1Power), fetchEntityState(token, cfg.pv2Power),
    fetchEntityState(token, cfg.batterySoc), fetchEntityState(token, cfg.batteryDischargePower),
    fetchEntityState(token, cfg.batteryChargePower), fetchEntityState(token, cfg.batteryTemperature),
    fetchEntityState(token, cfg.loadPower), fetchEntityState(token, cfg.gridImportPower),
    fetchEntityState(token, cfg.gridExportPower), fetchEntityState(token, cfg.pvTodayTotal),
    fetchEntityState(token, cfg.faultCode), fetchEntityState(token, cfg.warningCode),
  ]);
  const pvTotalPower = (pv1Power || 0) + (pv2Power || 0);
  // Same verified code tables checkFaultWarningNotifications() already uses - decoded here too so
  // the iOS app doesn't need its own copy of this data, which would drift out of sync over time.
  const activeFault = faultNum && FAULT_CODES[faultNum] ? { code: `E${String(faultNum).padStart(3, '0')}`, description: FAULT_CODES[faultNum] } : null;
  const activeWarning = warningNum && WARNING_CODES[warningNum] ? { code: `W${String(warningNum).padStart(3, '0')}`, description: WARNING_CODES[warningNum] } : null;

  const batteryKwh = settings.batteryKwh || 22;
  const floorPct = settings.floorPct != null ? settings.floorPct : 20;
  const dailyAvgKwh = settings.dailyAvgKwh || 8.93;
  const storedKwh = batterySoc != null ? (batterySoc / 100) * batteryKwh : null;
  const floorKwh = batteryKwh * (floorPct / 100);
  const daysBuffer = storedKwh != null ? Math.max(0, storedKwh - floorKwh) / dailyAvgKwh : null;

  const grid30d = loadGridImportHistory();
  const grid30dToday = loadGridImportToday();
  const last30DaysGridImportKwh = Math.round(
    (Object.entries(grid30d).sort(([a], [b]) => b.localeCompare(a)).slice(0, 30).reduce((s, [, k]) => s + k, 0)
      + (grid30dToday ? grid30dToday.kwh : 0)) * 100
  ) / 100;

  res.json({
    pv1Power, pv2Power, pvTotalPower, pvTodayTotal,
    batterySoc, batteryDischargePower, batteryChargePower, batteryTemperature,
    loadPower, gridImportPower, gridExportPower,
    gridConnected: gridImportPower != null || gridExportPower != null,
    excessWatts: loadPower != null ? Math.round(pvTotalPower - loadPower) : null,
    daysBuffer: daysBuffer != null ? Math.round(daysBuffer * 10) / 10 : null,
    last30DaysGridImportKwh,
    activeFault, activeWarning,
    updatedAt: new Date().toISOString(),
  });
});

// Lets the frontend report a crash into this same log, since a browser-side JS error
// otherwise never reaches here at all - the add-on log would show nothing while the page
// goes blank, which is exactly the "tell me how to see what's happening" problem.
app.post('/api/client-error', (req, res) => {
  console.error('--- FRONTEND ERROR ---');
  console.error(req.body.message || 'No message');
  console.error(req.body.stack || 'No stack trace');
  console.error('----------------------');
  res.json({ ok: true });
});

// --- Storage endpoints (replaces localStorage - now shared across every device that opens this) ---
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

// --- Home Assistant entity proxy (SUPERVISOR_TOKEN never leaves the server) ---
app.get('/api/ha/states/:entity_id', async (req, res) => {
  const token = process.env.SUPERVISOR_TOKEN;
  if (!token) {
    return res.status(500).json({ error: 'SUPERVISOR_TOKEN not set - is homeassistant_api: true in config.yaml, and has this add-on been restarted since adding it?' });
  }
  try {
    const r = await fetch(`http://supervisor/core/api/states/${req.params.entity_id}`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    if (!r.ok) {
      const text = await r.text();
      return res.status(r.status).json({ error: `Home Assistant returned ${r.status}: ${text}` });
    }
    const data = await r.json();
    res.json({ entity_id: data.entity_id, state: data.state, attributes: data.attributes });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

// Lists real entities for a given domain (switch, light, sensor, ...) so the frontend can
// build live dropdowns instead of needing another manual JSON upload whenever a device is added.
app.get('/api/ha/entity-list', async (req, res) => {
  const token = process.env.SUPERVISOR_TOKEN;
  if (!token) {
    return res.status(500).json({ error: 'SUPERVISOR_TOKEN not set - is homeassistant_api: true in config.yaml, and has this add-on been restarted since adding it?' });
  }
  try {
    const r = await fetch('http://supervisor/core/api/states', { headers: { Authorization: `Bearer ${token}` } });
    if (!r.ok) {
      const text = await r.text();
      return res.status(r.status).json({ error: `Home Assistant returned ${r.status}: ${text}` });
    }
    const all = await r.json();
    const domain = req.query.domain;
    const filtered = all
      .filter((e) => !domain || e.entity_id.startsWith(domain + '.'))
      .map((e) => ({ entity_id: e.entity_id, friendly_name: e.attributes.friendly_name || e.entity_id, state: e.state }))
      .sort((a, b) => a.friendly_name.localeCompare(b.friendly_name));
    res.json(filtered);
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

// Calls any Home Assistant service (switch.turn_on, light.turn_on with color, etc.) - this is
// the control counterpart to the read-only states proxy above. Same security boundary: the
// SUPERVISOR_TOKEN stays server-side, the frontend only ever sends domain/service/entity/data.
// --- Inverter model detection (WebSocket) ---
// Everything else in this file talks to Home Assistant over plain REST. Model detection is the
// one exception: a device's manufacturer/model only lives in the device registry, which the
// REST API doesn't expose at all - only the WebSocket API does. So this is its own small,
// self-contained client rather than touching the REST helpers above.

// Messages can arrive in any order relative to when they were sent (HA may interleave event
// pushes or resolve out of sequence) - every request carries its own id, and the response is
// matched by that id rather than assumed to come back next-in-line.
function haWebSocketRequest(messages, { timeoutMs = 10000 } = {}) {
  // messages: ordered list of {type, ...fields} to send once authenticated, each given its own id.
  // Returns a promise of an array of results, one per message, in the same order given.
  return new Promise((resolve, reject) => {
    const token = process.env.SUPERVISOR_TOKEN;
    if (!token) return reject(new Error('No SUPERVISOR_TOKEN available'));

    const ws = new WebSocket('ws://supervisor/core/websocket');
    const results = new Array(messages.length);
    const pending = new Map(); // id -> index into results/messages
    let authed = false;
    let settled = false;

    const timer = setTimeout(() => {
      if (settled) return;
      settled = true;
      ws.terminate();
      reject(new Error('Home Assistant WebSocket request timed out'));
    }, timeoutMs);

    function finish(err, value) {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      try { ws.close(); } catch (e) {}
      if (err) reject(err);
      else resolve(value);
    }

    ws.on('message', (raw) => {
      let msg;
      try {
        msg = JSON.parse(raw.toString());
      } catch (e) {
        return; // not valid JSON - ignore rather than crash the whole request
      }

      if (msg.type === 'auth_required') {
        ws.send(JSON.stringify({ type: 'auth', access_token: token }));
        return;
      }
      if (msg.type === 'auth_invalid') {
        return finish(new Error('Home Assistant WebSocket auth rejected'));
      }
      if (msg.type === 'auth_ok') {
        authed = true;
        messages.forEach((m, i) => {
          const id = i + 1;
          pending.set(id, i);
          ws.send(JSON.stringify({ id, ...m }));
        });
        return;
      }
      if (msg.type === 'result' && pending.has(msg.id)) {
        const idx = pending.get(msg.id);
        pending.delete(msg.id);
        results[idx] = msg.success ? msg.result : null;
        if (pending.size === 0) finish(null, results);
        return;
      }
      // Anything else (event pushes, pings) is not relevant to this request - ignored, not an error.
    });

    ws.on('error', (err) => finish(err));
    ws.on('close', () => {
      if (!settled && authed && pending.size > 0) finish(new Error('Home Assistant WebSocket closed before all responses arrived'));
      else if (!settled) finish(new Error('Home Assistant WebSocket closed before authenticating'));
    });
  });
}

let cachedInverterModel = null; // detection result doesn't change at runtime - fetched once, cached

async function detectInverterModel(anchorEntityId) {
  if (!anchorEntityId) return { error: 'No entity configured yet to detect the device from' };
  try {
    const [entityEntry, devices] = await haWebSocketRequest([
      { type: 'config/entity_registry/get', entity_id: anchorEntityId },
      { type: 'config/device_registry/list' },
    ]);
    if (!entityEntry || !entityEntry.device_id) {
      return { error: `Could not find a registry entry for ${anchorEntityId}` };
    }
    const device = (devices || []).find((d) => d.id === entityEntry.device_id);
    if (!device) return { error: 'Entity found, but no matching device in the device registry' };
    return {
      manufacturer: device.manufacturer || null,
      model: device.model || null,
      name: device.name_by_user || device.name || null,
    };
  } catch (e) {
    return { error: e.message };
  }
}

app.get('/api/ha/inverter-model', async (req, res) => {
  if (cachedInverterModel && !req.query.refresh) return res.json(cachedInverterModel);
  const store = loadStore();
  let haLive;
  try {
    haLive = JSON.parse(store['ha-live-config'] || '{}');
  } catch (e) {
    return res.json({ error: 'No Home Assistant configuration saved yet' });
  }
  const anchor = haLive.haConfig && (haLive.haConfig.pv1Power || haLive.haConfig.batterySoc || haLive.haConfig.loadPower);
  const result = await detectInverterModel(anchor);
  cachedInverterModel = result;
  res.json(result);
});

app.post('/api/ha/call-service', async (req, res) => {
  const token = process.env.SUPERVISOR_TOKEN;
  if (!token) {
    return res.status(500).json({ error: 'SUPERVISOR_TOKEN not set.' });
  }
  const { domain, service, entity_id, data } = req.body;
  if (!domain || !service || !entity_id) {
    return res.status(400).json({ error: 'domain, service, and entity_id are required' });
  }
  try {
    const r = await fetch(`http://supervisor/core/api/services/${domain}/${service}`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ entity_id, ...(data || {}) }),
    });
    if (!r.ok) {
      const text = await r.text();
      return res.status(r.status).json({ error: `Home Assistant returned ${r.status}: ${text}` });
    }
    res.json({ ok: true });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

// --- Automatic daily capture (PV by string, generation total, battery charge/discharge) ---
// "energy today" entities reset to ~0 at local midnight and climb through the day. By polling
// periodically and watching for that reset, we can log each day's real final totals with no
// manual export needed - but only going forward from when this is first enabled; it has no way
// to know what happened on days before it was watching.
const TRACKER_FILE = '/data/daily-tracker.json';
const DAILY_LOG_FILE = '/data/daily-capture-log.json';
// Location for the weather forecast, sunrise/sunset and EskomSePush nearby reports comes from
// Home Assistant's own home location (Settings -> System -> General), so nothing about where
// this runs is baked into the code. The fallback is only used if Home Assistant can't be reached.
const FALLBACK_LAT = -26.2041; // central Johannesburg
const FALLBACK_LON = 28.0473;
let cachedLocation = null;
let cachedTimezone = null;

async function getLocation() {
  if (cachedLocation) return cachedLocation;
  const token = process.env.SUPERVISOR_TOKEN;
  if (token) {
    try {
      const r = await fetch('http://supervisor/core/api/config', { headers: { Authorization: `Bearer ${token}` } });
      if (r.ok) {
        const data = await r.json();
        if (typeof data.latitude === 'number' && typeof data.longitude === 'number') {
          cachedLocation = { lat: data.latitude, lon: data.longitude, source: 'home_assistant' };
          return cachedLocation;
        }
      }
    } catch (e) {
      // fall through to the fallback below; tried again on the next call
    }
  }
  return { lat: FALLBACK_LAT, lon: FALLBACK_LON, source: 'fallback' };
}

// Every metric we watch, and which saved entity-ID field it reads from. PV1/PV2 are the trigger
// for "a new day has started" (most reliable - solar reliably hits zero overnight); the others
// just get captured alongside whenever that trigger fires, since they all reset together.
const DAILY_METRICS = {
  pv1: 'pv1EnergyToday',
  pv2: 'pv2EnergyToday',
  pvTotal: 'pvTodayTotal',
  chargeToday: 'batteryChargeTodayEntity',
  dischargeToday: 'batteryDischargeTodayEntity',
  gridTodayKwh: 'gridFromGridTodayEntity',
  loadTodayKwh: 'loadTodayEntity',
};

function loadTracker() {
  try {
    return JSON.parse(fs.readFileSync(TRACKER_FILE, 'utf8'));
  } catch (e) {
    return { lastValues: {}, lastDate: null };
  }
}
function saveTracker(t) {
  fs.mkdirSync(path.dirname(TRACKER_FILE), { recursive: true });
  fs.writeFileSync(TRACKER_FILE, JSON.stringify(t));
}
function loadDailyLog() {
  try {
    return JSON.parse(fs.readFileSync(DAILY_LOG_FILE, 'utf8'));
  } catch (e) {
    return {};
  }
}
function saveDailyLog(log) {
  fs.mkdirSync(path.dirname(DAILY_LOG_FILE), { recursive: true });
  fs.writeFileSync(DAILY_LOG_FILE, JSON.stringify(log));
}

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

// "HH:MM" in the given zone, for comparing against a rule's earliest-on-time setting.
function localTimeHHMM(tz, date) {
  const parts = new Intl.DateTimeFormat('en-GB', { timeZone: tz, hour: '2-digit', minute: '2-digit', hour12: false }).formatToParts(date);
  const h = parts.find((p) => p.type === 'hour').value;
  const m = parts.find((p) => p.type === 'minute').value;
  return `${h}:${m}`;
}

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

function categorizeWeatherCode(code) {
  if (code <= 1) return 'Clear';
  if (code <= 3) return 'Overcast';
  return 'Rain';
}

// Looks up the ACTUAL recorded weather (not a forecast) for a specific completed day, so
// auto-captured days get a real category instead of needing the user to set one by hand.
async function fetchHistoricalWeatherCategory(dateStr) {
  try {
    const { lat, lon } = await getLocation();
    const url = `https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lon}&daily=weather_code&start_date=${dateStr}&end_date=${dateStr}&timezone=auto`;
    const r = await fetch(url);
    if (!r.ok) return null;
    const data = await r.json();
    const code = data.daily && data.daily.weather_code && data.daily.weather_code[0];
    return code != null ? categorizeWeatherCode(code) : null;
  } catch (e) {
    return null;
  }
}

// --- Upcoming weather forecast (auto-fills the "Solar forecast" card) ---
// Originally this had to be a manual-entry-only card, because the Claude-artifact sandbox
// this app first lived in blocked outbound calls to arbitrary hosts. That constraint doesn't
// exist here - this backend has real internet access - so there's no reason this still
// needs to be typed in by hand. Independent of the HA/Luxpower connection entirely; only
// needs a lat/lon, not any live entity.
const FORECAST_CACHE_FILE = '/data/weather-forecast-cache.json';

function loadForecastCache() {
  try {
    return JSON.parse(fs.readFileSync(FORECAST_CACHE_FILE, 'utf8'));
  } catch (e) {
    return null;
  }
}
function saveForecastCache(data) {
  fs.mkdirSync(path.dirname(FORECAST_CACHE_FILE), { recursive: true });
  fs.writeFileSync(FORECAST_CACHE_FILE, JSON.stringify(data));
}

// The web app uses this for sunrise/sunset times.
app.get('/api/location', async (req, res) => {
  res.json(await getLocation());
});

app.get('/api/weather-forecast', (req, res) => {
  res.json(loadForecastCache() || { fetched: null, days: [] });
});

async function pollWeatherForecast() {
  try {
    const { lat, lon } = await getLocation();
    const url = `https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lon}&daily=weather_code&forecast_days=4&timezone=auto`;
    const r = await fetch(url);
    if (!r.ok) {
      saveForecastCache({ fetched: new Date().toISOString(), days: [], error: `Open-Meteo returned ${r.status}` });
      return;
    }
    const data = await r.json();
    const dates = (data.daily && data.daily.time) || [];
    const codes = (data.daily && data.daily.weather_code) || [];
    const days = dates.map((date, i) => ({ date, category: categorizeWeatherCode(codes[i]) }));
    saveForecastCache({ fetched: new Date().toISOString(), days, error: null });
  } catch (e) {
    saveForecastCache({ fetched: new Date().toISOString(), days: [], error: e.message });
  }
}

setInterval(() => {
  pollWeatherForecast().catch((e) => console.error('Weather forecast poll error:', e.message));
}, 3 * 60 * 60 * 1000);
setTimeout(() => pollWeatherForecast().catch((e) => console.error('Weather forecast poll error:', e.message)), 5000);

async function pollDailyCapture() {
  const token = process.env.SUPERVISOR_TOKEN;
  if (!token) return;
  const store = loadStore();
  let haLive;
  try {
    haLive = JSON.parse(store['ha-live-config'] || '{}');
  } catch (e) {
    return;
  }
  if (!haLive.useLiveHa || !haLive.haConfig) return;

  const current = {};
  for (const [key, field] of Object.entries(DAILY_METRICS)) {
    current[key] = await fetchEntityState(token, haLive.haConfig[field]);
  }
  if (current.pv1 === null && current.pv2 === null) return;

  const tz = await getHaTimezone(token);
  const today = localDateString(tz, new Date());
  const tracker = loadTracker();
  const last = tracker.lastValues || {};

  const pv1Reset = last.pv1 != null && last.pv1 > 0.1 && current.pv1 !== null && current.pv1 < last.pv1 * 0.3;
  const pv2Reset = last.pv2 != null && last.pv2 > 0.1 && current.pv2 !== null && current.pv2 < last.pv2 * 0.3;

  if ((pv1Reset || pv2Reset) && tracker.lastDate) {
    const log = loadDailyLog();
    const category = await fetchHistoricalWeatherCategory(tracker.lastDate);
    log[tracker.lastDate] = {
      pv1: last.pv1 || 0,
      pv2: last.pv2 || 0,
      pvTotal: last.pvTotal || (last.pv1 || 0) + (last.pv2 || 0),
      chargeToday: last.chargeToday || 0,
      dischargeToday: last.dischargeToday || 0,
      gridTodayKwh: last.gridTodayKwh || 0,
      loadTodayKwh: last.loadTodayKwh || 0,
      category: category || null,
    };
    saveDailyLog(log);
  }

  const mergedValues = { ...last };
  Object.keys(DAILY_METRICS).forEach((key) => {
    if (current[key] !== null) mergedValues[key] = current[key];
  });
  saveTracker({ lastValues: mergedValues, lastDate: today });
}

setInterval(() => {
  pollDailyCapture().catch((e) => console.error('Daily capture error:', e.message));
}, 15 * 60 * 1000);
// Also run once shortly after startup, rather than waiting a full 15 minutes for the first check.
setTimeout(() => pollDailyCapture().catch((e) => console.error('Daily capture error:', e.message)), 10000);

// --- Battery temperature history ---
// Tracks each day's peak battery temperature, the time it occurred, and a snapshot of what
// solar/load/charge looked like at that exact moment - not just the peak temperature alone,
// since "what was happening when it got hot" is the actually useful question. Piggybacks on
// the same 15-min cycle and day-boundary logic as the capture above, rather than a separate
// poll timer.
const TEMP_TRACKER_FILE = '/data/battery-temp-tracker.json';
const TEMP_HISTORY_FILE = '/data/battery-temp-history.json';

function loadTempTracker() {
  try {
    return JSON.parse(fs.readFileSync(TEMP_TRACKER_FILE, 'utf8'));
  } catch (e) {
    return { date: null, peakTempC: null, peakTime: null, pvAtPeak: null, loadAtPeak: null, chargeAtPeak: null };
  }
}
function saveTempTracker(data) {
  fs.mkdirSync(path.dirname(TEMP_TRACKER_FILE), { recursive: true });
  fs.writeFileSync(TEMP_TRACKER_FILE, JSON.stringify(data));
}
function loadTempHistory() {
  try {
    return JSON.parse(fs.readFileSync(TEMP_HISTORY_FILE, 'utf8'));
  } catch (e) {
    return {};
  }
}
function saveTempHistory(data) {
  fs.mkdirSync(path.dirname(TEMP_HISTORY_FILE), { recursive: true });
  fs.writeFileSync(TEMP_HISTORY_FILE, JSON.stringify(data));
}

app.get('/api/battery-temp-history', (req, res) => {
  // Today's own peak-so-far, separate from the committed history below - that history only
  // ever gets today's entry once tomorrow starts, which is correct for an accurate daily
  // record but too slow for someone who just wants to glance at today's reading right now.
  const tracker = loadTempTracker();
  res.json({ history: loadTempHistory(), today: tracker.peakTempC !== null ? tracker : null });
});

async function sampleBatteryTemp() {
  const token = process.env.SUPERVISOR_TOKEN;
  if (!token) return;
  const store = loadStore();
  let haLive;
  try {
    haLive = JSON.parse(store['ha-live-config'] || '{}');
  } catch (e) {
    return;
  }
  if (!haLive.useLiveHa || !haLive.haConfig) return;

  const temp = await fetchEntityState(token, haLive.haConfig.batteryTemperature);
  if (temp === null) return;

  const pv1 = await fetchEntityState(token, haLive.haConfig.pv1Power);
  const pv2 = await fetchEntityState(token, haLive.haConfig.pv2Power);
  const pvTotalDirect = await fetchEntityState(token, haLive.haConfig.pvTotalPower);
  const load = await fetchEntityState(token, haLive.haConfig.loadPower);
  const charge = await fetchEntityState(token, haLive.haConfig.batteryChargePower);
  const pvTotal = pvTotalDirect !== null ? pvTotalDirect : (pv1 || 0) + (pv2 || 0);

  const tz = await getHaTimezone(token);
  const now = new Date();
  const today = localDateString(tz, now);
  const nowTime = new Intl.DateTimeFormat('en-GB', { timeZone: tz, hour: '2-digit', minute: '2-digit', hour12: false }).format(now);

  const tracker = loadTempTracker();

  if (tracker.date !== today) {
    // Day rolled over - commit yesterday's peak (if we actually had one) before starting fresh.
    if (tracker.date && tracker.peakTempC !== null) {
      const history = loadTempHistory();
      history[tracker.date] = {
        peakTempC: tracker.peakTempC,
        peakTime: tracker.peakTime,
        pvAtPeak: tracker.pvAtPeak,
        loadAtPeak: tracker.loadAtPeak,
        chargeAtPeak: tracker.chargeAtPeak,
      };
      saveTempHistory(history);
    }
    saveTempTracker({ date: today, peakTempC: temp, peakTime: nowTime, pvAtPeak: pvTotal, loadAtPeak: load, chargeAtPeak: charge });
    return;
  }

  if (tracker.peakTempC === null || temp > tracker.peakTempC) {
    saveTempTracker({ date: today, peakTempC: temp, peakTime: nowTime, pvAtPeak: pvTotal, loadAtPeak: load, chargeAtPeak: charge });
  }
}

setInterval(() => {
  sampleBatteryTemp().catch((e) => console.error('Battery temp sample error:', e.message));
}, 15 * 60 * 1000);
setTimeout(() => sampleBatteryTemp().catch((e) => console.error('Battery temp sample error:', e.message)), 16000);

// --- Daily usage + wasted-solar tracking (same day-rollover approach as the battery temp
// tracker above, but accumulating two running totals over the day instead of tracking a peak) ---
const DAILY_USAGE_TRACKER_FILE = '/data/daily-usage-tracker.json';
const DAILY_USAGE_HISTORY_FILE = '/data/daily-usage-history.json';
const round2 = (n) => Math.round(n * 100) / 100;

function loadDailyUsageTracker() {
  try {
    return JSON.parse(fs.readFileSync(DAILY_USAGE_TRACKER_FILE, 'utf8'));
  } catch (e) {
    return { date: null, loadKwh: 0, wastedKwh: 0, lastSampleTime: null };
  }
}
function saveDailyUsageTracker(data) {
  fs.mkdirSync(path.dirname(DAILY_USAGE_TRACKER_FILE), { recursive: true });
  fs.writeFileSync(DAILY_USAGE_TRACKER_FILE, JSON.stringify(data));
}
function loadDailyUsageHistory() {
  try {
    return JSON.parse(fs.readFileSync(DAILY_USAGE_HISTORY_FILE, 'utf8'));
  } catch (e) {
    return {};
  }
}
function saveDailyUsageHistory(data) {
  fs.mkdirSync(path.dirname(DAILY_USAGE_HISTORY_FILE), { recursive: true });
  fs.writeFileSync(DAILY_USAGE_HISTORY_FILE, JSON.stringify(data));
}

app.get('/api/daily-usage', (req, res) => {
  // Today's running totals alongside the committed history, same pattern as the temp tracker -
  // otherwise "today's usage" would only ever show once tomorrow starts.
  const tracker = loadDailyUsageTracker();
  res.json({ history: loadDailyUsageHistory(), today: tracker.date ? tracker : null });
});

// A gap larger than this between samples is treated as a restart or HA outage rather than
// continuous draw - without this guard, a multi-hour gap would get integrated as if power was
// drawn at the last-seen wattage the whole time, wildly overstating the day's total.
const MAX_USAGE_SAMPLE_GAP_HOURS = 0.5;

async function sampleDailyUsage() {
  const token = process.env.SUPERVISOR_TOKEN;
  if (!token) return;
  const store = loadStore();
  let haLive, settings;
  try {
    haLive = JSON.parse(store['ha-live-config'] || '{}');
    settings = JSON.parse(store['system-settings'] || '{}');
  } catch (e) {
    return;
  }
  if (!haLive.useLiveHa || !haLive.haConfig) return;

  const pv1 = await fetchEntityState(token, haLive.haConfig.pv1Power);
  const pv2 = await fetchEntityState(token, haLive.haConfig.pv2Power);
  const pvTotalDirect = await fetchEntityState(token, haLive.haConfig.pvTotalPower);
  const load = await fetchEntityState(token, haLive.haConfig.loadPower);
  const soc = await fetchEntityState(token, haLive.haConfig.batterySoc);
  if (load === null) return;
  const pvTotal = pvTotalDirect !== null ? pvTotalDirect : (pv1 || 0) + (pv2 || 0);

  const fullThresholdPct = settings.batteryFullThresholdPct != null ? settings.batteryFullThresholdPct : 97;
  const excessWatts = pvTotal - load;
  const batteryFull = soc !== null && soc >= fullThresholdPct;

  const tz = await getHaTimezone(token);
  const now = new Date();
  const today = localDateString(tz, now);

  const tracker = loadDailyUsageTracker();

  if (tracker.date !== today) {
    // Day rolled over - commit yesterday's totals (if we actually had any samples) before
    // starting fresh for today.
    if (tracker.date && tracker.lastSampleTime) {
      const history = loadDailyUsageHistory();
      history[tracker.date] = { loadKwh: round2(tracker.loadKwh), wastedKwh: round2(tracker.wastedKwh) };
      saveDailyUsageHistory(history);
    }
    saveDailyUsageTracker({ date: today, loadKwh: 0, wastedKwh: 0, lastSampleTime: now.toISOString() });
    return;
  }

  const hoursElapsed = tracker.lastSampleTime ? (now - new Date(tracker.lastSampleTime)) / 3600000 : 0;
  if (hoursElapsed <= 0 || hoursElapsed > MAX_USAGE_SAMPLE_GAP_HOURS) {
    // First sample of the day, or too large a gap to integrate safely - just mark the time and
    // resume accumulating from the next sample.
    saveDailyUsageTracker({ ...tracker, lastSampleTime: now.toISOString() });
    return;
  }

  const loadKwh = tracker.loadKwh + (load * hoursElapsed) / 1000;
  const wastedKwh = tracker.wastedKwh + (batteryFull && excessWatts > 0 ? (excessWatts * hoursElapsed) / 1000 : 0);
  saveDailyUsageTracker({ date: today, loadKwh, wastedKwh, lastSampleTime: now.toISOString() });
}

setInterval(() => {
  sampleDailyUsage().catch((e) => console.error('Daily usage sample error:', e.message));
}, 15 * 60 * 1000);
setTimeout(() => sampleDailyUsage().catch((e) => console.error('Daily usage sample error:', e.message)), 18000);

// --- Clipping tracking ---
// When an MPPT hits its current/power ceiling, the controller pulls operating voltage down
// away from the panel's true maximum-power-point voltage to hold power within what it can
// accept - a voltage sag alongside sustained near-ceiling wattage is the actual signature of
// clipping, not just high wattage alone. This tracks both sides of that per string, per day,
// same day-rollover shape as the other trackers above.
const CLIPPING_TRACKER_FILE = '/data/clipping-tracker.json';
const CLIPPING_HISTORY_FILE = '/data/clipping-history.json';
const CLIPPING_THRESHOLD = 0.95; // matches the frontend's live indicator - same definition of "clipping"

function loadClippingTracker() {
  try {
    return JSON.parse(fs.readFileSync(CLIPPING_TRACKER_FILE, 'utf8'));
  } catch (e) {
    return { date: null, lastSampleTime: null, pv1: { minutes: 0, lowestVoltage: null, peakWatts: 0 }, pv2: { minutes: 0, lowestVoltage: null, peakWatts: 0 } };
  }
}
function saveClippingTracker(data) {
  fs.mkdirSync(path.dirname(CLIPPING_TRACKER_FILE), { recursive: true });
  fs.writeFileSync(CLIPPING_TRACKER_FILE, JSON.stringify(data));
}
function loadClippingHistory() {
  try {
    return JSON.parse(fs.readFileSync(CLIPPING_HISTORY_FILE, 'utf8'));
  } catch (e) {
    return {};
  }
}
function saveClippingHistory(data) {
  fs.mkdirSync(path.dirname(CLIPPING_HISTORY_FILE), { recursive: true });
  fs.writeFileSync(CLIPPING_HISTORY_FILE, JSON.stringify(data));
}

app.get('/api/clipping-history', (req, res) => {
  const tracker = loadClippingTracker();
  res.json({ history: loadClippingHistory(), today: tracker.date ? tracker : null });
});

const MAX_CLIPPING_SAMPLE_GAP_HOURS = 0.5;

async function sampleClipping() {
  const token = process.env.SUPERVISOR_TOKEN;
  if (!token) return;
  const store = loadStore();
  let haLive, settings;
  try {
    haLive = JSON.parse(store['ha-live-config'] || '{}');
    settings = JSON.parse(store['system-settings'] || '{}');
  } catch (e) {
    return;
  }
  if (!haLive.useLiveHa || !haLive.haConfig) return;
  const mpptLimitWatts = settings.mpptLimitWatts || 3200;

  const pv1Power = await fetchEntityState(token, haLive.haConfig.pv1Power);
  const pv2Power = await fetchEntityState(token, haLive.haConfig.pv2Power);
  const pv1Voltage = await fetchEntityState(token, haLive.haConfig.pv1Voltage);
  const pv2Voltage = await fetchEntityState(token, haLive.haConfig.pv2Voltage);

  const tz = await getHaTimezone(token);
  const now = new Date();
  const today = localDateString(tz, now);

  const tracker = loadClippingTracker();

  if (tracker.date !== today) {
    if (tracker.date && tracker.lastSampleTime) {
      const history = loadClippingHistory();
      history[tracker.date] = {
        pv1: { minutes: Math.round(tracker.pv1.minutes), lowestVoltage: tracker.pv1.lowestVoltage, peakWatts: Math.round(tracker.pv1.peakWatts) },
        pv2: { minutes: Math.round(tracker.pv2.minutes), lowestVoltage: tracker.pv2.lowestVoltage, peakWatts: Math.round(tracker.pv2.peakWatts) },
      };
      saveClippingHistory(history);
    }
    saveClippingTracker({
      date: today, lastSampleTime: now.toISOString(),
      pv1: { minutes: 0, lowestVoltage: null, peakWatts: 0 },
      pv2: { minutes: 0, lowestVoltage: null, peakWatts: 0 },
    });
    return;
  }

  const minutesElapsed = tracker.lastSampleTime ? (now - new Date(tracker.lastSampleTime)) / 60000 : 0;
  const validGap = minutesElapsed > 0 && minutesElapsed <= MAX_CLIPPING_SAMPLE_GAP_HOURS * 60;

  function updateSide(side, watts, volts) {
    const isClipping = validGap && watts != null && watts >= mpptLimitWatts * CLIPPING_THRESHOLD;
    const minutes = isClipping ? side.minutes + minutesElapsed : side.minutes;
    const peakWatts = watts != null ? Math.max(side.peakWatts, watts) : side.peakWatts;
    // Only the lowest voltage seen *while clipping* is meaningful here - a low voltage reading
    // while the string isn't even near its power ceiling (e.g. at dawn) isn't clipping sag.
    const lowestVoltage = isClipping && volts != null ? (side.lowestVoltage == null ? volts : Math.min(side.lowestVoltage, volts)) : side.lowestVoltage;
    return { minutes, lowestVoltage, peakWatts };
  }

  saveClippingTracker({
    date: today,
    lastSampleTime: now.toISOString(),
    pv1: updateSide(tracker.pv1, pv1Power, pv1Voltage),
    pv2: updateSide(tracker.pv2, pv2Power, pv2Voltage),
  });
}

setInterval(() => {
  sampleClipping().catch((e) => console.error('Clipping sample error:', e.message));
}, 15 * 60 * 1000);
setTimeout(() => sampleClipping().catch((e) => console.error('Clipping sample error:', e.message)), 19000);

// --- Voltage/PV history + spike detection ---
// A rolling time series (not a daily aggregate like the trackers above) so PV1/PV2 wattage and
// voltage can actually be charted over time, not just summarized per day. Capped by sample
// count, not age directly, but at the 15-minute cadence this runs on, the cap below works out to
// a bit over 7 days - old samples roll off the front as new ones are appended.
const VOLTAGE_PV_HISTORY_FILE = '/data/voltage-pv-history.json';
const VOLTAGE_PV_HISTORY_MAX_SAMPLES = 700;
// A spike needs to clear both a percentage AND an absolute-watts bar - percentage alone would
// flag normal fluctuation at low wattage (10W to 20W is a 100% jump but means nothing), and
// absolute watts alone would flag normal daily ramp-up at high wattage.
const SPIKE_PCT_THRESHOLD = 0.5;
const SPIKE_ABS_WATTS_THRESHOLD = 1000;

function loadVoltagePvHistory() {
  try {
    return JSON.parse(fs.readFileSync(VOLTAGE_PV_HISTORY_FILE, 'utf8'));
  } catch (e) {
    return [];
  }
}
function saveVoltagePvHistory(data) {
  fs.mkdirSync(path.dirname(VOLTAGE_PV_HISTORY_FILE), { recursive: true });
  fs.writeFileSync(VOLTAGE_PV_HISTORY_FILE, JSON.stringify(data));
}

app.get('/api/voltage-pv-history', (req, res) => {
  res.json(loadVoltagePvHistory());
});

function checkSpike(label, previous, current) {
  if (previous == null || current == null) return null;
  const delta = Math.abs(current - previous);
  if (delta < SPIKE_ABS_WATTS_THRESHOLD) return null;
  if (delta < previous * SPIKE_PCT_THRESHOLD) return null;
  return { string: label, from: Math.round(previous), to: Math.round(current), direction: current > previous ? 'up' : 'down' };
}

async function sampleVoltagePvHistory() {
  const token = process.env.SUPERVISOR_TOKEN;
  if (!token) return;
  const store = loadStore();
  let haLive;
  try {
    haLive = JSON.parse(store['ha-live-config'] || '{}');
  } catch (e) {
    return;
  }
  if (!haLive.useLiveHa || !haLive.haConfig) return;

  const pv1Power = await fetchEntityState(token, haLive.haConfig.pv1Power);
  const pv2Power = await fetchEntityState(token, haLive.haConfig.pv2Power);
  const pv1Voltage = await fetchEntityState(token, haLive.haConfig.pv1Voltage);
  const pv2Voltage = await fetchEntityState(token, haLive.haConfig.pv2Voltage);
  // Load and battery flow added here (not a separate sampler) so the 24h pattern chart - PV
  // ramping up at sunrise, load running through the day, battery taking over overnight, PV
  // resuming the next morning - comes from one enriched time series rather than a second poll
  // cycle against the same entities.
  const loadPower = await fetchEntityState(token, haLive.haConfig.loadPower);
  const batteryDischargePower = await fetchEntityState(token, haLive.haConfig.batteryDischargePower);
  const batteryChargePower = await fetchEntityState(token, haLive.haConfig.batteryChargePower);
  // One signed value is easier to chart than two always-positive ones: positive = discharging,
  // negative = charging, matching the sign convention already used for the live battery tile.
  const batteryNetPower = (batteryDischargePower || 0) - (batteryChargePower || 0);

  const history = loadVoltagePvHistory();
  const previous = history.length > 0 ? history[history.length - 1] : null;

  const pv1Spike = previous ? checkSpike('PV1', previous.pv1Power, pv1Power) : null;
  const pv2Spike = previous ? checkSpike('PV2', previous.pv2Power, pv2Power) : null;
  if (pv1Spike) logEvent('spike', pv1Spike);
  if (pv2Spike) logEvent('spike', pv2Spike);

  history.push({ time: new Date().toISOString(), pv1Power, pv2Power, pv1Voltage, pv2Voltage, loadPower, batteryNetPower });
  const trimmed = history.length > VOLTAGE_PV_HISTORY_MAX_SAMPLES ? history.slice(history.length - VOLTAGE_PV_HISTORY_MAX_SAMPLES) : history;
  saveVoltagePvHistory(trimmed);
}

setInterval(() => {
  sampleVoltagePvHistory().catch((e) => console.error('Voltage/PV history sample error:', e.message));
}, 15 * 60 * 1000);
setTimeout(() => sampleVoltagePvHistory().catch((e) => console.error('Voltage/PV history sample error:', e.message)), 20000);

// --- Hourly usage pattern (piggybacks on the same 15-min cycle above - no reason for a
// separate poll timer just for this) ---
// Builds the same "typical load by hour of day" picture the old daily-XLS-import usage
// profile gave, but continuously and automatically, from live instantaneous wattage rather
// than a manual file. Reuses the SAME entity IDs the frontend already polls for live
// display (loadPower, pv1Power, pv2Power, pvTotalPower) - no new config fields needed.
const HOURLY_USAGE_FILE = '/data/hourly-usage.json';

function loadHourlyUsage() {
  try {
    return JSON.parse(fs.readFileSync(HOURLY_USAGE_FILE, 'utf8'));
  } catch (e) {
    return { hourlyWattSum: new Array(24).fill(0), hourlyWattCount: new Array(24).fill(0), hourlyPvSum: new Array(24).fill(0) };
  }
}
function saveHourlyUsage(data) {
  fs.mkdirSync(path.dirname(HOURLY_USAGE_FILE), { recursive: true });
  fs.writeFileSync(HOURLY_USAGE_FILE, JSON.stringify(data));
}

app.get('/api/hourly-usage', (req, res) => {
  res.json(loadHourlyUsage());
});

async function sampleHourlyUsage() {
  const token = process.env.SUPERVISOR_TOKEN;
  if (!token) return;
  const store = loadStore();
  let haLive;
  try {
    haLive = JSON.parse(store['ha-live-config'] || '{}');
  } catch (e) {
    return;
  }
  if (!haLive.useLiveHa || !haLive.haConfig) return;

  const load = await fetchEntityState(token, haLive.haConfig.loadPower);
  const pv1 = await fetchEntityState(token, haLive.haConfig.pv1Power);
  const pv2 = await fetchEntityState(token, haLive.haConfig.pv2Power);
  const pvDirect = await fetchEntityState(token, haLive.haConfig.pvTotalPower);
  const pv = pvDirect !== null ? pvDirect : (pv1 || 0) + (pv2 || 0);
  if (load === null) return;

  const tz = await getHaTimezone(token);
  const hour = Number(new Intl.DateTimeFormat('en-GB', { timeZone: tz, hour: '2-digit', hour12: false }).format(new Date()));
  const data = loadHourlyUsage();
  data.hourlyWattSum[hour] += load;
  data.hourlyWattCount[hour] += 1;
  data.hourlyPvSum[hour] += pv;
  saveHourlyUsage(data);
}

setInterval(() => {
  sampleHourlyUsage().catch((e) => console.error('Hourly usage sample error:', e.message));
}, 15 * 60 * 1000);
setTimeout(() => sampleHourlyUsage().catch((e) => console.error('Hourly usage sample error:', e.message)), 12000);

// Exposes the raw captured log - the frontend reshapes this into whichever of its own
// structures (per-string monthly chart, generation history, battery cycle log) needs it.
app.get('/api/daily-capture-log', (req, res) => {
  res.json(loadDailyLog());
});

// --- Automation rules engine ---
// Nothing here is hardcoded - every threshold, entity, colour and duration comes from rules the
// user defines in the frontend and saves to storage. This file only knows HOW to evaluate and
// act on whatever rules exist, never WHAT the rules should be - so this is safe for anyone else
// reusing this code with entirely different devices and thresholds.
const AUTOMATION_STATE_FILE = '/data/automation-state.json';

function loadAutomationState() {
  try {
    return JSON.parse(fs.readFileSync(AUTOMATION_STATE_FILE, 'utf8'));
  } catch (e) {
    return {};
  }
}
function saveAutomationState(state) {
  fs.mkdirSync(path.dirname(AUTOMATION_STATE_FILE), { recursive: true });
  fs.writeFileSync(AUTOMATION_STATE_FILE, JSON.stringify(state));
}

// --- Per-appliance daily energy tracking ---
// Same pattern already proven for PV/battery daily capture (sample periodically, accumulate,
// reset at local midnight) - just applied to whichever appliance's own power sensor is linked,
// rather than the inverter's own entities. This is what makes "shut off after 3kWh today"
// possible at all, since most Sonoff-style plugs only expose instantaneous watts, not their
// own running daily total.
const APPLIANCE_ENERGY_FILE = '/data/appliance-daily-energy.json';
const APPLIANCE_ENERGY_HISTORY_FILE = '/data/appliance-energy-history.json';

function loadApplianceEnergy() {
  try {
    return JSON.parse(fs.readFileSync(APPLIANCE_ENERGY_FILE, 'utf8'));
  } catch (e) {
    return {}; // { [applianceKey]: { date, kwh, lastSampleAt } }
  }
}
function saveApplianceEnergy(data) {
  fs.mkdirSync(path.dirname(APPLIANCE_ENERGY_FILE), { recursive: true });
  fs.writeFileSync(APPLIANCE_ENERGY_FILE, JSON.stringify(data));
}
function loadApplianceEnergyHistory() {
  try {
    return JSON.parse(fs.readFileSync(APPLIANCE_ENERGY_HISTORY_FILE, 'utf8'));
  } catch (e) {
    return {}; // { [date]: { [applianceKey]: kwh } }
  }
}
function saveApplianceEnergyHistory(data) {
  fs.mkdirSync(path.dirname(APPLIANCE_ENERGY_HISTORY_FILE), { recursive: true });
  fs.writeFileSync(APPLIANCE_ENERGY_HISTORY_FILE, JSON.stringify(data));
}

async function sampleApplianceEnergy() {
  const token = process.env.SUPERVISOR_TOKEN;
  if (!token) return;
  const store = loadStore();
  let appliances, trackedEntities;
  try {
    appliances = JSON.parse(store['appliance-estimates'] || '{}');
  } catch (e) {
    appliances = {};
  }
  try {
    trackedEntities = JSON.parse(store['tracked-entities'] || '{}');
  } catch (e) {
    trackedEntities = {};
  }
  // tracked-entities is deliberately separate from appliance-estimates - entities added purely
  // to watch daily kWh (a fish tank, say) don't need a full appliance profile (kWh estimate,
  // icon, scheduling) just to be tracked here, so they live in their own, simpler list. Merged
  // into one set of entries so the rest of this function treats both identically.
  const entries = [
    ...Object.entries(appliances).filter(([, a]) => a.powerEntity),
    ...Object.entries(trackedEntities).filter(([, a]) => a.powerEntity),
  ];
  if (entries.length === 0) return;

  const tz = await getHaTimezone(token);
  const today = localDateString(tz, new Date());
  const energy = loadApplianceEnergy();
  const now = Date.now();
  let historyChanged = false;
  const history = loadApplianceEnergyHistory();

  for (const [key, appliance] of entries) {
    const watts = await fetchEntityState(token, appliance.powerEntity);
    if (watts === null) continue;
    const prev = energy[key];
    // Day rolled over (or first-ever sample) - commit yesterday's total to history (if there
    // was a real previous day to commit) before starting fresh, rather than silently losing it.
    if (!prev || prev.date !== today) {
      if (prev && prev.date && prev.kwh > 0) {
        if (!history[prev.date]) history[prev.date] = {};
        history[prev.date][key] = Math.round(prev.kwh * 100) / 100;
        historyChanged = true;
      }
      energy[key] = { date: today, kwh: 0, lastSampleAt: now };
      continue; // first sample of the day establishes the baseline timestamp, not yet energy
    }
    // Trapezoidal-ish: treat this sample's wattage as held constant since the last sample,
    // integrated over the elapsed time - reasonable given ~15 min between samples.
    const hoursElapsed = (now - prev.lastSampleAt) / 3600000;
    const addedKwh = (watts / 1000) * hoursElapsed;
    energy[key] = { date: today, kwh: prev.kwh + Math.max(0, addedKwh), lastSampleAt: now };
  }
  saveApplianceEnergy(energy);
  if (historyChanged) saveApplianceEnergyHistory(history);
}

app.get('/api/appliance-daily-energy', (req, res) => {
  res.json({ today: loadApplianceEnergy(), history: loadApplianceEnergyHistory() });
});

setInterval(() => {
  sampleApplianceEnergy().catch((e) => console.error('Appliance energy sample error:', e.message));
}, 15 * 60 * 1000);
setTimeout(() => sampleApplianceEnergy().catch((e) => console.error('Appliance energy sample error:', e.message)), 14000);

// --- Generator fuel cost tracker ---
// "Runtime" and "Consumption" as shown in the eWeLink app may well be eWeLink's own
// cloud-calculated display values, not necessarily exposed as discrete Home Assistant entities -
// rather than guess at an uncertain entity name for those, this detects a generator session
// independently from the power reading alone (confirmed available for Sonoff power-monitoring
// switches throughout this whole project) and computes kWh + runtime itself via the same
// trapezoidal integration used by the other energy trackers in this file. Litres and price are
// never something a smart breaker can know on its own - those always need a person to enter
// them, regardless of how good the power-based detection is.
const GENERATOR_LOG_FILE = '/data/generator-log.json';
const GENERATOR_SESSION_POWER_THRESHOLD_WATTS = 50; // below this, considered off/idle

function loadGeneratorLog() {
  try {
    return JSON.parse(fs.readFileSync(GENERATOR_LOG_FILE, 'utf8'));
  } catch (e) {
    return []; // array of session/entry objects, newest last
  }
}
function saveGeneratorLog(log) {
  fs.mkdirSync(path.dirname(GENERATOR_LOG_FILE), { recursive: true });
  fs.writeFileSync(GENERATOR_LOG_FILE, JSON.stringify(log));
}

app.get('/api/generator-log', (req, res) => {
  res.json(loadGeneratorLog());
});

// Completes a pending (auto-detected) session with the litres and price per litre a person
// enters, computing cost and cost/kWh at that point - or edits an already-completed entry's
// litres/price if the figure needs correcting later.
app.post('/api/generator-log/:id/complete', (req, res) => {
  const log = loadGeneratorLog();
  const entry = log.find((e) => e.id === req.params.id);
  if (!entry) return res.status(404).json({ error: 'No session with that id.' });
  const { litres, pricePerLitre } = req.body || {};
  if (litres == null || pricePerLitre == null || litres <= 0 || pricePerLitre <= 0) {
    return res.status(400).json({ error: 'Litres and price per litre must both be positive numbers.' });
  }
  entry.litres = litres;
  entry.pricePerLitre = pricePerLitre;
  entry.cost = Math.round(litres * pricePerLitre * 100) / 100;
  entry.costPerKwh = entry.kwh > 0 ? Math.round((entry.cost / entry.kwh) * 100) / 100 : null;
  entry.pending = false;
  saveGeneratorLog(log);
  res.json(entry);
});

// A fully-manual entry, for when there's no power entity configured at all, or for logging a
// past run retroactively - litres/price/kWh/runtime all supplied directly rather than detected.
app.post('/api/generator-log/manual', (req, res) => {
  const { litres, pricePerLitre, kwh, runtimeHours, date } = req.body || {};
  if (!litres || !pricePerLitre || !kwh) {
    return res.status(400).json({ error: 'Litres, price per litre, and kWh delivered are all required.' });
  }
  const log = loadGeneratorLog();
  const cost = Math.round(litres * pricePerLitre * 100) / 100;
  log.push({
    id: 'gen_' + Date.now(),
    date: date || new Date().toISOString(),
    pending: false,
    manual: true,
    litres, pricePerLitre, cost,
    kwh, runtimeHours: runtimeHours || null,
    costPerKwh: kwh > 0 ? Math.round((cost / kwh) * 100) / 100 : null,
  });
  saveGeneratorLog(log);
  res.json({ ok: true });
});

app.delete('/api/generator-log/:id', (req, res) => {
  const log = loadGeneratorLog();
  const filtered = log.filter((e) => e.id !== req.params.id);
  saveGeneratorLog(filtered);
  res.json({ ok: true });
});

async function sampleGeneratorSession() {
  const token = process.env.SUPERVISOR_TOKEN;
  if (!token) return;
  const store = loadStore();
  let config;
  try {
    config = JSON.parse(store['generator-config'] || '{}');
  } catch (e) {
    return;
  }
  if (!config.powerEntity) return;

  const watts = await fetchEntityState(token, config.powerEntity);
  const automationState = loadAutomationState();
  const session = automationState['generatorSession'] || null;
  const now = Date.now();
  const running = watts != null && watts >= GENERATOR_SESSION_POWER_THRESHOLD_WATTS;

  if (running && !session) {
    // Session starting - begin tracking.
    automationState['generatorSession'] = { startedAt: now, lastSampleAt: now, kwh: 0, wattSum: 0, wattSamples: 0 };
    saveAutomationState(automationState);
    return;
  }

  if (running && session) {
    // Still running - integrate power over the elapsed time since the last sample, same
    // trapezoidal approach as the other energy trackers in this file.
    const hoursElapsed = (now - session.lastSampleAt) / 3600000;
    if (hoursElapsed > 0 && hoursElapsed < 0.5) {
      // A genuine gap (restart, HA outage) isn't integrated as continuous draw, same guard used
      // elsewhere in this file.
      session.kwh += (watts / 1000) * hoursElapsed;
    }
    session.lastSampleAt = now;
    session.wattSum += watts;
    session.wattSamples += 1;
    automationState['generatorSession'] = session;
    saveAutomationState(automationState);
    return;
  }

  if (!running && session) {
    // Session just ended - commit it as a pending log entry awaiting litres/price.
    const runtimeHours = (session.lastSampleAt - session.startedAt) / 3600000;
    if (session.kwh > 0.01 && runtimeHours > 0.02) { // ignore a trivial blip, not a real run
      const log = loadGeneratorLog();
      log.push({
        id: 'gen_' + session.startedAt,
        date: new Date(session.startedAt).toISOString(),
        pending: true,
        manual: false,
        litres: null, pricePerLitre: null, cost: null, costPerKwh: null,
        kwh: Math.round(session.kwh * 100) / 100,
        runtimeHours: Math.round(runtimeHours * 100) / 100,
        avgWatts: session.wattSamples > 0 ? Math.round(session.wattSum / session.wattSamples) : null,
      });
      saveGeneratorLog(log);
    }
    delete automationState['generatorSession'];
    saveAutomationState(automationState);
  }
}

// Every 60s - frequent enough to track a session reasonably accurately without hammering the
// entity; a generator run is typically hours long, so this resolution is more than adequate.
setInterval(() => {
  sampleGeneratorSession().catch((e) => console.error('Generator session error:', e.message));
}, 60 * 1000);
setTimeout(() => sampleGeneratorSession().catch((e) => console.error('Generator session error:', e.message)), 15000);

// --- Daily battery SOC min/end tracker ---
// Same commit-before-reset pattern as the other daily trackers in this file. "Dropped to" is the
// lowest SOC seen that day (typically overnight before solar starts recharging); "ended at" is
// simply the most recent reading of the day - if the day rolls over before another sample comes
// in, that last reading stands as the day's end-of-day value. Reuses haConfig.batterySoc, the
// same entity already configured for the live display, rather than asking for another one.
const BATTERY_PCT_TODAY_FILE = '/data/battery-pct-today.json';
const BATTERY_PCT_HISTORY_FILE = '/data/battery-pct-history.json';

function loadBatteryPctToday() {
  try {
    return JSON.parse(fs.readFileSync(BATTERY_PCT_TODAY_FILE, 'utf8'));
  } catch (e) {
    return null; // { date, min, end }
  }
}
function saveBatteryPctToday(data) {
  fs.mkdirSync(path.dirname(BATTERY_PCT_TODAY_FILE), { recursive: true });
  fs.writeFileSync(BATTERY_PCT_TODAY_FILE, JSON.stringify(data));
}
function loadBatteryPctHistory() {
  try {
    return JSON.parse(fs.readFileSync(BATTERY_PCT_HISTORY_FILE, 'utf8'));
  } catch (e) {
    return {}; // { [date]: { min, end } }
  }
}
function saveBatteryPctHistory(data) {
  fs.mkdirSync(path.dirname(BATTERY_PCT_HISTORY_FILE), { recursive: true });
  fs.writeFileSync(BATTERY_PCT_HISTORY_FILE, JSON.stringify(data));
}

app.get('/api/battery-pct-history', (req, res) => {
  res.json({ today: loadBatteryPctToday(), history: loadBatteryPctHistory() });
});

// --- Home Assistant long-term statistics backfill (per-appliance usage) ---
// Kept entirely separate from the app's own sampled appliance-energy-history.json, never
// merged into it - a deliberate "two views, pick which to look at" design rather than this
// silently overwriting or blending with the other. The REST history endpoint only keeps ~10
// days by default and wouldn't give a useful backfill; long-term statistics (what the Energy
// dashboard itself uses) are kept indefinitely but are WebSocket-only, no REST equivalent exists
// for them, hence routing through haWebSocketRequest rather than fetchEntityState here.
//
// Home Assistant's own "sum" statistic is DESIGNED to already account for the underlying meter
// resetting (a device power-cycling, state going back to 0) - the energy dashboard itself relies
// on this, so a plain difference between two days' sum is the normal, correct way to get a
// day's kWh. The real, documented risk is different: if the source entity went offline and came
// back with a bad reading, HA's own sum can get corrupted at that exact point and the error
// then rides along in every later value, since sum is cumulative. There's no way to detect that
// with certainty from the numbers alone, so instead of silently trusting every value, any day
// whose delta is a large outlier against the entity's own other days gets flagged for a person
// to actually look at, rather than quietly backfilled as if it were certainly correct.
const HA_SOURCED_ENERGY_FILE = '/data/ha-sourced-energy-history.json';
const OUTLIER_RATIO_THRESHOLD = 8; // a day more than 8x the median gets flagged, not hidden

function loadHaSourcedEnergy() {
  try {
    return JSON.parse(fs.readFileSync(HA_SOURCED_ENERGY_FILE, 'utf8'));
  } catch (e) {
    return {}; // { [entityKey]: { [date]: { kwh, flagged } } }
  }
}
function saveHaSourcedEnergy(data) {
  fs.mkdirSync(path.dirname(HA_SOURCED_ENERGY_FILE), { recursive: true });
  fs.writeFileSync(HA_SOURCED_ENERGY_FILE, JSON.stringify(data));
}

app.get('/api/ha-sourced-energy-history', (req, res) => {
  res.json(loadHaSourcedEnergy());
});

function median(values) {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 0 ? (sorted[mid - 1] + sorted[mid]) / 2 : sorted[mid];
}

// Fetches long-term statistics for one entity over the given number of past days, converts the
// cumulative "sum" readings into per-day kWh deltas, and flags any day whose delta is a large
// outlier against the entity's own other days. Returns a PREVIEW only - nothing is saved here.
async function previewHaEnergyBackfill(haEntityId, days) {
  const tz = await getHaTimezone(process.env.SUPERVISOR_TOKEN);
  const endTime = new Date();
  const startTime = new Date(endTime.getTime() - (days + 1) * 24 * 3600 * 1000); // one extra day back, for a baseline to diff the first real day against

  const [result] = await haWebSocketRequest([{
    type: 'history/statistics_during_period',
    start_time: startTime.toISOString(),
    end_time: endTime.toISOString(),
    statistic_ids: [haEntityId],
    period: 'day',
    types: ['sum'],
  }], { timeoutMs: 15000 });

  const points = (result && result[haEntityId]) || [];
  if (points.length < 2) {
    return { error: 'Not enough long-term statistics returned for this entity - it may not be tracked as an energy statistic in Home Assistant, or may not have history going back this far.' };
  }

  const daily = [];
  for (let i = 1; i < points.length; i++) {
    const prevSum = points[i - 1].sum;
    const curSum = points[i].sum;
    if (prevSum == null || curSum == null) continue;
    const delta = Math.round((curSum - prevSum) * 100) / 100;
    daily.push({ date: localDateString(tz, new Date(points[i].start)), kwh: delta });
  }

  const med = median(daily.map((d) => Math.abs(d.kwh)));
  const flagged = daily.map((d) => ({
    ...d,
    flagged: med > 0 && Math.abs(d.kwh) > med * OUTLIER_RATIO_THRESHOLD,
  }));

  return { days: flagged };
}

app.post('/api/ha-energy-backfill/preview', async (req, res) => {
  const { haEntityId, days } = req.body || {};
  if (!haEntityId || !days) return res.status(400).json({ error: 'haEntityId and days are required.' });
  try {
    const result = await previewHaEnergyBackfill(haEntityId, Math.min(days, 365));
    res.json(result);
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

// Commits a previously-previewed set of days into the separate HA-sourced store - never into
// the app's own appliance-energy-history.json, by design.
app.post('/api/ha-energy-backfill/commit', (req, res) => {
  const { entityKey, days } = req.body || {};
  if (!entityKey || !Array.isArray(days)) return res.status(400).json({ error: 'entityKey and days are required.' });
  const store = loadHaSourcedEnergy();
  store[entityKey] = store[entityKey] || {};
  days.forEach((d) => {
    store[entityKey][d.date] = { kwh: d.kwh, flagged: !!d.flagged };
  });
  saveHaSourcedEnergy(store);
  res.json({ ok: true });
});

async function sampleBatteryPct() {
  const token = process.env.SUPERVISOR_TOKEN;
  if (!token) return;
  const store = loadStore();
  let haLive;
  try {
    haLive = JSON.parse(store['ha-live-config'] || '{}');
  } catch (e) {
    return;
  }
  if (!haLive.useLiveHa || !haLive.haConfig || !haLive.haConfig.batterySoc) return;

  const pct = await fetchEntityState(token, haLive.haConfig.batterySoc);
  if (pct == null) return;

  const tz = await getHaTimezone(token);
  const today = localDateString(tz, new Date());
  const current = loadBatteryPctToday();

  if (!current || current.date !== today) {
    // Day rolled over (or first-ever sample) - commit yesterday's {min, end} before resetting.
    if (current && current.date) {
      const history = loadBatteryPctHistory();
      history[current.date] = { min: current.min, end: current.end };
      saveBatteryPctHistory(history);
    }
    saveBatteryPctToday({ date: today, min: pct, end: pct });
    return;
  }

  saveBatteryPctToday({ date: today, min: Math.min(current.min, pct), end: pct });
}

setInterval(() => {
  sampleBatteryPct().catch((e) => console.error('Battery % sample error:', e.message));
}, 15 * 60 * 1000);
setTimeout(() => sampleBatteryPct().catch((e) => console.error('Battery % sample error:', e.message)), 9000);

// --- Daily power-flow tracker: battery usage, solar-direct usage, peak load ---
// One combined tracker rather than three separate ones, same day-rollover commit pattern as the
// other daily trackers. "Solar-direct kWh" (how much of that day's load was covered directly by
// solar, as opposed to battery or grid) is a genuine approximation - min(pv, load) integrated
// over time, the common approach used by self-consumption calculations generally, but it can't
// perfectly reflect the inverter's own internal allocation logic moment to moment. Labeled as an
// estimate in the UI rather than presented as an exact measurement.
const POWER_FLOW_TODAY_FILE = '/data/power-flow-today.json';
const POWER_FLOW_HISTORY_FILE = '/data/power-flow-history.json';
const POWER_FLOW_HISTORY_MAX_DAYS = 400; // comfortably over a year, for the seasonal/calendar view

function loadPowerFlowToday() {
  try {
    return JSON.parse(fs.readFileSync(POWER_FLOW_TODAY_FILE, 'utf8'));
  } catch (e) {
    return null; // { date, batteryDischargeKwh, batteryChargeKwh, solarDirectKwh, peakLoadWatts, peakLoadTime, lastSampleAt }
  }
}
function savePowerFlowToday(data) {
  fs.mkdirSync(path.dirname(POWER_FLOW_TODAY_FILE), { recursive: true });
  fs.writeFileSync(POWER_FLOW_TODAY_FILE, JSON.stringify(data));
}
function loadPowerFlowHistory() {
  try {
    return JSON.parse(fs.readFileSync(POWER_FLOW_HISTORY_FILE, 'utf8'));
  } catch (e) {
    return {}; // { [date]: { batteryDischargeKwh, batteryChargeKwh, solarDirectKwh, peakLoadWatts, peakLoadTime } }
  }
}
function savePowerFlowHistory(data) {
  fs.mkdirSync(path.dirname(POWER_FLOW_HISTORY_FILE), { recursive: true });
  fs.writeFileSync(POWER_FLOW_HISTORY_FILE, JSON.stringify(data));
}

app.get('/api/power-flow-history', (req, res) => {
  res.json({ today: loadPowerFlowToday(), history: loadPowerFlowHistory() });
});

async function samplePowerFlows() {
  const token = process.env.SUPERVISOR_TOKEN;
  if (!token) return;
  const store = loadStore();
  let haLive;
  try {
    haLive = JSON.parse(store['ha-live-config'] || '{}');
  } catch (e) {
    return;
  }
  if (!haLive.useLiveHa || !haLive.haConfig) return;
  const cfg = haLive.haConfig;

  const pv1 = await fetchEntityState(token, cfg.pv1Power);
  const pv2 = await fetchEntityState(token, cfg.pv2Power);
  const pvTotal = (pv1 || 0) + (pv2 || 0);
  const loadPower = await fetchEntityState(token, cfg.loadPower);
  const batteryDischargePower = await fetchEntityState(token, cfg.batteryDischargePower);
  const batteryChargePower = await fetchEntityState(token, cfg.batteryChargePower);
  if (loadPower == null) return; // not enough configured to usefully sample this

  const tz = await getHaTimezone(token);
  const today = localDateString(tz, new Date());
  const current = loadPowerFlowToday();
  const now = Date.now();

  if (!current || current.date !== today) {
    if (current && current.date) {
      const history = loadPowerFlowHistory();
      history[current.date] = {
        batteryDischargeKwh: Math.round(current.batteryDischargeKwh * 100) / 100,
        batteryChargeKwh: Math.round(current.batteryChargeKwh * 100) / 100,
        solarDirectKwh: Math.round(current.solarDirectKwh * 100) / 100,
        peakLoadWatts: Math.round(current.peakLoadWatts),
        peakLoadTime: current.peakLoadTime,
      };
      const dates = Object.keys(history).sort();
      if (dates.length > POWER_FLOW_HISTORY_MAX_DAYS) {
        dates.slice(0, dates.length - POWER_FLOW_HISTORY_MAX_DAYS).forEach((d) => delete history[d]);
      }
      savePowerFlowHistory(history);
    }
    savePowerFlowToday({
      date: today, batteryDischargeKwh: 0, batteryChargeKwh: 0, solarDirectKwh: 0,
      peakLoadWatts: loadPower, peakLoadTime: new Date().toISOString(), lastSampleAt: now,
    });
    return;
  }

  const hoursElapsed = (now - current.lastSampleAt) / 3600000;
  const validInterval = hoursElapsed > 0 && hoursElapsed < 0.5; // same gap guard as the other trackers
  const addedDischarge = validInterval && batteryDischargePower ? (batteryDischargePower / 1000) * hoursElapsed : 0;
  const addedCharge = validInterval && batteryChargePower ? (batteryChargePower / 1000) * hoursElapsed : 0;
  const solarDirectWatts = Math.min(pvTotal, loadPower);
  const addedSolarDirect = validInterval ? (solarDirectWatts / 1000) * hoursElapsed : 0;

  const peakIsNew = loadPower > current.peakLoadWatts;
  savePowerFlowToday({
    date: today,
    batteryDischargeKwh: current.batteryDischargeKwh + Math.max(0, addedDischarge),
    batteryChargeKwh: current.batteryChargeKwh + Math.max(0, addedCharge),
    solarDirectKwh: current.solarDirectKwh + Math.max(0, addedSolarDirect),
    peakLoadWatts: peakIsNew ? loadPower : current.peakLoadWatts,
    peakLoadTime: peakIsNew ? new Date().toISOString() : current.peakLoadTime,
    lastSampleAt: now,
  });
}

setInterval(() => {
  samplePowerFlows().catch((e) => console.error('Power flow sample error:', e.message));
}, 15 * 60 * 1000);
setTimeout(() => samplePowerFlows().catch((e) => console.error('Power flow sample error:', e.message)), 16000);

// --- Daily grid import tracker ---
// Same commit-before-reset day-rollover pattern as the other daily trackers in this file,
// reusing haConfig.gridImportPower (the same entity already configured for the live "Grid"
// card) rather than asking for a new one. Integrated trapezoidally, same approach as the
// whole-system and per-appliance daily usage trackers.
const GRID_IMPORT_TODAY_FILE = '/data/grid-import-today.json';
const GRID_IMPORT_HISTORY_FILE = '/data/grid-import-history.json';
const GRID_IMPORT_HISTORY_MAX_DAYS = 90; // comfortably more than the 30 days the card needs

function loadGridImportToday() {
  try {
    return JSON.parse(fs.readFileSync(GRID_IMPORT_TODAY_FILE, 'utf8'));
  } catch (e) {
    return null; // { date, kwh, lastSampleAt }
  }
}
function saveGridImportToday(data) {
  fs.mkdirSync(path.dirname(GRID_IMPORT_TODAY_FILE), { recursive: true });
  fs.writeFileSync(GRID_IMPORT_TODAY_FILE, JSON.stringify(data));
}
function loadGridImportHistory() {
  try {
    return JSON.parse(fs.readFileSync(GRID_IMPORT_HISTORY_FILE, 'utf8'));
  } catch (e) {
    return {}; // { [date]: kwh }
  }
}
function saveGridImportHistory(data) {
  fs.mkdirSync(path.dirname(GRID_IMPORT_HISTORY_FILE), { recursive: true });
  fs.writeFileSync(GRID_IMPORT_HISTORY_FILE, JSON.stringify(data));
}

app.get('/api/grid-import-history', (req, res) => {
  const today = loadGridImportToday();
  const history = loadGridImportHistory();
  const last30 = Object.entries(history)
    .sort(([a], [b]) => b.localeCompare(a))
    .slice(0, 30)
    .reduce((sum, [, kwh]) => sum + kwh, 0);
  res.json({ today, history, last30DaysKwh: Math.round((last30 + (today ? today.kwh : 0)) * 100) / 100 });
});

async function sampleGridImport() {
  const token = process.env.SUPERVISOR_TOKEN;
  if (!token) return;
  const store = loadStore();
  let haLive;
  try {
    haLive = JSON.parse(store['ha-live-config'] || '{}');
  } catch (e) {
    return;
  }
  if (!haLive.useLiveHa || !haLive.haConfig || !haLive.haConfig.gridImportPower) return;

  const watts = await fetchEntityState(token, haLive.haConfig.gridImportPower);
  if (watts == null) return;

  const tz = await getHaTimezone(token);
  const today = localDateString(tz, new Date());
  const current = loadGridImportToday();
  const now = Date.now();

  if (!current || current.date !== today) {
    if (current && current.date && current.kwh > 0) {
      const history = loadGridImportHistory();
      history[current.date] = Math.round(current.kwh * 100) / 100;
      const dates = Object.keys(history).sort();
      if (dates.length > GRID_IMPORT_HISTORY_MAX_DAYS) {
        dates.slice(0, dates.length - GRID_IMPORT_HISTORY_MAX_DAYS).forEach((d) => delete history[d]);
      }
      saveGridImportHistory(history);
    }
    saveGridImportToday({ date: today, kwh: 0, lastSampleAt: now });
    return;
  }

  const hoursElapsed = (now - current.lastSampleAt) / 3600000;
  const addedKwh = hoursElapsed > 0 && hoursElapsed < 0.5 ? (watts / 1000) * hoursElapsed : 0;
  saveGridImportToday({ date: today, kwh: current.kwh + Math.max(0, addedKwh), lastSampleAt: now });
}

setInterval(() => {
  sampleGridImport().catch((e) => console.error('Grid import sample error:', e.message));
}, 15 * 60 * 1000);
setTimeout(() => sampleGridImport().catch((e) => console.error('Grid import sample error:', e.message)), 11000);

// --- Publishing live readings back to Home Assistant as real sensor entities ---
// This is the prerequisite step for getting Solar's data anywhere outside this app - any other
// HA automation or dashboard, and the foundation a Matter/HomeKit bridge (Homebridge, say) would
// read from, since classic HomeKit's own protocol has no power/energy characteristics at all,
// and a from-scratch Matter device isn't realistic to build inside this app's own backend.
async function publishSolarEntity(token, entityId, state, attributes) {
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

async function publishSolarToHa() {
  const token = process.env.SUPERVISOR_TOKEN;
  if (!token) return;
  const store = loadStore();
  let haLive;
  try {
    haLive = JSON.parse(store['ha-live-config'] || '{}');
  } catch (e) {
    return;
  }
  if (!haLive.useLiveHa || !haLive.haConfig) return;
  const cfg = haLive.haConfig;

  const pv1 = await fetchEntityState(token, cfg.pv1Power);
  const pv2 = await fetchEntityState(token, cfg.pv2Power);
  const pvTotal = (pv1 || 0) + (pv2 || 0);
  const batterySoc = await fetchEntityState(token, cfg.batterySoc);
  const loadPower = await fetchEntityState(token, cfg.loadPower);

  await publishSolarEntity(token, 'sensor.solar_app_pv_total_power', Math.round(pvTotal), { unit_of_measurement: 'W', friendly_name: 'Solar App PV Total Power', device_class: 'power', state_class: 'measurement' });
  if (pv1 != null) await publishSolarEntity(token, 'sensor.solar_app_pv1_power', Math.round(pv1), { unit_of_measurement: 'W', friendly_name: 'Solar App PV1 Power', device_class: 'power', state_class: 'measurement' });
  if (pv2 != null) await publishSolarEntity(token, 'sensor.solar_app_pv2_power', Math.round(pv2), { unit_of_measurement: 'W', friendly_name: 'Solar App PV2 Power', device_class: 'power', state_class: 'measurement' });
  if (batterySoc != null) await publishSolarEntity(token, 'sensor.solar_app_battery_soc', Math.round(batterySoc), { unit_of_measurement: '%', friendly_name: 'Solar App Battery SOC', device_class: 'battery', state_class: 'measurement' });
  if (loadPower != null) await publishSolarEntity(token, 'sensor.solar_app_load_power', Math.round(loadPower), { unit_of_measurement: 'W', friendly_name: 'Solar App Load Power', device_class: 'power', state_class: 'measurement' });
}

setInterval(() => {
  publishSolarToHa().catch((e) => console.error('Publish solar to HA error:', e.message));
}, 60 * 1000); // faster than most other trackers here - this is meant to feed live dashboards/automations, not a daily summary
setTimeout(() => publishSolarToHa().catch((e) => console.error('Publish solar to HA error:', e.message)), 13000);

// Opt-in per rule (rule.notifyOnTrigger), not global - some automations are minor enough that
// a notification every time would just be noise. Reuses the same notify-service the grid-loss
// feature already uses, so there's one place the user configures "where do notifications go."
// --- Event log ---
// A single, shared timestamped log of things worth looking back on - fault/warning state
// changes (both becoming active and clearing), every notification actually sent, and detected
// wattage/voltage spikes. Capped by count rather than kept forever, so this can't grow
// unbounded; oldest entries drop off once the cap is hit.
const EVENT_LOG_FILE = '/data/event-log.json';
const EVENT_LOG_MAX_ENTRIES = 500;

function loadEventLog() {
  try {
    return JSON.parse(fs.readFileSync(EVENT_LOG_FILE, 'utf8'));
  } catch (e) {
    return [];
  }
}
function logEvent(type, data) {
  const log = loadEventLog();
  log.push({ time: new Date().toISOString(), type, ...data });
  const trimmed = log.length > EVENT_LOG_MAX_ENTRIES ? log.slice(log.length - EVENT_LOG_MAX_ENTRIES) : log;
  fs.mkdirSync(path.dirname(EVENT_LOG_FILE), { recursive: true });
  fs.writeFileSync(EVENT_LOG_FILE, JSON.stringify(trimmed));
}

app.get('/api/event-log', (req, res) => {
  res.json(loadEventLog());
});

async function sendAutomationNotification(token, store, message) {
  logEvent('notification', { message });
  const notifyService = store['notify-service'];
  if (!notifyService) return;
  await callHaService(token, 'notify', notifyService, undefined, { message, title: 'Power Dashboard' });
}

async function callHaService(token, domain, service, entityIds, data) {
  try {
    await fetch(`http://supervisor/core/api/services/${domain}/${service}`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ entity_id: entityIds, ...(data || {}) }),
    });
  } catch (e) {
    console.error(`Service call failed (${domain}.${service}):`, e.message);
  }
}

function evaluateTrigger(rule, liveValues) {
  switch (rule.triggerType) {
    case 'batteryBelow':
      return liveValues.soc !== null && liveValues.soc < rule.triggerValue;
    case 'batteryAbove':
      return liveValues.soc !== null && liveValues.soc > rule.triggerValue;
    case 'excessPowerAbove':
      return liveValues.excessWatts !== null && liveValues.excessWatts > rule.triggerValue;
    case 'excessPowerBelow':
      return liveValues.excessWatts !== null && liveValues.excessWatts < rule.triggerValue;
    default:
      return false;
  }
}

// Checks every rule's trigger every 60s and acts only on a false->true edge (not every single
// poll while the condition holds) - this respects a manual override: if someone turns a switch
// back off by hand while the condition is still nominally true, the automation won't immediately
// fight them until the condition actually cycles false then true again.
async function evaluateAutomationRules() {
  const token = process.env.SUPERVISOR_TOKEN;
  if (!token) return;
  const store = loadStore();
  let haLive, rulesConfig;
  try {
    haLive = JSON.parse(store['ha-live-config'] || '{}');
    rulesConfig = JSON.parse(store['automation-rules'] || '{"rules":[]}');
  } catch (e) {
    return;
  }
  if (!haLive.useLiveHa || !haLive.haConfig) return;
  const rules = rulesConfig.rules || [];
  if (rules.length === 0) return;

  const pv1 = await fetchEntityState(token, haLive.haConfig.pv1Power);
  const pv2 = await fetchEntityState(token, haLive.haConfig.pv2Power);
  const pvTotalDirect = await fetchEntityState(token, haLive.haConfig.pvTotalPower);
  const load = await fetchEntityState(token, haLive.haConfig.loadPower);
  const soc = await fetchEntityState(token, haLive.haConfig.batterySoc);
  const pvTotal = pvTotalDirect !== null ? pvTotalDirect : (pv1 || 0) + (pv2 || 0);
  const excessWatts = load !== null ? pvTotal - load : null;
  const liveValues = { soc, excessWatts };

  const automationState = loadAutomationState();

  for (const rule of rules) {
    if (!rule.enabled || rule.triggerType === 'applianceEnergyCap') continue;
    const wasTriggered = automationState[rule.id] ? automationState[rule.id].lastTriggerState : false;
    const isTriggered = evaluateTrigger(rule, liveValues);
    const risingEdge = isTriggered && !wasTriggered;

    if (risingEdge && rule.targetEntities && rule.targetEntities.length > 0) {
      if (rule.action === 'turnOn') {
        const domain = rule.targetEntities[0].split('.')[0];
        await callHaService(token, domain, 'turn_on', rule.targetEntities);
        if (rule.notifyOnTrigger) await sendAutomationNotification(token, store, `"${rule.name}" turned on.`);
      } else if (rule.action === 'turnOff') {
        const domain = rule.targetEntities[0].split('.')[0];
        await callHaService(token, domain, 'turn_off', rule.targetEntities);
        if (rule.notifyOnTrigger) await sendAutomationNotification(token, store, `"${rule.name}" turned off.`);
      } else if (rule.action === 'lightWarning') {
        automationState[rule.id] = {
          ...automationState[rule.id],
          warningActive: true,
          warningStartedAt: Date.now(),
        };
      }
    }

    // A light warning in progress gets cancelled if the condition recovers before its duration
    // is up - e.g. battery climbed back above the threshold - rather than finishing anyway.
    if (!isTriggered && automationState[rule.id] && automationState[rule.id].warningActive) {
      automationState[rule.id].warningActive = false;
      await callHaService(token, 'light', 'turn_off', rule.targetEntities);
    }

    automationState[rule.id] = { ...automationState[rule.id], lastTriggerState: isTriggered };
  }

  saveAutomationState(automationState);
}

// Separate, faster loop just for actively-warning lights - alternates between the two
// configured colours every few seconds so it actually reads as "flashing," then turns the
// lights off once the user-configured duration has elapsed.
async function runLightWarningFlashes() {
  const token = process.env.SUPERVISOR_TOKEN;
  if (!token) return;
  const store = loadStore();
  let rulesConfig;
  try {
    rulesConfig = JSON.parse(store['automation-rules'] || '{"rules":[]}');
  } catch (e) {
    return;
  }
  const rules = rulesConfig.rules || [];
  const automationState = loadAutomationState();
  let changed = false;

  for (const rule of rules) {
    if (rule.action !== 'lightWarning') continue;
    const ruleState = automationState[rule.id];
    if (!ruleState || !ruleState.warningActive) continue;
    if (!rule.targetEntities || rule.targetEntities.length === 0) continue;

    const elapsedMin = (Date.now() - ruleState.warningStartedAt) / 60000;
    const durationMin = rule.warningDurationMin || 5;

    if (elapsedMin >= durationMin) {
      await callHaService(token, 'light', 'turn_off', rule.targetEntities);
      automationState[rule.id] = { ...ruleState, warningActive: false };
      changed = true;
      continue;
    }

    const flashOn = Math.floor(Date.now() / 3000) % 2 === 0;
    const color = flashOn ? (rule.warningColorA || [255, 0, 0]) : (rule.warningColorB || [0, 255, 0]);
    await callHaService(token, 'light', 'turn_on', rule.targetEntities, { rgb_color: color });
  }

  if (changed) saveAutomationState(automationState);
}

// --- EskomSePush (load shedding schedule, South Africa) ---
// API v3 confirmed against current developer docs before building this (v2 was retired
// 1 September 2026). Free tier is quota-limited (~50 calls/day, and an area fetch costs 2
// calls per their own docs) - so this polls infrequently and caches, rather than hitting the
// API on every page load. The token itself stays server-side, same boundary as the HA token.
const ESKOM_BASE = 'https://developer.sepush.co.za/business/3.0';
const ESKOM_CACHE_FILE = '/data/eskom-cache.json';

function loadEskomCache() {
  try {
    return JSON.parse(fs.readFileSync(ESKOM_CACHE_FILE, 'utf8'));
  } catch (e) {
    return null;
  }
}
function saveEskomCache(data) {
  fs.mkdirSync(path.dirname(ESKOM_CACHE_FILE), { recursive: true });
  fs.writeFileSync(ESKOM_CACHE_FILE, JSON.stringify(data));
}

// Search is user-initiated (setup only), so it's a direct passthrough rather than cached.
app.get('/api/eskom/search', async (req, res) => {
  const store = loadStore();
  const token = store['eskom-token'];
  if (!token) return res.status(400).json({ error: 'No EskomSePush token configured yet.' });
  try {
    const r = await fetch(`${ESKOM_BASE}/areas_search?text=${encodeURIComponent(req.query.text || '')}`, {
      headers: { token },
    });
    const data = await r.json();
    if (!r.ok) return res.status(r.status).json({ error: data.error || `EskomSePush returned ${r.status}` });
    res.json(data);
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

// Returns the cached status (never triggers a live call) - fast, and never burns quota just
// because someone has the dashboard open.
app.get('/api/eskom/status', (req, res) => {
  res.json(loadEskomCache() || { fetched: null });
});

async function pollEskomSchedule() {
  const store = loadStore();
  const token = store['eskom-token'];
  const areaId = store['eskom-area-id'];
  if (!token || !areaId) return;
  try {
    const r = await fetch(`${ESKOM_BASE}/area?id=${encodeURIComponent(areaId)}`, {
      headers: { token },
    });
    const data = await r.json();
    if (!r.ok) {
      saveEskomCache({ fetched: new Date().toISOString(), error: data.error || `EskomSePush returned ${r.status}` });
      return;
    }
    saveEskomCache({ fetched: new Date().toISOString(), events: data.events || [], info: data.info || null, error: null });
  } catch (e) {
    saveEskomCache({ fetched: new Date().toISOString(), error: e.message });
  }
}

// Every 2 hours - 12 fetches/day at ~2 credits each keeps comfortably inside the free tier's
// daily allowance even accounting for setup-time area searches using some quota too.
setInterval(() => {
  pollEskomSchedule().catch((e) => console.error('EskomSePush poll error:', e.message));
}, 2 * 60 * 60 * 1000);
setTimeout(() => pollEskomSchedule().catch((e) => console.error('EskomSePush poll error:', e.message)), 15000);

// --- Grid-loss notification (reactive, not polled - EskomSePush's own docs flag the
// topics_nearby endpoint as expensive, 5 credits, "doesn't need to be called often") ---
// Checks grid_connected on the SAME 60s cycle as automation rules (one shared poll, not a
// second one), and only reaches out to EskomSePush on the actual false edge - i.e. once per
// outage, not continuously. Always notifies on the grid loss itself (that's the important
// part); community reports just enrich the message with "is this just me" context when
// available, rather than being a gate that could suppress the one notification that matters.
const GRID_STATE_FILE = '/data/grid-state.json';

function loadGridState() {
  try {
    return JSON.parse(fs.readFileSync(GRID_STATE_FILE, 'utf8'));
  } catch (e) {
    return { lastConnected: null };
  }
}
function saveGridState(state) {
  fs.mkdirSync(path.dirname(GRID_STATE_FILE), { recursive: true });
  fs.writeFileSync(GRID_STATE_FILE, JSON.stringify(state));
}

async function checkGridLoss() {
  const token = process.env.SUPERVISOR_TOKEN;
  if (!token) return;
  const store = loadStore();
  let haLive;
  try {
    haLive = JSON.parse(store['ha-live-config'] || '{}');
  } catch (e) {
    return;
  }
  if (!haLive.useLiveHa || !haLive.haConfig || !haLive.haConfig.gridConnected) return;

  // fetchEntityState only parses numbers - grid_connected is "on"/"off", so read it directly.
  let connected = null;
  try {
    const raw = await fetch(`http://supervisor/core/api/states/${haLive.haConfig.gridConnected}`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    if (raw.ok) {
      const data = await raw.json();
      connected = data.state === 'on';
    }
  } catch (e) {
    return;
  }
  if (connected === null) return;

  const gridState = loadGridState();
  const wasConnected = gridState.lastConnected;
  const justLost = wasConnected === true && connected === false;
  saveGridState({ lastConnected: connected });
  if (!justLost) return;

  // Grid just dropped - check for nearby community reports once, to enrich the message.
  let communityNote = '';
  const eskomToken = store['eskom-token'];
  if (eskomToken) {
    try {
      const { lat, lon } = await getLocation();
      const resp = await fetch(`${ESKOM_BASE}/topics_nearby?lat=${lat}&long=${lon}`, { headers: { token: eskomToken } });
      if (resp.ok) {
        const data = await resp.json();
        const topics = data.topics || [];
        const recentPowerReports = topics.filter((t) => {
          const ageMin = (Date.now() - new Date(t.timestamp).getTime()) / 60000;
          return ageMin < 60 && /power|electric|eskom|outage/i.test(t.category || t.body || '');
        });
        communityNote = recentPowerReports.length > 0
          ? ` ${recentPowerReports.length} nearby report(s) suggest this isn't just you.`
          : ' No matching nearby reports yet - could be local to your property.';
      }
    } catch (e) {
      // Community check failing is not a reason to skip the notification itself.
    }
  }

  const notifyService = store['notify-service'];
  if (notifyService) {
    await callHaService(token, 'notify', notifyService, undefined, {
      message: `Grid power has dropped.${communityNote}`,
      title: 'Power Dashboard: grid lost',
    });
  }
}

app.get('/api/ha/notify-services', async (req, res) => {
  const token = process.env.SUPERVISOR_TOKEN;
  if (!token) return res.status(500).json({ error: 'SUPERVISOR_TOKEN not set.' });
  try {
    const r = await fetch('http://supervisor/core/api/services', { headers: { Authorization: `Bearer ${token}` } });
    if (!r.ok) return res.status(r.status).json({ error: `HA returned ${r.status}` });
    const all = await r.json();
    const notifyDomain = all.find((d) => d.domain === 'notify');
    const services = notifyDomain ? Object.keys(notifyDomain.services) : [];
    res.json({ services });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

// Appliance daily-energy-cap rules, with a solar-excess override and a hard battery-safety
// floor. Priority order, evaluated fresh each cycle (not purely edge-triggered, since this
// needs to be able to flip back ON again once excess solar reappears, not just fire once):
//   1. Battery below the safety floor -> force off, no exceptions. Protects the battery
//      regardless of what the cap/excess state says.
//   2. Under the daily cap -> leave it alone entirely; this rule only ever acts as a ceiling,
//      never turns anything on by itself.
//   3. At/over the cap: genuine excess solar right now -> allow it to stay on (the whole point
//      of the override - using surplus that would otherwise go unused).
//   4. At/over the cap, no meaningful excess -> force off.
// Only calls the HA service when the DECISION actually changes from last cycle, not every
// time, to avoid repeatedly calling turn_on/turn_off on something already in that state.
async function evaluateApplianceCapRules() {
  const token = process.env.SUPERVISOR_TOKEN;
  if (!token) return;
  const store = loadStore();
  let haLive, rulesConfig;
  try {
    haLive = JSON.parse(store['ha-live-config'] || '{}');
    rulesConfig = JSON.parse(store['automation-rules'] || '{"rules":[]}');
  } catch (e) {
    return;
  }
  if (!haLive.useLiveHa || !haLive.haConfig) return;
  const rules = (rulesConfig.rules || []).filter((r) => r.enabled && r.triggerType === 'applianceEnergyCap');
  if (rules.length === 0) return;

  const pv1 = await fetchEntityState(token, haLive.haConfig.pv1Power);
  const pv2 = await fetchEntityState(token, haLive.haConfig.pv2Power);
  const pvTotalDirect = await fetchEntityState(token, haLive.haConfig.pvTotalPower);
  const load = await fetchEntityState(token, haLive.haConfig.loadPower);
  const soc = await fetchEntityState(token, haLive.haConfig.batterySoc);
  const pvTotal = pvTotalDirect !== null ? pvTotalDirect : (pv1 || 0) + (pv2 || 0);
  const excessWatts = load !== null ? pvTotal - load : null;

  const energy = loadApplianceEnergy();
  const automationState = loadAutomationState();

  for (const rule of rules) {
    if (!rule.targetEntities || rule.targetEntities.length === 0 || !rule.applianceKey) continue;
    const applianceEnergy = energy[rule.applianceKey];
    const todayKwh = applianceEnergy ? applianceEnergy.kwh : 0;

    let desiredOff = false;
    if (soc !== null && soc < (rule.batterySafetyFloorPct || 0)) {
      desiredOff = true;
    } else if (todayKwh >= (rule.dailyCapKwh || Infinity)) {
      const hasExcess = excessWatts !== null && excessWatts >= (rule.excessOverrideWatts || 0);
      desiredOff = !hasExcess;
    } else {
      // Under cap and battery fine - this rule has no opinion right now. Clear any leftover
      // decision from a previous day so that later today, if it DOES cross the cap, that's
      // treated as a fresh transition - otherwise a cap-crossing that matches yesterday's
      // last recorded decision would be silently skipped as "no change."
      delete automationState[`applianceCap_${rule.id}`];
      continue;
    }

    const key = `applianceCap_${rule.id}`;
    const lastDecision = automationState[key] ? automationState[key].lastDecision : null;
    const decision = desiredOff ? 'off' : 'on';
    if (decision !== lastDecision) {
      const domain = rule.targetEntities[0].split('.')[0];
      await callHaService(token, domain, desiredOff ? 'turn_off' : 'turn_on', rule.targetEntities);
      if (rule.notifyOnTrigger) await sendAutomationNotification(token, store, `"${rule.name}" turned ${decision}.`);
      automationState[key] = { lastDecision: decision };
    }
  }
  saveAutomationState(automationState);
}

// Battery-gated excess-power switching: needs battery above a threshold AND genuine excess to
// turn on, but once running, drops out purely on excess falling short - "regardless of battery
// percentage" is the whole point here, confirmed by simulation before trusting it (battery
// gates the START, excess alone governs ongoing on/off, and battery dropping back down at any
// point still forces off immediately - safety always wins, same precedent as the appliance cap
// rule above).
async function evaluateBatteryExcessRules() {
  const token = process.env.SUPERVISOR_TOKEN;
  if (!token) return;
  const store = loadStore();
  let haLive, rulesConfig;
  try {
    haLive = JSON.parse(store['ha-live-config'] || '{}');
    rulesConfig = JSON.parse(store['automation-rules'] || '{"rules":[]}');
  } catch (e) {
    return;
  }
  if (!haLive.useLiveHa || !haLive.haConfig) return;
  const rules = (rulesConfig.rules || []).filter((r) => r.enabled && r.triggerType === 'batteryAndExcess');
  if (rules.length === 0) return;

  const pv1 = await fetchEntityState(token, haLive.haConfig.pv1Power);
  const pv2 = await fetchEntityState(token, haLive.haConfig.pv2Power);
  const pvTotalDirect = await fetchEntityState(token, haLive.haConfig.pvTotalPower);
  const load = await fetchEntityState(token, haLive.haConfig.loadPower);
  const soc = await fetchEntityState(token, haLive.haConfig.batterySoc);
  const pvTotal = pvTotalDirect !== null ? pvTotalDirect : (pv1 || 0) + (pv2 || 0);
  const excessWatts = load !== null ? pvTotal - load : null;

  const tz = await getHaTimezone(token);
  const nowHHMM = localTimeHHMM(tz, new Date());

  const automationState = loadAutomationState();

  for (const rule of rules) {
    if (!rule.targetEntities || rule.targetEntities.length === 0) continue;

    let desiredOn;
    if (soc !== null && soc < (rule.batteryAbovePct || 0)) {
      desiredOn = false;
    } else if (excessWatts !== null && excessWatts >= (rule.excessThresholdWatts || 0)) {
      desiredOn = true;
    } else {
      desiredOn = false;
    }
    // Earliest-on guard: suppresses turning ON before this time regardless of how good the
    // numbers look (dawn ramp-up can produce a brief, real-but-fleeting excess reading before
    // generation is actually sustained) - but never forces an OFF by itself once it's past this
    // time, and never keeps something on into the next day; it's a floor on when ON can start.
    if (desiredOn && rule.earliestOnTime && nowHHMM < rule.earliestOnTime) {
      desiredOn = false;
    }

    const key = `batteryExcess_${rule.id}`;
    const lastDecision = automationState[key] ? automationState[key].lastDecision : null;
    const decision = desiredOn ? 'on' : 'off';
    if (decision !== lastDecision) {
      const domain = rule.targetEntities[0].split('.')[0];
      await callHaService(token, domain, desiredOn ? 'turn_on' : 'turn_off', rule.targetEntities);
      if (rule.notifyOnTrigger) await sendAutomationNotification(token, store, `"${rule.name}" turned ${decision}.`);
      automationState[key] = { lastDecision: decision };
    }
  }
  saveAutomationState(automationState);
}

// Solar-generation threshold notification - its own dedicated feature (same pattern as the
// grid-loss notification above), not bundled into the generic rules list, since it's a plain
// "tell me when this happens" rather than something that controls a device. Edge-triggered:
// fires once per crossing, resets once generation drops back below so a later crossing (e.g.
// the next clear day) notifies again rather than staying silently "already fired" forever.
async function checkSolarThreshold() {
  const token = process.env.SUPERVISOR_TOKEN;
  if (!token) return;
  const store = loadStore();
  let haLive;
  try {
    haLive = JSON.parse(store['ha-live-config'] || '{}');
  } catch (e) {
    return;
  }
  if (!haLive.useLiveHa || !haLive.haConfig) return;
  const thresholdWatts = Number(store['solar-notify-threshold-watts']);
  if (!thresholdWatts || thresholdWatts <= 0) return; // feature is off unless a threshold is actually set

  const pv1 = await fetchEntityState(token, haLive.haConfig.pv1Power);
  const pv2 = await fetchEntityState(token, haLive.haConfig.pv2Power);
  const pvTotalDirect = await fetchEntityState(token, haLive.haConfig.pvTotalPower);
  const pvTotal = pvTotalDirect !== null ? pvTotalDirect : (pv1 || 0) + (pv2 || 0);

  const automationState = loadAutomationState();
  const wasAbove = automationState['solarThreshold'] ? automationState['solarThreshold'].wasAbove : false;
  const isAbove = pvTotal >= thresholdWatts;

  if (isAbove && !wasAbove) {
    await sendAutomationNotification(token, store, `Solar generation has passed ${Math.round(thresholdWatts / 100) / 10}kW (currently ${Math.round(pvTotal)}W).`);
  }
  automationState['solarThreshold'] = { wasAbove: isAbove };
  saveAutomationState(automationState);
}

// Same shape as checkSolarThreshold above, but inverted: wattage notifies on the rising edge
// (generation getting strong), voltage notifies on the falling edge (a string's voltage sagging
// below the threshold) - that's the direction that actually means something for voltage, since
// a sag under load is the signature of clipping, not a healthy-generation signal. Checked per
// string (PV1/PV2 independently), since clipping is a per-string phenomenon.
// Same verified SNA3000-6000 WPV fault/warning table as app/src/fault-codes.js - duplicated
// rather than shared, since this file is CommonJS and that one's an ES module the frontend
// build consumes; keeping both small and copying by hand avoids adding a build step just for
// this. If one changes, the other should too.
const FAULT_CODES = { 20: 'EPS connection fault', 21: 'PV voltage high', 24: 'PV short (both strings)', 25: 'Temperature over range' };
const WARNING_CODES = { 4: 'Battery failure (charge/discharge blocked by BMS)', 25: 'Battery voltage high', 26: 'Battery voltage low', 27: 'Battery open', 28: 'EPS overload', 29: 'EPS voltage high' };

function parseCodeValue(raw) {
  if (raw == null || raw === '' || raw === 'unavailable' || raw === 'unknown') return null;
  const str = String(raw).trim();
  if (!/^\d+$/.test(str)) return null;
  return parseInt(str, 10);
}

// Edge-triggered per code type (fault, warning) - fires once when the active code changes to a
// new non-zero value, not on every check while it stays active, same discipline as every other
// notification in this file.
async function checkFaultWarningNotifications() {
  const token = process.env.SUPERVISOR_TOKEN;
  if (!token) return;
  const store = loadStore();
  let haLive;
  try {
    haLive = JSON.parse(store['ha-live-config'] || '{}');
  } catch (e) {
    return;
  }
  if (!haLive.useLiveHa || !haLive.haConfig) return;

  const faultRaw = await fetchEntityState(token, haLive.haConfig.faultCode);
  const warningRaw = await fetchEntityState(token, haLive.haConfig.warningCode);
  const faultNum = parseCodeValue(faultRaw);
  const warningNum = parseCodeValue(warningRaw);

  const automationState = loadAutomationState();

  async function checkOne(key, num, codeTable, prefix) {
    if (num == null) return; // not a plain decodable number right now - nothing to compare
    const lastNum = automationState[key] != null ? automationState[key].lastNum : 0;
    if (num !== 0 && num !== lastNum) {
      const desc = codeTable[num] || 'not in the verified code list';
      const code = `${prefix}${String(num).padStart(3, '0')}`;
      logEvent(prefix === 'E' ? 'fault' : 'warning', { code, description: desc, state: 'active' });
      await sendAutomationNotification(token, store, `${code} is now active: ${desc}.`);
    } else if (num === 0 && lastNum !== 0) {
      // Clearing is logged (for a complete history) but doesn't send its own notification -
      // matches the existing behavior of only alerting on the problem starting, not ending.
      const code = `${prefix}${String(lastNum).padStart(3, '0')}`;
      logEvent(prefix === 'E' ? 'fault' : 'warning', { code, description: codeTable[lastNum] || 'not in the verified code list', state: 'cleared' });
    }
    automationState[key] = { lastNum: num };
  }
  await checkOne('faultCodeNotify', faultNum, FAULT_CODES, 'E');
  await checkOne('warningCodeNotify', warningNum, WARNING_CODES, 'W');
  saveAutomationState(automationState);
}

// Appliance wattage spike detection - runs on the 60s loop specifically, not the 15-min one the
// other spike/history trackers use. The whole point here is correlating a load ramping up with
// an EPS overload a moment later, and an overload can start and get handled by the protection
// check (which runs every 3s) well inside a 15-minute window - sampling that coarsely would
// routinely miss the exact appliance responsible. 60s is a reasonable middle ground: much more
// useful for this than 15 minutes, without polling every configured appliance as fast as the
// safety-critical overload check itself needs to run.
async function checkApplianceWattageSpikes() {
  const token = process.env.SUPERVISOR_TOKEN;
  if (!token) return;
  const store = loadStore();
  let haLive, appliances;
  try {
    haLive = JSON.parse(store['ha-live-config'] || '{}');
    appliances = JSON.parse(store['appliance-estimates'] || '{}');
  } catch (e) {
    return;
  }
  if (!haLive.useLiveHa) return;

  const automationState = loadAutomationState();
  for (const [key, app] of Object.entries(appliances)) {
    if (!app.powerEntity) continue;
    const watts = await fetchEntityState(token, app.powerEntity);
    const stateKey = `applianceWatts_${key}`;
    const lastWatts = automationState[stateKey] ? automationState[stateKey].lastWatts : null;
    const spike = checkSpike(app.label || key, lastWatts, watts);
    if (spike) logEvent('spike', spike);
    automationState[stateKey] = { lastWatts: watts };
  }
  saveAutomationState(automationState);
}

// EPS overload safety shutoff - the one automation in this file that isn't a configurable "rule"
// in the generic list, since it's meant to be hard to accidentally disable alongside something
// experimental. Edge-triggered on the warning code becoming 28 specifically (verified as "EPS
// overload" for the SNA line - see fault-codes.js), sheds every appliance marked for it, and
// deliberately does NOT auto-restore anything when the warning clears: blindly turning
// everything back on the instant it clears risks immediately re-tripping the same overload.
// Re-enabling is a deliberate, manual choice instead.
async function checkEpsOverloadProtection() {
  const token = process.env.SUPERVISOR_TOKEN;
  if (!token) return;
  const store = loadStore();
  let haLive;
  try {
    haLive = JSON.parse(store['ha-live-config'] || '{}');
  } catch (e) {
    return;
  }
  if (!haLive.useLiveHa || !haLive.haConfig) return;

  const warningRaw = await fetchEntityState(token, haLive.haConfig.warningCode);
  const warningNum = parseCodeValue(warningRaw);
  if (warningNum == null) return; // not a plain decodable number right now - nothing to act on

  const automationState = loadAutomationState();
  const lastNum = automationState['epsOverloadProtection'] ? automationState['epsOverloadProtection'].lastNum : 0;

  if (warningNum === 28 && lastNum !== 28) {
    let appliances;
    try {
      appliances = JSON.parse(store['appliance-estimates'] || '{}');
    } catch (e) {
      appliances = {};
    }
    const shedLabels = [];
    for (const [key, app] of Object.entries(appliances)) {
      if (app.shedOnEpsOverload && !app.alwaysOn && app.switchEntity) {
        const domain = app.switchEntity.split('.')[0];
        await callHaService(token, domain, 'turn_off', [app.switchEntity]);
        shedLabels.push(app.label || key);
      }
    }
    const message = shedLabels.length > 0
      ? `EPS overload (W028) detected - turned off: ${shedLabels.join(', ')}.`
      : 'EPS overload (W028) detected - no appliances are currently configured to shed automatically.';
    await sendAutomationNotification(token, store, message);
  }
  automationState['epsOverloadProtection'] = { lastNum: warningNum };
  saveAutomationState(automationState);
}

async function checkVoltageThreshold() {
  const token = process.env.SUPERVISOR_TOKEN;
  if (!token) return;
  const store = loadStore();
  let haLive;
  try {
    haLive = JSON.parse(store['ha-live-config'] || '{}');
  } catch (e) {
    return;
  }
  if (!haLive.useLiveHa || !haLive.haConfig) return;
  const thresholdVolts = Number(store['voltage-notify-threshold-v']);
  if (!thresholdVolts || thresholdVolts <= 0) return; // feature is off unless a threshold is actually set

  const pv1Voltage = await fetchEntityState(token, haLive.haConfig.pv1Voltage);
  const pv2Voltage = await fetchEntityState(token, haLive.haConfig.pv2Voltage);
  const automationState = loadAutomationState();

  async function checkSide(key, label, voltage) {
    if (voltage == null) return;
    const wasBelow = automationState[key] ? automationState[key].wasBelow : false;
    const isBelow = voltage < thresholdVolts;
    if (isBelow && !wasBelow) {
      await sendAutomationNotification(token, store, `${label} voltage has dropped below ${thresholdVolts}V (currently ${Math.round(voltage * 10) / 10}V) - likely clipping.`);
    }
    automationState[key] = { wasBelow: isBelow };
  }
  await checkSide('voltageThresholdPv1', 'PV1', pv1Voltage);
  await checkSide('voltageThresholdPv2', 'PV2', pv2Voltage);
  saveAutomationState(automationState);
}

setInterval(() => {
  evaluateAutomationRules().catch((e) => console.error('Automation rules error:', e.message));
  checkGridLoss().catch((e) => console.error('Grid loss check error:', e.message));
  evaluateApplianceCapRules().catch((e) => console.error('Appliance cap rules error:', e.message));
  evaluateBatteryExcessRules().catch((e) => console.error('Battery+excess rules error:', e.message));
  checkSolarThreshold().catch((e) => console.error('Solar threshold check error:', e.message));
  checkVoltageThreshold().catch((e) => console.error('Voltage threshold check error:', e.message));
  checkFaultWarningNotifications().catch((e) => console.error('Fault/warning notification check error:', e.message));
  checkApplianceWattageSpikes().catch((e) => console.error('Appliance wattage spike check error:', e.message));
}, 60 * 1000);
setInterval(() => {
  runLightWarningFlashes().catch((e) => console.error('Light warning flash error:', e.message));
  // On the fast loop rather than the 60s one above - a genuine overload-protection reaction
  // should be quicker than that, even though the inverter's own hardware protection is still the
  // real safety mechanism here; this is a faster, secondary response to relieve the load sooner.
  checkEpsOverloadProtection().catch((e) => console.error('EPS overload protection error:', e.message));
}, 3 * 1000);

// --- Full data export/import ---
// Every persisted file this backend actually writes, confirmed by searching the file itself
// rather than relying on memory of what's been added over time - missing one here would mean
// a silent, partial backup that looks complete but isn't.
const ALL_DATA_FILES = [
  '/data/storage.json',
  '/data/daily-tracker.json',
  '/data/daily-capture-log.json',
  '/data/weather-forecast-cache.json',
  '/data/battery-temp-tracker.json',
  '/data/battery-temp-history.json',
  '/data/daily-usage-tracker.json',
  '/data/daily-usage-history.json',
  '/data/clipping-tracker.json',
  '/data/clipping-history.json',
  '/data/event-log.json',
  '/data/voltage-pv-history.json',
  '/data/hourly-usage.json',
  '/data/automation-state.json',
  '/data/appliance-daily-energy.json',
  '/data/appliance-energy-history.json',
  '/data/generator-log.json',
  '/data/battery-pct-today.json',
  '/data/battery-pct-history.json',
  '/data/ha-sourced-energy-history.json',
  '/data/grid-import-today.json',
  '/data/grid-import-history.json',
  '/data/power-flow-today.json',
  '/data/power-flow-history.json',
  '/data/eskom-cache.json',
  '/data/grid-state.json',
];

app.get('/api/export-all-data', (req, res) => {
  const bundle = { exportedAt: new Date().toISOString(), files: {} };
  for (const filePath of ALL_DATA_FILES) {
    try {
      bundle.files[filePath] = JSON.parse(fs.readFileSync(filePath, 'utf8'));
    } catch (e) {
      // Missing file is normal (e.g. a fresh install, or a file added in a later version than
      // whatever this was exported from) - just omit it rather than fail the whole export.
    }
  }
  res.setHeader('Content-Disposition', `attachment; filename="power-dashboard-backup-${new Date().toISOString().slice(0, 10)}.json"`);
  res.json(bundle);
});

app.post('/api/import-all-data', (req, res) => {
  const bundle = req.body;
  if (!bundle || typeof bundle.files !== 'object') {
    return res.status(400).json({ error: 'Not a recognised backup file - expected a {files: {...}} bundle.' });
  }
  let restored = 0;
  for (const filePath of ALL_DATA_FILES) {
    if (bundle.files[filePath] === undefined) continue; // not in this backup - leave whatever's currently there alone
    try {
      fs.mkdirSync(path.dirname(filePath), { recursive: true });
      fs.writeFileSync(filePath, JSON.stringify(bundle.files[filePath]));
      restored++;
    } catch (e) {
      return res.status(500).json({ error: `Failed writing ${filePath}: ${e.message}` });
    }
  }
  res.json({ ok: true, restored, exportedAt: bundle.exportedAt || null });
});

// --- Serve the built frontend for everything else ---
const distPath = path.join(__dirname, 'dist');
app.use(express.static(distPath));
app.use((req, res) => {
  res.sendFile(path.join(distPath, 'index.html'));
});

// Must match ingress_port in config.yaml exactly - a mismatch here is a real, previously-hit
// bug (502 Bad Gateway: Supervisor connects to the config.yaml port, finds nothing there if
// this value doesn't match). Don't change one without the other.
const PORT = 8099;
app.listen(PORT, '0.0.0.0', () => {
  console.log(`Power dashboard server listening on port ${PORT}`);
});
