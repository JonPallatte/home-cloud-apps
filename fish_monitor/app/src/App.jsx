import { useState, useEffect } from 'react';
import { Fish, Droplets, Camera, Settings, Download, Upload, AlertTriangle } from 'lucide-react';
import { LineChart, Line, XAxis, YAxis, ResponsiveContainer, Tooltip } from 'recharts';

const storage = {
  get: async (key) => {
    const res = await fetch(`api/storage/${encodeURIComponent(key)}`);
    if (!res.ok) return null;
    return res.json();
  },
  set: async (key, value) => {
    const res = await fetch(`api/storage/${encodeURIComponent(key)}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ value }),
    });
    return res.json();
  },
};

async function fetchHaEntity(entityId) {
  if (!entityId) return null;
  try {
    const res = await fetch(`api/ha/states/${encodeURIComponent(entityId)}`);
    if (!res.ok) return null;
    return res.json();
  } catch (e) {
    return null;
  }
}

function round1(n) {
  return n == null ? null : Math.round(n * 10) / 10;
}

// Verified against multiple independent discus-care sources (OATA, Aqueon, and several
// dedicated discus-keeping guides) - all converge on roughly the same range, and all
// specifically emphasize that STABILITY matters more than hitting an exact number. Only
// temperature and pH get this treatment - ORP/TDS/EC/salt/CF don't have an established,
// citable discus-specific target range the way temperature and pH do, so those are shown as
// plain readings and trends rather than a fabricated safe/unsafe banding.
const WATER_PARAM_RANGES = {
  temperature: { idealMin: 28, idealMax: 30, okMin: 26, okMax: 31, unit: '°C' },
  ph: { idealMin: 6.0, idealMax: 7.0, okMin: 5.5, okMax: 7.5, unit: '' },
};

function paramStatus(key, value) {
  const range = WATER_PARAM_RANGES[key];
  if (!range || value == null) return null;
  if (value >= range.idealMin && value <= range.idealMax) return 'ideal';
  if (value >= range.okMin && value <= range.okMax) return 'ok';
  return 'outside';
}

const WATER_PARAM_LABELS = {
  temperature: 'Temperature',
  ph: 'pH',
  orp: 'ORP',
  tds: 'TDS',
  ec: 'EC',
  salt: 'Salt',
  cf: 'CF',
  proportion: 'Proportion',
};

const C = {
  bg: '#0B1420',
  panel: '#13202E',
  panelAlt: '#1B2C3D',
  border: '#223344',
  textPrimary: '#FFFFFF',
  textSecondary: '#8FA3B3',
  textFaint: '#5C7284',
  teal: '#3DD6C4',
  tealTint: 'rgba(61,214,196,0.12)',
  amber: '#F2B84B',
  amberTint: 'rgba(242,184,75,0.12)',
  coral: '#F06464',
  coralTint: 'rgba(240,100,100,0.12)',
};

const STATUS_COLOR = { ideal: C.teal, ok: C.amber, outside: C.coral };

export default function FishMonitor() {
  const [loaded, setLoaded] = useState(false);
  const [activeTab, setActiveTab] = useState('overview');
  const [sensorEntities, setSensorEntities] = useState([]);
  const [waterEntities, setWaterEntities] = useState({});
  const [cameraEntity, setCameraEntity] = useState('');
  const [liveWater, setLiveWater] = useState({});
  const [waterHistory, setWaterHistory] = useState([]);
  const [activityHistory, setActivityHistory] = useState([]);
  const [backupStatus, setBackupStatus] = useState('');

  useEffect(() => {
    (async () => {
      try {
        const we = await storage.get('water-entity-config');
        if (we && we.value) setWaterEntities(JSON.parse(we.value).entities || {});
      } catch (e) {}
      try {
        const ce = await storage.get('camera-entity');
        if (ce && ce.value) setCameraEntity(ce.value);
      } catch (e) {}
      setLoaded(true);
    })();
  }, []);

  useEffect(() => {
    if (!loaded) return;
    storage.set('water-entity-config', JSON.stringify({ entities: waterEntities })).catch(() => {});
  }, [waterEntities, loaded]);

  useEffect(() => {
    if (!loaded) return;
    storage.set('camera-entity', cameraEntity).catch(() => {});
  }, [cameraEntity, loaded]);

  // All entities, for the searchable pickers - no standard naming convention for any of these
  // (Tuya water testers and cameras alike), so manual search-and-pick rather than auto-detect.
  useEffect(() => {
    let cancelled = false;
    async function poll() {
      try {
        const res = await fetch('api/ha/all-states');
        if (!res.ok || cancelled) return;
        const data = await res.json();
        if (!cancelled) setSensorEntities(data);
      } catch (e) {}
    }
    poll();
    const interval = setInterval(poll, 5 * 60 * 1000);
    return () => {
      cancelled = true;
      clearInterval(interval);
    };
  }, []);

  // Live water parameter readings, every 20s.
  useEffect(() => {
    let cancelled = false;
    async function poll() {
      const entries = await Promise.all(
        Object.entries(waterEntities).map(async ([key, entityId]) => {
          if (!entityId) return [key, null];
          const data = await fetchHaEntity(entityId);
          const n = data ? Number(data.state) : null;
          return [key, Number.isFinite(n) ? n : null];
        })
      );
      if (!cancelled) setLiveWater(Object.fromEntries(entries));
    }
    poll();
    const interval = setInterval(poll, 20000);
    return () => {
      cancelled = true;
      clearInterval(interval);
    };
  }, [waterEntities]);

  // Water parameter history - 10 min cadence, matching the backend's own 15-min sampling.
  useEffect(() => {
    let cancelled = false;
    async function poll() {
      try {
        const res = await fetch('api/water-history');
        if (!res.ok || cancelled) return;
        setWaterHistory(await res.json());
      } catch (e) {}
    }
    poll();
    const interval = setInterval(poll, 10 * 60 * 1000);
    return () => {
      cancelled = true;
      clearInterval(interval);
    };
  }, []);

  // Activity (motion-proxy) history.
  useEffect(() => {
    let cancelled = false;
    async function poll() {
      try {
        const res = await fetch('api/activity-history');
        if (!res.ok || cancelled) return;
        setActivityHistory(await res.json());
      } catch (e) {}
    }
    poll();
    const interval = setInterval(poll, 10 * 60 * 1000);
    return () => {
      cancelled = true;
      clearInterval(interval);
    };
  }, []);

  async function exportAllData() {
    setBackupStatus('Exporting...');
    try {
      const res = await fetch('api/export-all-data');
      if (!res.ok) {
        setBackupStatus('Export failed.');
        return;
      }
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `fish-monitor-backup-${new Date().toISOString().slice(0, 10)}.json`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
      setBackupStatus('Exported.');
    } catch (e) {
      setBackupStatus('Export failed.');
    }
  }

  async function importAllData(e) {
    const file = e.target.files[0];
    if (!file) return;
    setBackupStatus('Importing...');
    try {
      const text = await file.text();
      const res = await fetch('api/import-all-data', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: text,
      });
      const data = await res.json();
      setBackupStatus(res.ok ? `Restored: ${data.restored.join(', ')}` : 'Import failed.');
    } catch (e) {
      setBackupStatus('Import failed.');
    }
  }

  const configuredWaterKeys = Object.keys(WATER_PARAM_LABELS).filter((k) => waterEntities[k]);

  return (
    <div className="app-root" style={{ background: C.bg, fontFamily: "'Manrope', sans-serif", color: C.textPrimary, padding: '20px 16px 60px' }}>
      <style>{`
        @import url('https://fonts.googleapis.com/css2?family=Manrope:wght@400;500;700;800&family=JetBrains+Mono:wght@500;700&display=swap');
        * { box-sizing: border-box; }
        html, body { background: ${C.bg}; height: 100%; }
        .app-root { min-height: 100vh; min-height: 100dvh; }
      `}</style>
      <div style={{ maxWidth: 'min(96vw, 760px)', margin: '0 auto' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 20 }}>
          <Fish size={24} color={C.teal} />
          <div style={{ fontSize: 24, fontWeight: 800 }}>Fish Monitor</div>
        </div>

        <div style={{ display: 'flex', gap: 8, marginBottom: 20 }}>
          {[
            { id: 'overview', label: 'Overview' },
            { id: 'settings', label: 'Settings' },
          ].map((t) => (
            <button
              key={t.id}
              onClick={() => setActiveTab(t.id)}
              style={{ padding: '8px 16px', borderRadius: 10, border: 'none', background: activeTab === t.id ? C.teal : C.panel, color: activeTab === t.id ? C.bg : C.textSecondary, fontWeight: 700, fontSize: 13, cursor: 'pointer' }}
            >
              {t.label}
            </button>
          ))}
        </div>

        {activeTab === 'overview' && (
          <>
            {configuredWaterKeys.length === 0 && (
              <div style={{ background: C.panel, borderRadius: 14, padding: 20, fontSize: 13, color: C.textSecondary, marginBottom: 16 }}>
                No water parameter entities configured yet - head to Settings to pick them from your Home Assistant entities.
              </div>
            )}

            {configuredWaterKeys.length > 0 && (
              <div style={{ background: C.panel, borderRadius: 14, padding: 20, marginBottom: 16 }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 4 }}>
                  <Droplets size={16} color={C.textSecondary} />
                  <div style={{ fontSize: 13, color: C.textSecondary }}>Water parameters</div>
                </div>
                <div style={{ fontSize: 11, color: C.textFaint, lineHeight: 1.5, marginBottom: 14 }}>
                  Temperature and pH are colored against verified discus-care ranges - every source consulted agrees stability
                  matters more than hitting an exact number, so treat "outside" as a prompt to check for a trend, not a one-off
                  panic. ORP/TDS/EC/salt/CF/proportion don't have an established discus-specific target range to color against,
                  so they're shown as plain readings and trends only.
                </div>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(140px, 1fr))', gap: 10 }}>
                  {configuredWaterKeys.map((key) => {
                    const value = liveWater[key];
                    const status = paramStatus(key, value);
                    const color = status ? STATUS_COLOR[status] : C.textPrimary;
                    return (
                      <div key={key} style={{ background: C.panelAlt, borderRadius: 10, padding: 12 }}>
                        <div style={{ fontSize: 11, color: C.textFaint }}>{WATER_PARAM_LABELS[key]}</div>
                        <div style={{ fontSize: 20, fontFamily: "'JetBrains Mono', monospace", fontWeight: 700, color }}>
                          {value != null ? round1(value) : '-'}{WATER_PARAM_RANGES[key] ? WATER_PARAM_RANGES[key].unit : ''}
                        </div>
                        {status && <div style={{ fontSize: 10, color, marginTop: 2, textTransform: 'uppercase', fontWeight: 700 }}>{status}</div>}
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            {waterHistory.length > 1 && configuredWaterKeys.map((key) => (
              <div key={key} style={{ background: C.panel, borderRadius: 14, padding: 20, marginBottom: 16 }}>
                <div style={{ fontSize: 12, color: C.textSecondary, marginBottom: 8 }}>{WATER_PARAM_LABELS[key]} history</div>
                <ResponsiveContainer width="100%" height={140}>
                  <LineChart data={waterHistory.map((s) => ({ time: s.time, value: s[key] }))}>
                    <XAxis dataKey="time" tick={{ fontSize: 9, fill: C.textFaint }} tickFormatter={(t) => (t || '').slice(5, 16).replace('T', ' ')} minTickGap={40} />
                    <YAxis tick={{ fontSize: 10, fill: C.textFaint }} width={40} domain={['auto', 'auto']} />
                    <Tooltip contentStyle={{ background: C.panelAlt, border: `1px solid ${C.border}`, borderRadius: 8, fontSize: 12 }} labelStyle={{ color: C.textPrimary }} labelFormatter={(t) => (t || '').slice(0, 16).replace('T', ' ')} />
                    <Line type="monotone" dataKey="value" stroke={C.teal} dot={false} />
                  </LineChart>
                </ResponsiveContainer>
              </div>
            ))}

            <div style={{ background: C.panel, borderRadius: 14, padding: 20, marginBottom: 16 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 4 }}>
                <Camera size={16} color={C.textSecondary} />
                <div style={{ fontSize: 13, color: C.textSecondary }}>Activity level</div>
              </div>
              <div style={{ display: 'flex', gap: 8, alignItems: 'flex-start', background: C.amberTint, border: `1px solid ${C.amber}`, borderRadius: 10, padding: 12, marginBottom: 14 }}>
                <AlertTriangle size={15} color={C.amber} style={{ flexShrink: 0, marginTop: 1 }} />
                <div style={{ fontSize: 11, color: C.textSecondary, lineHeight: 1.5 }}>
                  This is a crude motion proxy - frame-to-frame pixel change from the camera, nothing more. It is NOT a validated
                  swim-pattern health classifier: it can't identify an individual fish, diagnose illness, or distinguish healthy
                  swimming from a filter current moving plants. Use it to eyeball a trend alongside the water parameters above,
                  not as an automated diagnosis.
                </div>
              </div>
              {!cameraEntity && <div style={{ fontSize: 12, color: C.textFaint }}>No camera configured yet - set one in Settings.</div>}
              {cameraEntity && activityHistory.length > 1 && (
                <ResponsiveContainer width="100%" height={160}>
                  <LineChart data={activityHistory.map((s) => ({ time: s.time, score: s.score }))}>
                    <XAxis dataKey="time" tick={{ fontSize: 9, fill: C.textFaint }} tickFormatter={(t) => (t || '').slice(5, 16).replace('T', ' ')} minTickGap={40} />
                    <YAxis tick={{ fontSize: 10, fill: C.textFaint }} width={40} />
                    <Tooltip contentStyle={{ background: C.panelAlt, border: `1px solid ${C.border}`, borderRadius: 8, fontSize: 12 }} labelStyle={{ color: C.textPrimary }} labelFormatter={(t) => (t || '').slice(0, 16).replace('T', ' ')} />
                    <Line type="monotone" dataKey="score" stroke={C.teal} dot={false} />
                  </LineChart>
                </ResponsiveContainer>
              )}
              {cameraEntity && activityHistory.length <= 1 && <div style={{ fontSize: 12, color: C.textFaint }}>Not enough samples yet - check back in a bit.</div>}
            </div>
          </>
        )}

        {activeTab === 'settings' && (
          <>
            <div style={{ background: C.panel, borderRadius: 14, padding: 20, marginBottom: 16 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 10 }}>
                <Settings size={16} color={C.textSecondary} />
                <div style={{ fontSize: 13, color: C.textSecondary }}>Water parameter entities</div>
              </div>
              <datalist id="fm-sensor-options">
                {sensorEntities.map((s) => (
                  <option key={s.entity_id} value={s.entity_id}>{s.friendly_name}</option>
                ))}
              </datalist>
              {Object.keys(WATER_PARAM_LABELS).map((key) => (
                <div key={key} style={{ display: 'flex', gap: 8, alignItems: 'center', marginBottom: 8 }}>
                  <span style={{ fontSize: 12, color: C.textSecondary, width: 100, flexShrink: 0 }}>{WATER_PARAM_LABELS[key]}</span>
                  <input
                    style={{ flex: 1, background: C.panelAlt, border: `1px solid ${C.border}`, borderRadius: 8, padding: '8px 10px', color: C.textPrimary, fontSize: 12 }}
                    list="fm-sensor-options"
                    placeholder="Type to search your entities..."
                    value={waterEntities[key] || ''}
                    onChange={(e) => setWaterEntities((p) => ({ ...p, [key]: e.target.value }))}
                  />
                </div>
              ))}
              {waterEntities.proportion !== undefined && (
                <div style={{ fontSize: 10, color: C.textFaint, marginTop: 4 }}>
                  Not sure what "Proportion" refers to on your specific Tuya device - tracked as a plain reading either way.
                </div>
              )}
            </div>

            <div style={{ background: C.panel, borderRadius: 14, padding: 20, marginBottom: 16 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 10 }}>
                <Camera size={16} color={C.textSecondary} />
                <div style={{ fontSize: 13, color: C.textSecondary }}>Camera</div>
              </div>
              <div style={{ fontSize: 11, color: C.textFaint, lineHeight: 1.5, marginBottom: 10 }}>
                Needs a Home Assistant camera entity that actually supports snapshots - some WebRTC-only cameras return a blank
                placeholder image instead. If the activity chart never shows data, that's the most likely reason.
              </div>
              <input
                style={{ width: '100%', background: C.panelAlt, border: `1px solid ${C.border}`, borderRadius: 8, padding: '8px 10px', color: C.textPrimary, fontSize: 12 }}
                list="fm-sensor-options"
                placeholder="camera.fish_tank..."
                value={cameraEntity}
                onChange={(e) => setCameraEntity(e.target.value)}
              />
            </div>

            <div style={{ background: C.panel, borderRadius: 14, padding: 20 }}>
              <div style={{ fontSize: 13, color: C.textSecondary, marginBottom: 10 }}>Backup & restore</div>
              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: 8 }}>
                <button onClick={exportAllData} style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 12, padding: '8px 14px', borderRadius: 8, border: `1px solid ${C.teal}`, background: C.tealTint, color: C.teal, cursor: 'pointer', fontWeight: 700 }}>
                  <Download size={14} /> Export
                </button>
                <label style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 12, padding: '8px 14px', borderRadius: 8, border: `1px solid ${C.border}`, background: C.panelAlt, color: C.textSecondary, cursor: 'pointer', fontWeight: 700 }}>
                  <Upload size={14} /> Import
                  <input type="file" accept=".json" onChange={importAllData} style={{ display: 'none' }} />
                </label>
              </div>
              {backupStatus && <div style={{ fontSize: 12, color: C.textSecondary }}>{backupStatus}</div>}
            </div>
          </>
        )}
      </div>
    </div>
  );
}
