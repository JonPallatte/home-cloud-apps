import { useState, useEffect } from 'react';
import {
  Sun, Cloud, CloudRain, CloudSnow, CloudLightning, CloudFog, CloudDrizzle, Wind, Droplets,
  Gauge, Eye, Sunrise, Sunset, AlertTriangle, Settings, Download, Upload, RefreshCw, History,
} from 'lucide-react';
import { LineChart, Line, XAxis, YAxis, ResponsiveContainer, Tooltip } from 'recharts';

const storage = {
  get: async (key) => {
    const res = await fetch(`api/storage/${encodeURIComponent(key)}`);
    return res.ok ? res.json() : null;
  },
  set: async (key, value) => {
    const res = await fetch(`api/storage/${encodeURIComponent(key)}`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ value }),
    });
    return res.json();
  },
};

// Open-Meteo's own WMO weather-code mapping (https://open-meteo.com/en/docs) - a verified,
// publicly documented standard, not a guess at what each code means.
const WMO_CODES = {
  0: { label: 'Clear sky', icon: 'sun' },
  1: { label: 'Mainly clear', icon: 'sun' },
  2: { label: 'Partly cloudy', icon: 'cloud-sun' },
  3: { label: 'Overcast', icon: 'cloud' },
  45: { label: 'Fog', icon: 'fog' },
  48: { label: 'Depositing rime fog', icon: 'fog' },
  51: { label: 'Light drizzle', icon: 'drizzle' },
  53: { label: 'Moderate drizzle', icon: 'drizzle' },
  55: { label: 'Dense drizzle', icon: 'drizzle' },
  56: { label: 'Light freezing drizzle', icon: 'drizzle' },
  57: { label: 'Dense freezing drizzle', icon: 'drizzle' },
  61: { label: 'Slight rain', icon: 'rain' },
  63: { label: 'Moderate rain', icon: 'rain' },
  65: { label: 'Heavy rain', icon: 'rain' },
  66: { label: 'Light freezing rain', icon: 'rain' },
  67: { label: 'Heavy freezing rain', icon: 'rain' },
  71: { label: 'Slight snow', icon: 'snow' },
  73: { label: 'Moderate snow', icon: 'snow' },
  75: { label: 'Heavy snow', icon: 'snow' },
  77: { label: 'Snow grains', icon: 'snow' },
  80: { label: 'Slight rain showers', icon: 'rain' },
  81: { label: 'Moderate rain showers', icon: 'rain' },
  82: { label: 'Violent rain showers', icon: 'rain' },
  85: { label: 'Slight snow showers', icon: 'snow' },
  86: { label: 'Heavy snow showers', icon: 'snow' },
  95: { label: 'Thunderstorm', icon: 'storm' },
  96: { label: 'Thunderstorm, slight hail', icon: 'storm' },
  99: { label: 'Thunderstorm, heavy hail', icon: 'storm' },
};
function wmoInfo(code) {
  return WMO_CODES[code] || { label: 'Unknown', icon: 'cloud' };
}
function WeatherIcon({ code, size = 24, color }) {
  const info = wmoInfo(code);
  const props = { size, color };
  switch (info.icon) {
    case 'sun': return <Sun {...props} />;
    case 'cloud-sun': return <Cloud {...props} />;
    case 'cloud': return <Cloud {...props} />;
    case 'fog': return <CloudFog {...props} />;
    case 'drizzle': return <CloudDrizzle {...props} />;
    case 'rain': return <CloudRain {...props} />;
    case 'snow': return <CloudSnow {...props} />;
    case 'storm': return <CloudLightning {...props} />;
    default: return <Cloud {...props} />;
  }
}

function round(n, d = 0) {
  if (n == null) return null;
  const f = Math.pow(10, d);
  return Math.round(n * f) / f;
}
function hourLabel(iso) {
  return new Date(iso).toLocaleTimeString([], { hour: 'numeric' });
}
function dayLabel(dateStr, i) {
  if (i === 0) return 'Today';
  return new Date(dateStr).toLocaleDateString([], { weekday: 'short' });
}
function timeOnly(iso) {
  if (!iso) return '-';
  return new Date(iso).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
}

// A dynamic gradient background in the spirit of Apple Weather's time/condition-aware hero -
// not a pixel copy, but the same idea: the mood of the screen shifts with what's actually
// happening outside.
function heroGradient(code, isDay) {
  const info = wmoInfo(code);
  if (!isDay) return 'linear-gradient(180deg, #0B1026 0%, #1B2340 60%, #2B3358 100%)';
  if (info.icon === 'storm') return 'linear-gradient(180deg, #3A3F4D 0%, #565C6B 100%)';
  if (info.icon === 'rain' || info.icon === 'drizzle') return 'linear-gradient(180deg, #5C7080 0%, #7C8FA0 100%)';
  if (info.icon === 'snow') return 'linear-gradient(180deg, #7C94A8 0%, #B8C8D4 100%)';
  if (info.icon === 'fog') return 'linear-gradient(180deg, #8A94A0 0%, #AAB4BE 100%)';
  if (info.icon === 'cloud') return 'linear-gradient(180deg, #6E8AA3 0%, #93ADC2 100%)';
  return 'linear-gradient(180deg, #3E9FD6 0%, #7FC4EC 100%)'; // clear/partly clear
}

const C = {
  panel: 'rgba(255,255,255,0.12)',
  panelSolid: '#15202B',
  border: 'rgba(255,255,255,0.14)',
  text: '#FFFFFF',
  textFaint: 'rgba(255,255,255,0.65)',
  teal: '#3DD6C4',
  coral: '#F06464',
  amber: '#F2B84B',
};

export default function WeatherApp() {
  const [activeTab, setActiveTab] = useState('now');
  const [weather, setWeather] = useState(null);
  const [weatherError, setWeatherError] = useState('');
  const [history, setHistory] = useState({});
  const [backfillStatus, setBackfillStatus] = useState({ state: 'not_started' });
  const [location, setLocation] = useState(null);
  const [manualLat, setManualLat] = useState('');
  const [manualLon, setManualLon] = useState('');
  const [backupStatus, setBackupStatus] = useState('');

  async function fetchWeather() {
    try {
      const res = await fetch('api/weather');
      const data = await res.json();
      if (!res.ok) {
        setWeatherError(data.error || 'Could not load weather.');
        return;
      }
      setWeather(data);
      setLocation(data.location);
      setWeatherError('');
    } catch (e) {
      setWeatherError('Could not load weather.');
    }
  }

  useEffect(() => {
    fetchWeather();
    const interval = setInterval(fetchWeather, 10 * 60 * 1000);
    return () => clearInterval(interval);
  }, []);

  async function fetchHistory() {
    try {
      const res = await fetch('api/weather-history');
      if (!res.ok) return;
      const data = await res.json();
      setHistory(data.history || {});
      setBackfillStatus(data.backfillStatus || { state: 'not_started' });
    } catch (e) {}
  }
  useEffect(() => {
    fetchHistory();
    const interval = setInterval(fetchHistory, 5 * 60 * 1000);
    return () => clearInterval(interval);
  }, []);

  async function triggerBackfill() {
    setBackfillStatus({ state: 'running' });
    await fetch('api/weather-history/backfill', { method: 'POST' });
    setTimeout(fetchHistory, 3000);
  }

  async function saveLocationOverride() {
    await fetch('api/location', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(manualLat && manualLon ? { latitude: Number(manualLat), longitude: Number(manualLon) } : {}),
    });
    fetchWeather();
  }

  async function exportAllData() {
    setBackupStatus('Exporting...');
    try {
      const res = await fetch('api/export-all-data');
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url; a.download = `weather-app-backup-${new Date().toISOString().slice(0, 10)}.json`;
      document.body.appendChild(a); a.click(); document.body.removeChild(a);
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
      const res = await fetch('api/import-all-data', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: text });
      const data = await res.json();
      setBackupStatus(res.ok ? `Restored: ${data.restored.join(', ')}` : 'Import failed.');
    } catch (e) {
      setBackupStatus('Import failed.');
    }
  }

  const cur = weather && weather.forecast && weather.forecast.current;
  const hourly = weather && weather.forecast && weather.forecast.hourly;
  const daily = weather && weather.forecast && weather.forecast.daily;
  const aq = weather && weather.airQuality && weather.airQuality.current;
  const isDay = cur ? cur.is_day === 1 : true;
  const gradient = cur ? heroGradient(cur.weather_code, isDay) : 'linear-gradient(180deg, #3E9FD6 0%, #7FC4EC 100%)';

  const historyRows = Object.entries(history).sort(([a], [b]) => a.localeCompare(b)).map(([date, d]) => ({ date: date.slice(5), tempMax: d.tempMax, tempMin: d.tempMin, precipitation: d.precipitation }));

  return (
    <div className="app-root" style={{ background: '#0B1420', fontFamily: "'Manrope', sans-serif", color: C.text }}>
      <style>{`
        @import url('https://fonts.googleapis.com/css2?family=Manrope:wght@400;500;700;800&family=JetBrains+Mono:wght@500;700&display=swap');
        * { box-sizing: border-box; }
        html, body { background: #0B1420; height: 100%; }
        .app-root { min-height: 100vh; min-height: 100dvh; }
        ::-webkit-scrollbar { display: none; }
      `}</style>

      <div style={{ background: gradient, padding: '24px 16px 20px', transition: 'background 0.6s ease' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16 }}>
          <div style={{ fontSize: 15, fontWeight: 700 }}>
            {location ? (location.source === 'home_assistant' ? 'Home' : 'Custom location') : 'Weather'}
          </div>
          <button onClick={fetchWeather} style={{ background: 'rgba(255,255,255,0.2)', border: 'none', borderRadius: 20, padding: 6, cursor: 'pointer' }}>
            <RefreshCw size={16} color={C.text} />
          </button>
        </div>

        {weatherError && (
          <div style={{ display: 'flex', gap: 8, alignItems: 'flex-start', background: 'rgba(0,0,0,0.25)', borderRadius: 10, padding: 12 }}>
            <AlertTriangle size={16} color={C.amber} style={{ flexShrink: 0, marginTop: 1 }} />
            <div style={{ fontSize: 12 }}>{weatherError}</div>
          </div>
        )}

        {cur && (
          <>
            <div style={{ textAlign: 'center', margin: '10px 0 4px' }}>
              <WeatherIcon code={cur.weather_code} size={54} color={C.text} />
            </div>
            <div style={{ textAlign: 'center', fontSize: 64, fontWeight: 300, lineHeight: 1 }}>{round(cur.temperature_2m)}°</div>
            <div style={{ textAlign: 'center', fontSize: 16, marginTop: 4 }}>{wmoInfo(cur.weather_code).label}</div>
            {daily && (
              <div style={{ textAlign: 'center', fontSize: 14, marginTop: 4, color: C.textFaint }}>
                H:{round(daily.temperature_2m_max[0])}° L:{round(daily.temperature_2m_min[0])}°
              </div>
            )}
            <div style={{ textAlign: 'center', fontSize: 12, marginTop: 2, color: C.textFaint }}>
              Feels like {round(cur.apparent_temperature)}°
            </div>
          </>
        )}
      </div>

      <div style={{ display: 'flex', gap: 6, padding: '12px 16px 0' }}>
        {[{ id: 'now', label: 'Now' }, { id: 'history', label: 'Past year' }, { id: 'settings', label: 'Settings' }].map((t) => (
          <button
            key={t.id}
            onClick={() => setActiveTab(t.id)}
            style={{ fontSize: 12, fontWeight: 700, padding: '7px 14px', borderRadius: 20, cursor: 'pointer', border: 'none', background: activeTab === t.id ? C.teal : 'rgba(255,255,255,0.08)', color: activeTab === t.id ? '#0B1420' : C.textFaint }}
          >
            {t.label}
          </button>
        ))}
      </div>

      <div style={{ padding: 16, paddingBottom: 60 }}>
        {activeTab === 'now' && hourly && daily && (
          <>
            <div style={{ background: C.panel, borderRadius: 16, padding: '14px 0', marginBottom: 12 }}>
              <div style={{ display: 'flex', overflowX: 'auto', gap: 18, padding: '0 16px' }}>
                {hourly.time.slice(0, 24).map((t, i) => (
                  <div key={t} style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 6, minWidth: 36 }}>
                    <div style={{ fontSize: 11, color: C.textFaint }}>{i === 0 ? 'Now' : hourLabel(t)}</div>
                    <WeatherIcon code={hourly.weather_code[i]} size={20} color={C.text} />
                    <div style={{ fontSize: 13, fontWeight: 700 }}>{round(hourly.temperature_2m[i])}°</div>
                    {hourly.precipitation_probability[i] > 10 && (
                      <div style={{ fontSize: 9, color: '#6FC3E8' }}>{hourly.precipitation_probability[i]}%</div>
                    )}
                  </div>
                ))}
              </div>
            </div>

            <div style={{ background: C.panel, borderRadius: 16, padding: 14, marginBottom: 12 }}>
              {daily.time.map((date, i) => {
                const dayMin = Math.min(...daily.temperature_2m_min);
                const dayMax = Math.max(...daily.temperature_2m_max);
                const range = dayMax - dayMin || 1;
                const left = ((daily.temperature_2m_min[i] - dayMin) / range) * 100;
                const width = ((daily.temperature_2m_max[i] - daily.temperature_2m_min[i]) / range) * 100;
                return (
                  <div key={date} style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '8px 0', borderTop: i > 0 ? `1px solid ${C.border}` : 'none' }}>
                    <div style={{ width: 42, fontSize: 13, fontWeight: i === 0 ? 700 : 400 }}>{dayLabel(date, i)}</div>
                    <WeatherIcon code={daily.weather_code[i]} size={18} color={C.text} />
                    <div style={{ width: 30, fontSize: 11, color: '#6FC3E8', textAlign: 'right' }}>
                      {daily.precipitation_probability_max[i] > 10 ? `${daily.precipitation_probability_max[i]}%` : ''}
                    </div>
                    <div style={{ width: 28, fontSize: 13, color: C.textFaint, textAlign: 'right' }}>{round(daily.temperature_2m_min[i])}°</div>
                    <div style={{ flex: 1, height: 4, background: 'rgba(255,255,255,0.15)', borderRadius: 2, position: 'relative' }}>
                      <div style={{ position: 'absolute', left: `${left}%`, width: `${width}%`, height: '100%', borderRadius: 2, background: 'linear-gradient(90deg, #6FC3E8, #F2B84B)' }} />
                    </div>
                    <div style={{ width: 28, fontSize: 13, fontWeight: 700, textAlign: 'right' }}>{round(daily.temperature_2m_max[i])}°</div>
                  </div>
                );
              })}
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
              <div style={{ background: C.panel, borderRadius: 16, padding: 14 }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginBottom: 8 }}>
                  <Sun size={13} color={C.textFaint} /><span style={{ fontSize: 11, color: C.textFaint, textTransform: 'uppercase' }}>UV Index</span>
                </div>
                <div style={{ fontSize: 26, fontWeight: 700 }}>{round(daily.uv_index_max[0], 1)}</div>
                <div style={{ fontSize: 11, color: C.textFaint, marginTop: 2 }}>
                  {daily.uv_index_max[0] >= 8 ? 'Very high' : daily.uv_index_max[0] >= 6 ? 'High' : daily.uv_index_max[0] >= 3 ? 'Moderate' : 'Low'}
                </div>
              </div>
              <div style={{ background: C.panel, borderRadius: 16, padding: 14 }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginBottom: 8 }}>
                  <Wind size={13} color={C.textFaint} /><span style={{ fontSize: 11, color: C.textFaint, textTransform: 'uppercase' }}>Wind</span>
                </div>
                <div style={{ fontSize: 26, fontWeight: 700 }}>{round(cur.wind_speed_10m)}<span style={{ fontSize: 13 }}> km/h</span></div>
                <div style={{ fontSize: 11, color: C.textFaint, marginTop: 2 }}>Gusts {round(cur.wind_gusts_10m)} km/h</div>
              </div>
              <div style={{ background: C.panel, borderRadius: 16, padding: 14 }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginBottom: 8 }}>
                  <Droplets size={13} color={C.textFaint} /><span style={{ fontSize: 11, color: C.textFaint, textTransform: 'uppercase' }}>Humidity</span>
                </div>
                <div style={{ fontSize: 26, fontWeight: 700 }}>{cur.relative_humidity_2m}%</div>
                <div style={{ fontSize: 11, color: C.textFaint, marginTop: 2 }}>Dew point {round(hourly.dew_point_2m[0])}°</div>
              </div>
              <div style={{ background: C.panel, borderRadius: 16, padding: 14 }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginBottom: 8 }}>
                  <Gauge size={13} color={C.textFaint} /><span style={{ fontSize: 11, color: C.textFaint, textTransform: 'uppercase' }}>Pressure</span>
                </div>
                <div style={{ fontSize: 26, fontWeight: 700 }}>{round(cur.pressure_msl)}</div>
                <div style={{ fontSize: 11, color: C.textFaint, marginTop: 2 }}>hPa</div>
              </div>
              <div style={{ background: C.panel, borderRadius: 16, padding: 14 }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginBottom: 8 }}>
                  <Eye size={13} color={C.textFaint} /><span style={{ fontSize: 11, color: C.textFaint, textTransform: 'uppercase' }}>Visibility</span>
                </div>
                <div style={{ fontSize: 26, fontWeight: 700 }}>{round((hourly.visibility[0] || 0) / 1000, 1)}<span style={{ fontSize: 13 }}> km</span></div>
              </div>
              <div style={{ background: C.panel, borderRadius: 16, padding: 14 }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginBottom: 8 }}>
                  <Sunrise size={13} color={C.textFaint} /><span style={{ fontSize: 11, color: C.textFaint, textTransform: 'uppercase' }}>Sunrise/Sunset</span>
                </div>
                <div style={{ fontSize: 18, fontWeight: 700 }}>{timeOnly(daily.sunrise[0])}</div>
                <div style={{ fontSize: 12, color: C.textFaint, marginTop: 2, display: 'flex', alignItems: 'center', gap: 4 }}>
                  <Sunset size={11} /> {timeOnly(daily.sunset[0])}
                </div>
              </div>
              {aq && aq.us_aqi != null && (
                <div style={{ background: C.panel, borderRadius: 16, padding: 14, gridColumn: 'span 2' }}>
                  <div style={{ fontSize: 11, color: C.textFaint, textTransform: 'uppercase', marginBottom: 8 }}>Air Quality (US AQI)</div>
                  <div style={{ fontSize: 26, fontWeight: 700 }}>{Math.round(aq.us_aqi)}</div>
                  <div style={{ fontSize: 11, color: C.textFaint, marginTop: 2 }}>
                    {aq.us_aqi <= 50 ? 'Good' : aq.us_aqi <= 100 ? 'Moderate' : aq.us_aqi <= 150 ? 'Unhealthy for sensitive groups' : aq.us_aqi <= 200 ? 'Unhealthy' : 'Very unhealthy'}
                    {' - '}PM2.5 {round(aq.pm2_5, 1)} · PM10 {round(aq.pm10, 1)} · O₃ {round(aq.ozone, 1)}
                  </div>
                </div>
              )}
            </div>
          </>
        )}

        {activeTab === 'history' && (
          <>
            <div style={{ background: C.panel, borderRadius: 16, padding: 16, marginBottom: 12 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 8 }}>
                <History size={16} color={C.textFaint} />
                <div style={{ fontSize: 13, fontWeight: 700 }}>Past year</div>
              </div>
              <div style={{ fontSize: 11, color: C.textFaint, lineHeight: 1.5, marginBottom: 12 }}>
                A one-time pull of the last 365 days from Open-Meteo's historical archive (reanalysis data, not a forecast),
                then extended forward automatically as each new day finishes. The archive publishes with a 1-2 day lag while
                observations get quality-checked, so the backfill stops a few days back rather than reaching all the way to
                today - the ongoing sampler fills that gap in as those days complete.
              </div>
              {backfillStatus.state === 'not_started' && (
                <button onClick={triggerBackfill} style={{ fontSize: 13, fontWeight: 700, padding: '10px 16px', borderRadius: 10, border: 'none', background: C.teal, color: '#0B1420', cursor: 'pointer' }}>
                  Pull 1 year of history
                </button>
              )}
              {backfillStatus.state === 'running' && <div style={{ fontSize: 12, color: C.amber }}>Fetching a year of history - this can take a little while...</div>}
              {backfillStatus.state === 'error' && (
                <div style={{ fontSize: 12, color: C.coral }}>
                  {backfillStatus.error || 'Backfill failed.'}
                  <button onClick={triggerBackfill} style={{ marginLeft: 8, fontSize: 11, padding: '4px 10px', borderRadius: 6, border: `1px solid ${C.coral}`, background: 'transparent', color: C.coral, cursor: 'pointer' }}>Retry</button>
                </div>
              )}
              {backfillStatus.state === 'done' && (
                <div style={{ fontSize: 12, color: C.teal }}>
                  {backfillStatus.daysFetched} days loaded as of {new Date(backfillStatus.completedAt).toLocaleDateString()}.
                </div>
              )}
            </div>

            {historyRows.length > 1 && (
              <div style={{ background: C.panel, borderRadius: 16, padding: 16 }}>
                <div style={{ fontSize: 11, color: C.textFaint, marginBottom: 4 }}>Daily high / low (°C)</div>
                <ResponsiveContainer width="100%" height={200}>
                  <LineChart data={historyRows}>
                    <XAxis dataKey="date" tick={{ fontSize: 9, fill: C.textFaint }} minTickGap={50} />
                    <YAxis tick={{ fontSize: 10, fill: C.textFaint }} width={32} />
                    <Tooltip contentStyle={{ background: C.panelSolid, border: `1px solid ${C.border}`, borderRadius: 8, fontSize: 12 }} labelStyle={{ color: C.text }} />
                    <Line type="monotone" dataKey="tempMax" name="High" stroke={C.coral} dot={false} />
                    <Line type="monotone" dataKey="tempMin" name="Low" stroke="#6FC3E8" dot={false} />
                  </LineChart>
                </ResponsiveContainer>
                <div style={{ fontSize: 11, color: C.textFaint, marginTop: 14, marginBottom: 4 }}>Daily precipitation (mm)</div>
                <ResponsiveContainer width="100%" height={160}>
                  <LineChart data={historyRows}>
                    <XAxis dataKey="date" tick={{ fontSize: 9, fill: C.textFaint }} minTickGap={50} />
                    <YAxis tick={{ fontSize: 10, fill: C.textFaint }} width={32} />
                    <Tooltip contentStyle={{ background: C.panelSolid, border: `1px solid ${C.border}`, borderRadius: 8, fontSize: 12 }} labelStyle={{ color: C.text }} />
                    <Line type="monotone" dataKey="precipitation" stroke={C.teal} dot={false} />
                  </LineChart>
                </ResponsiveContainer>
              </div>
            )}
          </>
        )}

        {activeTab === 'settings' && (
          <>
            <div style={{ background: C.panel, borderRadius: 16, padding: 16, marginBottom: 12 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 8 }}>
                <Settings size={16} color={C.textFaint} />
                <div style={{ fontSize: 13, fontWeight: 700 }}>Location</div>
              </div>
              <div style={{ fontSize: 11, color: C.textFaint, lineHeight: 1.5, marginBottom: 10 }}>
                Auto-detected from Home Assistant's own configured home zone by default
                {location && location.latitude != null ? ` (currently ${round(location.latitude, 3)}, ${round(location.longitude, 3)})` : ''}.
                Set coordinates below to override, or leave blank to use Home Assistant's.
              </div>
              <div style={{ display: 'flex', gap: 8 }}>
                <input className="txt-input" placeholder="Latitude" value={manualLat} onChange={(e) => setManualLat(e.target.value)} style={{ flex: 1, padding: '8px 10px', borderRadius: 8, border: `1px solid ${C.border}`, background: 'rgba(255,255,255,0.08)', color: C.text, fontSize: 12 }} />
                <input className="txt-input" placeholder="Longitude" value={manualLon} onChange={(e) => setManualLon(e.target.value)} style={{ flex: 1, padding: '8px 10px', borderRadius: 8, border: `1px solid ${C.border}`, background: 'rgba(255,255,255,0.08)', color: C.text, fontSize: 12 }} />
                <button onClick={saveLocationOverride} style={{ fontSize: 12, padding: '8px 14px', borderRadius: 8, border: 'none', background: C.teal, color: '#0B1420', fontWeight: 700, cursor: 'pointer' }}>Save</button>
              </div>
            </div>

            <div style={{ background: C.panel, borderRadius: 16, padding: 16, marginBottom: 12 }}>
              <div style={{ fontSize: 13, fontWeight: 700, marginBottom: 8 }}>Publishing to Home Assistant</div>
              <div style={{ fontSize: 11, color: C.textFaint, lineHeight: 1.5 }}>
                Temperature, feels-like, humidity, condition code, wind speed, pressure, today's UV index and precipitation,
                sunrise/sunset, and air quality index are published as real Home Assistant sensor entities
                (sensor.weather_app_*) every 15 minutes - usable by any other automation or dashboard, Solar's own forecast
                feature included, if you point it at these instead of (or alongside) its own Open-Meteo call.
              </div>
            </div>

            <div style={{ background: C.panel, borderRadius: 16, padding: 16 }}>
              <div style={{ fontSize: 13, fontWeight: 700, marginBottom: 10 }}>Backup & restore</div>
              <div style={{ display: 'flex', gap: 8, marginBottom: 8 }}>
                <button onClick={exportAllData} style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 12, padding: '8px 14px', borderRadius: 8, border: `1px solid ${C.teal}`, background: 'rgba(61,214,196,0.15)', color: C.teal, cursor: 'pointer', fontWeight: 700 }}>
                  <Download size={14} /> Export
                </button>
                <label style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 12, padding: '8px 14px', borderRadius: 8, border: `1px solid ${C.border}`, background: 'rgba(255,255,255,0.08)', color: C.textFaint, cursor: 'pointer', fontWeight: 700 }}>
                  <Upload size={14} /> Import
                  <input type="file" accept=".json" onChange={importAllData} style={{ display: 'none' }} />
                </label>
              </div>
              {backupStatus && <div style={{ fontSize: 12, color: C.textFaint }}>{backupStatus}</div>}
            </div>
          </>
        )}
      </div>
    </div>
  );
}
