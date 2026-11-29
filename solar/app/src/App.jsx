import { useState, useEffect, useRef } from 'react';
import { BarChart, Bar, XAxis, YAxis, ResponsiveContainer, LabelList, Cell, Tooltip, AreaChart, Area, ReferenceLine, Legend, LineChart, Line } from 'recharts';
import { Droplets, Shirt, UtensilsCrossed, Flame, Waves, CloudRain, Sun, Fish, Cloud, Plus, Trash2, SunDim, Settings, Home, BatteryMedium, Moon, Zap, CalendarDays, Upload, Activity, TrendingUp, Wallet, Tv, Fan, Lightbulb, Laptop, Car, Wind, Plug, AlertTriangle, EyeOff, BookOpen } from 'lucide-react';
import { CODE_REFERENCE } from './code-reference.js';
import { FAULT_CODES, WARNING_CODES, HIGHLIGHTED_CODES } from './fault-codes.js';
import * as XLSX from 'xlsx';

// Replaces Claude artifact's window.storage with the add-on's own backend, which persists
// to /data/storage.json server-side - same data whichever device/browser opens this.
// Same async get/set shape as before, so every existing call site works unchanged.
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

// Fetches a live Home Assistant entity's state via the backend proxy (SUPERVISOR_TOKEN
// never reaches the browser). Returns null on any failure rather than throwing, so a bad
// or not-yet-configured entity ID just quietly falls back to manual entry.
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

const DARK_COLORS = {
  bg: '#000000',
  panel: '#1C1C1E',
  panelAlt: '#2C2C2E',
  amber: '#FF9F0A',
  amberDark: '#4A3410',
  amberTint: 'rgba(255,159,10,0.16)',
  teal: '#3DBFB0',
  tealDark: '#12312D',
  tealTint: 'rgba(61,191,176,0.16)',
  coral: '#FF453A',
  coralDark: '#3A1210',
  coralTint: 'rgba(255,69,58,0.16)',
  textPrimary: '#FFFFFF',
  textSecondary: '#98989D',
  textFaint: '#636366',
  border: '#38383A',
  borderStrong: '#48484A',
};

const LIGHT_COLORS = {
  bg: '#F2F2F7',
  panel: '#FFFFFF',
  panelAlt: '#E5E5EA',
  amber: '#FF9500',
  amberDark: '#FFE8CC',
  amberTint: 'rgba(255,149,0,0.12)',
  teal: '#0A9396',
  tealDark: '#D6F2F1',
  tealTint: 'rgba(10,147,150,0.12)',
  coral: '#FF3B30',
  coralDark: '#FFE1DE',
  coralTint: 'rgba(255,59,48,0.12)',
  textPrimary: '#1C1C1E',
  textSecondary: '#6E6E73',
  textFaint: '#AEAEB2',
  border: '#E5E5EA',
  borderStrong: '#D1D1D6',
};

const ICONS = { shirt: Shirt, utensils: UtensilsCrossed, flame: Flame, waves: Waves, fish: Fish, custom: Plus, tv: Tv, fan: Fan, lightbulb: Lightbulb, laptop: Laptop, car: Car, wind: Wind, zap: Zap };
const ICON_PICKER_OPTIONS = ['zap', 'tv', 'fan', 'lightbulb', 'laptop', 'car', 'wind', 'flame', 'waves', 'shirt', 'utensils', 'fish', 'custom'];
const WEATHER_ICONS = { sun: Sun, cloud: Cloud, rain: CloudRain };

const DEFAULT_APPLIANCES = {
  washer: { label: 'Washing machine', kwh: 0.41, icon: 'shirt', hasCount: true, count: 1 },
  dishwasher: { label: 'Dishwasher', kwh: 1.46, icon: 'utensils' },
  geyser: { label: 'Electric geyser', kwh: 2.5, icon: 'flame' },
  hottub: { label: 'Hot tub heating', kwh: 4, icon: 'waves' },
  waterchange: { label: 'Fish tank water change (daytime)', kwh: 5.5, icon: 'fish', seasonToggle: true, season: 'warm', scheduleToggle: true, schedule: 'overnight', cleanToggle: true, type: 'regular' },
};

const DEFAULT_SETTINGS = {
  batteryKwh: 22, floorPct: 20, inverterKw: 5, dailyAvgKwh: 8.93, mpptLimitWatts: 3200,
  // How close to 100% counts as "full" for the wasted-solar tracking below - rarely a crisp
  // 100.0 in practice (BMS/voltage-based SOC estimation), so this is adjustable rather than
  // hardcoded.
  batteryFullThresholdPct: 97,
  // Visibility toggles - off (feature shown) by default, since someone without live HA data
  // or without legacy device-ID automation still needs these; a user who's past needing them
  // hides them for themselves without affecting what ships for anyone else.
  hideDataImports: false,
  hideLegacyDeviceId: false,
  hideRoiCalculator: false,
  hideLoadShedding: false,
  hideCookPlanner: false,
  // Expanded hide-toggle set - same reasoning as the five above: off (shown) by default, since
  // someone else's setup or a future version of your own might still need any of these.
  hideInverterModel: false,
  hideExtraSensorsCard: false,
  hideGridLossNotifyCard: false,
  hideSolarNotifyCard: false,
  hideVoltageNotifyCard: false,
  hideTempHistoryCard: false,
  hideDailyUsageCards: false,
  hideLimitsCard: false,
  hideFaultsCard: false,
  hideClippingCards: false,
  hideBatteryPctDailyCard: false,
  hideDayPatternCard: false,
  hideBatteryUsageCard: false,
  hideSolarUsageCard: false,
  hidePeakUsageCard: false,
  hideWeatherForecastCard: false,
  hideGenerationHistoryCard: false,
  hideHourlyPatternCard: false,
  hideSolarArrayCard: false,
  hideBatteryHealthCard: false,
  hideAssetRegisterCard: false,
  hideGridRelianceCard: false,
  hideExternalApiCard: false,
  hideDirectLoginCard: false,
  hideDocumentationCard: false,
  hideEventLogCard: false,
  hideVoltagePvHistoryCard: false,
  hideApplianceEnergyCard: false,
  hideGeneratorCard: false,
  // Extra single-sensor cards - no standard HA naming convention exists for any of these
  // (Tuya pH sensors and network-traffic sensors both use whatever name you gave the device),
  // so each is just a user-picked entity ID rather than something auto-detected.
  networkTrafficEntity: '',
  phWaterEntity: '',
  gasBraaiTempEntity: 'sensor.gas_braai_sonoff_10026a037a',
};

const DEFAULT_SOLAR = {
  arrays: [
    { id: 'pv1', string: 'String 1', name: 'JA Solar 620W', count: 6, watt: 620 },
    { id: 'pv2a', string: 'String 2', name: 'Canadian Solar 455W', count: 4, watt: 455 },
    { id: 'pv2b', string: 'String 2', name: 'Jinko 550W', count: 2, watt: 550 },
  ],
  lastCleaned: '',
};

// Fallback until the backend reports Home Assistant's home location (central Johannesburg).
const FALLBACK_LOCATION = { lat: -26.2041, lon: 28.0473 };

const COOK_PROFILES = {
  beef_fillet: {
    label: 'Beef Fillet (Tenderloin)',
    mode: 'Smoke, then hot sear',
    stages: [
      { label: 'Smoke', tempC: 107, tempF: 225, durationMin: 45, note: 'Smoke until internal reaches ~46-52C (rare to medium-rare)' },
      { label: 'Rest / ramp up', tempC: null, tempF: null, durationMin: 10, note: 'Pull off, tent loosely, let the grill ramp up to searing heat' },
      { label: 'Sear', tempC: 232, tempF: 450, durationMin: 6, note: 'High heat, 2-3 min per side, for crust' },
    ],
    targetInternalC: 54, targetInternalF: 130,
    safetyNoteC: 63, safetyNoteF: 145,
    safetyText: 'USDA safe minimum for whole-muscle beef is 63C/145F + 3 min rest. Many prefer it rarer - that is a personal doneness choice, not a food-safety requirement, since whole-muscle cuts (unlike mince) carry contamination risk mainly on the surface, which searing addresses.',
  },
  ribs: {
    label: 'BBQ Ribs (Pork)',
    mode: 'Low & slow smoke (3-2-1 method)',
    stages: [
      { label: 'Smoke, unwrapped', tempC: 107, tempF: 225, durationMin: 180, note: 'Bone side down, spritz with apple juice or similar every hour' },
      { label: 'Wrap & braise', tempC: 107, tempF: 225, durationMin: 120, note: 'Wrap in foil with a splash of liquid and a little butter' },
      { label: 'Sauce & set', tempC: 121, tempF: 250, durationMin: 60, note: 'Unwrap, sauce, let the glaze set uncovered' },
    ],
    targetInternalC: 93, targetInternalF: 200,
    safetyNoteC: 63, safetyNoteF: 145,
    safetyText: 'Ribs are food-safe well below this - the higher target here is purely for fall-off-the-bone texture, not safety.',
  },
  fish: {
    label: 'Fish (whole or fillet)',
    mode: 'Gentle smoke',
    stages: [
      { label: 'Smoke', tempC: 100, tempF: 210, durationMin: 40, note: 'Check early and often - fish cooks fast and overcooks easily' },
    ],
    targetInternalC: 63, targetInternalF: 145,
    safetyNoteC: 63, safetyNoteF: 145,
    safetyText: 'USDA safe minimum for fish is 63C/145F - this also happens to be the ideal doneness point, unlike beef.',
  },
  whole_chicken: {
    label: 'Whole Chicken',
    mode: 'Smoke, higher heat for crisp skin',
    stages: [
      { label: 'Smoke', tempC: 132, tempF: 270, durationMin: 195, note: 'Roughly 40-45 min/lb - confirm with a thermometer in breast and thigh, not time alone' },
      { label: 'Rest', tempC: null, tempF: null, durationMin: 15, note: 'Tent with foil, let juices redistribute before carving' },
    ],
    targetInternalC: 74, targetInternalF: 165,
    safetyNoteC: 74, safetyNoteF: 165,
    safetyText: 'USDA safe minimum for poultry is 74C/165F in the thickest part of both breast and thigh - unlike beef, there is no safe "rarer" option here.',
  },
};


// SNA5000 per-input electrical limits, as specified directly (not independently re-derived from
// a datasheet here, given this project has already hit conflicting datasheet revisions for this
// same model elsewhere) - 3200W / 13A per MPPT, 480V max open-circuit voltage, 100-385V MPPT
// operating range.
const PV_LIMIT_MAX_WATTS = 3200;
const PV_LIMIT_MAX_AMPS = 13;
const PV_LIMIT_MAX_VOC = 480;
const PV_LIMIT_MPPT_MIN = 100;
const PV_LIMIT_MPPT_MAX = 385;
// A bit of headroom past the 480V VOC ceiling itself, purely so the zoned bar below has
// somewhere to show "how far over" rather than a reading pinning instantly to the far edge.
const PV_VOLTAGE_SCALE_MAX = 500;
const PV_VOLTAGE_ZONES = [
  { from: 0, to: PV_LIMIT_MPPT_MIN, color: 'amber' },
  { from: PV_LIMIT_MPPT_MIN, to: PV_LIMIT_MPPT_MAX, color: 'green' },
  { from: PV_LIMIT_MPPT_MAX, to: PV_LIMIT_MAX_VOC, color: 'amber' },
  { from: PV_LIMIT_MAX_VOC, to: PV_VOLTAGE_SCALE_MAX, color: 'red' },
];

function pvMaxBand(value, max) {
  if (value == null) return null;
  const pct = value / max;
  return { pct: Math.min(pct, 1.3), overSpec: pct >= 1, color: pct >= 1 ? 'red' : pct >= 0.9 ? 'amber' : 'green' };
}
function pvVoltageBand(volts) {
  if (volts == null) return null;
  const overVoc = volts >= PV_LIMIT_MAX_VOC;
  const belowMppt = volts < PV_LIMIT_MPPT_MIN;
  const aboveMppt = volts > PV_LIMIT_MPPT_MAX;
  const nearEdge = !belowMppt && !aboveMppt && (volts < PV_LIMIT_MPPT_MIN * 1.05 || volts > PV_LIMIT_MPPT_MAX * 0.95);
  return { overSpec: overVoc, outOfMpptRange: belowMppt || aboveMppt, color: overVoc ? 'red' : (belowMppt || aboveMppt || nearEdge) ? 'amber' : 'green' };
}

function socColor(soc, floorPct, C) {
  if (soc < floorPct + 10) return C.coral;
  if (soc < 80) return C.amber;
  return C.teal;
}

function round1(n) {
  return Math.round(n * 10) / 10;
}

const CATEGORY_KWH = { Clear: 15, Overcast: 8.5, Rain: 4 };
const CATEGORY_ICON = { Clear: 'sun', Overcast: 'cloud', Rain: 'rain' };

function categorize(code) {
  if (code <= 1) return { label: 'Clear', kwh: 15, icon: 'sun' };
  if (code <= 3) return { label: 'Overcast', kwh: 8.5, icon: 'cloud' };
  return { label: 'Rain', kwh: 4, icon: 'rain' };
}

function formatTime(d) {
  return d.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });
}

function effectiveKwh(app, sunset) {
  const mult = app.hasCount ? Math.max(1, app.count || 1) : 1;
  if (app.scheduleToggle && app.schedule === 'overnight') {
    const sunsetHour = sunset ? sunset.getHours() + sunset.getMinutes() / 60 : 18;
    const batteryHours = Math.max(0, sunsetHour - 16);
    const windowHours = 15;
    const frac = Math.min(1, batteryHours / windowHours);
    return app.kwh * frac * mult;
  }
  return app.kwh * mult;
}

function getSolarGuidance(now, sunrise, sunset, todayCategory) {
  if (!sunrise || !sunset) return null;
  const solarNoon = new Date((sunrise.getTime() + sunset.getTime()) / 2);
  const peakStart = new Date(solarNoon.getTime() - 90 * 60000);
  const peakEnd = new Date(solarNoon.getTime() + 90 * 60000);

  let phase, message;
  if (now < sunrise) {
    phase = 'Before sunrise';
    message = `No solar yet - generation starts around ${formatTime(sunrise)}. Hold non-urgent loads until then.`;
  } else if (now < peakStart) {
    phase = 'Morning ramp-up';
    message = `Generation is still climbing. Peak window is ${formatTime(peakStart)}-${formatTime(peakEnd)} - worth waiting if the load isn't urgent.`;
  } else if (now <= peakEnd) {
    phase = 'Peak window';
    message = `Close to today's best generation window right now - a good time to run extra loads.`;
  } else if (now < sunset) {
    phase = 'Afternoon decline';
    message = `Generation is tapering off. If you're running something today, sooner is better than later.`;
  } else {
    phase = 'After sunset';
    message = `No solar until tomorrow - anything run now comes straight from the battery.`;
  }

  if (todayCategory === 'Rain') {
    message += ' Today is forecast for rain, so even the peak window will produce far less than a clear day - lean on stored battery rather than timing.';
  } else if (todayCategory === 'Overcast') {
    message += ' Today is overcast, so expect noticeably less than a clear day even during the peak window.';
  }

  return { phase, message, peakStart, peakEnd };
}

function daysBetween(a, b) {
  return Math.floor((a.getTime() - b.getTime()) / 86400000);
}

function historicalAverage(history, category) {
  const matches = history.filter((h) => h.category === category);
  if (matches.length === 0) return null;
  const sum = matches.reduce((s, h) => s + h.kwh, 0);
  return { avg: sum / matches.length, count: matches.length };
}

// Builds a projected instantaneous-power (kW) curve across today's daylight hours, using the
// same sine-based energy-distribution model as the end-of-day prediction (its derivative gives
// power rather than cumulative energy) - so this is the same math already trusted elsewhere in
// the app, not a separate, unvalidated model. Scaled to whatever the current best estimate of
// today's total is - real yield-so-far if entered, else historical average, else the generic
// category default - so the curve gets more accurate as the day actually unfolds.
function buildForecastCurve(sunrise, sunset, totalKwhToday, now) {
  if (!sunrise || !sunset || !totalKwhToday) return [];
  const daylightHours = (sunset.getTime() - sunrise.getTime()) / 3600000;
  if (daylightHours <= 0) return [];
  const points = [];
  const stepMinutes = 30;
  for (let mins = 0; mins <= daylightHours * 60; mins += stepMinutes) {
    const t = mins / (daylightHours * 60);
    const kw = totalKwhToday * ((Math.PI / 2) * Math.sin(Math.PI * t)) / daylightHours;
    const pointTime = new Date(sunrise.getTime() + mins * 60000);
    points.push({
      time: pointTime,
      label: pointTime.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' }),
      kw: Math.max(0, round1(kw)),
      isNow: pointTime <= now && now.getTime() - pointTime.getTime() < stepMinutes * 60000,
    });
  }
  return points;
}

function predictEndOfDay(now, sunrise, sunset, yieldedToday, storedKwh, totalKwh, dailyAvgKwh) {
  if (!sunrise || !sunset || yieldedToday <= 0) return null;
  const daylightMs = sunset.getTime() - sunrise.getTime();
  const elapsedMs = now.getTime() - sunrise.getTime();
  const fracElapsed = Math.max(0, Math.min(1, elapsedMs / daylightMs));
  if (fracElapsed < 0.05) return null;
  const fracEnergy = (1 - Math.cos(Math.PI * fracElapsed)) / 2;
  const impliedFullDay = yieldedToday / fracEnergy;
  const remainingGen = Math.max(0, impliedFullDay - yieldedToday);

  const ceilingKwh = Math.min(totalKwh, storedKwh + remainingGen);
  const ceilingPct = (ceilingKwh / totalKwh) * 100;

  const dayMs = 86400000;
  const msSinceMidnight = now.getHours() * 3600000 + now.getMinutes() * 60000;
  const fracDayElapsed = msSinceMidnight / dayMs;
  const remainingLoadEstimate = dailyAvgKwh * (1 - fracDayElapsed);
  const realisticKwh = Math.max(0, Math.min(totalKwh, storedKwh + remainingGen - remainingLoadEstimate));
  const realisticPct = (realisticKwh / totalKwh) * 100;

  return { impliedFullDay, remainingGen, ceilingKwh, ceilingPct, realisticKwh, realisticPct, remainingLoadEstimate };
}

function calcSunTimes(date, lat, lon) {
  const rad = Math.PI / 180;
  const start = new Date(date.getFullYear(), 0, 0);
  const dayOfYear = Math.floor((date - start) / 86400000);
  const gamma = ((2 * Math.PI) / 365) * (dayOfYear - 1);
  const eqTime =
    229.18 *
    (0.000075 + 0.001868 * Math.cos(gamma) - 0.032077 * Math.sin(gamma) - 0.014615 * Math.cos(2 * gamma) - 0.040849 * Math.sin(2 * gamma));
  const decl =
    0.006918 -
    0.399912 * Math.cos(gamma) +
    0.070257 * Math.sin(gamma) -
    0.006758 * Math.cos(2 * gamma) +
    0.000907 * Math.sin(2 * gamma) -
    0.002697 * Math.cos(3 * gamma) +
    0.00148 * Math.sin(3 * gamma);
  const latRad = lat * rad;
  const haArg = (Math.cos(90.833 * rad) - Math.sin(latRad) * Math.sin(decl)) / (Math.cos(latRad) * Math.cos(decl));
  const ha = (Math.acos(Math.max(-1, Math.min(1, haArg))) / rad);
  const solarNoonUTCmin = 720 - 4 * lon - eqTime;
  const sunriseUTCmin = solarNoonUTCmin - 4 * ha;
  const sunsetUTCmin = solarNoonUTCmin + 4 * ha;
  function minsToDate(mins) {
    const d = new Date(Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()));
    d.setUTCMinutes(Math.round(mins));
    return d;
  }
  return { sunrise: minsToDate(sunriseUTCmin), sunset: minsToDate(sunsetUTCmin) };
}

function buildCookSchedule(profile, startTimeStr) {
  if (!profile || !startTimeStr) return [];
  const [h, m] = startTimeStr.split(':').map(Number);
  let cursor = new Date();
  cursor.setHours(h, m, 0, 0);
  return profile.stages.map((stage) => {
    const start = new Date(cursor);
    cursor = new Date(cursor.getTime() + stage.durationMin * 60000);
    return { ...stage, startTime: start, endTime: new Date(cursor) };
  });
}

function fmtClock(d) {
  return d.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });
}

// Cycle-life curve fitted from Hubble AM-2 datasheet anchor points: 3000 cycles @ 80% DOD,
// 6000 cycles @ 50% DOD. Power-law fit: cycles = C / DOD^n.
const DOD_ANCHOR_1 = { dod: 0.80, cycles: 3000 };
const DOD_ANCHOR_2 = { dod: 0.50, cycles: 6000 };
const CYCLE_CURVE_N = Math.log(DOD_ANCHOR_2.cycles / DOD_ANCHOR_1.cycles) / Math.log(DOD_ANCHOR_1.dod / DOD_ANCHOR_2.dod);
const CYCLE_CURVE_C = DOD_ANCHOR_1.cycles * Math.pow(DOD_ANCHOR_1.dod, CYCLE_CURVE_N);
const BATTERY_DESIGN_LIFE_YEARS = 15;

// Confirmed against a real Luxpower HACS install's entity dump - this HACS integration names
// every entity sensor.<prefix>_<suffix>, so the whole setup collapses to one prefix input.
const HA_ENTITY_SUFFIXES = {
  batterySoc: 'battery_battery_soc',
  pv1Power: 'pv_pv1_power',
  pv2Power: 'pv_pv2_power',
  pv1Voltage: 'pv_pv1_voltage',
  pv2Voltage: 'pv_pv2_voltage',
  pv1Current: 'pv_pv1_current',
  pv2Current: 'pv_pv2_current',
  // Fault/warning/last-fault entity naming is far less certain than the power/voltage/current
  // fields above - those three follow a confirmed, consistent suffix pattern; these three are a
  // best-effort guess at a plausible naming, not something verified to exist under this exact
  // name. Check these specifically against your real entity list rather than trusting auto-fill.
  faultCode: 'status_fault_code',
  warningCode: 'status_warning_code',
  lastFaultCode: 'status_last_fault_code',
  pvTotalPower: 'pv_pv_power',
  loadPower: 'load_power',
  batteryChargePower: 'battery_battery_charge_power',
  batteryDischargePower: 'battery_battery_discharge_power',
  gridImportPower: 'grid_power_from_grid',
  gridExportPower: 'grid_power_to_grid',
  pvTodayTotal: 'pv_pv_energy_today',
  pv1EnergyToday: 'pv_pv1_energy_today',
  pv2EnergyToday: 'pv_pv2_energy_today',
  batteryChargeTodayEntity: 'charge_energy_today',
  batteryDischargeTodayEntity: 'discharge_energy_today',
  batteryTemperature: 'battery_battery_temperature',
  gridConnected: 'grid_grid_connected',
  gridFromGridTodayEntity: 'grid_energy_from_grid_today',
  loadTodayEntity: 'home_consumption_today_calculated',
};

// Most of these are sensor.* - grid-connected specifically is a binary_sensor.* in the
// Luxpower integration (its state is the literal string "on"/"off", not a number).
const HA_ENTITY_DOMAIN_OVERRIDE = { gridConnected: 'binary_sensor' };

// Every hideable card, grouped by the tab it lives on - rendered as collapsible sections in the
// "Hide features" card rather than one long flat list, given how many there now are. Backup &
// restore, System settings, and the automation rule-builder are deliberately left off this list:
// hiding your own backup mechanism or the fundamentals you'd need to adjust risks more than it
// declutters.
const HIDE_TOGGLE_GROUPS = [
  {
    tab: 'Overview',
    toggles: [
      { key: 'hideInverterModel', label: 'Inverter model', desc: 'The detected manufacturer/model card and its MPPT-limit comparison.' },
      { key: 'hideExtraSensorsCard', label: 'Extra sensors', desc: 'Network traffic, pH, and gas braai temp - whichever you have configured.' },
      { key: 'hideGridLossNotifyCard', label: 'Grid-drop notification setting', desc: 'The notify-target picker for the grid-loss automation.' },
      { key: 'hideSolarNotifyCard', label: 'Solar-generation notification setting', desc: 'The wattage-threshold field for the "generation is strong" alert.' },
      { key: 'hideVoltageNotifyCard', label: 'Voltage-sag notification setting', desc: 'The voltage-threshold field for the per-string sag alert.' },
    ],
  },
  {
    tab: 'Battery & Flow',
    toggles: [
      { key: 'hideTempHistoryCard', label: 'Battery temperature history', desc: 'The daily-peak chart, once there is history to show.' },
      { key: 'hideDailyUsageCards', label: 'Daily usage & wasted solar', desc: "Today's usage plus the previous-days usage-vs-wasted chart." },
      { key: 'hideLimitsCard', label: 'SNA5000 input limits', desc: 'The power/current/voltage bars against the stated inverter specs.' },
      { key: 'hideFaultsCard', label: 'Faults & warnings', desc: 'The active-code card plus last-fault-on-record, if configured.' },
      { key: 'hideClippingCards', label: 'Clipping tracking', desc: "Today's clipping minutes plus the previous-days chart." },
      { key: 'hideBatteryPctDailyCard', label: 'Daily battery % dropped-to/ended-at', desc: 'Per-day chart of the lowest SOC reached and what it ended at after solar yield.' },
      { key: 'hideDayPatternCard', label: '24h power pattern', desc: 'PV, load, and battery flow overlaid across the last couple of days - the solar-to-night-to-solar cycle.' },
      { key: 'hideBatteryUsageCard', label: 'Battery usage per day', desc: 'Daily kWh discharged from the battery.' },
      { key: 'hideSolarUsageCard', label: 'Solar-covered usage per day', desc: "Estimated daily kWh of load covered directly by solar, as opposed to battery or grid." },
      { key: 'hidePeakUsageCard', label: 'Daily peak usage (by month)', desc: 'Daily peak load wattage with month-by-month navigation, for comparing seasons.' },
      { key: 'hideVoltagePvHistoryCard', label: 'Voltage & PV history chart', desc: 'A rolling time series of PV1/PV2 wattage and voltage, not just daily totals.' },
      { key: 'hideEventLogCard', label: 'Event log', desc: 'Faults/warnings becoming active or clearing, notifications sent, and detected wattage/voltage spikes.' },
      { key: 'hideApplianceEnergyCard', label: 'Per-appliance daily usage', desc: "Today's kWh and the previous-days chart, for every appliance with a wattage sensor plus any entity added to track." },
    ],
  },
  {
    tab: 'Generation & Forecast',
    toggles: [
      { key: 'hideDataImports', label: 'CSV/XLS data import cards', desc: 'The "Generation by string" and "Import Luxpower data" uploads, for filling in history before live Home Assistant data was connected.' },
      { key: 'hideWeatherForecastCard', label: 'Solar forecast', desc: 'The 4-day Open-Meteo-based outlook card.' },
      { key: 'hideGenerationHistoryCard', label: 'Generation history', desc: 'The manual daily-log entry card.' },
      { key: 'hideHourlyPatternCard', label: 'Usage pattern by hour', desc: 'The auto-sampled typical-load-by-hour chart.' },
    ],
  },
  {
    tab: 'Loads & Automation',
    toggles: [
      { key: 'hideLegacyDeviceId', label: 'Manual device ID / webhook fields', desc: 'The eWeLink device ID and webhook fields under a flexible load, for controlling it without a linked Home Assistant device.' },
      { key: 'hideCookPlanner', label: 'Cook planner', desc: 'The grill cook-time scheduler - unrelated to the solar/battery system itself.' },
      { key: 'hideGeneratorCard', label: 'Generator fuel cost tracker', desc: 'Auto-detected generator run sessions, manual entries, and the cost-per-kWh log.' },
    ],
  },
  {
    tab: 'System',
    toggles: [
      { key: 'hideRoiCalculator', label: 'ROI calculator', desc: 'The system-cost-vs-savings payback tracker, for anyone not tracking that.' },
      { key: 'hideLoadShedding', label: 'Load shedding (EskomSePush)', desc: 'Only relevant in areas affected by load shedding - also nests the three Overview notification settings above it.' },
      { key: 'hideSolarArrayCard', label: 'Solar array and panel cleaning', desc: 'The array editor and the cleaning-recommendation card.' },
      { key: 'hideBatteryHealthCard', label: 'Battery health & degradation', desc: 'The projected remaining-life estimate card.' },
      { key: 'hideAssetRegisterCard', label: 'System asset register', desc: 'The equipment cost/replacement tracker, for anyone not keeping that log.' },
      { key: 'hideGridRelianceCard', label: 'Grid reliance & reserve', desc: 'Includes the historical-month backfill tool nested inside it.' },
      { key: 'hideExternalApiCard', label: 'External app access', desc: 'The API key display, for anyone not using the iOS app or direct access.' },
      { key: 'hideDirectLoginCard', label: 'Direct webpage login', desc: 'The password setup for viewing this without Home Assistant, if not using that.' },
      { key: 'hideDocumentationCard', label: 'Documentation', desc: 'The function-by-function code reference - already collapsed by default, but can be hidden entirely.' },
    ],
  },
];

// Deliberately small and exact-match only - no fuzzy matching, no guessing at models we haven't
// verified. This one entry is the only model actually cross-checked against real, observed
// clipping behavior (13A / ~3200W per MPPT) rather than taken from a datasheet alone, since
// official-looking Luxpower sources disagree with each other across revisions/regions for this
// same model line. A few plausible string variants are listed since the exact device-registry
// "model" string format isn't confirmed - if detection doesn't match any of these, that's
// reported plainly rather than silently guessed at.
const KNOWN_INVERTER_SPECS = {
  'SNA 5000 WPV': { mpptLimitWatts: 3200 },
  'SNA5000': { mpptLimitWatts: 3200 },
  'SNA 5000': { mpptLimitWatts: 3200 },
  'SNA-5000': { mpptLimitWatts: 3200 },
  'SNA5K': { mpptLimitWatts: 3200 },
};

function autoFillHaEntities(prefix) {
  const clean = prefix.trim().replace(/^(sensor|binary_sensor)\./, '');
  const result = {};
  Object.entries(HA_ENTITY_SUFFIXES).forEach(([key, suffix]) => {
    const domain = HA_ENTITY_DOMAIN_OVERRIDE[key] || 'sensor';
    result[key] = `${domain}.${clean}_${suffix}`;
  });
  return result;
}

// Builds a step-function timeline of installed PV capacity (kW) over time from asset log
// entries that specify wattEach. Entries without a known wattage (e.g. a mixed bundle) are
// skipped rather than guessed at.
function computeCapacityTimeline(assetLog) {
  const panelEntries = assetLog
    .filter((a) => a.category === 'panel' && a.wattEach)
    .map((a) => ({ date: a.date, kwAdded: (a.wattEach * a.quantity) / 1000 }))
    .sort((a, b) => (a.date < b.date ? -1 : 1));
  let cumulative = 0;
  return panelEntries.map((p) => {
    cumulative += p.kwAdded;
    return { date: p.date, kwAdded: round1(p.kwAdded), cumulativeKw: round1(cumulative) };
  });
}

// Splits monthly generation into "regimes" between capacity-change points, and computes the
// real observed kWh/kW/month rate for each regime from actual imported data - not an assumption.
function computeGenerationRegimes(monthlyGeneration, capacityTimeline) {
  if (monthlyGeneration.length === 0 || capacityTimeline.length === 0) return [];
  const sortedMonths = [...monthlyGeneration].sort((a, b) => (a.month < b.month ? -1 : 1));
  const changePoints = capacityTimeline.map((c) => ({ monthKey: c.date.slice(0, 7), cumulativeKw: c.cumulativeKw }));

  const regimes = [];
  let regimeStart = 0;
  for (let i = 0; i <= changePoints.length; i++) {
    const boundaryMonth = i < changePoints.length ? changePoints[i].monthKey : null;
    const regimeMonths = boundaryMonth
      ? sortedMonths.filter((m, idx) => idx >= regimeStart && m.month < boundaryMonth)
      : sortedMonths.slice(regimeStart);
    const kwDuringRegime = i > 0 ? changePoints[i - 1].cumulativeKw : null;
    if (regimeMonths.length > 0 && kwDuringRegime) {
      const avgKwh = regimeMonths.reduce((s, m) => s + m.kwh, 0) / regimeMonths.length;
      regimes.push({
        fromMonth: regimeMonths[0].month,
        toMonth: regimeMonths[regimeMonths.length - 1].month,
        monthCount: regimeMonths.length,
        cumulativeKw: kwDuringRegime,
        avgMonthlyKwh: round1(avgKwh),
        kwhPerKwPerMonth: round1(avgKwh / kwDuringRegime),
      });
    }
    regimeStart = sortedMonths.findIndex((m) => boundaryMonth && m.month >= boundaryMonth);
    if (regimeStart === -1) break;
  }
  return regimes;
}

const DEFAULT_ASSET_LOG = [
  { id: 'asset_1', date: '2026-04-15', category: 'bundle', description: 'LuxPower SNA5K inverter + 6 solar panels + 2x Hubble AM-2 batteries (initial system)', quantity: 1, totalCost: 39000, capacityKwhEach: null, wattEach: null },
  { id: 'asset_2', date: '2026-08-01', category: 'battery', description: 'Hubble AM-2 116Ah 5.5kWh battery', quantity: 2, totalCost: 27000, capacityKwhEach: 5.5, wattEach: null },
  { id: 'asset_3', date: '2026-08-01', category: 'panel', description: 'JA Solar 620W solar panel (PV1 string)', quantity: 6, totalCost: 9540, capacityKwhEach: null, wattEach: 620 },
  { id: 'asset_4', date: '2026-08-01', category: 'cabling', description: 'Cabling, fuses, isolator and extra install labour for PV1 string', quantity: 1, totalCost: 3000, capacityKwhEach: null, wattEach: null },
];

const ASSET_CATEGORY_LABELS = { bundle: 'Bundle', inverter: 'Inverter', battery: 'Battery', panel: 'Panel', cabling: 'Cabling/labour', other: 'Other' };

function searchUrlFor(description) {
  return `https://www.google.com/search?q=${encodeURIComponent(description + ' price South Africa replacement')}`;
}

function downloadCsv(filename, rows) {
  const csv = rows.map((r) => r.map((c) => `"${String(c).replace(/"/g, '""')}"`).join(',')).join('\n');
  const blob = new Blob([csv], { type: 'text/csv' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

function cyclesAtDod(dod) {
  const clamped = Math.max(0.05, Math.min(1, dod));
  return CYCLE_CURVE_C / Math.pow(clamped, CYCLE_CURVE_N);
}

function computeBatteryHealth(batteryLogs, capacityKwh, installDateStr) {
  if (!batteryLogs || batteryLogs.length === 0 || !capacityKwh) return null;
  const sorted = [...batteryLogs].sort((a, b) => (a.date < b.date ? -1 : 1));
  const cumulativeDischargeKwh = sorted.reduce((s, d) => s + (d.dischargeKwh || 0), 0);
  const avgDailyDischarge = cumulativeDischargeKwh / sorted.length;
  const avgDod = Math.max(0.02, Math.min(1, avgDailyDischarge / capacityKwh));

  const lifetimeCyclesAtAvgDod = cyclesAtDod(avgDod);
  const equivalentCyclesUsed = cumulativeDischargeKwh / (capacityKwh * avgDod);
  const cyclesRemaining = Math.max(0, lifetimeCyclesAtAvgDod - equivalentCyclesUsed);
  const healthPct = Math.max(0, Math.min(100, 100 * (1 - equivalentCyclesUsed / lifetimeCyclesAtAvgDod)));

  const spanDays = Math.max(1, daysBetween(new Date(sorted[sorted.length - 1].date), new Date(sorted[0].date)));
  const cyclesPerYear = equivalentCyclesUsed / (spanDays / 365);
  const yearsRemainingByCycles = cyclesPerYear > 0.01 ? cyclesRemaining / cyclesPerYear : null;

  const installDate = installDateStr ? new Date(installDateStr) : new Date(sorted[0].date);
  const yearsSinceInstall = daysBetween(new Date(), installDate) / 365;
  const yearsRemainingByCalendar = Math.max(0, BATTERY_DESIGN_LIFE_YEARS - yearsSinceInstall);

  let yearsRemaining, bindingFactor;
  if (yearsRemainingByCycles === null || yearsRemainingByCalendar < yearsRemainingByCycles) {
    yearsRemaining = yearsRemainingByCalendar;
    bindingFactor = 'calendar age';
  } else {
    yearsRemaining = yearsRemainingByCycles;
    bindingFactor = 'cycle wear';
  }

  const estimatedReplacementDate = new Date(Date.now() + yearsRemaining * 365 * 86400000);

  return {
    daysLogged: sorted.length,
    cumulativeDischargeKwh: round1(cumulativeDischargeKwh),
    avgDod: round1(avgDod * 100),
    lifetimeCyclesAtAvgDod: Math.round(lifetimeCyclesAtAvgDod),
    equivalentCyclesUsed: round1(equivalentCyclesUsed),
    healthPct: round1(healthPct),
    yearsSinceInstall: round1(yearsSinceInstall),
    yearsRemaining: round1(yearsRemaining),
    bindingFactor,
    estimatedReplacementDate,
    spanDays,
  };
}

function cleaningRecommendation(lastCleaned, daysSinceRain) {
  if (!lastCleaned) {
    return { level: 'unknown', message: 'Set a last-cleaned date to get a recommendation.' };
  }
  const days = daysBetween(new Date(), new Date(lastCleaned));
  if (days > 90) {
    return { level: 'due', message: `${days} days since last clean - over 3 months is a reasonable ceiling regardless of rain. Worth cleaning soon.` };
  }
  if (days > 60 && daysSinceRain !== null && daysSinceRain > 14) {
    return { level: 'due', message: `${days} days since last clean and ${daysSinceRain} days since meaningful rain - dust has likely built up with nothing to wash it off.` };
  }
  if (daysSinceRain !== null && daysSinceRain > 21) {
    return { level: 'watch', message: `${daysSinceRain} days without meaningful rain - worth keeping an eye on output even though it's only been ${days} days since cleaning.` };
  }
  return { level: 'ok', message: `${days} days since last clean, ${daysSinceRain !== null ? daysSinceRain + ' days since rain' : 'rain data unavailable'} - no action needed yet.` };
}

const LUX_COLS = {
  time: 'Time',
  soc: 'SOC(%)',
  pv1: 'ePv1Day',
  pv2: 'ePv2Day',
  pv3: 'ePv3Day',
  chg: 'eChgDay',
  disChg: 'eDisChgDay',
  toGrid: 'eToGridDay',
  toUser: 'eToUserDay',
  load: 'pLoad',
};

function num(v) {
  const n = Number(v);
  return Number.isFinite(n) ? n : 0;
}

function inferCategory(pvKwh, capacityKw) {
  if (!capacityKw || capacityKw <= 0) {
    if (pvKwh >= 12) return 'Clear';
    if (pvKwh >= 6) return 'Overcast';
    return 'Rain';
  }
  const estimatedClear = capacityKw * 4.5;
  const ratio = pvKwh / estimatedClear;
  if (ratio >= 0.65) return 'Clear';
  if (ratio >= 0.32) return 'Overcast';
  return 'Rain';
}

// Parses one Luxpower-style workbook (xls/xlsx/csv). Each sheet is treated as one day of
// 5-10 minute interval readings. Returns per-day summaries plus per-hour load samples
// (hour -> array of instantaneous pLoad watt readings) for building a usage profile.
function parseLuxpowerWorkbook(arrayBuffer, capacityKw) {
  const wb = XLSX.read(arrayBuffer, { type: 'array', cellDates: false });
  const days = [];
  const hourlyWattSamples = Array.from({ length: 24 }, () => []);
  const hourlyPvKwh = Array(24).fill(0);

  wb.SheetNames.forEach((sheetName) => {
    const sheet = wb.Sheets[sheetName];
    const rows = XLSX.utils.sheet_to_json(sheet, { header: 1, raw: true, defval: null });
    if (!rows || rows.length < 2) return;
    const headers = rows[0].map((h) => (h == null ? '' : String(h).trim()));
    const idx = {};
    Object.entries(LUX_COLS).forEach(([key, label]) => {
      idx[key] = headers.indexOf(label);
    });
    if (idx.pv1 === -1 && idx.pv2 === -1 && idx.pv3 === -1) return;

    const dataRows = rows.slice(1).filter((r) => r && r.length);
    if (dataRows.length === 0) return;

    let pvMax = 0, chgMax = 0, disChgMax = 0, toGridMax = 0, toUserMax = 0;
    let firstTime = null;
    let prevPv = null;

    dataRows.forEach((r) => {
      const pv = num(r[idx.pv1]) + num(r[idx.pv2]) + num(r[idx.pv3]);
      if (pv > pvMax) pvMax = pv;
      if (idx.chg !== -1) chgMax = Math.max(chgMax, num(r[idx.chg]));
      if (idx.disChg !== -1) disChgMax = Math.max(disChgMax, num(r[idx.disChg]));
      if (idx.toGrid !== -1) toGridMax = Math.max(toGridMax, num(r[idx.toGrid]));
      if (idx.toUser !== -1) toUserMax = Math.max(toUserMax, num(r[idx.toUser]));

      if (idx.time !== -1 && r[idx.time]) {
        const t = String(r[idx.time]);
        if (!firstTime) firstTime = t;
        const match = t.match(/(\d{1,2}):(\d{2})/);
        const hour = match ? Math.min(23, Math.max(0, parseInt(match[1], 10))) : null;
        if (hour !== null && idx.load !== -1) {
          hourlyWattSamples[hour].push(num(r[idx.load]));
        }
        if (hour !== null && prevPv !== null) {
          const delta = pv - prevPv;
          if (delta > 0 && delta < 5) hourlyPvKwh[hour] += delta; // ignore resets/glitches
        }
      }
      prevPv = pv;
    });

    let date = /^\d{4}-\d{2}-\d{2}$/.test(sheetName) ? sheetName : null;
    if (!date && firstTime) {
      const dm = firstTime.match(/(\d{4})[/-](\d{2})[/-](\d{2})/);
      if (dm) date = `${dm[1]}-${dm[2]}-${dm[3]}`;
    }
    if (!date) return;

    const loadKwh = Math.max(0, pvMax + disChgMax + toUserMax - chgMax - toGridMax);
    const category = inferCategory(pvMax, capacityKw);

    days.push({
      date,
      pvKwh: round1(pvMax),
      loadKwh: round1(loadKwh),
      gridImportKwh: round1(toUserMax),
      gridExportKwh: round1(toGridMax),
      chgKwh: round1(chgMax),
      disChgKwh: round1(disChgMax),
      category,
      sampleCount: dataRows.length,
    });
  });

  return { days, hourlyWattSamples, hourlyPvKwh };
}

function readFileAsArrayBuffer(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = () => reject(new Error(`Could not read ${file.name}`));
    reader.readAsArrayBuffer(file);
  });
}

// Parses a monthly PV export ("Multi Column Chart Data" style: a Month column plus an
// E_pv_all(kWh)-style column). Works across sheets in case the export splits years.
// Parses a "Multi Column Chart Data" style Luxpower export with per-string monthly columns
// (E_pv1(kWh), E_pv2(kWh), ... - detected dynamically so it works with any number of strings).
// Also captures E_pv_all(kWh) as the combined total where present.
function parseMultiStringMonthlyWorkbook(arrayBuffer) {
  const wb = XLSX.read(arrayBuffer, { type: 'array', cellDates: false });
  const results = [];
  wb.SheetNames.forEach((sheetName) => {
    const sheet = wb.Sheets[sheetName];
    const rows = XLSX.utils.sheet_to_json(sheet, { header: 1, raw: true, defval: null });
    if (!rows || rows.length < 2) return;
    const headers = rows[0].map((h) => (h == null ? '' : String(h).trim()));
    const monthIdx = headers.findIndex((h) => /^month$/i.test(h));
    const allIdx = headers.findIndex((h) => /E_pv_all/i.test(h));
    const stringCols = [];
    headers.forEach((h, i) => {
      const m = h.match(/^E_pv(\d+)\s*\(kWh\)$/i);
      if (m) stringCols.push({ idx: i, key: 'pv' + m[1] });
    });
    if (monthIdx === -1 || stringCols.length === 0) return;
    rows.slice(1).forEach((r) => {
      if (!r || r[monthIdx] == null) return;
      const s = String(r[monthIdx]).trim();
      const m = s.match(/(\d{4})[-/](\d{1,2})/);
      if (!m) return;
      const monthKey = `${m[1]}-${String(Number(m[2])).padStart(2, '0')}`;
      const entry = { month: monthKey };
      stringCols.forEach((c) => {
        entry[c.key] = round1(num(r[c.idx]));
      });
      entry.total = allIdx !== -1 ? round1(num(r[allIdx])) : round1(stringCols.reduce((sum, c) => sum + entry[c.key], 0));
      results.push(entry);
    });
  });
  const byMonth = new Map();
  results.forEach((r) => byMonth.set(r.month, r));
  return Array.from(byMonth.values()).sort((a, b) => (a.month < b.month ? -1 : 1));
}

// Custom pull-to-refresh, rather than relying on the browser's own native overscroll - that
// native behaviour is exactly what was looking "strange": inconsistent inside an installed PWA
// or Home Assistant's own ingress iframe, sometimes not triggering at all, sometimes causing an
// abrupt full reload with no visual feedback beforehand. This tracks the gesture directly and
// shows real progress as you pull.
//
// Needs a native (non-passive) touchmove listener, not React's onTouchMove - modern browsers
// treat React's synthetic touch handlers as passive by default for scroll performance, which
// silently makes preventDefault() a no-op. Without suppressing the default here, the page would
// still show its own native bounce underneath this custom indicator - two conflicting pull
// gestures at once, which is worse than the original problem.
const PULL_TRIGGER_PX = 70;
const PULL_MAX_PX = 110;

function usePullToRefresh(containerRef) {
  const [pullDistance, setPullDistance] = useState(0);
  const [refreshing, setRefreshing] = useState(false);

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    let startY = null;
    let tracking = false;

    function onTouchStart(e) {
      if (window.scrollY > 0 || refreshing) {
        tracking = false;
        return;
      }
      startY = e.touches[0].clientY;
      tracking = true;
    }

    function onTouchMove(e) {
      if (!tracking || startY === null) return;
      const delta = e.touches[0].clientY - startY;
      if (delta <= 0 || window.scrollY > 0) {
        tracking = false;
        setPullDistance(0);
        return;
      }
      // Resistance curve - pulling twice as far only gets you partway further, so it never
      // feels like it's fighting your finger, and never grows unbounded.
      const resisted = Math.min(delta * 0.4, PULL_MAX_PX);
      setPullDistance(resisted);
      e.preventDefault();
    }

    function onTouchEnd() {
      if (!tracking) return;
      tracking = false;
      if (pullDistance >= PULL_TRIGGER_PX) {
        setRefreshing(true);
        setPullDistance(PULL_TRIGGER_PX);
        setTimeout(() => window.location.reload(), 400); // brief pause so the spinner is actually visible, not just a flash
      } else {
        setPullDistance(0);
      }
      startY = null;
    }

    el.addEventListener('touchstart', onTouchStart, { passive: true });
    el.addEventListener('touchmove', onTouchMove, { passive: false });
    el.addEventListener('touchend', onTouchEnd, { passive: true });
    return () => {
      el.removeEventListener('touchstart', onTouchStart);
      el.removeEventListener('touchmove', onTouchMove);
      el.removeEventListener('touchend', onTouchEnd);
    };
  }, [containerRef, pullDistance, refreshing]);

  return { pullDistance, refreshing };
}

export default function PowerDashboard() {
  const pullContainerRef = useRef(null);
  const { pullDistance, refreshing } = usePullToRefresh(pullContainerRef);
  const [theme, setTheme] = useState('dark');
  const [useLiveHa, setUseLiveHa] = useState(false);
  const [haSetupDone, setHaSetupDone] = useState(false);
  const [haPrefix, setHaPrefix] = useState('luxpower_inverter');
  const [haConfig, setHaConfig] = useState({
    batterySoc: '', pv1Power: '', pv2Power: '', pvTotalPower: '', loadPower: '',
    batteryChargePower: '', batteryDischargePower: '', gridImportPower: '', gridExportPower: '', pvTodayTotal: '',
  });
  const [haStatus, setHaStatus] = useState({ lastFetch: null, error: '' });
  const [inverterModel, setInverterModel] = useState(null);
  const [inverterModelLoading, setInverterModelLoading] = useState(false);
  const [liveData, setLiveData] = useState({});
  const [soc, setSoc] = useState(50);
  const [rainDay, setRainDay] = useState(false);
  const [appliances, setAppliances] = useState(DEFAULT_APPLIANCES);
  const [selected, setSelected] = useState({});
  const [loaded, setLoaded] = useState(false);
  const [now, setNow] = useState(new Date());
  const [location, setLocation] = useState(FALLBACK_LOCATION);
  useEffect(() => {
    fetch('api/location')
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => { if (d && typeof d.lat === 'number' && typeof d.lon === 'number') setLocation({ lat: d.lat, lon: d.lon }); })
      .catch(() => {});
  }, []);
  const [settings, setSettings] = useState(DEFAULT_SETTINGS);
  const [extraSensorValues, setExtraSensorValues] = useState({ networkTraffic: null, phWater: null, gasBraaiTemp: null });
  const [solar, setSolar] = useState(DEFAULT_SOLAR);
  const [daysSinceRain, setDaysSinceRain] = useState(7);
  const [newLoadName, setNewLoadName] = useState('');
  const [newLoadKwh, setNewLoadKwh] = useState('');
  const [newLoadIcon, setNewLoadIcon] = useState('zap');
  const [switchEntities, setSwitchEntities] = useState([]);
  const [sensorEntities, setSensorEntities] = useState([]);
  const [detectedDevices, setDetectedDevices] = useState([]);
  const [selectedDetected, setSelectedDetected] = useState({});

  const [lightEntities, setLightEntities] = useState([]);
  const [automationRules, setAutomationRules] = useState([]);
  const [newRule, setNewRule] = useState({
    name: '', enabled: true, triggerType: 'batteryBelow', triggerValue: '50',
    action: 'turnOn', targetEntities: [], warningDurationMin: '5',
    applianceKey: '', dailyCapKwh: '3', excessOverrideWatts: '200', batterySafetyFloorPct: '30',
    batteryAbovePct: '50', excessThresholdWatts: '300', notifyOnTrigger: false, earliestOnTime: '',
  });
  const [newArrayName, setNewArrayName] = useState('');
  const [newArrayCount, setNewArrayCount] = useState('');
  const [newArrayWatt, setNewArrayWatt] = useState('');
  const [manualForecast, setManualForecast] = useState([
    { label: 'Today', category: 'Clear' },
    { label: 'Tomorrow', category: 'Clear' },
    { label: 'Day 3', category: 'Overcast' },
    { label: 'Day 4', category: 'Clear' },
  ]);
  const [newArrayString, setNewArrayString] = useState('');
  const [weatherForecastStatus, setWeatherForecastStatus] = useState({ fetched: null, error: null });

  const [yieldedToday, setYieldedToday] = useState('');
  const [generationHistory, setGenerationHistory] = useState([]);
  const [logKwhInput, setLogKwhInput] = useState('');
  const [logDateInput, setLogDateInput] = useState(() => new Date().toISOString().slice(0, 10));
  const [logCategoryInput, setLogCategoryInput] = useState('Clear');
  const [cookMeal, setCookMeal] = useState('ribs');
  const [cookStartTime, setCookStartTime] = useState(() => {
    const d = new Date();
    return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
  });
  const [importing, setImporting] = useState(false);
  const [importError, setImportError] = useState('');
  const [importSummary, setImportSummary] = useState([]);
  const [hourlyWattSum, setHourlyWattSum] = useState(() => Array(24).fill(0));
  const [hourlyWattCount, setHourlyWattCount] = useState(() => Array(24).fill(0));
  const [profileDayCount, setProfileDayCount] = useState(0);
  const [hourlyPvSum, setHourlyPvSum] = useState(() => Array(24).fill(0));
  const [liveHourlyUsage, setLiveHourlyUsage] = useState(null);
  const [backfillMonth, setBackfillMonth] = useState('');
  const [backfillPv1, setBackfillPv1] = useState('');
  const [backfillPv2, setBackfillPv2] = useState('');
  const [backfillGridKwh, setBackfillGridKwh] = useState('');
  const [webhookStatus, setWebhookStatus] = useState({});
  const [monthlyGeneration, setMonthlyGeneration] = useState([]);
  const [batteryLogs, setBatteryLogs] = useState([]);
  const [batteryInstallDate, setBatteryInstallDate] = useState('2026-08-18');
  const [assetLog, setAssetLog] = useState(DEFAULT_ASSET_LOG);
  const [newAsset, setNewAsset] = useState({ date: '', category: 'battery', description: '', quantity: '1', totalCost: '', capacityKwhEach: '', wattEach: '' });
  const [expansionKw, setExpansionKw] = useState('');
  const [pvViewMode, setPvViewMode] = useState('combined');
  const [eskomToken, setEskomToken] = useState('');
  const [eskomAreaId, setEskomAreaId] = useState('');
  const [eskomAreaName, setEskomAreaName] = useState('');
  const [eskomSearchText, setEskomSearchText] = useState('');
  const [eskomSearchResults, setEskomSearchResults] = useState([]);
  const [eskomStatus, setEskomStatus] = useState(null);
  const [notifyService, setNotifyServiceState] = useState('');
  const [notifyServiceOptions, setNotifyServiceOptions] = useState([]);
  const [solarNotifyThresholdWatts, setSolarNotifyThresholdWatts] = useState('');
  const [voltageNotifyThresholdV, setVoltageNotifyThresholdV] = useState('');
  const [batteryTempHistory, setBatteryTempHistory] = useState({});
  const [dailyUsage, setDailyUsage] = useState({ history: {}, today: null });
  const [clippingData, setClippingData] = useState({ history: {}, today: null });
  const [eventLog, setEventLog] = useState([]);
  const [voltagePvHistory, setVoltagePvHistory] = useState([]);
  const [applianceEnergy, setApplianceEnergy] = useState({ today: {}, history: {} });
  const [trackedEntities, setTrackedEntities] = useState({});
  const [batteryPctDaily, setBatteryPctDaily] = useState({ today: null, history: {} });
  const [energyViewMode, setEnergyViewMode] = useState('mine'); // 'mine' | 'ha'
  const [gridImportData, setGridImportData] = useState({ today: null, last30DaysKwh: null });
  const [haSourcedEnergy, setHaSourcedEnergy] = useState({});
  const [haBackfillDays, setHaBackfillDays] = useState('30');
  const [haBackfillPreview, setHaBackfillPreview] = useState({}); // { [entityKey]: { days, loading, error } }
  const [newTrackedLabel, setNewTrackedLabel] = useState('');
  const [newTrackedEntity, setNewTrackedEntity] = useState('');
  const [autoDetectPreview, setAutoDetectPreview] = useState(null); // null = not open; array once run
  const [trackedSearchFilter, setTrackedSearchFilter] = useState('');
  const [trackedSelected, setTrackedSelected] = useState({}); // { [key]: true } for bulk-remove
  const [powerFlowData, setPowerFlowData] = useState({ today: null, history: {} });
  const [peakMonthOffset, setPeakMonthOffset] = useState(0); // 0 = current month, -1 = previous, etc.
  const [generatorPowerEntity, setGeneratorPowerEntity] = useState('');
  const [defaultPricePerLitre, setDefaultPricePerLitre] = useState('');
  const [generatorLog, setGeneratorLog] = useState([]);
  const [generatorFormValues, setGeneratorFormValues] = useState({});
  const [manualGenEntry, setManualGenEntry] = useState({ litres: '', pricePerLitre: '', kwh: '', runtimeHours: '' });
  const [todayTempPeak, setTodayTempPeak] = useState(null);
  const [backupStatus, setBackupStatus] = useState('');
  const [activeTab, setActiveTab] = useState('overview');
  const [apiKey, setApiKey] = useState(null);
  const [directAccessStatus, setDirectAccessStatus] = useState('loading');
  const [directAccessPasswordSet, setDirectAccessPasswordSet] = useState(false);
  const [newDirectPassword, setNewDirectPassword] = useState('');
  const [confirmDirectPassword, setConfirmDirectPassword] = useState('');
  const [directPasswordError, setDirectPasswordError] = useState('');
  const [showDirectUrl, setShowDirectUrl] = useState(false);
  const [efficiencyUpliftPct, setEfficiencyUpliftPct] = useState('0');
  const [monthlyPvByString, setMonthlyPvByString] = useState([]);
  const [capturedPvLog, setCapturedPvLog] = useState({});
  const [stringImporting, setStringImporting] = useState(false);
  const [stringImportError, setStringImportError] = useState('');
  const [roiSettings, setRoiSettings] = useState({
    systemCost: 0,
    currency: 'R',
    tariff: 3.0,
    feedInRate: 0,
    selfConsumptionPct: 90,
    installMonth: '',
  });

  const C = theme === 'light' ? LIGHT_COLORS : DARK_COLORS;

  useEffect(() => {
    const t = setInterval(() => setNow(new Date()), 60000);
    return () => clearInterval(t);
  }, []);

  useEffect(() => {
    async function load() {
      try {
        const res = await storage.get('appliance-estimates');
        if (res && res.value) {
          const saved = JSON.parse(res.value);
          const merged = {};
          Object.keys(saved).forEach((k) => {
            const base = DEFAULT_APPLIANCES[k];
            merged[k] = base ? { ...base, ...saved[k], label: saved[k].label || base.label, icon: saved[k].icon || base.icon } : saved[k];
          });
          setAppliances(merged);
        }
      } catch (e) {}
      try {
        const tres = await storage.get('tracked-entities');
        if (tres && tres.value) setTrackedEntities(JSON.parse(tres.value));
      } catch (e) {}
      try {
        const res2 = await storage.get('last-soc');
        if (res2 && res2.value) setSoc(Number(res2.value));
      } catch (e) {}
      try {
        const res3 = await storage.get('system-settings');
        if (res3 && res3.value) setSettings({ ...DEFAULT_SETTINGS, ...JSON.parse(res3.value) });
      } catch (e) {}
      try {
        const res4 = await storage.get('solar-setup');
        if (res4 && res4.value) setSolar({ ...DEFAULT_SOLAR, ...JSON.parse(res4.value) });
      } catch (e) {}
      try {
        const res5 = await storage.get('weather-manual');
        if (res5 && res5.value) {
          const w = JSON.parse(res5.value);
          if (w.manualForecast) setManualForecast(w.manualForecast);
          if (typeof w.daysSinceRain === 'number') setDaysSinceRain(w.daysSinceRain);
        }
      } catch (e) {}
      try {
        const res6 = await storage.get('generation-history');
        if (res6 && res6.value) setGenerationHistory(JSON.parse(res6.value));
      } catch (e) {}
      try {
        const res7 = await storage.get('theme-pref');
        if (res7 && res7.value) setTheme(res7.value);
      } catch (e) {}
      try {
        const resPvMode = await storage.get('pv-view-mode');
        if (resPvMode && resPvMode.value) setPvViewMode(resPvMode.value);
      } catch (e) {}
      try {
        const resTab = await storage.get('active-tab');
        if (resTab && resTab.value) setActiveTab(resTab.value);
      } catch (e) {}
      try {
        const resTok = await storage.get('eskom-token');
        if (resTok && resTok.value) setEskomToken(resTok.value);
        const resArea = await storage.get('eskom-area-id');
        if (resArea && resArea.value) setEskomAreaId(resArea.value);
        const resAreaName = await storage.get('eskom-area-name');
        if (resAreaName && resAreaName.value) setEskomAreaName(resAreaName.value);
      } catch (e) {}
      try {
        const resNotify = await storage.get('notify-service');
        if (resNotify && resNotify.value) setNotifyServiceState(resNotify.value);
      } catch (e) {}
      try {
        const resSolarThreshold = await storage.get('solar-notify-threshold-watts');
        if (resSolarThreshold && resSolarThreshold.value) setSolarNotifyThresholdWatts(resSolarThreshold.value);
      } catch (e) {}
      try {
        const resVoltageThreshold = await storage.get('voltage-notify-threshold-v');
        if (resVoltageThreshold && resVoltageThreshold.value) setVoltageNotifyThresholdV(resVoltageThreshold.value);
      } catch (e) {}
      try {
        const resHa = await storage.get('ha-live-config');
        if (resHa && resHa.value) {
          const h = JSON.parse(resHa.value);
          if (h.haConfig) setHaConfig(h.haConfig);
          if (typeof h.useLiveHa === 'boolean') setUseLiveHa(h.useLiveHa);
          if (typeof h.haSetupDone === 'boolean') setHaSetupDone(h.haSetupDone);
          if (h.haPrefix) setHaPrefix(h.haPrefix);
        }
      } catch (e) {}
      try {
        const res8 = await storage.get('usage-profile');
        if (res8 && res8.value) {
          const p = JSON.parse(res8.value);
          if (Array.isArray(p.hourlyWattSum)) setHourlyWattSum(p.hourlyWattSum);
          if (Array.isArray(p.hourlyWattCount)) setHourlyWattCount(p.hourlyWattCount);
          if (typeof p.profileDayCount === 'number') setProfileDayCount(p.profileDayCount);
          if (Array.isArray(p.hourlyPvSum)) setHourlyPvSum(p.hourlyPvSum);
        }
      } catch (e) {}
      try {
        const res9 = await storage.get('monthly-pv-generation');
        if (res9 && res9.value) setMonthlyGeneration(JSON.parse(res9.value));
      } catch (e) {}
      try {
        const res11 = await storage.get('battery-cycle-log');
        if (res11 && res11.value) {
          const b = JSON.parse(res11.value);
          if (Array.isArray(b.logs)) setBatteryLogs(b.logs);
          if (b.installDate) setBatteryInstallDate(b.installDate);
        }
      } catch (e) {}
      try {
        const res12 = await storage.get('asset-log');
        if (res12 && res12.value) setAssetLog(JSON.parse(res12.value));
      } catch (e) {}
      try {
        const resRules = await storage.get('automation-rules');
        if (resRules && resRules.value) {
          const parsed = JSON.parse(resRules.value);
          if (Array.isArray(parsed.rules)) setAutomationRules(parsed.rules);
        }
      } catch (e) {}
      try {
        const res10 = await storage.get('roi-settings');
        if (res10 && res10.value) setRoiSettings((prev) => ({ ...prev, ...JSON.parse(res10.value) }));
      } catch (e) {}
      try {
        const res13 = await storage.get('monthly-pv-by-string');
        if (res13 && res13.value) setMonthlyPvByString(JSON.parse(res13.value));
      } catch (e) {}
      setLoaded(true);
    }
    load();
  }, []);

  useEffect(() => {
    if (!loaded) return;
    storage.set('appliance-estimates', JSON.stringify(appliances)).catch(() => {});
  }, [appliances, loaded]);

  useEffect(() => {
    if (!loaded) return;
    storage.set('tracked-entities', JSON.stringify(trackedEntities)).catch(() => {});
  }, [trackedEntities, loaded]);

  function addTrackedEntity() {
    if (!newTrackedLabel.trim() || !newTrackedEntity.trim()) return;
    const key = 'tracked_' + Date.now();
    setTrackedEntities((prev) => ({ ...prev, [key]: { label: newTrackedLabel.trim(), powerEntity: newTrackedEntity.trim() } }));
    setNewTrackedLabel('');
    setNewTrackedEntity('');
  }

  // Finds candidates and shows them for review first - the previous version added every match
  // silently, which is exactly how inverter-internal registers (PV1/PV2/EPS/Generator/Grid energy
  // counters, none of them an individual appliance) ended up mixed in with real ones. Nothing is
  // added until the person explicitly confirms which matches they actually want.
  function runAutoDetectPreview() {
    const alreadyTracked = new Set([
      ...Object.values(appliances).map((a) => a.powerEntity).filter(Boolean),
      ...Object.values(trackedEntities).map((t) => t.powerEntity).filter(Boolean),
    ]);
    const matches = sensorEntities
      .filter((s) => s.entity_id.toLowerCase().includes('energy') && !alreadyTracked.has(s.entity_id))
      .map((s) => ({ entity_id: s.entity_id, friendly_name: s.friendly_name, selected: true }));
    setAutoDetectPreview(matches);
  }
  function toggleAutoDetectMatch(entityId) {
    setAutoDetectPreview((prev) => prev.map((m) => (m.entity_id === entityId ? { ...m, selected: !m.selected } : m)));
  }
  function confirmAutoDetectAdd() {
    const chosen = (autoDetectPreview || []).filter((m) => m.selected);
    if (chosen.length > 0) {
      setTrackedEntities((prev) => {
        const next = { ...prev };
        chosen.forEach((m, i) => {
          next[`tracked_auto_${Date.now()}_${i}`] = { label: m.friendly_name, powerEntity: m.entity_id };
        });
        return next;
      });
    }
    setAutoDetectPreview(null);
  }

  function toggleTrackedSelected(key) {
    setTrackedSelected((prev) => ({ ...prev, [key]: !prev[key] }));
  }
  function removeSelectedTrackedEntities() {
    const keysToRemove = Object.keys(trackedSelected).filter((k) => trackedSelected[k]);
    if (keysToRemove.length === 0) return;
    setTrackedEntities((prev) => {
      const next = { ...prev };
      keysToRemove.forEach((k) => delete next[k]);
      return next;
    });
    setTrackedSelected({});
  }

  function removeTrackedEntity(key) {
    setTrackedEntities((prev) => {
      const next = { ...prev };
      delete next[key];
      return next;
    });
  }

  useEffect(() => {
    if (!loaded) return;
    storage.set('last-soc', String(soc)).catch(() => {});
  }, [soc, loaded]);

  useEffect(() => {
    if (!loaded) return;
    storage.set('system-settings', JSON.stringify(settings)).catch(() => {});
  }, [settings, loaded]);

  useEffect(() => {
    if (!loaded) return;
    storage.set('solar-setup', JSON.stringify(solar)).catch(() => {});
  }, [solar, loaded]);

  useEffect(() => {
    if (!loaded) return;
    storage.set('weather-manual', JSON.stringify({ manualForecast, daysSinceRain })).catch(() => {});
  }, [manualForecast, daysSinceRain, loaded]);

  useEffect(() => {
    if (!loaded) return;
    storage.set('generation-history', JSON.stringify(generationHistory)).catch(() => {});
  }, [generationHistory, loaded]);

  useEffect(() => {
    if (!loaded) return;
    storage.set('theme-pref', theme).catch(() => {});
  }, [theme, loaded]);

  useEffect(() => {
    if (!loaded) return;
    storage.set('pv-view-mode', pvViewMode).catch(() => {});
  }, [pvViewMode, loaded]);

  useEffect(() => {
    if (!loaded) return;
    storage.set('active-tab', activeTab).catch(() => {});
  }, [activeTab, loaded]);

  useEffect(() => {
    if (!loaded) return;
    storage.set('eskom-token', eskomToken).catch(() => {});
  }, [eskomToken, loaded]);

  useEffect(() => {
    if (!loaded) return;
    storage.set('eskom-area-id', eskomAreaId).catch(() => {});
    storage.set('eskom-area-name', eskomAreaName).catch(() => {});
  }, [eskomAreaId, eskomAreaName, loaded]);

  useEffect(() => {
    if (!loaded) return;
    storage.set('notify-service', notifyService).catch(() => {});
  }, [notifyService, loaded]);

  useEffect(() => {
    if (!loaded) return;
    storage.set('solar-notify-threshold-watts', solarNotifyThresholdWatts).catch(() => {});
  }, [solarNotifyThresholdWatts, loaded]);

  useEffect(() => {
    if (!loaded) return;
    storage.set('voltage-notify-threshold-v', voltageNotifyThresholdV).catch(() => {});
  }, [voltageNotifyThresholdV, loaded]);

  useEffect(() => {
    if (!loaded) return;
    storage.set('ha-live-config', JSON.stringify({ haConfig, useLiveHa, haSetupDone, haPrefix })).catch(() => {});
  }, [haConfig, useLiveHa, haSetupDone, haPrefix, loaded]);

  // Polls every configured Luxpower entity every 20s while live mode is on, updating SOC,
  // today's yield, and the full live-wattage picture automatically instead of manual entry.
  // Silently does nothing if an entity ID is blank or the fetch fails - manual entry always
  // still works as a fallback either way, nothing is forced.
  useEffect(() => {
    if (!useLiveHa) return;
    let cancelled = false;
    const keys = Object.keys(HA_ENTITY_SUFFIXES);
    async function poll() {
      const results = await Promise.all(keys.map((key) => fetchHaEntity(haConfig[key])));
      if (cancelled) return;
      const parsed = {};
      let anyFetched = false;
      keys.forEach((key, i) => {
        const r = results[i];
        if (key === 'gridConnected') {
          if (r && (r.state === 'on' || r.state === 'off')) {
            parsed[key] = r.state === 'on';
            anyFetched = true;
          } else {
            parsed[key] = null;
          }
        } else if (r && r.state != null && !isNaN(Number(r.state))) {
          parsed[key] = Number(r.state);
          anyFetched = true;
        } else {
          parsed[key] = null;
        }
      });
      setLiveData(parsed);
      if (parsed.batterySoc !== null) setSoc(parsed.batterySoc);
      if (parsed.pvTodayTotal !== null) setYieldedToday(String(parsed.pvTodayTotal));
      setHaStatus({
        lastFetch: new Date(),
        error: anyFetched ? '' : 'Could not reach configured entities - check the entity IDs and that this add-on has been restarted since enabling homeassistant_api.',
      });
    }
    poll();
    const interval = setInterval(poll, 20000);
    return () => {
      cancelled = true;
      clearInterval(interval);
    };
  }, [useLiveHa, haConfig]);

  // Inverter model detection - checked once automatically when live mode is active and set up,
  // not on every poll cycle, since a device's model doesn't change at runtime. The "Re-check"
  // button lets it be run again on demand (e.g. after swapping hardware).
  useEffect(() => {
    if (!useLiveHa || !haSetupDone || inverterModel) return;
    fetchInverterModel(false);
  }, [useLiveHa, haSetupDone]);

  // Extra single-sensor cards (network traffic, pH, gas braai temp) - each entity is user-picked
  // rather than auto-detected, and only fetched at all once an entity ID has actually been set.
  useEffect(() => {
    if (!useLiveHa) return;
    let cancelled = false;
    async function pollExtraSensors() {
      const [net, ph, braai] = await Promise.all([
        fetchHaEntity(settings.networkTrafficEntity),
        fetchHaEntity(settings.phWaterEntity),
        fetchHaEntity(settings.gasBraaiTempEntity),
      ]);
      if (cancelled) return;
      setExtraSensorValues({
        networkTraffic: net ? { state: net.state, unit: net.attributes && net.attributes.unit_of_measurement } : null,
        phWater: ph ? { state: ph.state, unit: ph.attributes && ph.attributes.unit_of_measurement } : null,
        gasBraaiTemp: braai ? { state: braai.state, unit: braai.attributes && braai.attributes.unit_of_measurement } : null,
      });
    }
    pollExtraSensors();
    const interval = setInterval(pollExtraSensors, 20000);
    return () => {
      cancelled = true;
      clearInterval(interval);
    };
  }, [useLiveHa, settings.networkTrafficEntity, settings.phWaterEntity, settings.gasBraaiTempEntity]);

  // Fetches the backend's auto-captured per-string daily log (built server-side, independent of
  // whether this tab is even open) - refreshed on load and every 10 minutes so a newly-completed
  // day shows up in the string chart without needing a manual reload.
  useEffect(() => {
    let cancelled = false;
    async function fetchCapturedLog() {
      try {
        const res = await fetch('api/daily-capture-log');
        if (!res.ok || cancelled) return;
        const data = await res.json();
        if (!cancelled) setCapturedPvLog(data);
      } catch (e) {}
    }
    fetchCapturedLog();
    const interval = setInterval(fetchCapturedLog, 10 * 60 * 1000);
    return () => {
      cancelled = true;
      clearInterval(interval);
    };
  }, []);

  // Fetches the backend's battery temperature peak history - same refresh cadence as the
  // generation log above, for the same reason (a newly-completed day's peak shows up without
  // needing a manual reload).
  useEffect(() => {
    let cancelled = false;
    async function fetchTempHistory() {
      try {
        const res = await fetch('api/battery-temp-history');
        if (!res.ok || cancelled) return;
        const data = await res.json();
        if (!cancelled) {
          setBatteryTempHistory(data.history || {});
          setTodayTempPeak(data.today || null);
        }
      } catch (e) {}
    }
    fetchTempHistory();
    const interval = setInterval(fetchTempHistory, 10 * 60 * 1000);
    return () => {
      cancelled = true;
      clearInterval(interval);
    };
  }, []);

  // Daily load usage + wasted-solar (excess generated while the battery was already full)
  // history - same 10-min cadence as the temp history above, same reason.
  useEffect(() => {
    let cancelled = false;
    async function fetchDailyUsage() {
      try {
        const res = await fetch('api/daily-usage');
        if (!res.ok || cancelled) return;
        const data = await res.json();
        if (!cancelled) setDailyUsage({ history: data.history || {}, today: data.today || null });
      } catch (e) {}
    }
    fetchDailyUsage();
    const interval = setInterval(fetchDailyUsage, 10 * 60 * 1000);
    return () => {
      cancelled = true;
      clearInterval(interval);
    };
  }, []);

  // Clipping history - same cadence and reasoning as the daily usage fetch above.
  useEffect(() => {
    let cancelled = false;
    async function fetchClippingData() {
      try {
        const res = await fetch('api/clipping-history');
        if (!res.ok || cancelled) return;
        const data = await res.json();
        if (!cancelled) setClippingData({ history: data.history || {}, today: data.today || null });
      } catch (e) {}
    }
    fetchClippingData();
    const interval = setInterval(fetchClippingData, 10 * 60 * 1000);
    return () => {
      cancelled = true;
      clearInterval(interval);
    };
  }, []);

  // Event log (faults/warnings becoming active or clearing, notifications sent, detected
  // spikes) - same 10-min cadence as the other historical fetches above.
  useEffect(() => {
    let cancelled = false;
    async function fetchEventLog() {
      try {
        const res = await fetch('api/event-log');
        if (!res.ok || cancelled) return;
        const data = await res.json();
        if (!cancelled) setEventLog(data || []);
      } catch (e) {}
    }
    fetchEventLog();
    const interval = setInterval(fetchEventLog, 10 * 60 * 1000);
    return () => {
      cancelled = true;
      clearInterval(interval);
    };
  }, []);

  // Voltage/PV rolling time series, same cadence.
  useEffect(() => {
    let cancelled = false;
    async function fetchVoltagePvHistory() {
      try {
        const res = await fetch('api/voltage-pv-history');
        if (!res.ok || cancelled) return;
        const data = await res.json();
        if (!cancelled) setVoltagePvHistory(data || []);
      } catch (e) {}
    }
    fetchVoltagePvHistory();
    const interval = setInterval(fetchVoltagePvHistory, 10 * 60 * 1000);
    return () => {
      cancelled = true;
      clearInterval(interval);
    };
  }, []);

  // Per-appliance daily kWh - today's running totals plus committed history, same cadence.
  useEffect(() => {
    let cancelled = false;
    async function fetchApplianceEnergy() {
      try {
        const res = await fetch('api/appliance-daily-energy');
        if (!res.ok || cancelled) return;
        const data = await res.json();
        if (!cancelled) setApplianceEnergy({ today: data.today || {}, history: data.history || {} });
      } catch (e) {}
    }
    fetchApplianceEnergy();
    const interval = setInterval(fetchApplianceEnergy, 10 * 60 * 1000);
    return () => {
      cancelled = true;
      clearInterval(interval);
    };
  }, []);

  useEffect(() => {
    (async () => {
      try {
        const res = await storage.get('generator-config');
        if (res && res.value) {
          const cfg = JSON.parse(res.value);
          setGeneratorPowerEntity(cfg.powerEntity || '');
          setDefaultPricePerLitre(cfg.defaultPricePerLitre || '');
        }
      } catch (e) {}
    })();
  }, []);

  useEffect(() => {
    if (!loaded) return;
    storage.set('generator-config', JSON.stringify({ powerEntity: generatorPowerEntity, defaultPricePerLitre })).catch(() => {});
  }, [generatorPowerEntity, defaultPricePerLitre, loaded]);

  // Generator log - pending sessions awaiting litres/price, plus completed entries. 2-min
  // cadence - a new pending session only appears once the generator has actually stopped, so
  // there's no benefit to polling as fast as the live data above.
  useEffect(() => {
    let cancelled = false;
    async function fetchGeneratorLog() {
      try {
        const res = await fetch('api/generator-log');
        if (!res.ok || cancelled) return;
        setGeneratorLog(await res.json());
      } catch (e) {}
    }
    fetchGeneratorLog();
    const interval = setInterval(fetchGeneratorLog, 2 * 60 * 1000);
    return () => {
      cancelled = true;
      clearInterval(interval);
    };
  }, []);

  // Daily battery % dropped-to/ended-at - 10 min cadence, matching the backend's own sampling.
  useEffect(() => {
    let cancelled = false;
    async function fetchBatteryPctDaily() {
      try {
        const res = await fetch('api/battery-pct-history');
        if (!res.ok || cancelled) return;
        const data = await res.json();
        if (!cancelled) setBatteryPctDaily({ today: data.today || null, history: data.history || {} });
      } catch (e) {}
    }
    fetchBatteryPctDaily();
    const interval = setInterval(fetchBatteryPctDaily, 10 * 60 * 1000);
    return () => {
      cancelled = true;
      clearInterval(interval);
    };
  }, []);

  // Grid import, last 30 days.
  useEffect(() => {
    let cancelled = false;
    async function fetchGridImport() {
      try {
        const res = await fetch('api/grid-import-history');
        if (!res.ok || cancelled) return;
        const data = await res.json();
        if (!cancelled) setGridImportData({ today: data.today || null, last30DaysKwh: data.last30DaysKwh });
      } catch (e) {}
    }
    fetchGridImport();
    const interval = setInterval(fetchGridImport, 10 * 60 * 1000);
    return () => {
      cancelled = true;
      clearInterval(interval);
    };
  }, []);

  // Daily battery usage, solar-direct usage, and peak load.
  useEffect(() => {
    let cancelled = false;
    async function fetchPowerFlow() {
      try {
        const res = await fetch('api/power-flow-history');
        if (!res.ok || cancelled) return;
        const data = await res.json();
        if (!cancelled) setPowerFlowData({ today: data.today || null, history: data.history || {} });
      } catch (e) {}
    }
    fetchPowerFlow();
    const interval = setInterval(fetchPowerFlow, 10 * 60 * 1000);
    return () => {
      cancelled = true;
      clearInterval(interval);
    };
  }, []);

  // HA-sourced energy history - kept entirely separate from the app's own appliance-energy
  // tracking, never merged; this is just the "Home Assistant's history" view's data source.
  useEffect(() => {
    let cancelled = false;
    async function fetchHaSourcedEnergy() {
      try {
        const res = await fetch('api/ha-sourced-energy-history');
        if (!res.ok || cancelled) return;
        setHaSourcedEnergy(await res.json());
      } catch (e) {}
    }
    fetchHaSourcedEnergy();
    const interval = setInterval(fetchHaSourcedEnergy, 5 * 60 * 1000);
    return () => {
      cancelled = true;
      clearInterval(interval);
    };
  }, []);

  async function previewHaBackfill(entityKey, haEntityId) {
    setHaBackfillPreview((prev) => ({ ...prev, [entityKey]: { loading: true } }));
    try {
      const res = await fetch('api/ha-energy-backfill/preview', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ haEntityId, days: Number(haBackfillDays) || 30 }),
      });
      const data = await res.json();
      if (!res.ok || data.error) {
        setHaBackfillPreview((prev) => ({ ...prev, [entityKey]: { error: data.error || 'Preview failed.' } }));
        return;
      }
      setHaBackfillPreview((prev) => ({ ...prev, [entityKey]: { days: data.days } }));
    } catch (e) {
      setHaBackfillPreview((prev) => ({ ...prev, [entityKey]: { error: 'Preview failed.' } }));
    }
  }

  async function commitHaBackfill(entityKey) {
    const preview = haBackfillPreview[entityKey];
    if (!preview || !preview.days) return;
    try {
      const res = await fetch('api/ha-energy-backfill/commit', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ entityKey, days: preview.days }),
      });
      if (res.ok) {
        setHaBackfillPreview((prev) => {
          const next = { ...prev };
          delete next[entityKey];
          return next;
        });
        const refreshed = await fetch('api/ha-sourced-energy-history');
        if (refreshed.ok) setHaSourcedEnergy(await refreshed.json());
      }
    } catch (e) {}
  }

  // Auto-fills the 4-day forecast from a real weather API - this only ever needed manual
  // entry because the original sandboxed environment blocked outbound calls; that limitation
  // is gone now, so there's no reason to keep typing this in by hand. Independent of the HA
  // connection entirely - only needs internet, which the backend always has. Still editable
  // per-day afterward if you want to override a specific day for any reason.
  useEffect(() => {
    let cancelled = false;
    async function fetchForecast() {
      try {
        const res = await fetch('api/weather-forecast');
        if (!res.ok || cancelled) return;
        const data = await res.json();
        setWeatherForecastStatus({ fetched: data.fetched, error: data.error });
        if (Array.isArray(data.days) && data.days.length > 0) {
          setManualForecast((prev) => prev.map((day, i) => (data.days[i] ? { ...day, category: data.days[i].category } : day)));
        }
      } catch (e) {}
    }
    fetchForecast();
    const interval = setInterval(fetchForecast, 3 * 60 * 60 * 1000);
    return () => {
      cancelled = true;
      clearInterval(interval);
    };
  }, []);

  // Fetches available notify.* targets (e.g. your phone's mobile_app entry) so this can be
  // picked from a real list rather than typed blind - only meaningful once live HA access
  // is on, since it needs the same backend proxy as everything else live.
  useEffect(() => {
    if (!useLiveHa) return;
    let cancelled = false;
    async function fetchNotifyServices() {
      try {
        const res = await fetch('api/ha/notify-services');
        if (!res.ok || cancelled) return;
        const data = await res.json();
        if (Array.isArray(data.services)) setNotifyServiceOptions(data.services);
      } catch (e) {}
    }
    fetchNotifyServices();
    return () => {
      cancelled = true;
    };
  }, [useLiveHa]);

  // Polls the backend's cached load-shedding status (never a live API call itself - the
  // backend's own slower poll handles that, this just reads whatever it last cached).
  useEffect(() => {
    let cancelled = false;
    async function fetchStatus() {
      try {
        const res = await fetch('api/eskom/status');
        if (!res.ok || cancelled) return;
        const data = await res.json();
        if (!cancelled) setEskomStatus(data);
      } catch (e) {}
    }
    fetchStatus();
    const interval = setInterval(fetchStatus, 5 * 60 * 1000);
    return () => {
      cancelled = true;
      clearInterval(interval);
    };
  }, []);

  // Fetches the backend's own continuously-growing hourly usage sample (separate from the
  // manual-import baseline above, which stays untouched) - combined with it at display time
  // only, never persisted merged, so repeated fetches can never double-count.
  useEffect(() => {
    let cancelled = false;
    async function fetchHourly() {
      try {
        const res = await fetch('api/hourly-usage');
        if (!res.ok || cancelled) return;
        const data = await res.json();
        if (!cancelled) setLiveHourlyUsage(data);
      } catch (e) {}
    }
    fetchHourly();
    const interval = setInterval(fetchHourly, 15 * 60 * 1000);
    return () => {
      cancelled = true;
      clearInterval(interval);
    };
  }, []);

  // Fetches the API key for display - this request itself arrives via ingress (already
  // authenticated by Home Assistant), so it needs no key of its own to read it.
  useEffect(() => {
    let cancelled = false;
    fetch('api/ios-api-key')
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (!cancelled && data) setApiKey(data.key);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    let cancelled = false;
    fetch('api/auth/status')
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (cancelled || !data) return;
        setDirectAccessPasswordSet(!!data.passwordSet);
        setDirectAccessStatus('ready');
      })
      .catch(() => {
        if (!cancelled) setDirectAccessStatus('ready');
      });
    return () => {
      cancelled = true;
    };
  }, []);

  // Fetches real switch/light entities for the appliance and automation dropdowns - live from
  // HA, not a stale manual upload, so a newly added smart plug shows up next time this loads.
  useEffect(() => {
    if (!useLiveHa) return;
    let cancelled = false;
    async function fetchEntities() {
      try {
        const [switchRes, lightRes, sensorRes] = await Promise.all([
          fetch('api/ha/entity-list?domain=switch'),
          fetch('api/ha/entity-list?domain=light'),
          fetch('api/ha/entity-list?domain=sensor'),
        ]);
        if (cancelled) return;
        if (switchRes.ok) setSwitchEntities(await switchRes.json());
        if (lightRes.ok) setLightEntities(await lightRes.json());
        if (sensorRes.ok) setSensorEntities(await sensorRes.json());
      } catch (e) {}
    }
    fetchEntities();
    return () => {
      cancelled = true;
    };
  }, [useLiveHa]);

  useEffect(() => {
    if (!loaded) return;
    storage.set('usage-profile', JSON.stringify({ hourlyWattSum, hourlyWattCount, profileDayCount, hourlyPvSum })).catch(() => {});
  }, [hourlyWattSum, hourlyWattCount, profileDayCount, hourlyPvSum, loaded]);

  useEffect(() => {
    if (!loaded) return;
    storage.set('monthly-pv-generation', JSON.stringify(monthlyGeneration)).catch(() => {});
  }, [monthlyGeneration, loaded]);

  useEffect(() => {
    if (!loaded) return;
    storage.set('battery-cycle-log', JSON.stringify({ logs: batteryLogs, installDate: batteryInstallDate })).catch(() => {});
  }, [batteryLogs, batteryInstallDate, loaded]);

  useEffect(() => {
    if (!loaded) return;
    storage.set('asset-log', JSON.stringify(assetLog)).catch(() => {});
  }, [assetLog, loaded]);

  useEffect(() => {
    if (!loaded) return;
    storage.set('automation-rules', JSON.stringify({ rules: automationRules })).catch(() => {});
  }, [automationRules, loaded]);

  useEffect(() => {
    if (!loaded) return;
    storage.set('roi-settings', JSON.stringify(roiSettings)).catch(() => {});
  }, [roiSettings, loaded]);

  useEffect(() => {
    if (!loaded) return;
    storage.set('monthly-pv-by-string', JSON.stringify(monthlyPvByString)).catch(() => {});
  }, [monthlyPvByString, loaded]);

  const totalKwh = settings.batteryKwh;
  const floorKwh = totalKwh * (settings.floorPct / 100);
  const storedKwh = (soc / 100) * totalKwh;
  const usableKwh = Math.max(0, storedKwh - floorKwh);
  const daysBuffer = usableKwh / settings.dailyAvgKwh;
  const sunTimes = calcSunTimes(now, location.lat, location.lon);
  const guidance = getSolarGuidance(now, sunTimes.sunrise, sunTimes.sunset, manualForecast[0] ? manualForecast[0].category : null);
  const isSolarActive = sunTimes.sunrise && sunTimes.sunset && now > sunTimes.sunrise && now < sunTimes.sunset;
  const prediction = predictEndOfDay(now, sunTimes.sunrise, sunTimes.sunset, Number(yieldedToday) || 0, storedKwh, totalKwh, settings.dailyAvgKwh);
  const batteryHeadroom = Math.max(0, totalKwh - storedKwh);
  const netRemainingSurplus = prediction ? Math.max(0, prediction.remainingGen - prediction.remainingLoadEstimate) : 0;
  const potentialLoss = prediction ? Math.max(0, netRemainingSurplus - batteryHeadroom) : 0;
  const mergedGenerationHistory = (() => {
    const byDate = new Map(generationHistory.map((h) => [h.date, h]));
    Object.entries(capturedPvLog).forEach(([date, vals]) => {
      if (vals.pvTotal != null) {
        byDate.set(date, { date, category: vals.category || 'Clear', kwh: vals.pvTotal, gridKwh: vals.gridTodayKwh || 0 });
      }
    });
    return Array.from(byDate.values()).sort((a, b) => (a.date < b.date ? 1 : -1));
  })();
  // Real recent daily usage, not the static settings figure - this project has already hit
  // the problem of a stale manual dailyAvgKwh getting reused for months after it stopped
  // being accurate. Takes the most recent real captured days (up to 30) and averages them.
  const recentRealLoads = Object.entries(capturedPvLog)
    .filter(([, v]) => v.loadTodayKwh > 0)
    .sort((a, b) => (a[0] < b[0] ? 1 : -1))
    .slice(0, 30)
    .map(([, v]) => v.loadTodayKwh);
  const realAvgDailyUsage = recentRealLoads.length > 0
    ? round1(recentRealLoads.reduce((s, v) => s + v, 0) / recentRealLoads.length)
    : null;

  // Grid-reliance history - which captured days actually needed grid power, and how much.
  const gridUsageDays = Object.entries(capturedPvLog)
    .filter(([, v]) => (v.gridTodayKwh || 0) > 0.05)
    .sort((a, b) => (a[0] < b[0] ? 1 : -1))
    .map(([date, v]) => ({ date, gridKwh: round1(v.gridTodayKwh) }));
  const totalCapturedDays = Object.keys(capturedPvLog).length;
  const totalGridKwh = round1(gridUsageDays.reduce((s, d) => s + d.gridKwh, 0));

  // Reserve/risk estimator: pure capacity math from known real values (battery size, floor,
  // and the real recent usage above) - not from any external data source. Answers "if solar
  // dropped to ~zero (heavy rain) for N days in a row, does the battery alone cover typical
  // usage, or would grid be needed - and for how much?"
  const usableBatteryKwh = round1(settings.batteryKwh * (1 - settings.floorPct / 100));
  const effectiveDailyUsage = realAvgDailyUsage || settings.dailyAvgKwh;
  const daysOfReserveAlone = effectiveDailyUsage > 0 ? round1(usableBatteryKwh / effectiveDailyUsage) : null;

  const mergedBatteryLogs = (() => {
    const byDate = new Map(batteryLogs.map((b) => [b.date, b]));
    Object.entries(capturedPvLog).forEach(([date, vals]) => {
      if (vals.chargeToday != null || vals.dischargeToday != null) {
        byDate.set(date, { date, dischargeKwh: vals.dischargeToday || 0, chargeKwh: vals.chargeToday || 0 });
      }
    });
    return Array.from(byDate.values());
  })();
  const todayCategory = manualForecast[0] ? manualForecast[0].category : 'Clear';
  const histForToday = historicalAverage(mergedGenerationHistory, todayCategory);
  const todaySolarDisplay = yieldedToday ? round1(Number(yieldedToday)) : (histForToday ? round1(histForToday.avg) : CATEGORY_KWH[todayCategory]);
  // Best available estimate of today's eventual total, in order of specificity: a real partial
  // reading implies a calibrated total; failing that, your own logged history for this weather
  // category; failing that, the generic category default.
  const forecastCurveTotal = prediction ? prediction.impliedFullDay : (histForToday ? histForToday.avg : CATEGORY_KWH[todayCategory]);
  const forecastCurve = buildForecastCurve(sunTimes.sunrise, sunTimes.sunset, forecastCurveTotal, now);

  const activeKeys = Object.keys(appliances).filter((k) => {
    if (k === 'geyser' && rainDay) return false;
    return selected[k];
  });
  const selectedKwh = activeKeys.reduce((sum, k) => sum + effectiveKwh(appliances[k], sunTimes.sunset), 0);
  const remainingAfter = storedKwh - selectedKwh;
  const canRun = remainingAfter >= floorKwh;
  const remainingAfterPct = Math.max(0, Math.min(100, (remainingAfter / totalKwh) * 100));

  const totalSolarWatts = solar.arrays.reduce((sum, a) => sum + a.count * a.watt, 0);
  const stringGroups = solar.arrays.reduce((groups, a) => {
    const key = a.string || 'Ungrouped';
    if (!groups[key]) groups[key] = [];
    groups[key].push(a);
    return groups;
  }, {});
  const cleanRec = cleaningRecommendation(solar.lastCleaned, daysSinceRain);
  const hourlyProfile = hourlyWattSum.map((sum, h) => {
    const liveSum = liveHourlyUsage ? sum + liveHourlyUsage.hourlyWattSum[h] : sum;
    const liveCount = liveHourlyUsage ? hourlyWattCount[h] + liveHourlyUsage.hourlyWattCount[h] : hourlyWattCount[h];
    return { hour: h, kwh: liveCount > 0 ? round1((liveSum / liveCount) / 1000) : 0 };
  });
  const peakHour = hourlyProfile.reduce((best, cur) => (cur.kwh > best.kwh ? cur : best), hourlyProfile[0] || { hour: 0, kwh: 0 });
  const importAvgLoad = importSummary.length ? round1(importSummary.reduce((s, d) => s + d.loadKwh, 0) / importSummary.length) : null;

  // Manual baseline is already in kWh (daily-total-derived); the live backend sample is raw
  // instantaneous watts, averaged per hour then divided by 1000 - comparable units (average
  // power over roughly an hour approximates that hour's kWh), but still a different source
  // with a different sampling method. Rather than blend two differently-weighted averages
  // (fragile, hard to verify is actually correct), this follows the same pattern already
  // used everywhere else in this app: once an hour has any live samples, live takes over for
  // that hour; hours live hasn't covered yet keep the manual baseline.
  const hourlyPvProfile = hourlyPvSum.map((sum, h) => {
    const liveCount = liveHourlyUsage ? liveHourlyUsage.hourlyWattCount[h] : 0;
    if (liveCount > 0) {
      const liveAvgKw = (liveHourlyUsage.hourlyPvSum[h] / liveCount) / 1000;
      return { hour: h, kwh: round1(liveAvgKw) };
    }
    return { hour: h, kwh: profileDayCount > 0 ? round1(sum / profileDayCount) : 0 };
  });
  const peakPvHour = hourlyPvProfile.reduce((best, cur) => (cur.kwh > best.kwh ? cur : best), hourlyPvProfile[0] || { hour: 12, kwh: 0 });
  const hasEmpiricalPvData = profileDayCount >= 3 && peakPvHour.kwh > 0;
  let empiricalPeakWindow = null;
  if (hasEmpiricalPvData) {
    const threshold = peakPvHour.kwh * 0.6;
    let start = peakPvHour.hour, end = peakPvHour.hour;
    while (start > 0 && hourlyPvProfile[start - 1].kwh >= threshold) start -= 1;
    while (end < 23 && hourlyPvProfile[end + 1].kwh >= threshold) end += 1;
    empiricalPeakWindow = { start, end };
  }
  const currentHourGoodSolar = hasEmpiricalPvData && empiricalPeakWindow && now.getHours() >= empiricalPeakWindow.start && now.getHours() <= empiricalPeakWindow.end;

  function evaluateTrigger(key, app) {
    const kwhNeeded = effectiveKwh(app, sunTimes.sunset);
    const afterRun = storedKwh - kwhNeeded;
    const batteryOk = afterRun >= floorKwh;
    const wastingSolar = prediction && potentialLoss > 0.1;
    const inGoodWindow = currentHourGoodSolar || (guidance && guidance.phase === 'Peak window');

    let status, reason;
    if (!batteryOk) {
      status = 'hold';
      reason = `Running this now would drop the battery below the ${settings.floorPct}% floor - hold off.`;
    } else if (wastingSolar) {
      status = 'trigger';
      reason = `~${round1(potentialLoss)} kWh of today's solar is projected to go unused once the battery's full - good candidate to soak it up now.`;
    } else if (inGoodWindow) {
      status = 'trigger';
      reason = hasEmpiricalPvData
        ? `Inside your panels' actual best window (${String(empiricalPeakWindow.start).padStart(2, '0')}:00-${String(empiricalPeakWindow.end).padStart(2, '0')}:00, from ${profileDayCount} days of data).`
        : `Inside the estimated solar peak window for today.`;
    } else {
      status = 'wait';
      reason = `Battery has room, but this isn't peak generation time yet - running now would likely pull from the battery instead of surplus solar.`;
    }
    return { key, label: app.label, status, reason, kwhNeeded: round1(kwhNeeded), deviceId: app.deviceId || '', webhookUrl: app.webhookUrl || '' };
  }

  const flexibleTriggers = Object.entries(appliances)
    .filter(([, a]) => a.flexible)
    .map(([key, a]) => evaluateTrigger(key, a));

  const triggerPayload = {
    generatedAt: now.toISOString(),
    socPct: round1(soc),
    batteryFloorPct: settings.floorPct,
    solarPhase: guidance ? guidance.phase : null,
    potentialLossKwh: prediction ? round1(potentialLoss) : null,
    empiricalPeakWindow: empiricalPeakWindow ? { start: empiricalPeakWindow.start, end: empiricalPeakWindow.end } : null,
    triggers: flexibleTriggers.map((t) => ({
      device: t.deviceId || t.key,
      action: t.status === 'trigger' ? 'on' : 'off',
      status: t.status,
      reason: t.reason,
      loadKwh: t.kwhNeeded,
    })),
  };

  const currentMonthKey = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
  const cookProfile = COOK_PROFILES[cookMeal];
  const cookSchedule = buildCookSchedule(cookProfile, cookStartTime);
  const cookEndTime = cookSchedule.length ? cookSchedule[cookSchedule.length - 1].endTime : null;
  const batteryAssetEntries = assetLog.filter((a) => a.category === 'battery' || a.category === 'bundle').sort((a, b) => (a.date < b.date ? -1 : 1));
  const earliestBatteryDate = batteryAssetEntries.length ? batteryAssetEntries[0].date : batteryInstallDate;
  const batteryHealth = computeBatteryHealth(mergedBatteryLogs, settings.batteryKwh, earliestBatteryDate);
  const livePvTotal = useLiveHa ? (liveData.pvTotalPower ?? ((liveData.pv1Power || 0) + (liveData.pv2Power || 0))) : null;
  const liveNowKw = useLiveHa && livePvTotal !== null ? round1(livePvTotal / 1000) : null;
  const liveExcessWatts = useLiveHa && livePvTotal !== null && liveData.loadPower != null ? Math.round(livePvTotal - liveData.loadPower) : null;

  // Real simultaneous flow detection - each flow is independent, driven by its own live reading,
  // rather than one binary "mode" - so e.g. solar-to-home and solar-to-battery can both be true
  // at once, matching what the inverter is actually doing (Load Priority: solar covers load
  // first, surplus charges battery; any shortfall comes from battery, then grid).
  const FLOW_THRESHOLD_W = 15; // ignores noise/rounding right at zero
  const liveFlows = useLiveHa ? {
    solarToHome: (livePvTotal || 0) > FLOW_THRESHOLD_W,
    solarToBattery: (liveData.batteryChargePower || 0) > FLOW_THRESHOLD_W,
    batteryToHome: (liveData.batteryDischargePower || 0) > FLOW_THRESHOLD_W,
    gridToHome: (liveData.gridImportPower || 0) > FLOW_THRESHOLD_W,
    homeToGrid: (liveData.gridExportPower || 0) > FLOW_THRESHOLD_W,
  } : null;

  // Clipping check: a string sitting at or near the per-MPPT limit is very likely being capped
  // by the inverter, not genuinely topping out on its own - the panels could do more if the
  // inverter could take it.
  const CLIPPING_THRESHOLD = 0.95;
  const pv1Clipping = useLiveHa && liveData.pv1Power != null && liveData.pv1Power >= settings.mpptLimitWatts * CLIPPING_THRESHOLD;
  const pv2Clipping = useLiveHa && liveData.pv2Power != null && liveData.pv2Power >= settings.mpptLimitWatts * CLIPPING_THRESHOLD;
  const totalSystemValue = assetLog.reduce((s, a) => s + (Number(a.totalCost) || 0), 0);
  const cumulativeInvestment = [...assetLog]
    .sort((a, b) => (a.date < b.date ? -1 : 1))
    .reduce((acc, a) => {
      const prevTotal = acc.length ? acc[acc.length - 1].total : 0;
      acc.push({ date: a.date, total: prevTotal + (Number(a.totalCost) || 0) });
      return acc;
    }, []);
  const capacityTimeline = computeCapacityTimeline(assetLog);
  const capturedMonthly = (() => {
    const byMonth = {};
    Object.entries(capturedPvLog).forEach(([date, vals]) => {
      const month = date.slice(0, 7);
      if (!byMonth[month]) byMonth[month] = { month, pv1: 0, pv2: 0 };
      byMonth[month].pv1 = round1(byMonth[month].pv1 + (vals.pv1 || 0));
      byMonth[month].pv2 = round1(byMonth[month].pv2 + (vals.pv2 || 0));
    });
    return Object.values(byMonth).map((m) => ({ ...m, total: round1(m.pv1 + m.pv2) }));
  })();
  // ROI's own monthly total, auto-filled from the same captured data the string chart
  // already uses - this was the actual gap: the other three (string chart, generation
  // history, battery logs) all merge auto-captured data in, ROI never did.
  const mergedMonthlyGeneration = (() => {
    const byMonth = new Map(monthlyGeneration.map((m) => [m.month, m]));
    capturedMonthly.forEach((m) => byMonth.set(m.month, { month: m.month, kwh: m.total }));
    return Array.from(byMonth.values()).sort((a, b) => (a.month < b.month ? -1 : 1));
  })();
  const generationRegimes = computeGenerationRegimes(mergedMonthlyGeneration, capacityTimeline);
  const latestRegime = generationRegimes.length ? generationRegimes[generationRegimes.length - 1] : null;

  const firstGenMonth = mergedMonthlyGeneration.find((m) => m.kwh > 0);
  const installMonthKey = roiSettings.installMonth || (firstGenMonth ? firstGenMonth.month : null);
  const operationalMonths = installMonthKey
    ? mergedMonthlyGeneration.filter((m) => m.month >= installMonthKey && m.month <= currentMonthKey).sort((a, b) => (a.month < b.month ? -1 : 1))
    : [];
  const totalKwhToDate = operationalMonths.reduce((s, m) => s + m.kwh, 0);
  const monthsElapsed = operationalMonths.length;
  const avgMonthlyKwh = monthsElapsed > 0 ? totalKwhToDate / monthsElapsed : 0;
  const selfConsumedKwh = totalKwhToDate * (roiSettings.selfConsumptionPct / 100);
  const exportedKwh = totalKwhToDate * (1 - roiSettings.selfConsumptionPct / 100);
  const totalSavingsToDate = selfConsumedKwh * roiSettings.tariff + exportedKwh * roiSettings.feedInRate;
  const avgMonthlySavings = monthsElapsed > 0 ? totalSavingsToDate / monthsElapsed : 0;
  const remainingToPayback = Math.max(0, roiSettings.systemCost - totalSavingsToDate);
  const monthsToPayback = avgMonthlySavings > 0.01 ? remainingToPayback / avgMonthlySavings : null;
  const paidBack = roiSettings.systemCost > 0 && totalSavingsToDate >= roiSettings.systemCost;
  const paybackProgressPct = roiSettings.systemCost > 0 ? Math.min(100, (totalSavingsToDate / roiSettings.systemCost) * 100) : 0;
  const roiPctToDate = roiSettings.systemCost > 0 ? round1((totalSavingsToDate / roiSettings.systemCost) * 100) : null;
  let projectedPaybackLabel = null;
  if (roiSettings.systemCost <= 0) {
    projectedPaybackLabel = 'Enter a system cost to project payback';
  } else if (paidBack) {
    projectedPaybackLabel = 'Already paid back';
  } else if (monthsToPayback !== null) {
    const paybackDate = new Date(now.getFullYear(), now.getMonth() + Math.ceil(monthsToPayback), 1);
    projectedPaybackLabel = `~${round1(monthsToPayback / 12)} yrs left (around ${paybackDate.toLocaleDateString('en-GB', { month: 'short', year: 'numeric' })})`;
  } else {
    projectedPaybackLabel = 'Not enough data yet to project';
  }
  const mergedMonthlyPvByString = (() => {
    const byMonth = new Map(monthlyPvByString.map((m) => [m.month, m]));
    // Auto-captured data takes precedence for any month it covers - it's the more current source
    // going forward. Manually uploaded months outside its coverage (before live data existed) stay.
    capturedMonthly.forEach((m) => byMonth.set(m.month, m));
    return Array.from(byMonth.values()).sort((a, b) => (a.month < b.month ? -1 : 1));
  })();
  const stringKeys = mergedMonthlyPvByString.length ? Object.keys(mergedMonthlyPvByString[0]).filter((k) => k !== 'month' && k !== 'total') : [];
  const stringFirstActiveMonth = {};
  stringKeys.forEach((key) => {
    const firstNonZero = mergedMonthlyPvByString.find((m) => m[key] > 0);
    stringFirstActiveMonth[key] = firstNonZero ? firstNonZero.month : null;
  });
  const stringChartData = mergedMonthlyPvByString.map((m) => {
    const point = { month: new Date(m.month + '-01').toLocaleDateString('en-GB', { month: 'short', year: '2-digit' }) };
    const isFutureMonth = m.month > currentMonthKey;
    stringKeys.forEach((key) => {
      const notYetInstalled = stringFirstActiveMonth[key] && m.month < stringFirstActiveMonth[key];
      point[key] = notYetInstalled || isFutureMonth ? null : m[key];
    });
    return point;
  });
  const STRING_CHART_COLORS = [C.amber, C.teal, C.coral, C.textSecondary];
  function StringChartTooltip({ active, payload, label }) {
    if (!active || !payload || !payload.length) return null;
    return (
      <div style={{ background: C.panel, border: `1px solid ${C.border}`, borderRadius: 10, padding: '10px 12px', fontSize: 12, boxShadow: theme === 'light' ? '0 2px 8px rgba(0,0,0,0.1)' : 'none' }}>
        <div style={{ color: C.textPrimary, fontWeight: 700, marginBottom: 6 }}>{label}</div>
        {payload.map((p) => (
          <div key={p.dataKey} style={{ display: 'flex', justifyContent: 'space-between', gap: 14 }}>
            <span style={{ display: 'flex', alignItems: 'center', gap: 6, color: C.textSecondary }}>
              <span style={{ width: 8, height: 8, borderRadius: 2, background: p.color, display: 'inline-block' }} />
              {p.dataKey.toUpperCase()}
            </span>
            <span style={{ fontFamily: "'JetBrains Mono', monospace", color: C.textPrimary, fontWeight: 700 }}>
              {p.value != null ? `${p.value} kWh` : 'n/a'}
            </span>
          </div>
        ))}
      </div>
    );
  }
  const adjustedKwhPerKwPerMonth = latestRegime ? round1(latestRegime.kwhPerKwPerMonth * (1 + (Number(efficiencyUpliftPct) || 0) / 100)) : null;
  const projectedExtraKwPerMonth = latestRegime && Number(expansionKw) > 0 ? round1(Number(expansionKw) * adjustedKwhPerKwPerMonth) : null;
  const projectedExtraSavingsPerMonth = projectedExtraKwPerMonth !== null ? round1(projectedExtraKwPerMonth * roiSettings.tariff) : null;

  function toggle(key) {
    setSelected((prev) => ({ ...prev, [key]: !prev[key] }));
  }

  function updateKwh(key, value) {
    const v = Math.max(0, Number(value) || 0);
    setAppliances((prev) => ({ ...prev, [key]: { ...prev[key], kwh: v } }));
  }

  function updateCount(key, value) {
    const v = Math.max(1, Math.min(6, Number(value) || 1));
    setAppliances((prev) => ({ ...prev, [key]: { ...prev[key], count: v } }));
  }

  function updateSeason(key, season) {
    const kwh = season === 'cold' ? 6.3 : 5.5;
    setAppliances((prev) => ({ ...prev, [key]: { ...prev[key], season, kwh } }));
  }

  function updateSchedule(key, schedule) {
    setAppliances((prev) => ({ ...prev, [key]: { ...prev[key], schedule } }));
  }

  function toggleFlexible(key) {
    setAppliances((prev) => ({ ...prev, [key]: { ...prev[key], flexible: !prev[key].flexible } }));
  }

  function updateDeviceId(key, value) {
    setAppliances((prev) => ({ ...prev, [key]: { ...prev[key], deviceId: value } }));
  }

  function updateWebhookUrl(key, value) {
    setAppliances((prev) => ({ ...prev, [key]: { ...prev[key], webhookUrl: value } }));
  }

  async function sendTestWebhook(key, url, payload) {
    if (!url) return;
    setWebhookStatus((prev) => ({ ...prev, [key]: 'sending' }));
    try {
      const res = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      setWebhookStatus((prev) => ({ ...prev, [key]: res.ok ? 'ok' : `error ${res.status}` }));
    } catch (err) {
      setWebhookStatus((prev) => ({ ...prev, [key]: 'blocked or unreachable' }));
    }
  }

  function copyTriggerPayload(payload) {
    try {
      navigator.clipboard.writeText(JSON.stringify(payload, null, 2));
      setWebhookStatus((prev) => ({ ...prev, _copy: 'copied' }));
      setTimeout(() => setWebhookStatus((prev) => ({ ...prev, _copy: undefined })), 2000);
    } catch (e) {}
  }

  async function handleStringUpload(e) {
    const files = Array.from(e.target.files || []);
    if (files.length === 0) return;
    setStringImporting(true);
    setStringImportError('');
    try {
      const allMonths = [];
      for (const file of files) {
        const buf = await readFileAsArrayBuffer(file);
        const months = parseMultiStringMonthlyWorkbook(buf);
        if (months.length === 0) {
          throw new Error(`Couldn't find per-string columns (E_pv1(kWh), E_pv2(kWh), ...) in ${file.name}`);
        }
        allMonths.push(...months);
      }
      setMonthlyPvByString((prev) => {
        const byMonth = new Map(prev.map((m) => [m.month, m]));
        allMonths.forEach((m) => byMonth.set(m.month, m));
        return Array.from(byMonth.values()).sort((a, b) => (a.month < b.month ? -1 : 1));
      });
      // Also feed the combined total into the existing ROI monthly generation, so one upload serves both.
      setMonthlyGeneration((prev) => {
        const byMonth = new Map(prev.map((m) => [m.month, m]));
        allMonths.forEach((m) => byMonth.set(m.month, { month: m.month, kwh: m.total }));
        return Array.from(byMonth.values()).sort((a, b) => (a.month < b.month ? -1 : 1));
      });
    } catch (err) {
      setStringImportError(err.message || 'Could not parse that file.');
    } finally {
      setStringImporting(false);
      e.target.value = '';
    }
  }

  function updateRoiSetting(field, value) {
    setRoiSettings((prev) => ({
      ...prev,
      [field]: field === 'currency' || field === 'installMonth' ? value : Math.max(0, Number(value) || 0),
    }));
  }

  function updateType(key, type) {
    setAppliances((prev) => {
      const app = prev[key];
      const kwh = type === 'clean' ? 10.89 : (app.season === 'cold' ? 6.3 : 5.5);
      return { ...prev, [key]: { ...app, type, kwh } };
    });
  }

  function removeLoad(key) {
    setAppliances((prev) => {
      const next = { ...prev };
      delete next[key];
      return next;
    });
    setSelected((prev) => {
      const next = { ...prev };
      delete next[key];
      return next;
    });
  }

  function addLoad() {
    const name = newLoadName.trim();
    const kwh = Math.max(0, Number(newLoadKwh) || 0);
    if (!name || kwh <= 0) return;
    const key = 'custom_' + Date.now();
    setAppliances((prev) => ({ ...prev, [key]: { label: name, kwh, icon: newLoadIcon } }));
    setNewLoadName('');
    setNewLoadKwh('');
    setNewLoadIcon('zap');
  }

  function updateSetting(field, value) {
    setSettings((prev) => ({ ...prev, [field]: Math.max(0, Number(value) || 0) }));
  }

  function addArray() {
    const name = newArrayName.trim();
    const count = Math.max(1, Number(newArrayCount) || 0);
    const watt = Math.max(1, Number(newArrayWatt) || 0);
    const string = newArrayString.trim() || 'Ungrouped';
    if (!name || !count || !watt) return;
    setSolar((prev) => ({ ...prev, arrays: [...prev.arrays, { id: 'arr_' + Date.now(), name, count, watt, string }] }));
    setNewArrayName('');
    setNewArrayCount('');
    setNewArrayWatt('');
    setNewArrayString('');
  }

  function removeArray(id) {
    setSolar((prev) => ({ ...prev, arrays: prev.arrays.filter((a) => a.id !== id) }));
  }

  function updateArray(id, field, value) {
    setSolar((prev) => ({
      ...prev,
      arrays: prev.arrays.map((a) => (a.id === id ? { ...a, [field]: field === 'name' ? value : Math.max(0, Number(value) || 0) } : a)),
    }));
  }

  function markCleanedToday() {
    setSolar((prev) => ({ ...prev, lastCleaned: new Date().toISOString().slice(0, 10) }));
  }

  function updateForecastDay(index, category) {
    setManualForecast((prev) => prev.map((d, i) => (i === index ? { ...d, category } : d)));
  }

  function logGeneration() {
    const kwh = Number(logKwhInput);
    const date = logDateInput;
    if (!kwh || kwh <= 0 || !date) return;
    setGenerationHistory((prev) => {
      const withoutDate = prev.filter((h) => h.date !== date);
      return [...withoutDate, { date, category: logCategoryInput, kwh }].sort((a, b) => (a.date < b.date ? 1 : -1));
    });
    setLogKwhInput('');
  }

  function removeHistoryEntry(date) {
    setGenerationHistory((prev) => prev.filter((h) => h.date !== date));
  }

  async function handleInverterUpload(e) {
    const files = Array.from(e.target.files || []);
    if (files.length === 0) return;
    setImporting(true);
    setImportError('');
    const capacityKw = totalSolarWatts / 1000;
    const allDays = [];
    const newHourlySum = [...hourlyWattSum];
    const newHourlyCount = [...hourlyWattCount];
    const newHourlyPvSum = [...hourlyPvSum];

    try {
      for (const file of files) {
        const buf = await readFileAsArrayBuffer(file);
        const { days, hourlyWattSamples, hourlyPvKwh } = parseLuxpowerWorkbook(buf, capacityKw);
        if (days.length === 0) {
          throw new Error(`Couldn't find recognisable Luxpower columns in ${file.name}`);
        }
        allDays.push(...days);
        hourlyWattSamples.forEach((samples, h) => {
          samples.forEach((w) => {
            newHourlySum[h] += w;
            newHourlyCount[h] += 1;
          });
        });
        hourlyPvKwh.forEach((kwh, h) => {
          newHourlyPvSum[h] += kwh;
        });
      }

      setGenerationHistory((prev) => {
        const byDate = new Map(prev.map((h) => [h.date, h]));
        allDays.forEach((d) => byDate.set(d.date, { date: d.date, category: d.category, kwh: d.pvKwh }));
        return Array.from(byDate.values()).sort((a, b) => (a.date < b.date ? 1 : -1));
      });

      setHourlyWattSum(newHourlySum);
      setHourlyWattCount(newHourlyCount);
      setHourlyPvSum(newHourlyPvSum);
      setProfileDayCount((prev) => prev + allDays.length);
      setImportSummary((prev) => {
        const byDate = new Map(prev.map((d) => [d.date, d]));
        allDays.forEach((d) => byDate.set(d.date, d));
        return Array.from(byDate.values()).sort((a, b) => (a.date < b.date ? 1 : -1));
      });
      setBatteryLogs((prev) => {
        const byDate = new Map(prev.map((d) => [d.date, d]));
        allDays.forEach((d) => byDate.set(d.date, { date: d.date, dischargeKwh: d.disChgKwh, chargeKwh: d.chgKwh }));
        return Array.from(byDate.values()).sort((a, b) => (a.date < b.date ? 1 : -1));
      });
    } catch (err) {
      setImportError(err.message || 'Could not parse that file.');
    } finally {
      setImporting(false);
      e.target.value = '';
    }
  }

  function applyImportedAvgLoad() {
    if (importAvgLoad) updateSetting('dailyAvgKwh', importAvgLoad);
  }

  function overrideImportedCategory(date, category) {
    setGenerationHistory((prev) => prev.map((h) => (h.date === date ? { ...h, category } : h)));
    setImportSummary((prev) => prev.map((d) => (d.date === date ? { ...d, category } : d)));
  }

  function addAssetEntry() {
    const description = newAsset.description.trim();
    const totalCost = Number(newAsset.totalCost);
    if (!description || !totalCost || totalCost <= 0) return;
    setAssetLog((prev) => [
      ...prev,
      {
        id: 'asset_' + Date.now(),
        date: newAsset.date || new Date().toISOString().slice(0, 10),
        category: newAsset.category,
        description,
        quantity: Math.max(1, Number(newAsset.quantity) || 1),
        totalCost,
        capacityKwhEach: newAsset.category === 'battery' && newAsset.capacityKwhEach ? Number(newAsset.capacityKwhEach) : null,
        wattEach: newAsset.category === 'panel' && newAsset.wattEach ? Number(newAsset.wattEach) : null,
      },
    ]);
    setNewAsset({ date: '', category: 'battery', description: '', quantity: '1', totalCost: '', capacityKwhEach: '', wattEach: '' });
  }

  function removeAssetEntry(id) {
    setAssetLog((prev) => prev.filter((a) => a.id !== id));
  }

  function exportAssetLogCsv() {
    const rows = [['Date', 'Category', 'Description', 'Quantity', 'Total Cost (R)', 'Cost Per Unit (R)']];
    [...assetLog].sort((a, b) => (a.date < b.date ? -1 : 1)).forEach((a) => {
      rows.push([a.date, ASSET_CATEGORY_LABELS[a.category] || a.category, a.description, a.quantity, a.totalCost, round1(a.totalCost / (a.quantity || 1))]);
    });
    rows.push(['', '', 'TOTAL SYSTEM VALUE', '', totalSystemValue, '']);
    downloadCsv(`solar-system-asset-register-${new Date().toISOString().slice(0, 10)}.csv`, rows);
  }

  async function callHaService(domain, service, entityIds, data) {
    try {
      await fetch('api/ha/call-service', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ domain, service, entity_id: entityIds, data }),
      });
    } catch (e) {}
  }

  function updateApplianceHaLink(key, field, value) {
    setAppliances((prev) => ({ ...prev, [key]: { ...prev[key], [field]: value } }));
  }

  // Finds Sonoff/eWeLink switches and tries to match each to its power sensor by the same
  // underlying device id (verified against a real entity dump before trusting this pattern -
  // e.g. switch.washing_machine_sonoff_100250161f_1 -> sensor.washing_machine_sonoff_100250161f_power).
  // Not every switch has a matching sensor (plain relays/lights often don't) - that's expected,
  // not a failure, so those just get linked without a wattage reading.
  function detectSonoffDevices() {
    const sensorIds = new Set(sensorEntities.map((s) => s.entity_id));
    const alreadyLinked = new Set(Object.values(appliances).map((a) => a.switchEntity).filter(Boolean));
    const found = [];
    switchEntities.forEach((sw) => {
      if (!sw.entity_id.includes('_sonoff_') && !sw.entity_id.includes('_ewelink_')) return;
      if (alreadyLinked.has(sw.entity_id)) return;
      const m = sw.entity_id.match(/^switch\.(.+?)_\d+$/) || sw.entity_id.match(/^switch\.(.+)$/);
      const base = m ? m[1] : null;
      const powerCandidate = base ? `sensor.${base}_power` : null;
      found.push({
        switchEntity: sw.entity_id,
        label: sw.friendly_name,
        powerEntity: powerCandidate && sensorIds.has(powerCandidate) ? powerCandidate : null,
      });
    });
    setDetectedDevices(found);
    setSelectedDetected({});
  }

  function addSelectedDetectedDevices() {
    const toAdd = detectedDevices.filter((d) => selectedDetected[d.switchEntity]);
    setAppliances((prev) => {
      const next = { ...prev };
      toAdd.forEach((d) => {
        const key = 'custom_' + Date.now() + '_' + Math.random().toString(36).slice(2, 7);
        next[key] = { label: d.label, kwh: 1, icon: 'zap', switchEntity: d.switchEntity, powerEntity: d.powerEntity || undefined };
      });
      return next;
    });
    setDetectedDevices((prev) => prev.filter((d) => !selectedDetected[d.switchEntity]));
    setSelectedDetected({});
  }

  async function fetchInverterModel(forceRefresh) {
    setInverterModelLoading(true);
    try {
      const res = await fetch(`api/ha/inverter-model${forceRefresh ? '?refresh=1' : ''}`);
      const data = await res.json();
      setInverterModel(data);
    } catch (e) {
      setInverterModel({ error: 'Could not reach the backend to check' });
    } finally {
      setInverterModelLoading(false);
    }
  }

  async function completeGeneratorSession(id) {
    const values = generatorFormValues[id] || {};
    const litres = Number(values.litres);
    const pricePerLitre = Number(values.pricePerLitre);
    if (!litres || !pricePerLitre) return;
    try {
      const res = await fetch(`api/generator-log/${id}/complete`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ litres, pricePerLitre }),
      });
      if (res.ok) {
        const updated = await res.json();
        setGeneratorLog((prev) => prev.map((e) => (e.id === id ? updated : e)));
        setGeneratorFormValues((prev) => {
          const next = { ...prev };
          delete next[id];
          return next;
        });
      }
    } catch (e) {}
  }

  async function addManualGeneratorEntry() {
    const litres = Number(manualGenEntry.litres);
    const pricePerLitre = Number(manualGenEntry.pricePerLitre);
    const kwh = Number(manualGenEntry.kwh);
    const runtimeHours = manualGenEntry.runtimeHours ? Number(manualGenEntry.runtimeHours) : null;
    if (!litres || !pricePerLitre || !kwh) return;
    try {
      const res = await fetch('api/generator-log/manual', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ litres, pricePerLitre, kwh, runtimeHours }),
      });
      if (res.ok) {
        setManualGenEntry({ litres: '', pricePerLitre: '', kwh: '', runtimeHours: '' });
        const refreshed = await fetch('api/generator-log');
        if (refreshed.ok) setGeneratorLog(await refreshed.json());
      }
    } catch (e) {}
  }

  async function deleteGeneratorEntry(id) {
    try {
      await fetch(`api/generator-log/${id}`, { method: 'DELETE' });
      setGeneratorLog((prev) => prev.filter((e) => e.id !== id));
    } catch (e) {}
  }

  function exportGeneratorLog() {
    const completed = generatorLog.filter((e) => !e.pending);
    const rows = [['Date', 'Litres', 'Price/Litre', 'Total Cost', 'kWh Delivered', 'Runtime (h)', 'Cost per kWh']];
    completed.forEach((e) => rows.push([
      new Date(e.date).toLocaleString(), e.litres, e.pricePerLitre, e.cost, e.kwh, e.runtimeHours ?? '', e.costPerKwh ?? '',
    ]));
    downloadCsv(`generator-fuel-log-${new Date().toISOString().slice(0, 10)}.csv`, rows);
  }

  async function saveDirectAccessPassword() {
    setDirectPasswordError('');
    if (newDirectPassword.length < 8) {
      setDirectPasswordError('Password must be at least 8 characters.');
      return;
    }
    if (newDirectPassword !== confirmDirectPassword) {
      setDirectPasswordError('Passwords do not match.');
      return;
    }
    try {
      const res = await fetch('api/auth/set-password', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ password: newDirectPassword }),
      });
      const data = await res.json();
      if (!res.ok) {
        setDirectPasswordError(data.error || 'Could not save the password.');
        return;
      }
      setDirectAccessPasswordSet(true);
      setNewDirectPassword('');
      setConfirmDirectPassword('');
    } catch (e) {
      setDirectPasswordError('Could not reach the backend to save this.');
    }
  }

  // One-off backfill for a historical month that predates live auto-capture - no XLS needed.
  // Feeds the exact same monthlyGeneration/monthlyPvByString state that an XLS upload would,
  // so it's treated identically everywhere downstream (ROI, regimes, the string chart).
  function commitBackfillMonth() {
    if (!backfillMonth || (!backfillPv1 && !backfillPv2)) return;
    const pv1 = Number(backfillPv1) || 0;
    const pv2 = Number(backfillPv2) || 0;
    const total = round1(pv1 + pv2);
    setMonthlyPvByString((prev) => {
      const byMonth = new Map(prev.map((m) => [m.month, m]));
      byMonth.set(backfillMonth, { month: backfillMonth, pv1, pv2, total });
      return Array.from(byMonth.values()).sort((a, b) => (a.month < b.month ? -1 : 1));
    });
    setMonthlyGeneration((prev) => {
      const byMonth = new Map(prev.map((m) => [m.month, m]));
      byMonth.set(backfillMonth, { month: backfillMonth, kwh: total });
      return Array.from(byMonth.values()).sort((a, b) => (a.month < b.month ? -1 : 1));
    });
    if (backfillGridKwh) {
      setGenerationHistory((prev) => {
        const withoutMonth = prev.filter((h) => !h.date.startsWith(backfillMonth));
        return [...withoutMonth, { date: `${backfillMonth}-01`, category: 'Clear', kwh: total, gridKwh: Number(backfillGridKwh) || 0 }];
      });
    }
    setBackfillMonth('');
    setBackfillPv1('');
    setBackfillPv2('');
    setBackfillGridKwh('');
  }

  function addRule() {
    if (!newRule.name.trim()) return;
    if (newRule.triggerType === 'applianceEnergyCap' || newRule.triggerType === 'batteryAndExcess') {
      if (newRule.targetEntities.length === 0) return;
      if (newRule.triggerType === 'applianceEnergyCap' && !newRule.applianceKey) return;
    } else if (newRule.targetEntities.length === 0) {
      return;
    }
    setAutomationRules((prev) => [
      ...prev,
      {
        id: 'rule_' + Date.now(),
        name: newRule.name.trim(),
        enabled: true,
        triggerType: newRule.triggerType,
        triggerValue: Number(newRule.triggerValue) || 0,
        action: newRule.action,
        targetEntities: newRule.targetEntities,
        warningDurationMin: Number(newRule.warningDurationMin) || 5,
        warningColorA: [255, 0, 0],
        warningColorB: [0, 255, 0],
        applianceKey: newRule.applianceKey,
        dailyCapKwh: Number(newRule.dailyCapKwh) || 0,
        excessOverrideWatts: Number(newRule.excessOverrideWatts) || 0,
        batterySafetyFloorPct: Number(newRule.batterySafetyFloorPct) || 0,
        batteryAbovePct: Number(newRule.batteryAbovePct) || 0,
        excessThresholdWatts: Number(newRule.excessThresholdWatts) || 0,
        notifyOnTrigger: newRule.notifyOnTrigger,
        earliestOnTime: newRule.earliestOnTime || '',
      },
    ]);
    setNewRule({
      name: '', enabled: true, triggerType: 'batteryBelow', triggerValue: '50', action: 'turnOn', targetEntities: [], warningDurationMin: '5',
      applianceKey: '', dailyCapKwh: '3', excessOverrideWatts: '200', batterySafetyFloorPct: '30',
      batteryAbovePct: '50', excessThresholdWatts: '300', notifyOnTrigger: false, earliestOnTime: '',
    });
  }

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
      a.download = `power-dashboard-backup-${new Date().toISOString().slice(0, 10)}.json`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
      setBackupStatus('Downloaded.');
    } catch (e) {
      setBackupStatus('Export failed: ' + e.message);
    }
  }

  async function importAllData(file) {
    if (!window.confirm('This replaces current automations, appliances, and history with what\'s in this backup file. Continue?')) return;
    setBackupStatus('Importing...');
    try {
      const text = await file.text();
      const parsed = JSON.parse(text);
      const res = await fetch('api/import-all-data', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(parsed),
      });
      const data = await res.json();
      if (!res.ok) {
        setBackupStatus('Import failed: ' + (data.error || 'unknown error'));
        return;
      }
      setBackupStatus(`Restored ${data.restored} file(s) - reload the page to see it.`);
    } catch (e) {
      setBackupStatus('Import failed: ' + e.message);
    }
  }

  function removeRule(id) {
    setAutomationRules((prev) => prev.filter((r) => r.id !== id));
  }

  async function searchEskomAreas() {
    if (!eskomSearchText.trim()) return;
    try {
      const res = await fetch(`api/eskom/search?text=${encodeURIComponent(eskomSearchText)}`);
      const data = await res.json();
      if (res.ok && Array.isArray(data.areas)) setEskomSearchResults(data.areas);
    } catch (e) {}
  }

  function selectEskomArea(area) {
    setEskomAreaId(area.id);
    setEskomAreaName(`${area.name} - ${area.region}`);
    setEskomSearchResults([]);
    setEskomSearchText('');
  }

  function toggleRule(id) {
    setAutomationRules((prev) => prev.map((r) => (r.id === id ? { ...r, enabled: !r.enabled } : r)));
  }

  const chartData = [
    { name: 'Usable now', value: round1(usableKwh) },
    { name: 'Selected loads', value: round1(selectedKwh) },
  ];

  const ticks = [
    { pct: settings.floorPct, label: 'floor' },
    { pct: 30, label: 'warn' },
    { pct: 80, label: 'geyser' },
    { pct: 90, label: 'hot tub' },
  ];

  return (
    <div
      ref={pullContainerRef}
      className="app-root"
      style={{
        background: C.bg,
        padding: 'clamp(16px, 4vw, 40px)',
        fontFamily: "'Manrope', sans-serif",
        color: C.textPrimary,
        transition: 'background 0.3s ease, color 0.3s ease',
        transform: pullDistance > 0 ? `translateY(${pullDistance}px)` : undefined,
      }}
    >
      {pullDistance > 0 && (() => {
        const pastTrigger = pullDistance >= PULL_TRIGGER_PX;
        const activeColor = pastTrigger || refreshing ? C.teal : C.textFaint;
        return (
        <div
          style={{
            position: 'fixed',
            top: -56,
            left: 0,
            right: 0,
            height: 56,
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            justifyContent: 'center',
            gap: 4,
            transform: `translateY(${pullDistance}px)`,
            opacity: Math.min(pullDistance / 30, 1),
          }}
        >
          {refreshing ? (
            <div style={{ width: 24, height: 24, borderRadius: '50%', border: `2.5px solid ${C.border}`, borderTopColor: C.teal, animation: 'spin 0.7s linear infinite' }} />
          ) : (
            <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke={activeColor} strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"
              style={{
                transform: `rotate(${Math.min((pullDistance / PULL_TRIGGER_PX) * 180, 180)}deg) scale(${pastTrigger ? 1.2 : 1})`,
                transition: 'transform 0.18s cubic-bezier(0.34, 1.56, 0.64, 1), stroke 0.15s ease',
              }}
            >
              <path d="M12 5v14M5 12l7 7 7-7" />
            </svg>
          )}
          <div style={{ fontSize: 9, fontWeight: 700, letterSpacing: 0.4, textTransform: 'uppercase', color: activeColor, transition: 'color 0.15s ease' }}>
            {refreshing ? 'Refreshing' : pastTrigger ? 'Release to refresh' : 'Pull to refresh'}
          </div>
        </div>
        );
      })()}
      <style>{`
        @import url('https://fonts.googleapis.com/css2?family=Manrope:wght@400;500;700;800&family=JetBrains+Mono:wght@500;700&display=swap');
        * { box-sizing: border-box; }
        @keyframes spin { to { transform: rotate(360deg); } }
        html, body { overscroll-behavior-y: contain; background: ${C.bg}; height: 100%; }
        /* 100vh on iOS Safari sizes to the viewport with the address bar hidden, but the bar
           shows/hides as you scroll, so a plain 100vh page visibly resizes/jumps every time it
           does. 100dvh tracks the real, current viewport instead - the vh line stays first as a
           fallback for anything that doesn't understand dvh yet. */
        .app-root { min-height: 100vh; min-height: 100dvh; }
        @keyframes flowdash { to { stroke-dashoffset: -16; } }
        @keyframes pulseGlow { 0%, 100% { opacity: 1; transform: scale(1); } 50% { opacity: 0.6; transform: scale(1.08); } }
        @keyframes fadeInUp { from { opacity: 0; transform: translateY(10px); } to { opacity: 1; transform: translateY(0); } }
        .flowline { stroke-dasharray: 4 6; animation: flowdash 0.8s linear infinite; }
        .flowline-off { stroke-dasharray: 4 6; opacity: 0.25; }
        .pulse-node { animation: pulseGlow 2.2s ease-in-out infinite; transform-box: fill-box; transform-origin: center; }
        .fade-card { animation: fadeInUp 0.45s ease both; }
        .tile { transition: transform 0.15s ease, box-shadow 0.15s ease; cursor: default; }
        .tile:active { transform: scale(0.97); }
        .theme-btn { transition: transform 0.15s ease, background 0.2s ease; }
        .theme-btn:active { transform: scale(0.92); }
        input[type=range] { -webkit-appearance: none; height: 6px; border-radius: 3px; background: ${C.borderStrong}; }
        input[type=range]::-webkit-slider-thumb { -webkit-appearance: none; width: 20px; height: 20px; border-radius: 50%; background: #fff; border: 3px solid ${C.bg}; cursor: pointer; box-shadow: 0 1px 4px rgba(0,0,0,0.3); margin-top: -1px; }
        input[type=range]::-moz-range-thumb { width: 20px; height: 20px; border-radius: 50%; background: #fff; border: 3px solid ${C.bg}; cursor: pointer; }
        .kwh-input { background: ${C.panelAlt}; border: 1px solid ${C.border}; color: ${C.textPrimary}; border-radius: 8px; padding: 5px 8px; font-family: 'JetBrains Mono', monospace; font-size: 13px; width: 64px; text-align: right; transition: border-color 0.2s ease; }
        .kwh-input:focus { outline: none; border-color: ${C.teal}; }
        .chk { width: 20px; height: 20px; accent-color: ${C.teal}; cursor: pointer; flex-shrink: 0; }
        .soc-num { background: ${C.panelAlt}; border: 1px solid ${C.border}; color: ${C.textPrimary}; border-radius: 8px; padding: 6px 10px; font-family: 'JetBrains Mono', monospace; font-size: 15px; width: 72px; text-align: right; }
        .soc-num:focus { outline: none; border-color: ${C.teal}; }
        .txt-input { background: ${C.panelAlt}; border: 1px solid ${C.border}; color: ${C.textPrimary}; border-radius: 8px; padding: 6px 10px; font-family: 'Manrope', sans-serif; font-size: 13px; }
        .txt-input:focus { outline: none; border-color: ${C.teal}; }
        /* iOS Safari auto-zooms the page on focusing any input under 16px - this only
           widens these specific inputs on small screens, so the compact desktop sizing
           above is untouched. */
        @media (max-width: 480px) {
          .kwh-input, .soc-num, .txt-input { font-size: 16px; }
        }
        .icon-btn { background: transparent; border: none; cursor: pointer; display: flex; align-items: center; padding: 4px; transition: opacity 0.15s ease; }
        .icon-btn:active { opacity: 0.5; }
        .card { background: ${C.panel}; border: 1px solid ${C.border}; border-radius: 20px; padding: 18px; margin-bottom: 16px; box-shadow: ${theme === 'light' ? '0 1px 3px rgba(0,0,0,0.06)' : 'none'}; }
      `}</style>

      <div style={{ maxWidth: 'min(96vw, 900px)', margin: '0 auto' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 24, flexWrap: 'wrap', gap: 10 }}>
          <div>
            <div style={{ fontSize: 13, color: C.textSecondary, letterSpacing: 0.2 }}>Power check</div>
            <div style={{ fontSize: 22, fontWeight: 800, marginTop: 2 }}>Can I run it right now?</div>
          </div>
          <div style={{ display: 'flex', gap: 8 }}>
            <button
              className="theme-btn"
              onClick={() => setTheme((t) => (t === 'dark' ? 'light' : 'dark'))}
              style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', width: 38, height: 38, borderRadius: 12, border: `1px solid ${C.border}`, background: C.panel, color: C.textSecondary, cursor: 'pointer' }}
              aria-label="Toggle theme"
            >
              {theme === 'dark' ? <Sun size={17} /> : <Moon size={17} />}
            </button>
            <button
              onClick={() => setRainDay((r) => !r)}
              style={{
                display: 'flex', alignItems: 'center', gap: 8, padding: '8px 14px', borderRadius: 12,
                border: `1px solid ${rainDay ? C.coral : C.border}`,
                background: rainDay ? C.coralTint : C.panel,
                color: rainDay ? C.coral : C.textSecondary,
                cursor: 'pointer', fontSize: 13, fontFamily: "'Manrope', sans-serif", fontWeight: 600,
              }}
            >
              {rainDay ? <CloudRain size={16} /> : <Sun size={16} />}
              {rainDay ? 'Rain day' : 'Clear day'}
            </button>
          </div>
        </div>

        <div style={{ display: 'flex', gap: 6, marginBottom: 20, overflowX: 'auto', paddingBottom: 4 }}>
          {[
            { id: 'overview', label: 'Overview' },
            { id: 'battery', label: 'Battery & Flow' },
            { id: 'forecast', label: 'Generation & Forecast' },
            { id: 'loads', label: 'Loads & Automation' },
            { id: 'system', label: 'System' },
          ].map((tab) => (
            <button
              key={tab.id}
              onClick={() => setActiveTab(tab.id)}
              style={{
                flexShrink: 0, fontSize: 13, fontWeight: 700, padding: '8px 16px', borderRadius: 10, cursor: 'pointer',
                border: `1px solid ${activeTab === tab.id ? C.teal : C.border}`,
                background: activeTab === tab.id ? C.tealTint : C.panel,
                color: activeTab === tab.id ? C.teal : C.textSecondary,
                fontFamily: "'Manrope', sans-serif",
              }}
            >
              {tab.label}
            </button>
          ))}
        </div>

        {/* Shared across every tab deliberately, not nested inside any {activeTab === ...} block -
            a <datalist> only works for an input referencing it by id while it's actually present
            in the DOM, and React only renders the active tab's content. A picker on a different
            tab than wherever this used to live would reference an id with nothing to show. */}
        <datalist id="sensor-entity-options">
          {sensorEntities.map((s) => (
            <option key={s.entity_id} value={s.entity_id}>{s.friendly_name}</option>
          ))}
        </datalist>

        {activeTab === 'overview' && (<>
        {/* HomeKit-style tile grid */}
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))', gap: 12, marginBottom: 16 }}>
          <div className="tile fade-card" style={{ background: socColor(soc, settings.floorPct, C) === C.coral ? C.coralTint : socColor(soc, settings.floorPct, C) === C.amber ? C.amberTint : C.tealTint, borderRadius: 20, padding: 18 }}>
            <BatteryMedium size={22} color={socColor(soc, settings.floorPct, C)} />
            <div style={{ fontSize: 28, fontWeight: 800, marginTop: 10, color: C.textPrimary, fontFamily: "'JetBrains Mono', monospace" }}>{Math.round(soc)}%</div>
            <div style={{ fontSize: 12, color: C.textSecondary, marginTop: 2 }}>Battery</div>
          </div>
          <div className="tile fade-card" style={{ animationDelay: '0.05s', background: C.tealTint, borderRadius: 20, padding: 18 }}>
            <Zap size={22} color={C.teal} />
            <div style={{ fontSize: 28, fontWeight: 800, marginTop: 10, color: C.textPrimary, fontFamily: "'JetBrains Mono', monospace" }}>{round1(usableKwh)}</div>
            <div style={{ fontSize: 12, color: C.textSecondary, marginTop: 2 }}>kWh usable</div>
          </div>
          <div className="tile fade-card" style={{ animationDelay: '0.1s', background: C.amberTint, borderRadius: 20, padding: 18 }}>
            <Sun size={22} color={C.amber} />
            <div style={{ fontSize: 28, fontWeight: 800, marginTop: 10, color: C.textPrimary, fontFamily: "'JetBrains Mono', monospace" }}>{todaySolarDisplay}</div>
            <div style={{ fontSize: 12, color: C.textSecondary, marginTop: 2 }}>kWh today</div>
          </div>
          <div className="tile fade-card" style={{ animationDelay: '0.15s', background: C.panelAlt, borderRadius: 20, padding: 18 }}>
            <CalendarDays size={22} color={C.textSecondary} />
            <div style={{ fontSize: 28, fontWeight: 800, marginTop: 10, color: C.textPrimary, fontFamily: "'JetBrains Mono', monospace" }}>{round1(daysBuffer)}</div>
            <div style={{ fontSize: 12, color: C.textSecondary, marginTop: 2 }}>days buffer</div>
          </div>
          <div className="tile fade-card" style={{ animationDelay: '0.2s', background: paidBack ? C.tealTint : C.panelAlt, borderRadius: 20, padding: 18 }}>
            <Wallet size={22} color={paidBack ? C.teal : C.textSecondary} />
            <div style={{ fontSize: roiSettings.systemCost > 0 ? 16 : 28, fontWeight: 800, marginTop: 10, color: C.textPrimary, fontFamily: "'JetBrains Mono', monospace", lineHeight: 1.3 }}>
              {roiSettings.systemCost > 0 ? (paidBack ? 'Paid back' : monthsToPayback !== null ? `${round1(monthsToPayback / 12)}y left` : '-') : '-'}
            </div>
            <div style={{ fontSize: 12, color: C.textSecondary, marginTop: 2 }}>payback</div>
          </div>
          <div className="tile fade-card" style={{ animationDelay: '0.25s', background: !batteryHealth ? C.panelAlt : batteryHealth.yearsRemaining < 2 ? C.coralTint : batteryHealth.healthPct > 60 ? C.tealTint : C.amberTint, borderRadius: 20, padding: 18 }}>
            <Activity size={22} color={!batteryHealth ? C.textSecondary : batteryHealth.yearsRemaining < 2 ? C.coral : batteryHealth.healthPct > 60 ? C.teal : C.amber} />
            <div style={{ fontSize: batteryHealth ? 16 : 28, fontWeight: 800, marginTop: 10, color: C.textPrimary, fontFamily: "'JetBrains Mono', monospace", lineHeight: 1.3 }}>
              {batteryHealth ? `${batteryHealth.yearsRemaining}y left` : '-'}
            </div>
            <div style={{ fontSize: 12, color: C.textSecondary, marginTop: 2 }}>battery life</div>
          </div>
        </div>

        {!haSetupDone && (
          <div className="card fade-card" style={{ animationDelay: '0.17s' }}>
            <div style={{ fontSize: 12, color: C.textSecondary, marginBottom: 4 }}>Connect to Home Assistant (one-time setup)</div>
            <div style={{ fontSize: 12, color: C.textFaint, lineHeight: 1.5, margin: '10px 0 14px' }}>
              Your Luxpower integration names every entity the same way: sensor.&lt;prefix&gt;_&lt;name&gt;. Enter just the prefix once
              and every entity below fills in automatically - no need to find and paste each one individually.
            </div>

            <div style={{ display: 'flex', gap: 8, alignItems: 'center', marginBottom: 12 }}>
              <span style={{ fontSize: 13, color: C.textSecondary, flexShrink: 0 }}>Device prefix</span>
              <input className="txt-input" style={{ flex: 1 }} value={haPrefix} onChange={(e) => setHaPrefix(e.target.value)} />
              <button
                onClick={() => setHaConfig(autoFillHaEntities(haPrefix))}
                style={{ fontSize: 12, padding: '7px 12px', borderRadius: 8, border: `1px solid ${C.teal}`, background: C.tealTint, color: C.teal, cursor: 'pointer', fontWeight: 700, whiteSpace: 'nowrap' }}
              >
                Auto-fill
              </button>
            </div>

            <details style={{ marginBottom: 14 }}>
              <summary style={{ fontSize: 12, color: C.textSecondary, cursor: 'pointer' }}>
                Show individual entity fields (any inverter brand - search your real entities below, not just Luxpower's naming)
              </summary>
              <div style={{ marginTop: 10 }}>
                {Object.keys(HA_ENTITY_SUFFIXES).map((key) => (
                  <div key={key} style={{ display: 'flex', gap: 8, alignItems: 'center', marginBottom: 6 }}>
                    <span style={{ fontSize: 11, color: C.textFaint, width: 140, flexShrink: 0 }}>{key}</span>
                    <input
                      className="txt-input"
                      style={{ flex: 1, fontSize: 11 }}
                      list="sensor-entity-options"
                      placeholder="Type to search your entities..."
                      value={haConfig[key]}
                      onChange={(e) => setHaConfig((p) => ({ ...p, [key]: e.target.value }))}
                    />
                  </div>
                ))}
              </div>
            </details>

            {haStatus.lastFetch && (
              <div style={{ fontSize: 11, color: haStatus.error ? C.coral : C.teal, marginBottom: 10 }}>
                {haStatus.error || 'Connected - receiving live data.'}
              </div>
            )}

            <div style={{ display: 'flex', gap: 8 }}>
              <button
                onClick={() => setUseLiveHa((v) => !v)}
                style={{ fontSize: 13, padding: '8px 14px', borderRadius: 8, border: `1px solid ${useLiveHa ? C.teal : C.border}`, background: useLiveHa ? C.tealTint : C.panelAlt, color: useLiveHa ? C.teal : C.textSecondary, cursor: 'pointer', fontWeight: 700 }}
              >
                {useLiveHa ? 'Live: testing...' : 'Test connection'}
              </button>
              <button
                onClick={() => setHaSetupDone(true)}
                disabled={!useLiveHa || !haStatus.lastFetch || !!haStatus.error}
                style={{
                  fontSize: 13, padding: '8px 14px', borderRadius: 8, border: 'none', cursor: 'pointer', fontWeight: 700,
                  background: !useLiveHa || !haStatus.lastFetch || haStatus.error ? C.panelAlt : C.teal,
                  color: !useLiveHa || !haStatus.lastFetch || haStatus.error ? C.textFaint : C.bg,
                }}
              >
                Save & hide this setup
              </button>
            </div>

            {useLiveHa && (
              <div style={{ marginTop: 16, paddingTop: 16, borderTop: `1px solid ${C.border}` }}>
                <div style={{ fontSize: 12, color: C.textSecondary, marginBottom: 8 }}>Got Sonoff/eWeLink smart plugs?</div>
                <button
                  onClick={detectSonoffDevices}
                  style={{ fontSize: 12, padding: '7px 12px', borderRadius: 8, border: `1px solid ${C.teal}`, background: C.tealTint, color: C.teal, cursor: 'pointer', fontWeight: 700, fontFamily: "'Manrope', sans-serif" }}
                >
                  Scan for devices
                </button>

                {detectedDevices.length > 0 && (
                  <div style={{ marginTop: 10 }}>
                    <div style={{ fontSize: 11, color: C.textFaint, marginBottom: 8 }}>
                      Found {detectedDevices.length} - pick which ones are power loads worth tracking (not door sensors, cameras, etc.)
                    </div>
                    <div style={{ maxHeight: 220, overflowY: 'auto' }}>
                      {detectedDevices.map((d) => (
                        <label key={d.switchEntity} style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '6px 0', fontSize: 12, cursor: 'pointer' }}>
                          <input
                            type="checkbox"
                            checked={!!selectedDetected[d.switchEntity]}
                            onChange={(e) => setSelectedDetected((p) => ({ ...p, [d.switchEntity]: e.target.checked }))}
                          />
                          <span style={{ flex: 1, color: C.textPrimary }}>{d.label}</span>
                          <span style={{ color: d.powerEntity ? C.teal : C.textFaint, fontSize: 10 }}>{d.powerEntity ? 'has wattage' : 'switch only'}</span>
                        </label>
                      ))}
                    </div>
                    <button
                      onClick={addSelectedDetectedDevices}
                      disabled={!Object.values(selectedDetected).some(Boolean)}
                      style={{ marginTop: 10, fontSize: 12, padding: '7px 12px', borderRadius: 8, border: 'none', cursor: 'pointer', fontWeight: 700, background: C.teal, color: C.bg, opacity: Object.values(selectedDetected).some(Boolean) ? 1 : 0.4 }}
                    >
                      Add selected as loads
                    </button>
                  </div>
                )}
              </div>
            )}
          </div>
        )}

        {haSetupDone && (
          <div className="card fade-card" style={{ animationDelay: '0.17s', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <div>
              <div style={{ fontSize: 13, fontWeight: 700, color: useLiveHa && !haStatus.error ? C.teal : C.textSecondary }}>
                {useLiveHa ? (haStatus.error ? 'Live data: connection issue' : 'Live data: connected') : 'Live data: off'}
              </div>
              <div style={{ fontSize: 11, color: C.textFaint, marginTop: 2 }}>
                {haStatus.error || (haStatus.lastFetch ? `Updated ${haStatus.lastFetch.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', second: '2-digit' })}` : 'Manual entry mode')}
              </div>
            </div>
            <div style={{ display: 'flex', gap: 8 }}>
              <button onClick={() => setUseLiveHa((v) => !v)} style={{ fontSize: 12, padding: '6px 12px', borderRadius: 8, border: `1px solid ${useLiveHa ? C.teal : C.border}`, background: useLiveHa ? C.tealTint : C.panelAlt, color: useLiveHa ? C.teal : C.textSecondary, cursor: 'pointer', fontWeight: 700 }}>
                {useLiveHa ? 'On' : 'Off'}
              </button>
              <button onClick={() => setHaSetupDone(false)} style={{ fontSize: 12, padding: '6px 12px', borderRadius: 8, border: `1px solid ${C.border}`, background: C.panelAlt, color: C.textSecondary, cursor: 'pointer' }}>
                Reconfigure
              </button>
            </div>
          </div>
        )}

        {useLiveHa && haSetupDone && !settings.hideInverterModel && (
          <div className="card fade-card" style={{ animationDelay: '0.172s' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 }}>
              <div style={{ fontSize: 12, color: C.textSecondary }}>Inverter model</div>
              <button
                onClick={() => fetchInverterModel(true)}
                disabled={inverterModelLoading}
                style={{ fontSize: 11, padding: '4px 10px', borderRadius: 6, border: `1px solid ${C.border}`, background: C.panelAlt, color: C.textSecondary, cursor: inverterModelLoading ? 'default' : 'pointer' }}
              >
                {inverterModelLoading ? 'Checking...' : inverterModel ? 'Re-check' : 'Detect'}
              </button>
            </div>
            {inverterModel && inverterModel.error && (
              <div style={{ fontSize: 11, color: C.textFaint, lineHeight: 1.5 }}>Couldn't detect automatically: {inverterModel.error}</div>
            )}
            {inverterModel && !inverterModel.error && (
              <>
                <div style={{ fontSize: 15, fontWeight: 700 }}>{inverterModel.manufacturer} {inverterModel.model}</div>
                {KNOWN_INVERTER_SPECS[inverterModel.model] && (
                  <div style={{ fontSize: 11, color: C.textFaint, marginTop: 6, lineHeight: 1.5 }}>
                    {KNOWN_INVERTER_SPECS[inverterModel.model].mpptLimitWatts === settings.mpptLimitWatts ? (
                      <>Matches your current per-string MPPT limit ({settings.mpptLimitWatts}W) - looks right.</>
                    ) : (
                      <>
                        This model's datasheet lists {KNOWN_INVERTER_SPECS[inverterModel.model].mpptLimitWatts}W per MPPT, but your
                        current setting is {settings.mpptLimitWatts}W. Worth double-checking against your own datasheet before
                        changing anything - this isn't applied automatically.
                      </>
                    )}
                  </div>
                )}
                {!KNOWN_INVERTER_SPECS[inverterModel.model] && (
                  <div style={{ fontSize: 11, color: C.textFaint, marginTop: 6, lineHeight: 1.5 }}>
                    Detected, but this model isn't one we have a verified per-MPPT figure for yet - check your own datasheet for the
                    correct "per-string MPPT limit" value in Settings.
                  </div>
                )}
              </>
            )}
            {!inverterModel && (
              <div style={{ fontSize: 11, color: C.textFaint }}>Not checked yet - uses the device registry, which only the Home Assistant WebSocket API exposes (everything else here uses plain REST).</div>
            )}
          </div>
        )}

        {useLiveHa && liveExcessWatts !== null && (
          <div className="card fade-card" style={{ animationDelay: '0.175s', background: liveExcessWatts > 0 ? C.tealTint : C.panelAlt }}>
            <div style={{ fontSize: 12, color: C.textSecondary, marginBottom: 6 }}>Live excess power right now</div>
            <div style={{ fontSize: 26, fontWeight: 800, fontFamily: "'JetBrains Mono', monospace", color: liveExcessWatts > 0 ? C.teal : C.textPrimary }}>
              {liveExcessWatts > 0 ? `+${liveExcessWatts}` : liveExcessWatts} W
            </div>
            <div style={{ fontSize: 11, color: C.textFaint, marginTop: 4 }}>
              {livePvTotal !== null ? `${Math.round(livePvTotal)}W generating` : ''}{liveData.loadPower != null ? ` - ${Math.round(liveData.loadPower)}W load` : ''}
              {liveExcessWatts > 0 ? ' - genuinely spare right now' : ' - no surplus at the moment'}
            </div>
          </div>
        )}

        {useLiveHa && (
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(140px, 1fr))', gap: 10 }}>
            <div className="card fade-card" style={{ animationDelay: '0.176s', padding: 16 }}>
              <div style={{ fontSize: 11, color: C.textFaint, marginBottom: 6 }}>Solar (live)</div>
              <div style={{ fontSize: 20, fontWeight: 800, fontFamily: "'JetBrains Mono', monospace", color: C.amber }}>
                {livePvTotal !== null ? Math.round(livePvTotal) : '-'} W
              </div>
            </div>
            <div className="card fade-card" style={{ animationDelay: '0.177s', padding: 16 }}>
              <div style={{ fontSize: 11, color: C.textFaint, marginBottom: 6 }}>Battery (live)</div>
              <div style={{ fontSize: 20, fontWeight: 800, fontFamily: "'JetBrains Mono', monospace", color: liveFlows && liveFlows.batteryToHome ? C.coral : C.teal }}>
                {liveFlows && liveFlows.batteryToHome ? `-${Math.round(liveData.batteryDischargePower || 0)}` : liveFlows && liveFlows.solarToBattery ? `+${Math.round(liveData.batteryChargePower || 0)}` : '0'} W
              </div>
              {liveData.batteryTemperature != null && (
                <div style={{ fontSize: 10, color: C.textFaint, marginTop: 4 }}>
                  {Math.round(liveData.batteryTemperature)}°C
                  {todayTempPeak && ` (today's peak ${Math.round(todayTempPeak.peakTempC)}°C at ${todayTempPeak.peakTime})`}
                </div>
              )}
            </div>
            <div className="card fade-card" style={{ animationDelay: '0.1775s', padding: 16 }}>
              <div style={{ fontSize: 11, color: C.textFaint, marginBottom: 6 }}>Grid (live)</div>
              <div style={{ fontSize: 20, fontWeight: 800, fontFamily: "'JetBrains Mono', monospace", color: liveFlows && liveFlows.gridToHome ? C.coral : C.textPrimary }}>
                {liveFlows && liveFlows.gridToHome ? `${Math.round(liveData.gridImportPower || 0)}` : liveFlows && liveFlows.homeToGrid ? `${Math.round(liveData.gridExportPower || 0)}` : '0'} W
              </div>
              {liveData.gridConnected != null && (
                <div style={{ fontSize: 10, color: liveData.gridConnected ? C.teal : C.coral, marginTop: 4 }}>
                  {liveData.gridConnected ? 'Connected' : 'No grid feed'}
                </div>
              )}
            </div>
            {gridImportData.last30DaysKwh != null && (
              <div className="card fade-card" style={{ animationDelay: '0.1777s', padding: 16 }}>
                <div style={{ fontSize: 11, color: C.textFaint, marginBottom: 6 }}>Grid import (30d)</div>
                <div style={{ fontSize: 20, fontWeight: 800, fontFamily: "'JetBrains Mono', monospace", color: C.textPrimary }}>
                  {round1(gridImportData.last30DaysKwh)} kWh
                </div>
              </div>
            )}
          </div>
        )}

        {!settings.hideLoadShedding && (
        <div className="card fade-card" style={{ animationDelay: '0.178s' }}>
          <div style={{ fontSize: 12, color: C.textSecondary, marginBottom: 10 }}>Load shedding (EskomSePush)</div>

          {!eskomAreaId && (
            <>
              <div style={{ fontSize: 11, color: C.textFaint, lineHeight: 1.5, marginBottom: 10 }}>
                Free API token from eskomsepush.gumroad.com/l/api (personal use tier). Then search for your suburb below.
              </div>
              <input
                className="txt-input"
                style={{ width: '100%', marginBottom: 8 }}
                placeholder="EskomSePush API token"
                value={eskomToken}
                onChange={(e) => setEskomToken(e.target.value)}
              />
              <div style={{ display: 'flex', gap: 8, marginBottom: 8 }}>
                <input
                  className="txt-input"
                  style={{ flex: 1 }}
                  placeholder="Search your suburb..."
                  value={eskomSearchText}
                  onChange={(e) => setEskomSearchText(e.target.value)}
                  onKeyDown={(e) => e.key === 'Enter' && searchEskomAreas()}
                />
                <button onClick={searchEskomAreas} style={{ fontSize: 12, padding: '0 14px', borderRadius: 8, border: `1px solid ${C.teal}`, background: C.tealTint, color: C.teal, cursor: 'pointer', fontWeight: 700 }}>
                  Search
                </button>
              </div>
              {eskomSearchResults.map((area) => (
                <button
                  key={area.id}
                  onClick={() => selectEskomArea(area)}
                  style={{ display: 'block', width: '100%', textAlign: 'left', padding: '8px 10px', marginBottom: 4, borderRadius: 8, border: `1px solid ${C.border}`, background: C.panelAlt, color: C.textPrimary, cursor: 'pointer', fontSize: 12 }}
                >
                  {area.name} <span style={{ color: C.textFaint }}>- {area.region}</span>
                </button>
              ))}
            </>
          )}

          {eskomAreaId && (
            <>
              <div style={{ fontSize: 12, color: C.textSecondary, marginBottom: 8 }}>{eskomAreaName}</div>
              {(() => {
                if (!eskomStatus || eskomStatus.error) {
                  return <div style={{ fontSize: 12, color: C.textFaint }}>{eskomStatus && eskomStatus.error ? eskomStatus.error : 'Waiting for first fetch...'}</div>;
                }
                const events = eskomStatus.events || [];
                const nowMs = now.getTime();
                const active = events.find((e) => new Date(e.start).getTime() <= nowMs && new Date(e.end).getTime() >= nowMs);
                const next = events.find((e) => new Date(e.start).getTime() > nowMs);
                if (active) {
                  return (
                    <div style={{ background: C.coralTint, borderRadius: 10, padding: '10px 12px' }}>
                      <div style={{ fontSize: 13, fontWeight: 700, color: C.coral }}>Active now - {active.note}</div>
                      <div style={{ fontSize: 11, color: C.textFaint, marginTop: 2 }}>Until {new Date(active.end).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })}</div>
                    </div>
                  );
                }
                if (next) {
                  const hoursAway = round1((new Date(next.start).getTime() - nowMs) / 3600000);
                  return (
                    <div style={{ background: C.amberTint, borderRadius: 10, padding: '10px 12px' }}>
                      <div style={{ fontSize: 13, fontWeight: 700, color: C.amber }}>Next: {next.note}</div>
                      <div style={{ fontSize: 11, color: C.textFaint, marginTop: 2 }}>
                        In {hoursAway}h - {new Date(next.start).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })} to {new Date(next.end).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })}
                      </div>
                    </div>
                  );
                }
                return <div style={{ fontSize: 12, color: C.teal }}>Nothing scheduled right now.</div>;
              })()}
              <div style={{ fontSize: 10, color: C.textFaint, marginTop: 8 }}>
                {eskomStatus && eskomStatus.fetched ? `Updated ${new Date(eskomStatus.fetched).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })}` : ''}
                {' - checked every 2 hours to stay within the free API tier'}
              </div>

              {useLiveHa && haConfig.gridConnected && !settings.hideGridLossNotifyCard && (
                <div style={{ marginTop: 14, paddingTop: 14, borderTop: `1px solid ${C.border}` }}>
                  <div style={{ fontSize: 12, color: C.textSecondary, marginBottom: 6 }}>Notify me if the grid actually drops</div>
                  <div style={{ fontSize: 11, color: C.textFaint, lineHeight: 1.5, marginBottom: 8 }}>
                    Watches your real grid-connected sensor, not import wattage (which sits near zero on this system regardless of
                    whether grid is even there). Checks nearby community reports once per drop to note whether it looks area-wide -
                    but always notifies on the drop itself either way.
                  </div>
                  <select
                    className="txt-input"
                    style={{ width: '100%' }}
                    value={notifyService}
                    onChange={(e) => setNotifyServiceState(e.target.value)}
                  >
                    <option value="">No notification target selected</option>
                    {notifyServiceOptions.map((s) => <option key={s} value={s}>{s}</option>)}
                  </select>
                </div>
              )}

              {useLiveHa && !settings.hideSolarNotifyCard && (
                <div style={{ marginTop: 14, paddingTop: 14, borderTop: `1px solid ${C.border}` }}>
                  <div style={{ fontSize: 12, color: C.textSecondary, marginBottom: 6 }}>Notify me when solar generation is strong</div>
                  <div style={{ fontSize: 11, color: C.textFaint, lineHeight: 1.5, marginBottom: 8 }}>
                    Fires once when combined solar crosses above this, using the same notification target as above. Leave blank or 0
                    to turn this off.
                  </div>
                  <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
                    <input
                      type="number"
                      className="kwh-input"
                      style={{ flex: 1, width: 'auto' }}
                      placeholder="e.g. 5000"
                      value={solarNotifyThresholdWatts}
                      onChange={(e) => setSolarNotifyThresholdWatts(e.target.value)}
                    />
                    <span style={{ fontSize: 13, color: C.textSecondary }}>W</span>
                  </div>
                </div>
              )}

              {useLiveHa && !settings.hideVoltageNotifyCard && (
                <div style={{ marginTop: 14, paddingTop: 14, borderTop: `1px solid ${C.border}` }}>
                  <div style={{ fontSize: 12, color: C.textSecondary, marginBottom: 6 }}>Notify me when a string's voltage sags</div>
                  <div style={{ fontSize: 11, color: C.textFaint, lineHeight: 1.5, marginBottom: 8 }}>
                    Fires once per string when its voltage drops below this - a sag like that under load is the signature of
                    clipping, not just low generation. Checked independently for PV1 and PV2. Leave blank or 0 to turn this off.
                  </div>
                  <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
                    <input
                      type="number"
                      className="kwh-input"
                      style={{ flex: 1, width: 'auto' }}
                      placeholder="e.g. 320"
                      value={voltageNotifyThresholdV}
                      onChange={(e) => setVoltageNotifyThresholdV(e.target.value)}
                    />
                    <span style={{ fontSize: 13, color: C.textSecondary }}>V</span>
                  </div>
                </div>
              )}
            </>
          )}
        </div>
        )}

        {!settings.hideExtraSensorsCard && (
        <div className="card fade-card" style={{ animationDelay: '0.46s' }}>
          <div style={{ fontSize: 12, color: C.textSecondary, marginBottom: 10 }}>Extra sensors</div>
          <div style={{ fontSize: 11, color: C.textFaint, lineHeight: 1.5, marginBottom: 14 }}>
            No standard naming exists for these, so pick the right entity from your own list rather than relying on auto-detection.
          </div>
          <datalist id="extra-sensor-options">
            {sensorEntities.map((s) => (
              <option key={s.entity_id} value={s.entity_id}>{s.friendly_name}</option>
            ))}
          </datalist>
          {[
            { key: 'networkTrafficEntity', label: 'Network traffic', value: extraSensorValues.networkTraffic },
            { key: 'phWaterEntity', label: 'pH (water)', value: extraSensorValues.phWater },
            { key: 'gasBraaiTempEntity', label: 'Gas braai temp', value: extraSensorValues.gasBraaiTemp },
          ].map((row, i) => (
            <div key={row.key} style={{ display: 'flex', gap: 8, alignItems: 'center', marginBottom: i < 2 ? 10 : 0 }}>
              <span style={{ fontSize: 12, color: C.textSecondary, width: 110, flexShrink: 0 }}>{row.label}</span>
              <input
                className="txt-input"
                style={{ flex: 1, fontSize: 11 }}
                list="extra-sensor-options"
                placeholder="Type to search your entities..."
                value={settings[row.key]}
                onChange={(e) => setSettings((prev) => ({ ...prev, [row.key]: e.target.value }))}
              />
              {row.value && (
                <span style={{ fontSize: 13, fontFamily: "'JetBrains Mono', monospace", color: C.textPrimary, flexShrink: 0, minWidth: 50, textAlign: 'right' }}>
                  {row.value.state}{row.value.unit || ''}
                </span>
              )}
            </div>
          ))}
        </div>
        )}

        </>)}

        {activeTab === 'battery' && (<>
        <div className="card fade-card" style={{ animationDelay: '0.18s' }}>
          <div style={{ display: 'flex', alignItems: 'baseline', gap: 6, marginBottom: 14 }}>
            <input type="number" className="soc-num" min="0" max="100" value={Math.round(soc)} onChange={(e) => setSoc(Math.max(0, Math.min(100, Number(e.target.value) || 0)))} />
            <span style={{ fontSize: 14, color: C.textSecondary }}>% SOC - drag or type to update</span>
          </div>
          <input type="range" min="0" max="100" step="1" value={soc} onChange={(e) => setSoc(Number(e.target.value))} style={{ width: '100%', marginBottom: 6 }} />
          <div style={{ position: 'relative', height: 22 }}>
            {ticks.map((t) => (
              <div key={t.label} style={{ position: 'absolute', left: `${t.pct}%`, top: 0, transform: 'translateX(-50%)', textAlign: 'center' }}>
                <div style={{ width: 1, height: 6, background: C.borderStrong, margin: '0 auto' }} />
                <div style={{ fontSize: 10, color: C.textFaint, whiteSpace: 'nowrap', marginTop: 2 }}>{t.label}</div>
              </div>
            ))}
          </div>
        </div>

        <div className="card fade-card" style={{ animationDelay: '0.2s', padding: '18px 18px 16px' }}>
          {useLiveHa && (
            <div style={{ display: 'flex', justifyContent: 'flex-end', marginBottom: 6 }}>
              <div style={{ display: 'flex', gap: 4 }}>
                <button onClick={() => setPvViewMode('combined')} style={{ fontSize: 11, padding: '4px 10px', borderRadius: 6, border: `1px solid ${pvViewMode === 'combined' ? C.amber : C.border}`, background: pvViewMode === 'combined' ? C.amberTint : C.panelAlt, color: pvViewMode === 'combined' ? C.amber : C.textFaint, cursor: 'pointer', fontFamily: "'Manrope', sans-serif" }}>Combined</button>
                <button onClick={() => setPvViewMode('individual')} style={{ fontSize: 11, padding: '4px 10px', borderRadius: 6, border: `1px solid ${pvViewMode === 'individual' ? C.amber : C.border}`, background: pvViewMode === 'individual' ? C.amberTint : C.panelAlt, color: pvViewMode === 'individual' ? C.amber : C.textFaint, cursor: 'pointer', fontFamily: "'Manrope', sans-serif" }}>PV1 / PV2</button>
              </div>
            </div>
          )}

          <svg viewBox="0 0 400 330" style={{ width: '100%', maxWidth: 380, display: 'block', margin: '0 auto' }}>
            {/* battery <-> house flow */}
            {(() => {
              const batteryCharging = liveFlows ? liveFlows.solarToBattery : isSolarActive;
              const batteryDischarging = liveFlows ? liveFlows.batteryToHome : !isSolarActive;
              const batteryLineColor = batteryDischarging ? C.teal : batteryCharging ? C.amber : C.border;
              const batteryActive = liveFlows ? (batteryCharging || batteryDischarging) : true;
              return (
                <>
                  <line x1="92" y1="190" x2="140" y2="190" stroke={batteryLineColor} strokeWidth="2.5" className={batteryActive ? 'flowline' : 'flowline-off'} />
                  {batteryActive && (
                    <circle r="4" fill={batteryLineColor}>
                      <animateMotion dur="1.4s" repeatCount="indefinite" path={batteryDischarging ? 'M 92 190 L 140 190' : 'M 140 190 L 92 190'} />
                    </circle>
                  )}
                </>
              );
            })()}

            {/* grid <-> house flow */}
            {(() => {
              const gridImporting = liveFlows ? liveFlows.gridToHome : false;
              const gridExporting = liveFlows ? liveFlows.homeToGrid : false;
              const gridLineColor = gridImporting ? C.coral : gridExporting ? C.teal : C.border;
              const gridActive = gridImporting || gridExporting;
              return (
                <>
                  <line x1="230" y1="230" x2="230" y2="257" stroke={gridLineColor} strokeWidth="2.5" className={gridActive ? 'flowline' : 'flowline-off'} />
                  {gridActive && (
                    <circle r="4" fill={gridLineColor}>
                      <animateMotion dur="1.4s" repeatCount="indefinite" path={gridImporting ? 'M 230 257 L 230 230' : 'M 230 230 L 230 257'} />
                    </circle>
                  )}
                </>
              );
            })()}

            <line x1="220" y1="88" x2="230" y2="58" stroke={C.border} strokeWidth="1.5" />
            <line x1="320" y1="190" x2="352" y2="170" stroke={C.border} strokeWidth="1.5" />

            <polygon points="160,95 300,95 330,150 130,150" fill={C.panelAlt} stroke={C.border} strokeWidth="1.5" />
            {[165, 210, 255].map((x) => (
              <g key={x} className={isSolarActive ? 'pulse-node' : ''}>
                <rect x={x} y="90" width="40" height="16" rx="2" fill={isSolarActive ? C.amberDark : C.panelAlt} stroke={isSolarActive ? C.amber : C.border} strokeWidth="1.5" />
                <line x1={x + 20} y1="90" x2={x + 20} y2="106" stroke={isSolarActive ? C.amber : C.border} strokeWidth="1" />
              </g>
            ))}

            <rect x="140" y="150" width="180" height="80" fill={C.panelAlt} stroke={C.border} strokeWidth="1.5" />
            <rect x="160" y="170" width="20" height="20" fill={C.panel} stroke={C.border} strokeWidth="1.5" />
            <rect x="280" y="170" width="20" height="20" fill={C.panel} stroke={C.border} strokeWidth="1.5" />
            <rect x="218" y="195" width="24" height="35" fill={C.panel} stroke={C.border} strokeWidth="1.5" />

            <circle cx="60" cy="190" r="32" fill={C.panelAlt} stroke={C.teal} strokeWidth="2" className={liveFlows ? (liveFlows.solarToBattery || liveFlows.batteryToHome ? 'pulse-node' : '') : (!isSolarActive ? 'pulse-node' : '')} />
            <foreignObject x="45" y="168" width="30" height="30"><BatteryMedium size={18} color={C.teal} /></foreignObject>
            <text x="60" y="205" textAnchor="middle" fill={C.textPrimary} fontSize="13" fontFamily="JetBrains Mono, monospace" fontWeight="700">{round1(soc)}%</text>
            <text x="60" y="236" textAnchor="middle" fill={C.textFaint} fontSize="10" fontFamily="Manrope, sans-serif">Battery</text>
            <text x="60" y="250" textAnchor="middle" fill={liveFlows ? (liveFlows.batteryToHome ? C.teal : liveFlows.solarToBattery ? C.amber : C.textFaint) : (isSolarActive ? C.amber : C.teal)} fontSize="10" fontFamily="Manrope, sans-serif">
              {liveFlows
                ? (liveFlows.batteryToHome ? `discharging${liveData.batteryDischargePower ? ` ${Math.round(liveData.batteryDischargePower)}W` : ''}` : liveFlows.solarToBattery ? `charging${liveData.batteryChargePower ? ` ${Math.round(liveData.batteryChargePower)}W` : ''}` : 'idle')
                : (isSolarActive ? 'charging' : 'discharging')}
            </text>

            {pvViewMode === 'individual' && useLiveHa ? (
              <>
                <text x="190" y="48" textAnchor="middle" fill={C.textSecondary} fontSize="10" fontFamily="Manrope, sans-serif">PV1</text>
                <text x="190" y="34" textAnchor="middle" fill={pv1Clipping ? C.coral : C.amber} fontSize="13" fontFamily="JetBrains Mono, monospace" fontWeight="700">{liveData.pv1Power != null ? Math.round(liveData.pv1Power) : '-'} W</text>
                {liveData.pv1Voltage != null && (
                  <text x="190" y="60" textAnchor="middle" fill={C.textFaint} fontSize="9" fontFamily="JetBrains Mono, monospace">{round1(liveData.pv1Voltage)} V</text>
                )}
                <text x="270" y="48" textAnchor="middle" fill={C.textSecondary} fontSize="10" fontFamily="Manrope, sans-serif">PV2</text>
                <text x="270" y="34" textAnchor="middle" fill={pv2Clipping ? C.coral : C.amber} fontSize="13" fontFamily="JetBrains Mono, monospace" fontWeight="700">{liveData.pv2Power != null ? Math.round(liveData.pv2Power) : '-'} W</text>
                {liveData.pv2Voltage != null && (
                  <text x="270" y="60" textAnchor="middle" fill={C.textFaint} fontSize="9" fontFamily="JetBrains Mono, monospace">{round1(liveData.pv2Voltage)} V</text>
                )}
              </>
            ) : (
              <>
                <text x="230" y="48" textAnchor="middle" fill={C.textSecondary} fontSize="11" fontFamily="Manrope, sans-serif">Solar</text>
                <text x="230" y="34" textAnchor="middle" fill={C.amber} fontSize="14" fontFamily="JetBrains Mono, monospace" fontWeight="700">
                  {useLiveHa && livePvTotal !== null ? `${Math.round(livePvTotal)} W` : `${todaySolarDisplay} kWh`}
                </text>
                {useLiveHa && (liveData.pv1Voltage != null || liveData.pv2Voltage != null) && (
                  <text x="230" y="60" textAnchor="middle" fill={C.textFaint} fontSize="9" fontFamily="JetBrains Mono, monospace">
                    {liveData.pv1Voltage != null ? `${round1(liveData.pv1Voltage)}V` : '-'} / {liveData.pv2Voltage != null ? `${round1(liveData.pv2Voltage)}V` : '-'}
                  </text>
                )}
              </>
            )}

            <foreignObject x="352" y="140" width="26" height="26"><Home size={16} color={C.textSecondary} /></foreignObject>
            <text x="356" y="185" textAnchor="start" fill={C.textSecondary} fontSize="11" fontFamily="Manrope, sans-serif">Home</text>
            <text x="356" y="200" textAnchor="start" fill={C.textPrimary} fontSize="13" fontFamily="JetBrains Mono, monospace" fontWeight="700">
              {useLiveHa && liveData.loadPower != null ? `${Math.round(liveData.loadPower)} W` : `~${round1(settings.dailyAvgKwh)} kWh`}
            </text>

            <circle cx="230" cy="285" r="28" fill={C.panelAlt} stroke={liveFlows && (liveFlows.gridToHome || liveFlows.homeToGrid) ? (liveFlows.gridToHome ? C.coral : C.teal) : C.border} strokeWidth="2" />
            <foreignObject x="216" y="266" width="28" height="28"><Plug size={16} color={liveFlows && liveFlows.gridToHome ? C.coral : C.textFaint} /></foreignObject>
            <text x="230" y="320" textAnchor="middle" fill={C.textFaint} fontSize="10" fontFamily="Manrope, sans-serif">Grid</text>
            <text x="230" y="306" textAnchor="middle" fill={liveFlows && liveFlows.gridToHome ? C.coral : liveFlows && liveFlows.homeToGrid ? C.teal : C.textFaint} fontSize="11" fontFamily="JetBrains Mono, monospace" fontWeight="700">
              {liveFlows ? (liveFlows.gridToHome ? `${Math.round(liveData.gridImportPower)}W in` : liveFlows.homeToGrid ? `${Math.round(liveData.gridExportPower)}W out` : '0 W') : '-'}
            </text>
          </svg>

          {(pv1Clipping || pv2Clipping) && (
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, background: C.coralTint, borderRadius: 10, padding: '8px 12px', marginTop: 10 }}>
              <AlertTriangle size={16} color={C.coral} />
              <div style={{ fontSize: 12, color: C.coral }}>
                {pv1Clipping && pv2Clipping ? 'PV1 and PV2 are' : pv1Clipping ? 'PV1 is' : 'PV2 is'} at the {settings.mpptLimitWatts}W per-string limit - likely clipping, panels may be capable of more than the inverter can currently take.
              </div>
            </div>
          )}

          <div style={{ textAlign: 'center', fontSize: 12, color: C.textFaint, marginTop: 6 }}>
            {useLiveHa ? 'Live metered flow' : `${isSolarActive ? 'Solar feeding home and battery' : 'Battery feeding home'} - based on time of day, not live metered flow`}
          </div>
        </div>

        {guidance && (
          <div className="card fade-card" style={{ animationDelay: '0.25s' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', marginBottom: 6 }}>
              <div style={{ fontSize: 12, color: C.textSecondary }}>Right now, {formatTime(now)}</div>
              <div style={{ fontSize: 13, fontWeight: 700, color: C.amber }}>{guidance.phase}</div>
            </div>
            <div style={{ fontSize: 14, lineHeight: 1.5 }}>{guidance.message}</div>
            {hasEmpiricalPvData && (
              <div style={{ fontSize: 12, color: C.teal, marginTop: 8, paddingTop: 8, borderTop: `1px solid ${C.border}` }}>
                From your own {profileDayCount}-day history, this array's actual best window runs {String(empiricalPeakWindow.start).padStart(2, '0')}:00-{String(empiricalPeakWindow.end).padStart(2, '0')}:00, averaging ~{peakPvHour.kwh} kWh in its best hour{currentHourGoodSolar ? ' - you\'re in it right now.' : '.'}
              </div>
            )}
          </div>
        )}

        {Object.keys(batteryTempHistory).length > 0 && !settings.hideTempHistoryCard && (
          <div className="card fade-card" style={{ animationDelay: '0.3s' }}>
            <div style={{ fontSize: 12, color: C.textSecondary, marginBottom: 4 }}>Battery temperature history</div>
            <div style={{ fontSize: 11, color: C.textFaint, lineHeight: 1.5, marginBottom: 12 }}>
              Each day's peak temperature, when it happened, and what solar/load/charging looked like at that exact moment - tap or
              hover a bar for the detail.
            </div>
            <ResponsiveContainer width="100%" height={200}>
              <BarChart data={Object.entries(batteryTempHistory).sort(([a], [b]) => a.localeCompare(b)).map(([date, d]) => ({
                date: date.slice(5),
                temp: d.peakTempC,
                time: d.peakTime,
                pv: d.pvAtPeak,
                load: d.loadAtPeak,
                charge: d.chargeAtPeak,
              }))}>
                <XAxis dataKey="date" tick={{ fontSize: 10, fill: C.textFaint }} />
                <YAxis tick={{ fontSize: 10, fill: C.textFaint }} unit="°C" width={40} />
                <Tooltip
                  contentStyle={{ background: C.panelAlt, border: `1px solid ${C.border}`, borderRadius: 8, fontSize: 12 }}
                  labelStyle={{ color: C.textPrimary }}
                  formatter={(value, name, props) => {
                    const d = props.payload;
                    return [
                      `${value}°C at ${d.time} - solar ${d.pv != null ? Math.round(d.pv) : '-'}W, load ${d.load != null ? Math.round(d.load) : '-'}W, charging ${d.charge != null ? Math.round(d.charge) : '-'}W`,
                      'Peak',
                    ];
                  }}
                />
                <Bar dataKey="temp" fill={C.coral} radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        )}

        {dailyUsage.today && !settings.hideDailyUsageCards && (
          <div className="card fade-card" style={{ animationDelay: '0.32s' }}>
            <div style={{ fontSize: 12, color: C.textSecondary, marginBottom: 10 }}>Today's usage</div>
            <div style={{ display: 'flex', gap: 12 }}>
              <div style={{ flex: 1 }}>
                <div style={{ fontSize: 28, fontFamily: "'JetBrains Mono', monospace", fontWeight: 700 }}>{round1(dailyUsage.today.loadKwh)}</div>
                <div style={{ fontSize: 11, color: C.textFaint }}>kWh used so far</div>
              </div>
              <div style={{ flex: 1 }}>
                <div style={{ fontSize: 28, fontFamily: "'JetBrains Mono', monospace", fontWeight: 700, color: C.coral }}>{round1(dailyUsage.today.wastedKwh)}</div>
                <div style={{ fontSize: 11, color: C.textFaint }}>kWh wasted so far (free solar lost while battery was full)</div>
              </div>
            </div>
          </div>
        )}

        {Object.keys(dailyUsage.history).length > 0 && !settings.hideDailyUsageCards && (
          <div className="card fade-card" style={{ animationDelay: '0.34s' }}>
            <div style={{ fontSize: 12, color: C.textSecondary, marginBottom: 4 }}>Previous days: usage vs. wasted solar</div>
            <div style={{ fontSize: 11, color: C.textFaint, lineHeight: 1.5, marginBottom: 12 }}>
              "Wasted" is free solar generated while the battery was already at its full threshold (set in Settings) - power that had
              nowhere useful to go, not power actually drawn from anywhere.
            </div>
            <ResponsiveContainer width="100%" height={220}>
              <BarChart data={Object.entries(dailyUsage.history).sort(([a], [b]) => a.localeCompare(b)).map(([date, d]) => ({
                date: date.slice(5),
                loadKwh: d.loadKwh,
                wastedKwh: d.wastedKwh,
              }))}>
                <XAxis dataKey="date" tick={{ fontSize: 10, fill: C.textFaint }} />
                <YAxis tick={{ fontSize: 10, fill: C.textFaint }} unit="kWh" width={46} />
                <Tooltip
                  contentStyle={{ background: C.panelAlt, border: `1px solid ${C.border}`, borderRadius: 8, fontSize: 12 }}
                  labelStyle={{ color: C.textPrimary }}
                />
                <Legend wrapperStyle={{ fontSize: 11 }} />
                <Bar dataKey="loadKwh" name="Used (kWh)" fill={C.teal} radius={[4, 4, 0, 0]} />
                <Bar dataKey="wastedKwh" name="Wasted (kWh)" fill={C.coral} radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        )}

        {useLiveHa && (liveData.pv1Power != null || liveData.pv2Power != null) && !settings.hideLimitsCard && (() => {
          const strings = [
            { label: 'PV1', power: liveData.pv1Power, current: liveData.pv1Current, voltage: liveData.pv1Voltage },
            { label: 'PV2', power: liveData.pv2Power, current: liveData.pv2Current, voltage: liveData.pv2Voltage },
          ];
          const colorFor = { green: C.teal, amber: C.amber, red: C.coral };
          return (
            <div className="card fade-card" style={{ animationDelay: '0.36s' }}>
              <div style={{ fontSize: 12, color: C.textSecondary, marginBottom: 4 }}>SNA5000 input limits</div>
              <div style={{ fontSize: 11, color: C.textFaint, lineHeight: 1.5, marginBottom: 14 }}>
                Max 3200W / 13A per input, 480V max open-circuit voltage, 100-385V MPPT operating range.
                Current is measured if your integration exposes it, otherwise derived as P ÷ V and labelled accordingly.
              </div>
              {strings.map((s) => {
                const measuredCurrent = s.current != null;
                const derivedCurrent = !measuredCurrent && s.power != null && s.voltage != null && s.voltage > 0 ? s.power / s.voltage : null;
                const currentValue = measuredCurrent ? s.current : derivedCurrent;
                const wattsBand = pvMaxBand(s.power, PV_LIMIT_MAX_WATTS);
                const ampsBand = pvMaxBand(currentValue, PV_LIMIT_MAX_AMPS);
                const voltsBand = pvVoltageBand(s.voltage);
                const anyOverSpec = (wattsBand && wattsBand.overSpec) || (ampsBand && ampsBand.overSpec) || (voltsBand && voltsBand.overSpec);
                return (
                  <div key={s.label} style={{ marginBottom: 16, paddingBottom: 16, borderBottom: `1px solid ${C.border}` }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
                      <span style={{ fontSize: 13, fontWeight: 700 }}>{s.label}</span>
                      {anyOverSpec && (
                        <span style={{ fontSize: 10, fontWeight: 700, color: C.coral, background: C.coralTint, padding: '2px 8px', borderRadius: 6 }}>OVER SPEC</span>
                      )}
                    </div>
                    {[
                      { label: 'Power', value: s.power, band: wattsBand, unit: 'W', max: PV_LIMIT_MAX_WATTS },
                      { label: `Current${!measuredCurrent && currentValue != null ? ' (derived)' : ''}`, value: currentValue, band: ampsBand, unit: 'A', max: PV_LIMIT_MAX_AMPS },
                    ].map((row) => (
                      <div key={row.label} style={{ marginBottom: 8 }}>
                        <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 11, color: C.textFaint, marginBottom: 3 }}>
                          <span>{row.label}</span>
                          <span style={{ fontFamily: "'JetBrains Mono', monospace", color: row.band ? colorFor[row.band.color] : C.textFaint }}>
                            {row.value != null ? `${round1(row.value)}${row.unit}` : '-'} / {row.max}{row.unit}
                          </span>
                        </div>
                        <div style={{ height: 6, borderRadius: 3, background: C.panelAlt, overflow: 'hidden' }}>
                          {row.band && (
                            <div style={{ height: '100%', width: `${Math.min(row.band.pct, 1) * 100}%`, background: colorFor[row.band.color], borderRadius: 3 }} />
                          )}
                        </div>
                      </div>
                    ))}
                    {s.voltage != null && (() => {
                      const markerPct = Math.max(0, Math.min(s.voltage, PV_VOLTAGE_SCALE_MAX)) / PV_VOLTAGE_SCALE_MAX * 100;
                      return (
                        <div style={{ marginTop: 4 }}>
                          <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 11, color: C.textFaint, marginBottom: 3 }}>
                            <span>Voltage</span>
                            <span style={{ fontFamily: "'JetBrains Mono', monospace", color: voltsBand ? colorFor[voltsBand.color] : C.textFaint }}>
                              {round1(s.voltage)}V
                            </span>
                          </div>
                          <div style={{ position: 'relative', height: 6, borderRadius: 3, overflow: 'hidden', display: 'flex' }}>
                            {PV_VOLTAGE_ZONES.map((z, i) => (
                              <div key={i} style={{ width: `${(z.to - z.from) / PV_VOLTAGE_SCALE_MAX * 100}%`, background: colorFor[z.color], opacity: 0.35 }} />
                            ))}
                            <div style={{ position: 'absolute', left: `${markerPct}%`, top: -2, bottom: -2, width: 2, background: voltsBand ? colorFor[voltsBand.color] : C.textPrimary, transform: 'translateX(-1px)' }} />
                          </div>
                          <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 9, color: C.textFaint, marginTop: 2 }}>
                            <span>0V</span>
                            <span>100V</span>
                            <span>385V</span>
                            <span>480V</span>
                          </div>
                          <div style={{ fontSize: 11, color: voltsBand ? colorFor[voltsBand.color] : C.textFaint, marginTop: 2 }}>
                            {voltsBand && voltsBand.overSpec ? 'Above the 480V open-circuit ceiling - unsafe' : voltsBand && voltsBand.outOfMpptRange ? 'Outside the 100-385V MPPT range - safe, but not optimal' : 'Within the 100-385V MPPT range - safe'}
                          </div>
                        </div>
                      );
                    })()}
                  </div>
                );
              })}
            </div>
          );
        })()}

        {useLiveHa && (liveData.faultCode !== undefined || liveData.warningCode !== undefined) && !settings.hideFaultsCard && (() => {
          function parseCode(raw) {
            if (raw == null || raw === '' || raw === 'unavailable' || raw === 'unknown') return null;
            const str = String(raw).trim();
            if (/^\d+$/.test(str)) return { num: parseInt(str, 10), raw: str, decodable: true };
            return { num: null, raw: str, decodable: false };
          }
          const fault = parseCode(liveData.faultCode);
          const warning = parseCode(liveData.warningCode);
          const faultActive = fault && fault.decodable && fault.num !== 0;
          const warningActive = warning && warning.decodable && warning.num !== 0;
          const faultDesc = faultActive ? FAULT_CODES[fault.num] : null;
          const warningDesc = warningActive ? WARNING_CODES[warning.num] : null;
          const faultHighlighted = faultActive && HIGHLIGHTED_CODES.E.includes(fault.num);
          const warningHighlighted = warningActive && HIGHLIGHTED_CODES.W.includes(warning.num);
          const nothingActive = !faultActive && !warningActive && !(fault && !fault.decodable) && !(warning && !warning.decodable);
          return (
            <div className="card fade-card" style={{ animationDelay: '0.37s' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 10 }}>
                <AlertTriangle size={16} color={faultActive ? C.coral : warningActive ? C.amber : C.textSecondary} />
                <div style={{ fontSize: 12, color: C.textSecondary }}>Faults & warnings</div>
              </div>
              {nothingActive && <div style={{ fontSize: 12, color: C.teal }}>No active faults or warnings.</div>}
              {faultActive && (
                <div style={{ background: faultHighlighted ? C.coralTint : 'transparent', border: `1px solid ${C.coral}`, borderRadius: 10, padding: '8px 12px', marginBottom: 8 }}>
                  <div style={{ fontSize: 13, fontWeight: 700, color: C.coral }}>E{String(fault.num).padStart(3, '0')}{faultHighlighted ? ' - highlighted' : ''}</div>
                  <div style={{ fontSize: 12, color: C.textPrimary, marginTop: 2 }}>{faultDesc || 'Not in the verified code list - raw value shown, not decoded.'}</div>
                </div>
              )}
              {warningActive && (
                <div style={{ background: warningHighlighted ? C.amberTint : 'transparent', border: `1px solid ${C.amber}`, borderRadius: 10, padding: '8px 12px', marginBottom: 8 }}>
                  <div style={{ fontSize: 13, fontWeight: 700, color: C.amber }}>W{String(warning.num).padStart(3, '0')}{warningHighlighted ? ' - highlighted' : ''}</div>
                  <div style={{ fontSize: 12, color: C.textPrimary, marginTop: 2 }}>{warningDesc || 'Not in the verified code list - raw value shown, not decoded.'}</div>
                </div>
              )}
              {fault && !fault.decodable && (
                <div style={{ fontSize: 11, color: C.textFaint, marginBottom: 6 }}>Fault entity reports "{fault.raw}" - not a plain number, so not decoded against the code table.</div>
              )}
              {warning && !warning.decodable && (
                <div style={{ fontSize: 11, color: C.textFaint }}>Warning entity reports "{warning.raw}" - not a plain number, so not decoded against the code table.</div>
              )}
            </div>
          );
        })()}

        {useLiveHa && liveData.lastFaultCode !== undefined && liveData.lastFaultCode != null && liveData.lastFaultCode !== '' && !settings.hideFaultsCard && (() => {
          const str = String(liveData.lastFaultCode).trim();
          const decodable = /^\d+$/.test(str);
          const num = decodable ? parseInt(str, 10) : null;
          const desc = decodable ? FAULT_CODES[num] : null;
          return (
            <div className="card fade-card" style={{ animationDelay: '0.375s' }}>
              <div style={{ fontSize: 12, color: C.textSecondary, marginBottom: 8 }}>Last fault on record</div>
              <div style={{ fontSize: 13, fontWeight: 700 }}>{decodable ? `E${String(num).padStart(3, '0')}` : str}</div>
              <div style={{ fontSize: 12, color: C.textFaint, marginTop: 2 }}>{decodable ? (desc || 'Not in the verified code list.') : 'Raw value - not a plain number, not decoded.'}</div>
            </div>
          );
        })()}

        {clippingData.today && (clippingData.today.pv1.minutes > 0 || clippingData.today.pv2.minutes > 0) && !settings.hideClippingCards && (
          <div className="card fade-card" style={{ animationDelay: '0.33s' }}>
            <div style={{ fontSize: 12, color: C.textSecondary, marginBottom: 10 }}>Clipping today</div>
            <div style={{ display: 'flex', gap: 16 }}>
              {['pv1', 'pv2'].map((side) => (
                <div key={side} style={{ flex: 1 }}>
                  <div style={{ fontSize: 11, color: C.textFaint, textTransform: 'uppercase' }}>{side}</div>
                  <div style={{ fontSize: 22, fontFamily: "'JetBrains Mono', monospace", fontWeight: 700, color: clippingData.today[side].minutes > 0 ? C.coral : C.textPrimary }}>
                    {Math.round(clippingData.today[side].minutes)} min
                  </div>
                  {clippingData.today[side].lowestVoltage != null && (
                    <div style={{ fontSize: 11, color: C.textFaint, marginTop: 2 }}>
                      Voltage sagged to {round1(clippingData.today[side].lowestVoltage)}V (peak {Math.round(clippingData.today[side].peakWatts)}W)
                    </div>
                  )}
                </div>
              ))}
            </div>
          </div>
        )}

        {Object.keys(clippingData.history).length > 0 && !settings.hideClippingCards && (
          <div className="card fade-card" style={{ animationDelay: '0.35s' }}>
            <div style={{ fontSize: 12, color: C.textSecondary, marginBottom: 4 }}>Previous days: clipping minutes</div>
            <div style={{ fontSize: 11, color: C.textFaint, lineHeight: 1.5, marginBottom: 12 }}>
              Minutes each string spent at or above {Math.round(CLIPPING_THRESHOLD * 100)}% of the per-string MPPT limit - the
              inverter capping what it can take, not a fault. Pairs with the voltage sag shown for today above: a dip in voltage
              during a clipping period is the panels being held back from their true output, not a sensor issue.
            </div>
            <ResponsiveContainer width="100%" height={220}>
              <BarChart data={Object.entries(clippingData.history).sort(([a], [b]) => a.localeCompare(b)).map(([date, d]) => ({
                date: date.slice(5),
                pv1: d.pv1.minutes,
                pv2: d.pv2.minutes,
              }))}>
                <XAxis dataKey="date" tick={{ fontSize: 10, fill: C.textFaint }} />
                <YAxis tick={{ fontSize: 10, fill: C.textFaint }} unit="m" width={40} />
                <Tooltip
                  contentStyle={{ background: C.panelAlt, border: `1px solid ${C.border}`, borderRadius: 8, fontSize: 12 }}
                  labelStyle={{ color: C.textPrimary }}
                />
                <Legend wrapperStyle={{ fontSize: 11 }} />
                <Bar dataKey="pv1" name="PV1 (min)" fill={C.amber} radius={[4, 4, 0, 0]} />
                <Bar dataKey="pv2" name="PV2 (min)" fill={C.coral} radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        )}

        {Object.keys(batteryPctDaily.history).length > 0 && !settings.hideBatteryPctDailyCard && (() => {
          const rows = Object.entries(batteryPctDaily.history)
            .sort(([a], [b]) => a.localeCompare(b))
            .map(([date, d]) => ({ date: date.slice(5), min: d.min, end: d.end }));
          return (
            <div className="card fade-card" style={{ animationDelay: '0.355s' }}>
              <div style={{ fontSize: 12, color: C.textSecondary, marginBottom: 4 }}>Daily battery %: dropped to / ended at</div>
              <div style={{ fontSize: 11, color: C.textFaint, lineHeight: 1.5, marginBottom: 12 }}>
                The lowest state of charge reached each day (typically overnight, before solar starts recharging it) against what
                it had recovered to by the time that day's reading last updated - a quick visual for how well each day's solar
                yield kept up with overnight draw.
              </div>
              {batteryPctDaily.today && (
                <div style={{ display: 'flex', gap: 16, marginBottom: 12 }}>
                  <div>
                    <div style={{ fontSize: 10, color: C.textFaint }}>Today's low so far</div>
                    <div style={{ fontSize: 18, fontFamily: "'JetBrains Mono', monospace", fontWeight: 700, color: C.coral }}>{Math.round(batteryPctDaily.today.min)}%</div>
                  </div>
                  <div>
                    <div style={{ fontSize: 10, color: C.textFaint }}>Most recent reading</div>
                    <div style={{ fontSize: 18, fontFamily: "'JetBrains Mono', monospace", fontWeight: 700, color: C.teal }}>{Math.round(batteryPctDaily.today.end)}%</div>
                  </div>
                </div>
              )}
              <ResponsiveContainer width="100%" height={220}>
                <BarChart data={rows}>
                  <XAxis dataKey="date" tick={{ fontSize: 10, fill: C.textFaint }} />
                  <YAxis tick={{ fontSize: 10, fill: C.textFaint }} unit="%" width={40} domain={[0, 100]} />
                  <Tooltip
                    contentStyle={{ background: C.panelAlt, border: `1px solid ${C.border}`, borderRadius: 8, fontSize: 12 }}
                    labelStyle={{ color: C.textPrimary }}
                  />
                  <Legend wrapperStyle={{ fontSize: 11 }} />
                  <Bar dataKey="min" name="Dropped to" fill={C.coral} radius={[4, 4, 0, 0]} />
                  <Bar dataKey="end" name="Ended at" fill={C.teal} radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          );
        })()}

        {voltagePvHistory.length > 1 && !settings.hideVoltagePvHistoryCard && (
          <div className="card fade-card" style={{ animationDelay: '0.36s' }}>
            <div style={{ fontSize: 12, color: C.textSecondary, marginBottom: 4 }}>Voltage & PV history</div>
            <div style={{ fontSize: 11, color: C.textFaint, lineHeight: 1.5, marginBottom: 12 }}>
              A rolling sample every 15 minutes (roughly the last {Math.round(voltagePvHistory.length / 96)} days), not just a daily
              total - for spotting a trend or an odd dip that a single day's summary would hide.
            </div>
            <div style={{ fontSize: 11, color: C.textFaint, marginBottom: 4 }}>Power (W)</div>
            <ResponsiveContainer width="100%" height={160}>
              <AreaChart data={voltagePvHistory.map((s) => ({ time: s.time, pv1: s.pv1Power, pv2: s.pv2Power }))}>
                <XAxis dataKey="time" tick={{ fontSize: 9, fill: C.textFaint }} tickFormatter={(t) => t.slice(5, 16).replace('T', ' ')} minTickGap={40} />
                <YAxis tick={{ fontSize: 10, fill: C.textFaint }} width={40} />
                <Tooltip
                  contentStyle={{ background: C.panelAlt, border: `1px solid ${C.border}`, borderRadius: 8, fontSize: 12 }}
                  labelStyle={{ color: C.textPrimary }}
                  labelFormatter={(t) => t.slice(0, 16).replace('T', ' ')}
                />
                <Area type="monotone" dataKey="pv1" name="PV1" stroke={C.amber} fill={C.amber} fillOpacity={0.15} />
                <Area type="monotone" dataKey="pv2" name="PV2" stroke={C.coral} fill={C.coral} fillOpacity={0.15} />
              </AreaChart>
            </ResponsiveContainer>
            <div style={{ fontSize: 11, color: C.textFaint, marginBottom: 4, marginTop: 10 }}>Voltage (V)</div>
            <ResponsiveContainer width="100%" height={160}>
              <AreaChart data={voltagePvHistory.map((s) => ({ time: s.time, pv1v: s.pv1Voltage, pv2v: s.pv2Voltage }))}>
                <XAxis dataKey="time" tick={{ fontSize: 9, fill: C.textFaint }} tickFormatter={(t) => t.slice(5, 16).replace('T', ' ')} minTickGap={40} />
                <YAxis tick={{ fontSize: 10, fill: C.textFaint }} width={40} />
                <Tooltip
                  contentStyle={{ background: C.panelAlt, border: `1px solid ${C.border}`, borderRadius: 8, fontSize: 12 }}
                  labelStyle={{ color: C.textPrimary }}
                  labelFormatter={(t) => t.slice(0, 16).replace('T', ' ')}
                />
                <Area type="monotone" dataKey="pv1v" name="PV1 V" stroke={C.teal} fill={C.teal} fillOpacity={0.15} />
                <Area type="monotone" dataKey="pv2v" name="PV2 V" stroke={C.textPrimary} fill={C.textPrimary} fillOpacity={0.1} />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        )}

        {voltagePvHistory.length > 1 && !settings.hideDayPatternCard && (
          <div className="card fade-card" style={{ animationDelay: '0.357s' }}>
            <div style={{ fontSize: 12, color: C.textSecondary, marginBottom: 4 }}>24h power pattern</div>
            <div style={{ fontSize: 11, color: C.textFaint, lineHeight: 1.5, marginBottom: 12 }}>
              Solar generation, household load, and battery flow together over the same rolling window above - the shape of a
              day: solar ramping up, covering load through the day, battery picking up the gap overnight, solar resuming the
              next morning. Battery flow is signed - above the line is discharging, below is charging.
            </div>
            <ResponsiveContainer width="100%" height={220}>
              <LineChart data={voltagePvHistory.map((s) => ({ time: s.time, pv: (s.pv1Power || 0) + (s.pv2Power || 0), load: s.loadPower, battery: s.batteryNetPower }))}>
                <XAxis dataKey="time" tick={{ fontSize: 9, fill: C.textFaint }} tickFormatter={(t) => t.slice(5, 16).replace('T', ' ')} minTickGap={40} />
                <YAxis tick={{ fontSize: 10, fill: C.textFaint }} width={44} />
                <Tooltip
                  contentStyle={{ background: C.panelAlt, border: `1px solid ${C.border}`, borderRadius: 8, fontSize: 12 }}
                  labelStyle={{ color: C.textPrimary }}
                  labelFormatter={(t) => t.slice(0, 16).replace('T', ' ')}
                />
                <Legend wrapperStyle={{ fontSize: 11 }} />
                <Line type="monotone" dataKey="pv" name="Solar" stroke={C.amber} dot={false} />
                <Line type="monotone" dataKey="load" name="Load" stroke={C.coral} dot={false} />
                <Line type="monotone" dataKey="battery" name="Battery (+ discharge / - charge)" stroke={C.teal} dot={false} />
              </LineChart>
            </ResponsiveContainer>
          </div>
        )}

        {Object.keys(powerFlowData.history).length > 0 && (!settings.hideBatteryUsageCard || !settings.hideSolarUsageCard) && (() => {
          const rows = Object.entries(powerFlowData.history)
            .sort(([a], [b]) => a.localeCompare(b))
            .map(([date, d]) => ({ date: date.slice(5), batteryDischargeKwh: d.batteryDischargeKwh, solarDirectKwh: d.solarDirectKwh }));
          return (
            <>
              {!settings.hideBatteryUsageCard && (
                <div className="card fade-card" style={{ animationDelay: '0.358s' }}>
                  <div style={{ fontSize: 12, color: C.textSecondary, marginBottom: 4 }}>Battery usage per day</div>
                  <div style={{ fontSize: 11, color: C.textFaint, lineHeight: 1.5, marginBottom: 12 }}>
                    Daily kWh discharged from the battery - how much of each day's energy came from what you'd stored, rather
                    than straight from the sun or the grid.
                  </div>
                  {powerFlowData.today && (
                    <div style={{ fontSize: 18, fontFamily: "'JetBrains Mono', monospace", fontWeight: 700, color: C.teal, marginBottom: 10 }}>
                      {round1(powerFlowData.today.batteryDischargeKwh)} kWh <span style={{ fontSize: 11, color: C.textFaint, fontWeight: 400 }}>so far today</span>
                    </div>
                  )}
                  <ResponsiveContainer width="100%" height={180}>
                    <BarChart data={rows}>
                      <XAxis dataKey="date" tick={{ fontSize: 10, fill: C.textFaint }} />
                      <YAxis tick={{ fontSize: 10, fill: C.textFaint }} unit="kWh" width={46} />
                      <Tooltip contentStyle={{ background: C.panelAlt, border: `1px solid ${C.border}`, borderRadius: 8, fontSize: 12 }} labelStyle={{ color: C.textPrimary }} />
                      <Bar dataKey="batteryDischargeKwh" name="Discharged" fill={C.teal} radius={[4, 4, 0, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              )}

              {!settings.hideSolarUsageCard && (
                <div className="card fade-card" style={{ animationDelay: '0.359s' }}>
                  <div style={{ fontSize: 12, color: C.textSecondary, marginBottom: 4 }}>Solar-covered usage per day</div>
                  <div style={{ fontSize: 11, color: C.textFaint, lineHeight: 1.5, marginBottom: 12 }}>
                    An estimate - the portion of each day's load covered directly by solar generation in the moment, not what
                    went through the battery or grid first. Calculated the common way (the lower of solar output and load,
                    integrated over the day), but it can't perfectly reflect the inverter's own internal power-routing
                    decisions moment to moment - treat it as a good indicator of the pattern, not an exact meter reading.
                  </div>
                  {powerFlowData.today && (
                    <div style={{ fontSize: 18, fontFamily: "'JetBrains Mono', monospace", fontWeight: 700, color: C.amber, marginBottom: 10 }}>
                      {round1(powerFlowData.today.solarDirectKwh)} kWh <span style={{ fontSize: 11, color: C.textFaint, fontWeight: 400 }}>so far today</span>
                    </div>
                  )}
                  <ResponsiveContainer width="100%" height={180}>
                    <BarChart data={rows}>
                      <XAxis dataKey="date" tick={{ fontSize: 10, fill: C.textFaint }} />
                      <YAxis tick={{ fontSize: 10, fill: C.textFaint }} unit="kWh" width={46} />
                      <Tooltip contentStyle={{ background: C.panelAlt, border: `1px solid ${C.border}`, borderRadius: 8, fontSize: 12 }} labelStyle={{ color: C.textPrimary }} />
                      <Bar dataKey="solarDirectKwh" name="Solar-covered (est.)" fill={C.amber} radius={[4, 4, 0, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              )}
            </>
          );
        })()}

        {Object.keys(powerFlowData.history).length > 0 && !settings.hidePeakUsageCard && (() => {
          const now = new Date();
          const targetMonth = new Date(now.getFullYear(), now.getMonth() + peakMonthOffset, 1);
          const monthLabel = targetMonth.toLocaleDateString([], { month: 'long', year: 'numeric' });
          const monthPrefix = `${targetMonth.getFullYear()}-${String(targetMonth.getMonth() + 1).padStart(2, '0')}`;
          const monthRows = Object.entries(powerFlowData.history)
            .filter(([date]) => date.startsWith(monthPrefix))
            .sort(([a], [b]) => a.localeCompare(b))
            .map(([date, d]) => ({ date: date.slice(8), peakLoadWatts: d.peakLoadWatts }));
          const monthPeak = monthRows.length > 0 ? Math.max(...monthRows.map((r) => r.peakLoadWatts)) : null;
          const earliestDate = Object.keys(powerFlowData.history).sort()[0];
          const canGoEarlier = !earliestDate || monthPrefix > earliestDate.slice(0, 7);
          return (
            <div className="card fade-card" style={{ animationDelay: '0.3595s' }}>
              <div style={{ fontSize: 12, color: C.textSecondary, marginBottom: 4 }}>Daily peak usage</div>
              <div style={{ fontSize: 11, color: C.textFaint, lineHeight: 1.5, marginBottom: 12 }}>
                The highest load wattage reached each day - navigate month by month to compare how peak demand shifts across
                seasons (aircon/pool pump load in summer against heating load in winter, for instance).
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 }}>
                <button
                  onClick={() => setPeakMonthOffset((o) => o - 1)}
                  disabled={!canGoEarlier}
                  style={{ fontSize: 16, padding: '4px 12px', borderRadius: 8, border: `1px solid ${C.border}`, background: 'transparent', color: canGoEarlier ? C.textSecondary : C.textFaint, cursor: canGoEarlier ? 'pointer' : 'default' }}
                >‹</button>
                <span style={{ fontSize: 13, fontWeight: 700, color: C.textPrimary }}>{monthLabel}</span>
                <button
                  onClick={() => setPeakMonthOffset((o) => Math.min(0, o + 1))}
                  disabled={peakMonthOffset >= 0}
                  style={{ fontSize: 16, padding: '4px 12px', borderRadius: 8, border: `1px solid ${C.border}`, background: 'transparent', color: peakMonthOffset < 0 ? C.textSecondary : C.textFaint, cursor: peakMonthOffset < 0 ? 'pointer' : 'default' }}
                >›</button>
              </div>
              {monthPeak != null && (
                <div style={{ fontSize: 18, fontFamily: "'JetBrains Mono', monospace", fontWeight: 700, color: C.coral, marginBottom: 10 }}>
                  {Math.round(monthPeak)} W <span style={{ fontSize: 11, color: C.textFaint, fontWeight: 400 }}>peak this month</span>
                </div>
              )}
              {monthRows.length > 0 ? (
                <ResponsiveContainer width="100%" height={180}>
                  <BarChart data={monthRows}>
                    <XAxis dataKey="date" tick={{ fontSize: 10, fill: C.textFaint }} />
                    <YAxis tick={{ fontSize: 10, fill: C.textFaint }} unit="W" width={50} />
                    <Tooltip contentStyle={{ background: C.panelAlt, border: `1px solid ${C.border}`, borderRadius: 8, fontSize: 12 }} labelStyle={{ color: C.textPrimary }} />
                    <Bar dataKey="peakLoadWatts" name="Peak load" fill={C.coral} radius={[4, 4, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              ) : (
                <div style={{ fontSize: 12, color: C.textFaint, textAlign: 'center', padding: '20px 0' }}>No data for this month yet.</div>
              )}
            </div>
          );
        })()}

        {eventLog.length > 0 && !settings.hideEventLogCard && (() => {
          function eventColor(ev) {
            return ev.type === 'fault' ? C.coral : ev.type === 'warning' ? C.amber : ev.type === 'spike' ? C.teal : C.textSecondary;
          }
          function eventLabel(ev) {
            if (ev.type === 'fault' || ev.type === 'warning') return `${ev.code} ${ev.state === 'active' ? 'became active' : 'cleared'}: ${ev.description}`;
            if (ev.type === 'spike') return `${ev.string} jumped ${ev.direction === 'up' ? 'up' : 'down'} from ${ev.from}W to ${ev.to}W`;
            return ev.message;
          }
          function renderRow(ev, i, withBorder) {
            return (
              <div key={i} style={{ padding: '8px 0', borderTop: withBorder ? `1px solid ${C.border}` : 'none' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8 }}>
                  <span style={{ fontSize: 10, color: eventColor(ev), fontWeight: 700, textTransform: 'uppercase' }}>{ev.type}</span>
                  <span style={{ fontSize: 10, color: C.textFaint, fontFamily: "'JetBrains Mono', monospace" }}>
                    {new Date(ev.time).toLocaleString()}
                  </span>
                </div>
                <div style={{ fontSize: 12, color: C.textPrimary, marginTop: 2 }}>{eventLabel(ev)}</div>
              </div>
            );
          }
          const newestFirst = eventLog.slice().reverse();
          const recent = newestFirst.slice(0, 3);
          const rest = newestFirst.slice(3, 100);

          function exportEventLog() {
            const rows = [['Time', 'Type', 'Details']];
            newestFirst.forEach((ev) => rows.push([new Date(ev.time).toLocaleString(), ev.type, eventLabel(ev)]));
            downloadCsv(`solar-event-log-${new Date().toISOString().slice(0, 10)}.csv`, rows);
          }

          return (
            <div className="card fade-card" style={{ animationDelay: '0.37s' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 4 }}>
                <div style={{ fontSize: 12, color: C.textSecondary }}>Event log</div>
                <button
                  onClick={exportEventLog}
                  style={{ fontSize: 11, padding: '5px 10px', borderRadius: 6, border: `1px solid ${C.border}`, background: C.panelAlt, color: C.textSecondary, cursor: 'pointer' }}
                >
                  Export CSV
                </button>
              </div>
              <div style={{ fontSize: 11, color: C.textFaint, lineHeight: 1.5, marginBottom: 12 }}>
                Faults and warnings becoming active or clearing, every notification actually sent, and detected wattage/voltage
                spikes on PV1/PV2 and on any appliance with a wattage sensor configured - so a load ramping up right before an EPS
                overload shows up here too, for tracing what likely caused it. Kept server-side to the most recent 500 entries;
                export covers everything currently kept, not just what's shown below.
              </div>
              {recent.map((ev, i) => renderRow(ev, i, i > 0))}
              {rest.length > 0 && (
                <details>
                  <summary style={{ cursor: 'pointer', fontSize: 12, color: C.teal, padding: '8px 0', borderTop: `1px solid ${C.border}` }}>
                    Show {rest.length} earlier {rest.length === 1 ? 'entry' : 'entries'}
                  </summary>
                  {rest.map((ev, i) => renderRow(ev, i, true))}
                </details>
              )}
            </div>
          );
        })()}

        {!settings.hideApplianceEnergyCard && (() => {
          const PALETTE = [C.teal, C.amber, C.coral, C.textPrimary, C.textSecondary];
          // Returns null for a key that no longer matches a currently-configured appliance or
          // tracked entity - its historical numbers stay exactly where they are in storage, but
          // removing something should actually clean up the chart rather than leave a permanent
          // "tracked_172..." ghost label behind once nothing current resolves it anymore.
          function resolveLabel(key) {
            return (appliances[key] && appliances[key].label) || (trackedEntities[key] && trackedEntities[key].label) || null;
          }
          const todayEntries = Object.entries(applianceEnergy.today)
            .map(([key, v]) => ({ key, label: resolveLabel(key), kwh: v.kwh }))
            .filter((e) => e.label)
            .sort((a, b) => b.kwh - a.kwh);

          const mineAllKeys = Array.from(new Set(Object.values(applianceEnergy.history).flatMap((day) => Object.keys(day)))).filter((k) => resolveLabel(k));
          const mineHistoryRows = Object.entries(applianceEnergy.history)
            .sort(([a], [b]) => a.localeCompare(b))
            .map(([date, day]) => ({ date: date.slice(5), ...day }));

          const haAllKeys = Object.keys(haSourcedEnergy);
          const haDatesSet = new Set(haAllKeys.flatMap((key) => Object.keys(haSourcedEnergy[key])));
          const haHistoryRows = Array.from(haDatesSet).sort().map((date) => {
            const row = { date: date.slice(5) };
            haAllKeys.forEach((key) => { row[key] = (haSourcedEnergy[key][date] && haSourcedEnergy[key][date].kwh) || 0; });
            return row;
          });
          const haFlaggedCount = haAllKeys.reduce((sum, key) => sum + Object.values(haSourcedEnergy[key]).filter((d) => d.flagged).length, 0);

          const allKeys = energyViewMode === 'mine' ? mineAllKeys : haAllKeys;
          const historyRows = energyViewMode === 'mine' ? mineHistoryRows : haHistoryRows;
          const trackableEntities = [
            ...Object.entries(appliances).filter(([, a]) => a.powerEntity).map(([key, a]) => ({ key, label: a.label, powerEntity: a.powerEntity })),
            ...Object.entries(trackedEntities).map(([key, t]) => ({ key, label: t.label, powerEntity: t.powerEntity })),
          ];

          return (
            <div className="card fade-card" style={{ animationDelay: '0.38s' }}>
              <div style={{ fontSize: 12, color: C.textSecondary, marginBottom: 4 }}>Per-appliance daily usage</div>
              <div style={{ fontSize: 11, color: C.textFaint, lineHeight: 1.5, marginBottom: 12 }}>
                Every appliance with a wattage sensor configured, integrated the same way the whole-system daily usage above is -
                plus anything added below, for tracking an entity's daily kWh without needing a full appliance profile (kWh
                estimate, icon, scheduling) just to watch it.
              </div>

              <div style={{ display: 'flex', gap: 6, marginBottom: 14 }}>
                {[{ id: 'mine', label: 'My tracking' }, { id: 'ha', label: "Home Assistant's history" }].map((v) => (
                  <button
                    key={v.id}
                    onClick={() => setEnergyViewMode(v.id)}
                    style={{ fontSize: 11, fontWeight: 700, padding: '6px 12px', borderRadius: 8, cursor: 'pointer', border: `1px solid ${energyViewMode === v.id ? C.teal : C.border}`, background: energyViewMode === v.id ? C.tealTint : 'transparent', color: energyViewMode === v.id ? C.teal : C.textFaint }}
                  >
                    {v.label}
                  </button>
                ))}
              </div>

              {energyViewMode === 'ha' && (
                <div style={{ marginBottom: 14, padding: 10, background: C.panelAlt, borderRadius: 10 }}>
                  <div style={{ fontSize: 11, color: C.textFaint, lineHeight: 1.5, marginBottom: 10 }}>
                    Pulled from Home Assistant's own long-term statistics (what its Energy dashboard uses), kept completely
                    separate from "My tracking" above - nothing here ever overwrites or merges with that. A day flagged below is
                    a large outlier against that entity's own other days - a known Home Assistant issue is a sensor briefly going
                    offline and coming back with a corrupted cumulative value, so review a flagged day before trusting it rather
                    than assuming it's accurate.
                    {haFlaggedCount > 0 && <span style={{ color: C.amber, fontWeight: 700 }}> {haFlaggedCount} day{haFlaggedCount === 1 ? '' : 's'} currently flagged for review.</span>}
                  </div>
                  <div style={{ display: 'flex', gap: 6, alignItems: 'center', marginBottom: 10 }}>
                    <span style={{ fontSize: 11, color: C.textFaint }}>Pull the last</span>
                    <input type="number" className="kwh-input" style={{ width: 60 }} value={haBackfillDays} onChange={(e) => setHaBackfillDays(e.target.value)} />
                    <span style={{ fontSize: 11, color: C.textFaint }}>days, for:</span>
                  </div>
                  {trackableEntities.length === 0 && <div style={{ fontSize: 11, color: C.textFaint }}>No appliances or tracked entities with a wattage sensor configured yet.</div>}
                  {trackableEntities.map((t) => {
                    const preview = haBackfillPreview[t.key];
                    return (
                      <div key={t.key} style={{ marginBottom: 10, paddingTop: 10, borderTop: `1px solid ${C.border}` }}>
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                          <span style={{ fontSize: 12, color: C.textPrimary }}>{t.label}</span>
                          <button
                            onClick={() => previewHaBackfill(t.key, t.powerEntity)}
                            disabled={preview && preview.loading}
                            style={{ fontSize: 11, padding: '5px 10px', borderRadius: 6, border: `1px solid ${C.teal}`, background: C.tealTint, color: C.teal, cursor: 'pointer', fontWeight: 700 }}
                          >
                            {preview && preview.loading ? 'Pulling...' : 'Pull from Home Assistant'}
                          </button>
                        </div>
                        {preview && preview.error && <div style={{ fontSize: 11, color: C.coral, marginTop: 6 }}>{preview.error}</div>}
                        {preview && preview.days && (
                          <div style={{ marginTop: 8 }}>
                            <div style={{ fontSize: 11, color: C.textFaint, marginBottom: 6 }}>
                              {preview.days.length} day{preview.days.length === 1 ? '' : 's'} found
                              {preview.days.some((d) => d.flagged) && <span style={{ color: C.amber }}> - {preview.days.filter((d) => d.flagged).length} flagged, review before saving</span>}
                            </div>
                            <div style={{ maxHeight: 140, overflowY: 'auto', marginBottom: 8 }}>
                              {preview.days.map((d) => (
                                <div key={d.date} style={{ display: 'flex', justifyContent: 'space-between', fontSize: 11, padding: '3px 0', color: d.flagged ? C.amber : C.textSecondary }}>
                                  <span>{d.date}{d.flagged ? ' (flagged)' : ''}</span>
                                  <span style={{ fontFamily: "'JetBrains Mono', monospace" }}>{d.kwh} kWh</span>
                                </div>
                              ))}
                            </div>
                            <button
                              onClick={() => commitHaBackfill(t.key)}
                              style={{ fontSize: 12, padding: '6px 12px', borderRadius: 6, border: 'none', background: C.teal, color: C.bg, fontWeight: 700, cursor: 'pointer' }}
                            >
                              Save this to Home Assistant's history view
                            </button>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}

              {energyViewMode === 'mine' && (() => {
                const filteredTracked = Object.entries(trackedEntities).filter(([, t]) =>
                  !trackedSearchFilter.trim() || t.label.toLowerCase().includes(trackedSearchFilter.trim().toLowerCase())
                );
                const selectedCount = Object.values(trackedSelected).filter(Boolean).length;
                return (
                  <details style={{ marginBottom: 14 }}>
                    <summary style={{ cursor: 'pointer', fontSize: 12, color: C.teal, padding: '4px 0' }}>
                      Manage tracked entities ({Object.values(appliances).filter((a) => a.powerEntity).length + Object.keys(trackedEntities).length})
                    </summary>
                    <div style={{ marginTop: 10 }}>
                      {autoDetectPreview === null ? (
                        <button
                          onClick={runAutoDetectPreview}
                          style={{ fontSize: 11, padding: '6px 12px', borderRadius: 6, border: `1px solid ${C.teal}`, background: C.tealTint, color: C.teal, cursor: 'pointer', fontWeight: 700, marginBottom: 10 }}
                        >
                          Auto-detect Sonoff energy sensors
                        </button>
                      ) : (
                        <div style={{ background: C.panelAlt, borderRadius: 10, padding: 10, marginBottom: 14 }}>
                          <div style={{ fontSize: 11, color: C.textFaint, lineHeight: 1.5, marginBottom: 8 }}>
                            {autoDetectPreview.length === 0
                              ? 'No untracked entities with "energy" in their id were found.'
                              : `${autoDetectPreview.length} match${autoDetectPreview.length === 1 ? '' : 'es'} found - review before adding. Inverter-internal registers (PV1/PV2, EPS, Generator, Grid energy counters) aren't individual appliances, so uncheck anything like that.`}
                          </div>
                          <div style={{ maxHeight: 220, overflowY: 'auto', marginBottom: 10 }}>
                            {autoDetectPreview.map((m) => (
                              <label key={m.entity_id} style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '4px 0', fontSize: 11, cursor: 'pointer' }}>
                                <input type="checkbox" checked={m.selected} onChange={() => toggleAutoDetectMatch(m.entity_id)} />
                                <span style={{ color: C.textSecondary }}>{m.friendly_name} <span style={{ color: C.textFaint }}>({m.entity_id})</span></span>
                              </label>
                            ))}
                          </div>
                          <div style={{ display: 'flex', gap: 6 }}>
                            {autoDetectPreview.length > 0 && (
                              <button onClick={confirmAutoDetectAdd} style={{ fontSize: 12, padding: '6px 12px', borderRadius: 6, border: 'none', background: C.teal, color: C.bg, fontWeight: 700, cursor: 'pointer' }}>
                                Add {autoDetectPreview.filter((m) => m.selected).length} selected
                              </button>
                            )}
                            <button onClick={() => setAutoDetectPreview(null)} style={{ fontSize: 12, padding: '6px 12px', borderRadius: 6, border: `1px solid ${C.border}`, background: 'transparent', color: C.textFaint, cursor: 'pointer' }}>
                              Cancel
                            </button>
                          </div>
                        </div>
                      )}

                      {Object.keys(trackedEntities).length > 0 && (
                        <>
                          <input
                            className="txt-input"
                            style={{ width: '100%', fontSize: 11, marginBottom: 8 }}
                            placeholder={`Filter ${Object.keys(trackedEntities).length} tracked entities...`}
                            value={trackedSearchFilter}
                            onChange={(e) => setTrackedSearchFilter(e.target.value)}
                          />
                          {selectedCount > 0 && (
                            <button onClick={removeSelectedTrackedEntities} style={{ fontSize: 11, padding: '5px 10px', borderRadius: 6, border: `1px solid ${C.coral}`, background: C.coralTint, color: C.coral, cursor: 'pointer', fontWeight: 700, marginBottom: 8 }}>
                              Remove {selectedCount} selected
                            </button>
                          )}
                          <div style={{ maxHeight: 280, overflowY: 'auto', marginBottom: 10 }}>
                            {filteredTracked.map(([key, t]) => (
                              <div key={key} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: 11, padding: '4px 0' }}>
                                <label style={{ display: 'flex', alignItems: 'center', gap: 8, cursor: 'pointer', minWidth: 0 }}>
                                  <input type="checkbox" checked={!!trackedSelected[key]} onChange={() => toggleTrackedSelected(key)} />
                                  <span style={{ color: C.textSecondary, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{t.label} <span style={{ color: C.textFaint }}>({t.powerEntity})</span></span>
                                </label>
                                <button onClick={() => removeTrackedEntity(key)} style={{ background: 'none', border: 'none', cursor: 'pointer', padding: 2, flexShrink: 0 }}>
                                  <Trash2 size={13} color={C.textFaint} />
                                </button>
                              </div>
                            ))}
                            {filteredTracked.length === 0 && <div style={{ fontSize: 11, color: C.textFaint }}>No matches for "{trackedSearchFilter}".</div>}
                          </div>
                        </>
                      )}
                      <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginBottom: 10 }}>
                        <input className="txt-input" style={{ width: 140, fontSize: 11 }} placeholder="Label (e.g. Fish tank)" value={newTrackedLabel} onChange={(e) => setNewTrackedLabel(e.target.value)} />
                        <input className="txt-input" style={{ flex: 1, minWidth: 160, fontSize: 11 }} list="sensor-entity-options" placeholder="Type to search your entities..." value={newTrackedEntity} onChange={(e) => setNewTrackedEntity(e.target.value)} />
                        <button onClick={addTrackedEntity} style={{ fontSize: 12, padding: '6px 12px', borderRadius: 6, border: 'none', background: C.teal, color: C.bg, fontWeight: 700, cursor: 'pointer' }}>Add</button>
                      </div>

                      {todayEntries.map((e) => (
                        <div key={e.key} style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12, padding: '6px 0', borderTop: `1px solid ${C.border}` }}>
                          <span style={{ color: C.textPrimary }}>{e.label}</span>
                          <span style={{ fontFamily: "'JetBrains Mono', monospace", color: C.textSecondary }}>{round1(e.kwh)} kWh</span>
                        </div>
                      ))}
                    </div>
                  </details>
                );
              })()}

              {historyRows.length > 0 && (
                <>
                  <div style={{ fontSize: 11, color: C.textFaint, marginTop: 14, marginBottom: 4 }}>
                    Previous days {energyViewMode === 'ha' ? '(from Home Assistant)' : ''}
                  </div>
                  <ResponsiveContainer width="100%" height={200}>
                    <BarChart data={historyRows}>
                      <XAxis dataKey="date" tick={{ fontSize: 10, fill: C.textFaint }} />
                      <YAxis tick={{ fontSize: 10, fill: C.textFaint }} unit="kWh" width={46} />
                      <Tooltip
                        contentStyle={{ background: C.panelAlt, border: `1px solid ${C.border}`, borderRadius: 8, fontSize: 12 }}
                        labelStyle={{ color: C.textPrimary }}
                      />
                      <Legend wrapperStyle={{ fontSize: 11 }} />
                      {allKeys.map((key, i) => (
                        <Bar key={key} dataKey={key} name={resolveLabel(key)} stackId="a" fill={PALETTE[i % PALETTE.length]} radius={i === allKeys.length - 1 ? [4, 4, 0, 0] : undefined} />
                      ))}
                    </BarChart>
                  </ResponsiveContainer>
                </>
              )}
            </div>
          );
        })()}
        </>)}

        {activeTab === 'forecast' && (<>
        <div className="card fade-card" style={{ animationDelay: '0.3s' }}>
          <div style={{ fontSize: 12, color: C.textSecondary, marginBottom: 10 }}>End-of-day prediction</div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 14 }}>
            <span style={{ fontSize: 13, color: C.textSecondary, flex: 1 }}>kWh yielded so far today</span>
            <input type="number" className="kwh-input" step="0.1" min="0" value={yieldedToday} onChange={(e) => setYieldedToday(e.target.value)} placeholder="e.g. 10.6" />
          </div>

          {!prediction && (
            <div style={{ fontSize: 13, color: C.textFaint }}>
              Enter today's yield above to see a projection - needs a little way into the day first, since early-morning readings are too small to extrapolate reliably.
            </div>
          )}

          {prediction && (
            <>
              <div style={{ fontSize: 13, lineHeight: 1.5, marginBottom: 14 }}>
                At this pace, today implies roughly <b>{round1(prediction.impliedFullDay)} kWh</b> total, with about <b>{round1(prediction.remainingGen)} kWh</b> still to come before sunset.
                {histForToday && (
                  <span> Your own history for {todayCategory.toLowerCase()} days ({histForToday.count} logged) averages <b>{round1(histForToday.avg)} kWh</b> - {Math.abs(histForToday.avg - prediction.impliedFullDay) < 1 ? 'close to what today is tracking toward.' : histForToday.avg > prediction.impliedFullDay ? 'a bit higher than today is currently tracking.' : 'a bit lower than today is currently tracking.'}</span>
                )}
                {!histForToday && <span> No logged {todayCategory.toLowerCase()}-day history yet to compare against - log today's final total below once the day's done.</span>}
              </div>
              <div style={{ height: 110, marginBottom: 8 }}>
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart
                    data={[
                      { name: 'Now', value: round1(storedKwh) },
                      { name: 'Realistic', value: round1(prediction.realisticKwh) },
                      { name: 'Ceiling', value: round1(prediction.ceilingKwh) },
                    ]}
                    layout="vertical"
                    margin={{ top: 0, right: 50, left: 10, bottom: 0 }}
                  >
                    <XAxis type="number" hide domain={[0, totalKwh]} />
                    <YAxis type="category" dataKey="name" width={64} tick={{ fill: C.textSecondary, fontSize: 12, fontFamily: 'Manrope, sans-serif' }} axisLine={false} tickLine={false} />
                    <Bar dataKey="value" radius={[0, 6, 6, 0]} barSize={22}>
                      <LabelList dataKey="value" position="right" formatter={(v) => `${v} kWh`} style={{ fill: C.textPrimary, fontSize: 12, fontFamily: 'JetBrains Mono, monospace' }} />
                      <Cell fill={C.textFaint} />
                      <Cell fill={C.amber} />
                      <Cell fill={C.teal} />
                    </Bar>
                  </BarChart>
                </ResponsiveContainer>
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12, color: C.textSecondary, paddingTop: 10, borderTop: `1px solid ${C.border}` }}>
                <span>Realistic: ~{round1(prediction.realisticPct)}% (assumes ~{round1(prediction.remainingLoadEstimate)} kWh more use today)</span>
                <span>Ceiling: ~{round1(prediction.ceilingPct)}%</span>
              </div>

              <div style={{ marginTop: 16, paddingTop: 16, borderTop: `1px solid ${C.border}` }}>
                <div style={{ fontSize: 12, color: C.textSecondary, marginBottom: 10 }}>Potential energy loss (battery already full before the sun is)</div>
                <div style={{ height: 90, marginBottom: 8 }}>
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart
                      data={[
                        { name: 'Remaining solar', value: round1(prediction.remainingGen) },
                        { name: 'Battery headroom', value: round1(batteryHeadroom) },
                        { name: 'Potential loss', value: round1(potentialLoss) },
                      ]}
                      layout="vertical"
                      margin={{ top: 0, right: 50, left: 10, bottom: 0 }}
                    >
                      <XAxis type="number" hide domain={[0, Math.max(prediction.remainingGen, batteryHeadroom, potentialLoss, 1) * 1.15]} />
                      <YAxis type="category" dataKey="name" width={100} tick={{ fill: C.textSecondary, fontSize: 12, fontFamily: 'Manrope, sans-serif' }} axisLine={false} tickLine={false} />
                      <Bar dataKey="value" radius={[0, 6, 6, 0]} barSize={20}>
                        <LabelList dataKey="value" position="right" formatter={(v) => `${v} kWh`} style={{ fill: C.textPrimary, fontSize: 12, fontFamily: 'JetBrains Mono, monospace' }} />
                        <Cell fill={C.teal} />
                        <Cell fill={C.amber} />
                        <Cell fill={potentialLoss > 0.1 ? C.coral : C.textFaint} />
                      </Bar>
                    </BarChart>
                  </ResponsiveContainer>
                </div>
                <div style={{ fontSize: 12, color: C.textSecondary, lineHeight: 1.5 }}>
                  {potentialLoss > 0.1 ? (
                    <>Your battery has ~{round1(batteryHeadroom)}kWh of room left, but ~{round1(netRemainingSurplus)}kWh of surplus solar is still expected today - about <b style={{ color: C.coral }}>{round1(potentialLoss)}kWh</b> has nowhere to go once the battery's full, assuming no grid export.</>
                  ) : (
                    <>Battery headroom (~{round1(batteryHeadroom)}kWh) comfortably covers today's expected surplus (~{round1(netRemainingSurplus)}kWh) - no loss expected.</>
                  )}
                </div>
              </div>
            </>
          )}
        </div>

        {!settings.hideDataImports && (
        <div className="card fade-card" style={{ animationDelay: '0.33s' }}>
          <div style={{ fontSize: 12, color: C.textSecondary, marginBottom: 10 }}>Generation by string</div>

          <label style={{ display: 'inline-flex', alignItems: 'center', gap: 8, padding: '8px 14px', borderRadius: 10, border: `1px solid ${C.teal}`, background: C.tealTint, color: C.teal, fontSize: 13, fontWeight: 700, cursor: stringImporting ? 'default' : 'pointer', marginBottom: 12 }}>
            <Upload size={15} />
            {stringImporting ? 'Reading file...' : 'Choose "Multi Column Chart Data" export'}
            <input type="file" accept=".xls,.xlsx,.csv" multiple onChange={handleStringUpload} disabled={stringImporting} style={{ display: 'none' }} />
          </label>

          {stringImportError && <div style={{ fontSize: 12, color: C.coral, marginBottom: 10 }}>{stringImportError}</div>}

          {stringChartData.length === 0 && !stringImportError && (
            <div style={{ fontSize: 13, color: C.textFaint, lineHeight: 1.5 }}>
              Upload your Luxpower yearly export (the sheet with Month, E_pv_all(kWh), E_pv1(kWh), E_pv2(kWh), ... columns) to see how much
              each string has generated, month by month. Also feeds the payback calculator's monthly total automatically - no need to upload twice.
            </div>
          )}

          {Object.keys(capturedPvLog).length > 0 && (
            <div style={{ fontSize: 11, color: C.teal, marginBottom: 10 }}>
              {Object.keys(capturedPvLog).length} day{Object.keys(capturedPvLog).length === 1 ? '' : 's'} captured automatically from live
              Home Assistant data - no upload needed for these or any day going forward. Uploads still cover months before live data was connected.
            </div>
          )}

          {stringChartData.length > 0 && (
            <>
              <div style={{ height: 220, marginBottom: 12 }}>
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={stringChartData} margin={{ top: 4, right: 8, left: 0, bottom: 0 }}>
                    <XAxis dataKey="month" tick={{ fill: C.textFaint, fontSize: 10, fontFamily: 'Manrope, sans-serif' }} axisLine={false} tickLine={false} />
                    <YAxis tick={{ fill: C.textFaint, fontSize: 10, fontFamily: 'Manrope, sans-serif' }} axisLine={false} tickLine={false} />
                    <Tooltip content={<StringChartTooltip />} cursor={{ fill: C.panelAlt, opacity: 0.5 }} />
                    {stringKeys.map((key, i) => (
                      <Bar key={key} dataKey={key} name={key.toUpperCase()} fill={STRING_CHART_COLORS[i % STRING_CHART_COLORS.length]} radius={[4, 4, 0, 0]} />
                    ))}
                  </BarChart>
                </ResponsiveContainer>
              </div>
              <div style={{ display: 'flex', gap: 16, flexWrap: 'wrap', marginBottom: 10 }}>
                {stringKeys.map((key, i) => (
                  <span key={key} style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 12, color: C.textSecondary }}>
                    <span style={{ width: 10, height: 10, borderRadius: 3, background: STRING_CHART_COLORS[i % STRING_CHART_COLORS.length], display: 'inline-block' }} />
                    {key.toUpperCase()}
                    {stringFirstActiveMonth[key] && (
                      <span style={{ color: C.textFaint }}>
                        (from {new Date(stringFirstActiveMonth[key] + '-01').toLocaleDateString('en-GB', { month: 'short', year: 'numeric' })})
                      </span>
                    )}
                  </span>
                ))}
              </div>
              <div style={{ fontSize: 11, color: C.textFaint, lineHeight: 1.5 }}>
                Months before a string's first non-zero reading, and months that haven't happened yet, are left blank rather than shown
                as zero - neither means "produced nothing," they mean "no data for that reason."
              </div>
            </>
          )}
        </div>
        )}

        {!settings.hideGenerationHistoryCard && (
        <div className="card fade-card" style={{ animationDelay: '0.35s' }}>
          <div style={{ fontSize: 12, color: C.textSecondary, marginBottom: 10 }}>Generation history</div>
          <div style={{ display: 'flex', gap: 8, alignItems: 'center', marginBottom: 8, flexWrap: 'wrap' }}>
            <input
              type="date"
              className="txt-input"
              max={now.toISOString().slice(0, 10)}
              value={logDateInput}
              onChange={(e) => setLogDateInput(e.target.value)}
            />
            <select
              value={logCategoryInput}
              onChange={(e) => setLogCategoryInput(e.target.value)}
              className="txt-input"
              style={{ width: 100 }}
            >
              <option value="Clear">Clear</option>
              <option value="Overcast">Overcast</option>
              <option value="Rain">Rain</option>
            </select>
            <input type="number" className="kwh-input" step="0.1" min="0" placeholder="kWh" value={logKwhInput} onChange={(e) => setLogKwhInput(e.target.value)} />
            <button onClick={logGeneration} className="icon-btn" style={{ background: C.tealDark, borderRadius: 6, padding: '5px 10px' }}><Plus size={16} color={C.teal} /></button>
          </div>
          <div style={{ fontSize: 11, color: C.textFaint, marginBottom: 12 }}>
            Pick any past date to backfill - logging a date that's already recorded overwrites that entry, so you can go back and correct an existing day too.
          </div>
          {['Clear', 'Overcast', 'Rain'].map((cat) => {
            const h = historicalAverage(mergedGenerationHistory, cat);
            return (
              <div key={cat} style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12, color: C.textSecondary, padding: '4px 0' }}>
                <span>{cat}</span>
                <span style={{ fontFamily: "'JetBrains Mono', monospace" }}>{h ? `${round1(h.avg)} kWh avg (${h.count} logged)` : `${CATEGORY_KWH[cat]} kWh (default, none logged)`}</span>
              </div>
            );
          })}
          {mergedGenerationHistory.length > 0 && (
            <div style={{ marginTop: 12, paddingTop: 12, borderTop: `1px solid ${C.border}` }}>
              {mergedGenerationHistory.slice(0, 8).map((h) => {
                const isAutoCaptured = capturedPvLog[h.date] && capturedPvLog[h.date].pvTotal != null;
                return (
                  <div key={h.date} style={{ display: 'flex', gap: 8, alignItems: 'center', fontSize: 11, color: C.textFaint, padding: '3px 0' }}>
                    <span style={{ flex: 1 }}>{h.date} - {h.category}{isAutoCaptured ? ' (auto)' : ''}</span>
                    <span style={{ fontFamily: "'JetBrains Mono', monospace" }}>{h.kwh} kWh</span>
                    {!isAutoCaptured && (
                      <button className="icon-btn" onClick={() => removeHistoryEntry(h.date)}><Trash2 size={12} color={C.textFaint} /></button>
                    )}
                  </div>
                );
              })}
            </div>
          )}
          <div style={{ fontSize: 11, color: C.textFaint, marginTop: 8 }}>
            Once a category has a few logged days, its average replaces the generic default everywhere it's used - the forecast panel below and the comparison above.
          </div>
        </div>
        )}

        {!settings.hideDataImports && (
        <div className="card fade-card" style={{ animationDelay: '0.42s' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 10 }}>
            <Upload size={16} color={C.textSecondary} />
            <div style={{ fontSize: 13, color: C.textSecondary }}>Import Luxpower data (.xls/.xlsx/.csv)</div>
          </div>
          <div style={{ fontSize: 12, color: C.textFaint, lineHeight: 1.5, marginBottom: 12 }}>
            Upload the daily export from your inverter's monitoring portal - one sheet per day of 5-10 minute readings.
            For each day this pulls the total PV yield straight into the generation log below (weather category inferred
            from output vs. your installed capacity - override it if a day doesn't match reality, e.g. partial shading),
            and builds an hourly usage profile from the load readings so the "average daily usage" figure reflects how
            you actually live, not a guess.
          </div>
          <label
            style={{
              display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8,
              border: `1.5px dashed ${C.borderStrong}`, borderRadius: 12, padding: '18px 14px',
              cursor: 'pointer', color: C.textSecondary, fontSize: 13, fontFamily: "'Manrope', sans-serif",
              background: C.panelAlt,
            }}
          >
            <Upload size={16} color={C.teal} />
            {importing ? 'Reading file...' : 'Choose file(s) to import'}
            <input type="file" accept=".xls,.xlsx,.csv" multiple onChange={handleInverterUpload} disabled={importing} style={{ display: 'none' }} />
          </label>

          {importError && (
            <div style={{ marginTop: 12, fontSize: 12, color: C.coral, background: C.coralDark, borderRadius: 8, padding: '8px 12px' }}>{importError}</div>
          )}

          {importSummary.length > 0 && (
            <div style={{ marginTop: 14 }}>
              <div style={{ fontSize: 12, color: C.textSecondary, marginBottom: 8 }}>Imported this session ({importSummary.length} day{importSummary.length === 1 ? '' : 's'})</div>
              {importSummary.map((d) => (
                <div key={d.date} style={{ display: 'flex', gap: 8, alignItems: 'center', fontSize: 11, color: C.textFaint, padding: '4px 0', borderTop: `1px solid ${C.border}` }}>
                  <span style={{ flex: 1 }}>{d.date}</span>
                  <span style={{ fontFamily: "'JetBrains Mono', monospace" }}>{d.pvKwh} kWh PV</span>
                  <span style={{ fontFamily: "'JetBrains Mono', monospace" }}>{d.loadKwh} kWh load</span>
                  <select
                    value={d.category}
                    onChange={(e) => overrideImportedCategory(d.date, e.target.value)}
                    style={{ background: C.panel, border: `1px solid ${C.border}`, color: C.textPrimary, borderRadius: 6, fontSize: 11, padding: '3px 4px' }}
                  >
                    <option value="Clear">Clear</option>
                    <option value="Overcast">Overcast</option>
                    <option value="Rain">Rain</option>
                  </select>
                </div>
              ))}
              <div style={{ fontSize: 11, color: C.textFaint, marginTop: 8 }}>
                PV yield and category were written straight into the generation log above. Load figures come from an
                energy balance (PV + battery discharge + grid import - battery charge - grid export), so they may run a
                little off from a metered "load" reading, but they're consistent day to day for spotting patterns.
              </div>
              {importAvgLoad && (
                <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginTop: 12, background: C.tealTint, borderRadius: 10, padding: '10px 14px' }}>
                  <span style={{ fontSize: 12, color: C.textSecondary, flex: 1 }}>These days average <b>{importAvgLoad} kWh/day</b> - update your system setting to match?</span>
                  <button onClick={applyImportedAvgLoad} style={{ fontSize: 11, padding: '6px 10px', borderRadius: 6, border: `1px solid ${C.teal}`, background: C.tealDark, color: C.teal, cursor: 'pointer', fontFamily: "'Manrope', sans-serif", whiteSpace: 'nowrap' }}>Apply</button>
                </div>
              )}
            </div>
          )}
        </div>
        )}

        {profileDayCount > 0 && !settings.hideHourlyPatternCard && (
          <div className="card fade-card" style={{ animationDelay: '0.44s' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 4 }}>
              <Activity size={16} color={C.textSecondary} />
              <div style={{ fontSize: 13, color: C.textSecondary }}>Usage pattern by hour ({profileDayCount} day{profileDayCount === 1 ? '' : 's'} of data)</div>
            </div>
            <div style={{ fontSize: 12, color: C.textFaint, marginBottom: 10 }}>
              Average load per hour of day, built from your imported inverter readings. Peak draw is around <b>{String(peakHour.hour).padStart(2, '0')}:00</b>.
            </div>
            <div style={{ height: 140 }}>
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={hourlyProfile} margin={{ top: 4, right: 8, left: -8, bottom: 0 }}>
                  <XAxis dataKey="hour" tickFormatter={(h) => `${h}`} tick={{ fill: C.textFaint, fontSize: 10, fontFamily: 'Manrope, sans-serif' }} axisLine={false} tickLine={false} interval={1} />
                  <YAxis hide />
                  <Bar dataKey="kwh" radius={[3, 3, 0, 0]}>
                    {hourlyProfile.map((d, i) => (
                      <Cell key={i} fill={d.hour === peakHour.hour ? C.coral : C.teal} />
                    ))}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            </div>
            <div style={{ fontSize: 11, color: C.textFaint, marginTop: 8 }}>
              Useful for deciding when a flexible load (dishwasher, washing machine, hot tub) is least likely to collide with your own peak draw.
            </div>
          </div>
        )}

        {forecastCurve.length > 0 && (
          <div className="card fade-card" style={{ animationDelay: '0.38s' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', marginBottom: 4 }}>
              <div style={{ fontSize: 12, color: C.textSecondary }}>Forecasted generation today</div>
              <div style={{ fontSize: 11, color: C.textFaint }}>~{round1(forecastCurveTotal)} kWh total</div>
            </div>
            <div style={{ fontSize: 11, color: C.textFaint, marginBottom: 10 }}>
              {prediction ? "Calibrated to today's actual yield so far" : histForToday ? `Based on your own ${todayCategory.toLowerCase()}-day history` : 'Generic estimate - log more days to calibrate this'}
            </div>
            <div style={{ height: 180 }}>
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={forecastCurve} margin={{ top: 4, right: 8, left: 0, bottom: 0 }}>
                  <defs>
                    <linearGradient id="forecastFill" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="0%" stopColor={C.amber} stopOpacity={0.5} />
                      <stop offset="100%" stopColor={C.amber} stopOpacity={0.02} />
                    </linearGradient>
                  </defs>
                  <XAxis dataKey="label" tick={{ fill: C.textFaint, fontSize: 10, fontFamily: 'Manrope, sans-serif' }} axisLine={false} tickLine={false} interval={Math.ceil(forecastCurve.length / 6)} />
                  <YAxis tick={{ fill: C.textFaint, fontSize: 10, fontFamily: 'Manrope, sans-serif' }} axisLine={false} tickLine={false} width={30} />
                  <Tooltip
                    content={({ active, payload, label }) => {
                      if (!active || !payload || !payload.length) return null;
                      return (
                        <div style={{ background: C.panel, border: `1px solid ${C.border}`, borderRadius: 10, padding: '8px 12px', fontSize: 12 }}>
                          <div style={{ color: C.textPrimary, fontWeight: 700 }}>{label}</div>
                          <div style={{ color: C.amber, fontFamily: "'JetBrains Mono', monospace" }}>{payload[0].value} kW forecast</div>
                        </div>
                      );
                    }}
                  />
                  <Area type="monotone" dataKey="kw" stroke={C.amber} strokeWidth={2} fill="url(#forecastFill)" />
                  {isSolarActive && <ReferenceLine x={forecastCurve.find((p) => p.isNow)?.label} stroke={C.teal} strokeDasharray="3 3" />}
                </AreaChart>
              </ResponsiveContainer>
            </div>
            {liveNowKw !== null && (
              <div style={{ fontSize: 11, color: C.teal, marginTop: 8 }}>
                Actually generating right now: {liveNowKw} kW
              </div>
            )}
            <div style={{ fontSize: 11, color: C.textFaint, marginTop: 6 }}>
              Idealized clear-sky shape, not a cloud-by-cloud prediction - real output will dip below this during cloud cover even on an
              overall clear day.
            </div>
          </div>
        )}

        {!settings.hideWeatherForecastCard && (
        <div className="card fade-card" style={{ animationDelay: '0.4s' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', marginBottom: 4 }}>
            <div style={{ fontSize: 12, color: C.textSecondary }}>Solar forecast</div>
            <div style={{ fontSize: 10, color: weatherForecastStatus.error ? C.coral : C.textFaint }}>
              {weatherForecastStatus.error
                ? weatherForecastStatus.error
                : weatherForecastStatus.fetched
                ? `Auto-updated ${new Date(weatherForecastStatus.fetched).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })}`
                : 'Fetching forecast...'}
            </div>
          </div>
          <div style={{ fontSize: 11, color: C.textFaint, marginBottom: 10 }}>Pulled automatically - override any day below if you know better than the forecast.</div>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, minmax(0, 1fr))', gap: 10 }}>
            {manualForecast.map((day, i) => {
              const WIcon = WEATHER_ICONS[CATEGORY_ICON[day.category]];
              const hist = historicalAverage(mergedGenerationHistory, day.category);
              const displayKwh = hist ? round1(hist.avg) : CATEGORY_KWH[day.category];
              return (
                <div key={day.label} style={{ background: C.panelAlt, borderRadius: 10, padding: '12px 8px', textAlign: 'center' }}>
                  <div style={{ fontSize: 12, color: C.textSecondary, marginBottom: 6 }}>{day.label}</div>
                  <WIcon size={20} color={day.category === 'Clear' ? C.amber : day.category === 'Rain' ? C.coral : C.textSecondary} style={{ margin: '0 auto 6px' }} />
                  <div style={{ fontFamily: "'JetBrains Mono', monospace", fontSize: 15, fontWeight: 700 }}>{displayKwh}</div>
                  <div style={{ fontSize: 10, color: C.textFaint, marginBottom: 8 }}>kWh est.</div>
                  <select
                    value={day.category}
                    onChange={(e) => updateForecastDay(i, e.target.value)}
                    style={{ width: '100%', background: C.panel, border: `1px solid ${C.border}`, color: C.textPrimary, borderRadius: 6, fontSize: 11, padding: '4px 2px' }}
                  >
                    <option value="Clear">Clear</option>
                    <option value="Overcast">Overcast</option>
                    <option value="Rain">Rain</option>
                  </select>
                </div>
              );
            })}
          </div>
          <div style={{ fontSize: 11, color: C.textFaint, marginTop: 10 }}>
            Auto-updated from a real weather forecast every 3 hours - adjust any day above if you know better than the forecast for that day specifically.
          </div>
        </div>
        )}

        </>)}

        {activeTab === 'loads' && (<>
        <div className="card fade-card" style={{ animationDelay: '0.49s', padding: 20, border: `1px solid ${C.coral}` }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 8 }}>
            <AlertTriangle size={16} color={C.coral} />
            <div style={{ fontSize: 13, fontWeight: 700, color: C.coral }}>EPS overload protection</div>
          </div>
          <div style={{ fontSize: 11, color: C.textFaint, lineHeight: 1.5 }}>
            Checked every 3 seconds: the moment the inverter reports warning W028 (EPS overload), every appliance below marked
            "Turn off automatically on EPS overload" gets switched off immediately, and you're notified of exactly what was
            shed. "Always on" always wins over this - an appliance marked always-on is never shed, even if also checked here.
            Nothing is automatically turned back on once the warning clears, on purpose: restoring everything the instant it
            clears risks immediately re-tripping the same overload. Turn things back on yourself once you're confident it's
            safe to. Set which appliances this applies to in the "Link to a real Home Assistant device" section below each one.
          </div>
        </div>

        <div className="card fade-card" style={{ animationDelay: '0.5s', padding: '8px 20px' }}>
          {Object.entries(appliances).map(([key, app], i) => {
            const Icon = ICONS[app.icon] || Plus;
            const isRainDisabled = key === 'geyser' && rainDay;
            const isChecked = !isRainDisabled && !!selected[key];
            const hasExtras = app.cleanToggle || app.hasCount || (app.seasonToggle && app.type !== 'clean') || app.scheduleToggle;
            return (
              <div key={key} style={{ padding: '14px 0', borderTop: i === 0 ? 'none' : `1px solid ${C.border}`, borderLeft: isChecked ? `3px solid ${C.teal}` : '3px solid transparent', paddingLeft: 10, marginLeft: -10, opacity: isRainDisabled ? 0.45 : 1 }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                  <input type="checkbox" className="chk" checked={isChecked} disabled={isRainDisabled} onChange={() => toggle(key)} />
                  <Icon size={18} color={isChecked ? C.teal : C.textSecondary} style={{ flexShrink: 0 }} />
                  <div style={{ flex: 1, fontSize: 14 }}>{app.label}</div>
                  <input type="number" className="kwh-input" step="0.1" min="0" value={app.kwh} disabled={isRainDisabled} onChange={(e) => updateKwh(key, e.target.value)} />
                  <span style={{ fontSize: 12, color: C.textFaint, width: 26 }}>kWh{app.hasCount ? '/ea' : ''}</span>
                  <button className="icon-btn" onClick={() => removeLoad(key)} aria-label={`Remove ${app.label}`}>
                    <Trash2 size={15} color={C.textFaint} />
                  </button>
                </div>

                {isRainDisabled && <div style={{ fontSize: 11, color: C.coral, marginTop: 6, marginLeft: 42 }}>Using gas geyser today</div>}
                {app.scheduleToggle && app.schedule === 'overnight' && (
                  <div style={{ fontSize: 11, color: C.textFaint, marginTop: 6, marginLeft: 42 }}>~{round1(effectiveKwh(app, sunTimes.sunset))} kWh actually hits the battery, the rest runs on the shared estate supply</div>
                )}
                {app.cleanToggle && app.type === 'clean' && (
                  <div style={{ fontSize: 11, color: C.textFaint, marginTop: 6, marginLeft: 42 }}>One-off deep clean estimate, based on your Aug 29 reading</div>
                )}

                <details style={{ marginTop: 6, marginLeft: 42 }}>
                  <summary style={{ cursor: 'pointer', fontSize: 11, color: C.teal, padding: '4px 0' }}>More settings</summary>

                {hasExtras && (
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginTop: 10, marginLeft: 42 }}>
                    {app.cleanToggle && (
                      <div style={{ display: 'flex', gap: 4 }}>
                        <button onClick={() => updateType(key, 'regular')} style={{ fontSize: 11, padding: '5px 10px', borderRadius: 6, border: `1px solid ${app.type === 'regular' ? C.teal : C.border}`, background: app.type === 'regular' ? C.tealDark : C.panelAlt, color: app.type === 'regular' ? C.teal : C.textFaint, cursor: 'pointer', fontFamily: "'Manrope', sans-serif" }}>Regular</button>
                        <button onClick={() => updateType(key, 'clean')} style={{ fontSize: 11, padding: '5px 10px', borderRadius: 6, border: `1px solid ${app.type === 'clean' ? C.coral : C.border}`, background: app.type === 'clean' ? C.coralDark : C.panelAlt, color: app.type === 'clean' ? C.coral : C.textFaint, cursor: 'pointer', fontFamily: "'Manrope', sans-serif" }}>Clean day</button>
                      </div>
                    )}
                    {app.hasCount && (
                      <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
                        <input type="number" className="kwh-input" style={{ width: 40 }} min="1" max="6" step="1" value={app.count} onChange={(e) => updateCount(key, e.target.value)} />
                        <span style={{ fontSize: 12, color: C.textFaint }}>loads</span>
                      </div>
                    )}
                    {app.seasonToggle && app.type !== 'clean' && (
                      <div style={{ display: 'flex', gap: 4 }}>
                        <button onClick={() => updateSeason(key, 'warm')} style={{ fontSize: 11, padding: '5px 10px', borderRadius: 6, border: `1px solid ${app.season === 'warm' ? C.amber : C.border}`, background: app.season === 'warm' ? C.amberDark : C.panelAlt, color: app.season === 'warm' ? C.amber : C.textFaint, cursor: 'pointer', fontFamily: "'Manrope', sans-serif" }}>Warm</button>
                        <button onClick={() => updateSeason(key, 'cold')} style={{ fontSize: 11, padding: '5px 10px', borderRadius: 6, border: `1px solid ${app.season === 'cold' ? C.teal : C.border}`, background: app.season === 'cold' ? C.tealDark : C.panelAlt, color: app.season === 'cold' ? C.teal : C.textFaint, cursor: 'pointer', fontFamily: "'Manrope', sans-serif" }}>Cold</button>
                      </div>
                    )}
                    {app.scheduleToggle && (
                      <div style={{ display: 'flex', gap: 4 }}>
                        <button onClick={() => updateSchedule(key, 'overnight')} style={{ fontSize: 11, padding: '5px 10px', borderRadius: 6, border: `1px solid ${app.schedule === 'overnight' ? C.teal : C.border}`, background: app.schedule === 'overnight' ? C.tealDark : C.panelAlt, color: app.schedule === 'overnight' ? C.teal : C.textFaint, cursor: 'pointer', fontFamily: "'Manrope', sans-serif" }}>Night-restricted</button>
                        <button onClick={() => updateSchedule(key, 'daytime')} style={{ fontSize: 11, padding: '5px 10px', borderRadius: 6, border: `1px solid ${app.schedule === 'daytime' ? C.amber : C.border}`, background: app.schedule === 'daytime' ? C.amberDark : C.panelAlt, color: app.schedule === 'daytime' ? C.amber : C.textFaint, cursor: 'pointer', fontFamily: "'Manrope', sans-serif" }}>Run continuously</button>
                      </div>
                    )}
                  </div>
                )}

                <div style={{ marginTop: 8, marginLeft: 42 }}>
                  <button
                    onClick={() => toggleFlexible(key)}
                    style={{ fontSize: 11, padding: '5px 10px', borderRadius: 6, border: `1px solid ${app.flexible ? C.teal : C.border}`, background: app.flexible ? C.tealDark : 'transparent', color: app.flexible ? C.teal : C.textFaint, cursor: 'pointer', fontFamily: "'Manrope', sans-serif" }}
                  >
                    {app.flexible ? 'Flexible load - automation candidate' : 'Mark as flexible load'}
                  </button>
                  {app.flexible && !settings.hideLegacyDeviceId && (
                    <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginTop: 6 }}>
                      <input className="txt-input" style={{ width: 140 }} placeholder="Device ID (eWeLink etc.)" value={app.deviceId || ''} onChange={(e) => updateDeviceId(key, e.target.value)} />
                      <input className="txt-input" style={{ flex: 1, minWidth: 160 }} placeholder="Webhook URL (optional)" value={app.webhookUrl || ''} onChange={(e) => updateWebhookUrl(key, e.target.value)} />
                    </div>
                  )}
                </div>

                {useLiveHa && (
                  <div style={{ marginTop: 10, marginLeft: 42, padding: '10px 12px', background: C.panelAlt, borderRadius: 10 }}>
                    <div style={{ fontSize: 11, color: C.textFaint, marginBottom: 6 }}>Link to a real Home Assistant device</div>
                    <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginBottom: 6 }}>
                      <select className="txt-input" style={{ flex: 1, minWidth: 160, fontSize: 11 }} value={app.switchEntity || ''} onChange={(e) => updateApplianceHaLink(key, 'switchEntity', e.target.value)}>
                        <option value="">No switch linked</option>
                        {switchEntities.map((s) => <option key={s.entity_id} value={s.entity_id}>{s.friendly_name}</option>)}
                      </select>
                      {app.switchEntity && (
                        <button
                          onClick={() => callHaService(app.switchEntity.split('.')[0], 'turn_on', [app.switchEntity])}
                          style={{ fontSize: 11, padding: '6px 10px', borderRadius: 6, border: `1px solid ${C.teal}`, background: C.tealTint, color: C.teal, cursor: 'pointer', fontFamily: "'Manrope', sans-serif" }}
                        >
                          Turn on now
                        </button>
                      )}
                    </div>
                    <label style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 11, color: C.textSecondary, marginBottom: 6 }}>
                      <input type="checkbox" checked={!!app.alwaysOn} onChange={(e) => updateApplianceHaLink(key, 'alwaysOn', e.target.checked)} />
                      Always on - exclude from any auto-off automation
                    </label>
                    {app.switchEntity && (
                      <label style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 11, color: C.textSecondary }}>
                        <input
                          type="checkbox"
                          checked={!!app.shedOnEpsOverload}
                          disabled={!!app.alwaysOn}
                          onChange={(e) => updateApplianceHaLink(key, 'shedOnEpsOverload', e.target.checked)}
                        />
                        Turn off automatically on EPS overload (W028){app.alwaysOn ? ' - disabled, "Always on" takes priority' : ''}
                      </label>
                    )}
                  </div>
                )}
                </details>
              </div>
            );
          })}
          <div style={{ padding: '14px 0', borderTop: `1px solid ${C.border}` }}>
            <div style={{ display: 'flex', gap: 8, marginBottom: 10 }}>
              <input className="txt-input" placeholder="New load name" style={{ flex: 1 }} value={newLoadName} onChange={(e) => setNewLoadName(e.target.value)} />
              <input type="number" className="kwh-input" placeholder="kWh" step="0.1" min="0" value={newLoadKwh} onChange={(e) => setNewLoadKwh(e.target.value)} />
              <button className="icon-btn" onClick={addLoad} aria-label="Add load" style={{ background: C.tealDark, borderRadius: 6, padding: '5px 10px' }}>
                <Plus size={16} color={C.teal} />
              </button>
            </div>
            <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>
              <span style={{ fontSize: 11, color: C.textFaint, marginRight: 2 }}>Icon:</span>
              {ICON_PICKER_OPTIONS.map((key) => {
                const Icon = ICONS[key];
                const selected = newLoadIcon === key;
                return (
                  <button
                    key={key}
                    onClick={() => setNewLoadIcon(key)}
                    aria-label={`Use ${key} icon`}
                    style={{
                      width: 30, height: 30, borderRadius: 8, display: 'flex', alignItems: 'center', justifyContent: 'center',
                      border: `1px solid ${selected ? C.teal : C.border}`, background: selected ? C.tealTint : C.panelAlt, cursor: 'pointer',
                    }}
                  >
                    <Icon size={15} color={selected ? C.teal : C.textSecondary} />
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        <div className="card fade-card" style={{ animationDelay: '0.55s', padding: 20 }}>
          <div style={{ height: 90, marginBottom: 12 }}>
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={chartData} layout="vertical" margin={{ top: 0, right: 40, left: 0, bottom: 0 }}>
                <XAxis type="number" hide domain={[0, Math.max(usableKwh, selectedKwh, 1) * 1.15]} />
                <YAxis type="category" dataKey="name" hide />
                <Bar dataKey="value" radius={[0, 6, 6, 0]} barSize={26}>
                  <LabelList dataKey="value" position="right" formatter={(v) => `${v} kWh`} style={{ fill: C.textPrimary, fontSize: 13, fontFamily: 'JetBrains Mono, monospace' }} />
                  {chartData.map((entry, index) => (<Cell key={index} fill={index === 0 ? C.teal : C.amber} />))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
          <div style={{ display: 'flex', gap: 16, fontSize: 12, color: C.textSecondary, marginBottom: 16 }}>
            <span style={{ display: 'flex', alignItems: 'center', gap: 6 }}><span style={{ width: 10, height: 10, borderRadius: 3, background: C.teal, display: 'inline-block' }} /> Usable now</span>
            <span style={{ display: 'flex', alignItems: 'center', gap: 6 }}><span style={{ width: 10, height: 10, borderRadius: 3, background: C.amber, display: 'inline-block' }} /> Selected loads</span>
          </div>
          <div style={{ background: canRun ? C.tealDark : C.coralDark, border: `1px solid ${canRun ? C.teal : C.coral}`, borderRadius: 12, padding: '14px 18px', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <div>
              <div style={{ fontSize: 15, fontWeight: 700, color: canRun ? '#A8E8DE' : '#F0B3A8' }}>
                {selectedKwh === 0 ? 'Pick a load to check' : canRun ? 'Yes, you have enough' : 'Not enough - hold off'}
              </div>
              {selectedKwh > 0 && <div style={{ fontSize: 12, color: C.textSecondary, marginTop: 2 }}>Battery would land at {round1(remainingAfterPct)}% after running this</div>}
            </div>
            <Droplets size={22} color={canRun ? C.teal : C.coral} />
          </div>
        </div>

        <div className="card fade-card" style={{ animationDelay: '0.58s', padding: 20 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 8 }}>
            <Zap size={16} color={C.textSecondary} />
            <div style={{ fontSize: 13, color: C.textSecondary }}>Automation triggers</div>
          </div>
          <div style={{ fontSize: 12, color: C.textFaint, lineHeight: 1.5, marginBottom: 14 }}>
            Mark a load as "flexible" above to see it here. If you've linked a real switch entity to that appliance,
            "Turn on now" there calls Home Assistant directly - this suggestion logic itself stays a manual call either
            way, weighing more than the simple thresholds below (battery floor, solar otherwise going to waste, your
            panels' actual peak window). The webhook option below still works too, for routing this elsewhere instead.
          </div>

          {flexibleTriggers.length === 0 && (
            <div style={{ fontSize: 12, color: C.textFaint, background: C.panelAlt, borderRadius: 10, padding: '12px 14px' }}>
              No flexible loads marked yet - open a load below and tap "Mark as flexible load".
            </div>
          )}

          {flexibleTriggers.map((t) => {
            const chipColor = t.status === 'trigger' ? C.teal : t.status === 'wait' ? C.amber : C.coral;
            const chipBg = t.status === 'trigger' ? C.tealDark : t.status === 'wait' ? C.amberDark : C.coralDark;
            const chipLabel = t.status === 'trigger' ? 'TRIGGER ON' : t.status === 'wait' ? 'WAIT' : 'HOLD';
            return (
              <div key={t.key} style={{ padding: '12px 0', borderTop: `1px solid ${C.border}` }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 6 }}>
                  <span style={{ fontSize: 10, fontWeight: 800, letterSpacing: 0.4, color: chipColor, background: chipBg, borderRadius: 6, padding: '3px 8px' }}>{chipLabel}</span>
                  <span style={{ fontSize: 14, fontWeight: 700, flex: 1 }}>{t.label}</span>
                  <span style={{ fontSize: 11, color: C.textFaint, fontFamily: "'JetBrains Mono', monospace" }}>{t.kwhNeeded} kWh</span>
                </div>
                <div style={{ fontSize: 12, color: C.textSecondary, lineHeight: 1.4 }}>{t.reason}</div>
                {t.webhookUrl && (
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginTop: 8 }}>
                    <button
                      onClick={() => sendTestWebhook(t.key, t.webhookUrl, triggerPayload.triggers.find((x) => x.device === (t.deviceId || t.key)))}
                      style={{ fontSize: 11, padding: '5px 10px', borderRadius: 6, border: `1px solid ${C.border}`, background: C.panelAlt, color: C.textSecondary, cursor: 'pointer', fontFamily: "'Manrope', sans-serif" }}
                    >
                      Send test
                    </button>
                    {webhookStatus[t.key] && <span style={{ fontSize: 11, color: C.textFaint }}>{webhookStatus[t.key]}</span>}
                  </div>
                )}
              </div>
            );
          })}

          {flexibleTriggers.length > 0 && (
            <div style={{ marginTop: 14, paddingTop: 14, borderTop: `1px solid ${C.border}` }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
                <span style={{ fontSize: 12, color: C.textSecondary }}>Integration payload</span>
                <button onClick={() => copyTriggerPayload(triggerPayload)} style={{ fontSize: 11, padding: '5px 10px', borderRadius: 6, border: `1px solid ${C.border}`, background: C.panelAlt, color: C.textSecondary, cursor: 'pointer', fontFamily: "'Manrope', sans-serif" }}>
                  {webhookStatus._copy === 'copied' ? 'Copied!' : 'Copy JSON'}
                </button>
              </div>
              <pre style={{ background: C.panelAlt, borderRadius: 10, padding: 12, fontSize: 10.5, lineHeight: 1.5, color: C.textSecondary, overflowX: 'auto', fontFamily: "'JetBrains Mono', monospace", margin: 0 }}>
                {JSON.stringify(triggerPayload, null, 2)}
              </pre>
            </div>
          )}
        </div>

        {useLiveHa && (
          <div className="card fade-card" style={{ animationDelay: '0.58s' }}>
            <div style={{ fontSize: 12, color: C.textSecondary, marginBottom: 4 }}>Automations</div>
            <div style={{ fontSize: 11, color: C.textFaint, lineHeight: 1.5, marginBottom: 14 }}>
              Runs server-side every 60 seconds, independent of whether this page is open. Every threshold and target below
              is something you set - nothing here is hardcoded, so this works the same whether it's your system or someone
              else's who's reused this code with entirely different devices and numbers.
            </div>

            {automationRules.length === 0 && (
              <div style={{ fontSize: 12, color: C.textFaint, background: C.panelAlt, borderRadius: 10, padding: '12px 14px', marginBottom: 14 }}>
                No automations yet - add one below.
              </div>
            )}

            {automationRules.map((rule) => (
              <div key={rule.id} style={{ padding: '12px 0', borderTop: `1px solid ${C.border}` }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                  <button
                    onClick={() => toggleRule(rule.id)}
                    style={{ fontSize: 11, padding: '4px 10px', borderRadius: 6, border: `1px solid ${rule.enabled ? C.teal : C.border}`, background: rule.enabled ? C.tealTint : C.panelAlt, color: rule.enabled ? C.teal : C.textFaint, cursor: 'pointer', fontFamily: "'Manrope', sans-serif" }}
                  >
                    {rule.enabled ? 'On' : 'Off'}
                  </button>
                  <span style={{ fontSize: 14, fontWeight: 700, flex: 1 }}>{rule.name}</span>
                  <button className="icon-btn" onClick={() => removeRule(rule.id)}><Trash2 size={14} color={C.textFaint} /></button>
                </div>
                <div style={{ fontSize: 12, color: C.textSecondary, marginTop: 4 }}>
                  {rule.triggerType === 'applianceEnergyCap' ? (
                    <>
                      {appliances[rule.applianceKey] ? appliances[rule.applianceKey].label : rule.applianceKey}: off after {rule.dailyCapKwh} kWh/day,
                      unless excess power &gt; {rule.excessOverrideWatts}W - battery floor {rule.batterySafetyFloorPct}% always wins
                    </>
                  ) : rule.triggerType === 'batteryAndExcess' ? (
                    <>
                      On once battery &gt; {rule.batteryAbovePct}% and excess &gt; {rule.excessThresholdWatts}W{rule.earliestOnTime ? `, not before ${rule.earliestOnTime}` : ''} - off if excess drops below
                      that, regardless of battery - {(rule.targetEntities || []).join(', ')}
                    </>
                  ) : (
                    <>
                      When {rule.triggerType === 'batteryBelow' ? `battery < ${rule.triggerValue}%` : rule.triggerType === 'batteryAbove' ? `battery > ${rule.triggerValue}%` : rule.triggerType === 'excessPowerAbove' ? `excess power > ${rule.triggerValue}W` : `excess power < ${rule.triggerValue}W`}
                      {' -> '}
                      {rule.action === 'turnOn' ? 'turn on' : rule.action === 'turnOff' ? 'turn off' : `flash ${rule.warningDurationMin}min then off`}
                      {' '}{(rule.targetEntities || []).join(', ')}
                    </>
                  )}
                </div>
              </div>
            ))}

            <div style={{ marginTop: 14, paddingTop: 14, borderTop: `1px solid ${C.border}` }}>
              <div style={{ fontSize: 12, color: C.textSecondary, marginBottom: 8 }}>Add an automation</div>
              <input className="txt-input" style={{ width: '100%', marginBottom: 8 }} placeholder="Name (e.g. Turn off fridge when battery low)" value={newRule.name} onChange={(e) => setNewRule((p) => ({ ...p, name: e.target.value }))} />
              <div style={{ display: 'flex', gap: 8, marginBottom: 8, flexWrap: 'wrap' }}>
                <select className="txt-input" style={{ flex: '1 1 140px' }} value={newRule.triggerType} onChange={(e) => setNewRule((p) => ({ ...p, triggerType: e.target.value }))}>
                  <option value="batteryBelow">Battery below %</option>
                  <option value="batteryAbove">Battery above %</option>
                  <option value="excessPowerAbove">Excess power above W</option>
                  <option value="excessPowerBelow">Excess power below W</option>
                  <option value="applianceEnergyCap">Appliance daily energy cap</option>
                  <option value="batteryAndExcess">Battery % + excess power</option>
                </select>
                {newRule.triggerType !== 'applianceEnergyCap' && newRule.triggerType !== 'batteryAndExcess' && (
                  <input type="number" className="kwh-input" style={{ width: 80 }} value={newRule.triggerValue} onChange={(e) => setNewRule((p) => ({ ...p, triggerValue: e.target.value }))} />
                )}
              </div>

              {newRule.triggerType === 'applianceEnergyCap' ? (
                <>
                  <div style={{ fontSize: 11, color: C.textFaint, lineHeight: 1.5, marginBottom: 8 }}>
                    Shuts this appliance off once it's used this much energy today - unless there's genuine excess solar right now, in
                    which case it's left running. A battery safety floor always wins regardless of excess, protecting the battery first.
                  </div>
                  <select
                    className="txt-input"
                    style={{ width: '100%', marginBottom: 8 }}
                    value={newRule.applianceKey}
                    onChange={(e) => {
                      const key = e.target.value;
                      const sw = appliances[key] && appliances[key].switchEntity;
                      setNewRule((p) => ({ ...p, applianceKey: key, targetEntities: sw ? [sw] : [] }));
                    }}
                  >
                    <option value="">Choose an appliance (needs a linked switch)</option>
                    {Object.entries(appliances).filter(([, a]) => a.switchEntity).map(([key, a]) => (
                      <option key={key} value={key}>{a.label}</option>
                    ))}
                  </select>
                  {newRule.applianceKey && appliances[newRule.applianceKey] && !appliances[newRule.applianceKey].powerEntity && (
                    <div style={{ fontSize: 11, color: C.coral, marginBottom: 8 }}>
                      This appliance has no linked power sensor yet - link one in the Loads list above, or this cap can't track its
                      daily energy at all.
                    </div>
                  )}
                  <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: 8 }}>
                    <div style={{ flex: '1 1 100px' }}>
                      <span style={{ fontSize: 11, color: C.textFaint }}>Daily cap (kWh)</span>
                      <input type="number" className="kwh-input" style={{ width: '100%' }} value={newRule.dailyCapKwh} onChange={(e) => setNewRule((p) => ({ ...p, dailyCapKwh: e.target.value }))} />
                    </div>
                    <div style={{ flex: '1 1 100px' }}>
                      <span style={{ fontSize: 11, color: C.textFaint }}>Excess override (W)</span>
                      <input type="number" className="kwh-input" style={{ width: '100%' }} value={newRule.excessOverrideWatts} onChange={(e) => setNewRule((p) => ({ ...p, excessOverrideWatts: e.target.value }))} />
                    </div>
                    <div style={{ flex: '1 1 100px' }}>
                      <span style={{ fontSize: 11, color: C.textFaint }}>Battery safety floor (%)</span>
                      <input type="number" className="kwh-input" style={{ width: '100%' }} value={newRule.batterySafetyFloorPct} onChange={(e) => setNewRule((p) => ({ ...p, batterySafetyFloorPct: e.target.value }))} />
                    </div>
                  </div>
                </>
              ) : newRule.triggerType === 'batteryAndExcess' ? (
                <>
                  <div style={{ fontSize: 11, color: C.textFaint, lineHeight: 1.5, marginBottom: 8 }}>
                    Turns on once battery is above the % below AND there's genuine excess power. Once running, it drops out purely on
                    excess falling below the threshold - regardless of battery level - and comes back on when excess recovers. If
                    battery itself later drops below the threshold, that forces it off too, at any point.
                  </div>
                  <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: 8 }}>
                    <div style={{ flex: '1 1 140px' }}>
                      <span style={{ fontSize: 11, color: C.textFaint }}>Battery above (%)</span>
                      <input type="number" className="kwh-input" style={{ width: '100%' }} value={newRule.batteryAbovePct} onChange={(e) => setNewRule((p) => ({ ...p, batteryAbovePct: e.target.value }))} />
                    </div>
                    <div style={{ flex: '1 1 140px' }}>
                      <span style={{ fontSize: 11, color: C.textFaint }}>Excess power (W)</span>
                      <input type="number" className="kwh-input" style={{ width: '100%' }} value={newRule.excessThresholdWatts} onChange={(e) => setNewRule((p) => ({ ...p, excessThresholdWatts: e.target.value }))} />
                    </div>
                    <div style={{ flex: '1 1 140px' }}>
                      <span style={{ fontSize: 11, color: C.textFaint }}>Don't turn on before (optional)</span>
                      <input type="time" className="kwh-input" style={{ width: '100%' }} value={newRule.earliestOnTime} onChange={(e) => setNewRule((p) => ({ ...p, earliestOnTime: e.target.value }))} />
                    </div>
                  </div>
                  {newRule.earliestOnTime && (
                    <div style={{ fontSize: 11, color: C.textFaint, lineHeight: 1.5, marginBottom: 8 }}>
                      Only suppresses turning ON before this time - it won't force something off once it's already on, and the battery/excess numbers still have to check out regardless. Leave blank unless you're seeing false triggers right around sunrise.
                    </div>
                  )}
                  <select
                    multiple
                    className="txt-input"
                    style={{ width: '100%', marginBottom: 8, height: 80 }}
                    value={newRule.targetEntities}
                    onChange={(e) => setNewRule((p) => ({ ...p, targetEntities: Array.from(e.target.selectedOptions, (o) => o.value) }))}
                  >
                    {switchEntities.map((ent) => (
                      <option key={ent.entity_id} value={ent.entity_id}>{ent.friendly_name}</option>
                    ))}
                  </select>
                </>
              ) : (
                <>
                  <select className="txt-input" style={{ width: '100%', marginBottom: 8 }} value={newRule.action} onChange={(e) => setNewRule((p) => ({ ...p, action: e.target.value, targetEntities: [] }))}>
                    <option value="turnOn">Turn on</option>
                    <option value="turnOff">Turn off</option>
                    <option value="lightWarning">Flash lights then turn off</option>
                  </select>
                  <select
                    multiple
                    className="txt-input"
                    style={{ width: '100%', marginBottom: 8, height: 80 }}
                    value={newRule.targetEntities}
                    onChange={(e) => setNewRule((p) => ({ ...p, targetEntities: Array.from(e.target.selectedOptions, (o) => o.value) }))}
                  >
                    {(newRule.action === 'lightWarning' ? lightEntities : switchEntities).map((ent) => (
                      <option key={ent.entity_id} value={ent.entity_id}>{ent.friendly_name}</option>
                    ))}
                  </select>
                </>
              )}
              {newRule.action === 'lightWarning' && newRule.triggerType !== 'applianceEnergyCap' && newRule.triggerType !== 'batteryAndExcess' && (
                <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 8 }}>
                  <span style={{ fontSize: 13, color: C.textSecondary }}>Flash for</span>
                  <input type="number" className="kwh-input" style={{ width: 60 }} value={newRule.warningDurationMin} onChange={(e) => setNewRule((p) => ({ ...p, warningDurationMin: e.target.value }))} />
                  <span style={{ fontSize: 13, color: C.textSecondary }}>min, then off</span>
                </div>
              )}
              <label style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 12, color: C.textSecondary, marginBottom: 10, cursor: 'pointer' }}>
                <input type="checkbox" checked={newRule.notifyOnTrigger} onChange={(e) => setNewRule((p) => ({ ...p, notifyOnTrigger: e.target.checked }))} />
                Notify me when this triggers
              </label>
              <button onClick={addRule} style={{ width: '100%', padding: '10px', borderRadius: 8, border: 'none', background: C.teal, color: C.bg, fontWeight: 700, cursor: 'pointer', fontFamily: "'Manrope', sans-serif" }}>
                Add automation
              </button>
            </div>
          </div>
        )}

        {!settings.hideGeneratorCard && (() => {
          const pending = generatorLog.filter((e) => e.pending);
          const completed = generatorLog.slice().filter((e) => !e.pending).reverse();
          const avgCostPerKwh = completed.length > 0
            ? completed.reduce((sum, e) => sum + (e.costPerKwh || 0), 0) / completed.filter((e) => e.costPerKwh != null).length
            : null;
          const totalSpent = completed.reduce((sum, e) => sum + (e.cost || 0), 0);
          return (
            <div className="card fade-card" style={{ animationDelay: '0.75s', padding: 20 }}>
              <div style={{ fontSize: 13, color: C.textSecondary, marginBottom: 4 }}>Generator fuel cost tracker</div>
              <div style={{ fontSize: 11, color: C.textFaint, lineHeight: 1.5, marginBottom: 14 }}>
                Detects a generator run from the power entity below (power crossing a threshold, not an eWeLink-specific "runtime"
                reading, which may not actually be exposed to Home Assistant) and computes kWh + runtime itself. Litres and price
                per litre always need your input - no smart breaker can know how much fuel you put in the tank.
              </div>

              <div style={{ display: 'flex', gap: 8, marginBottom: 8, flexWrap: 'wrap' }}>
                <div style={{ flex: '1 1 220px' }}>
                  <span style={{ fontSize: 11, color: C.textFaint }}>Generator power entity</span>
                  <input className="txt-input" style={{ width: '100%', fontSize: 11 }} list="sensor-entity-options" placeholder="Type to search your entities..." value={generatorPowerEntity} onChange={(e) => setGeneratorPowerEntity(e.target.value)} />
                </div>
                <div style={{ flex: '1 1 140px' }}>
                  <span style={{ fontSize: 11, color: C.textFaint }}>Current price/litre (R)</span>
                  <input type="number" className="kwh-input" style={{ width: '100%' }} placeholder="e.g. 30.24" value={defaultPricePerLitre} onChange={(e) => setDefaultPricePerLitre(e.target.value)} />
                </div>
              </div>

              {completed.length > 0 && (
                <div style={{ display: 'flex', gap: 16, marginTop: 10, marginBottom: 14, paddingTop: 14, borderTop: `1px solid ${C.border}` }}>
                  <div>
                    <div style={{ fontSize: 10, color: C.textFaint }}>Avg. cost/kWh</div>
                    <div style={{ fontSize: 18, fontFamily: "'JetBrains Mono', monospace", fontWeight: 700 }}>R{avgCostPerKwh != null ? avgCostPerKwh.toFixed(2) : '-'}</div>
                  </div>
                  <div>
                    <div style={{ fontSize: 10, color: C.textFaint }}>Total spent (logged)</div>
                    <div style={{ fontSize: 18, fontFamily: "'JetBrains Mono', monospace", fontWeight: 700 }}>R{totalSpent.toFixed(2)}</div>
                  </div>
                </div>
              )}

              {pending.length > 0 && (
                <div style={{ marginBottom: 14, paddingTop: 14, borderTop: `1px solid ${C.border}` }}>
                  <div style={{ fontSize: 12, color: C.amber, fontWeight: 700, marginBottom: 8 }}>
                    {pending.length} run{pending.length === 1 ? '' : 's'} awaiting litres & price
                  </div>
                  {pending.map((e) => (
                    <div key={e.id} style={{ background: C.panelAlt, borderRadius: 8, padding: 10, marginBottom: 8 }}>
                      <div style={{ fontSize: 11, color: C.textSecondary, marginBottom: 6 }}>
                        {new Date(e.date).toLocaleString()} - {e.kwh} kWh over {e.runtimeHours}h (avg {e.avgWatts}W)
                      </div>
                      <div style={{ display: 'flex', gap: 6 }}>
                        <input
                          type="number" className="kwh-input" style={{ flex: 1, width: 'auto' }} placeholder="Litres used"
                          value={(generatorFormValues[e.id] && generatorFormValues[e.id].litres) || ''}
                          onChange={(ev) => setGeneratorFormValues((prev) => ({ ...prev, [e.id]: { ...prev[e.id], litres: ev.target.value } }))}
                        />
                        <input
                          type="number" className="kwh-input" style={{ flex: 1, width: 'auto' }} placeholder="Price/litre"
                          value={(generatorFormValues[e.id] && generatorFormValues[e.id].pricePerLitre) || defaultPricePerLitre || ''}
                          onChange={(ev) => setGeneratorFormValues((prev) => ({ ...prev, [e.id]: { ...prev[e.id], pricePerLitre: ev.target.value } }))}
                        />
                        <button onClick={() => completeGeneratorSession(e.id)} style={{ fontSize: 12, padding: '6px 12px', borderRadius: 6, border: 'none', background: C.teal, color: C.bg, fontWeight: 700, cursor: 'pointer' }}>Save</button>
                      </div>
                    </div>
                  ))}
                </div>
              )}

              <details style={{ marginBottom: 14, paddingTop: 14, borderTop: `1px solid ${C.border}` }}>
                <summary style={{ cursor: 'pointer', fontSize: 12, color: C.teal }}>Add a manual entry (no breaker data)</summary>
                <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginTop: 10 }}>
                  <input type="number" className="kwh-input" style={{ width: 90 }} placeholder="Litres" value={manualGenEntry.litres} onChange={(e) => setManualGenEntry((p) => ({ ...p, litres: e.target.value }))} />
                  <input type="number" className="kwh-input" style={{ width: 100 }} placeholder="Price/L" value={manualGenEntry.pricePerLitre} onChange={(e) => setManualGenEntry((p) => ({ ...p, pricePerLitre: e.target.value }))} />
                  <input type="number" className="kwh-input" style={{ width: 90 }} placeholder="kWh" value={manualGenEntry.kwh} onChange={(e) => setManualGenEntry((p) => ({ ...p, kwh: e.target.value }))} />
                  <input type="number" className="kwh-input" style={{ width: 100 }} placeholder="Runtime (h)" value={manualGenEntry.runtimeHours} onChange={(e) => setManualGenEntry((p) => ({ ...p, runtimeHours: e.target.value }))} />
                  <button onClick={addManualGeneratorEntry} style={{ fontSize: 12, padding: '6px 12px', borderRadius: 6, border: 'none', background: C.teal, color: C.bg, fontWeight: 700, cursor: 'pointer' }}>Add</button>
                </div>
              </details>

              {completed.length > 0 && (
                <>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
                    <span style={{ fontSize: 12, color: C.textSecondary }}>Log ({completed.length})</span>
                    <button onClick={exportGeneratorLog} style={{ fontSize: 11, padding: '5px 10px', borderRadius: 6, border: `1px solid ${C.border}`, background: C.panelAlt, color: C.textSecondary, cursor: 'pointer' }}>Export CSV</button>
                  </div>
                  {completed.map((e) => (
                    <div key={e.id} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '8px 0', borderTop: `1px solid ${C.border}` }}>
                      <div>
                        <div style={{ fontSize: 12, color: C.textPrimary }}>{new Date(e.date).toLocaleDateString()} - {e.litres}L @ R{e.pricePerLitre}/L = R{e.cost}</div>
                        <div style={{ fontSize: 11, color: C.textFaint }}>{e.kwh} kWh{e.runtimeHours ? ` over ${e.runtimeHours}h` : ''} - R{e.costPerKwh}/kWh{e.manual ? ' (manual)' : ''}</div>
                      </div>
                      <button onClick={() => deleteGeneratorEntry(e.id)} style={{ background: 'none', border: 'none', cursor: 'pointer', padding: 4 }}>
                        <Trash2 size={14} color={C.textFaint} />
                      </button>
                    </div>
                  ))}
                </>
              )}
            </div>
          );
        })()}

        </>)}

        {activeTab === 'system' && (<>
        <div className="card fade-card" style={{ animationDelay: '0.53s', padding: 20 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 14 }}>
            <EyeOff size={16} color={C.textSecondary} />
            <div style={{ fontSize: 13, color: C.textSecondary }}>Hide features</div>
          </div>
          <div style={{ fontSize: 11, color: C.textFaint, lineHeight: 1.5, marginBottom: 14 }}>
            These stay on by default since someone else's setup might still need them - turn off whatever's no longer relevant to
            yours. Grouped by the tab each one lives on. Backup & restore, System settings, and the automation rule-builder aren't
            in this list on purpose - those protect against data loss or are needed to adjust fundamentals, so they stay put.
          </div>
          {HIDE_TOGGLE_GROUPS.map((group) => (
            <details key={group.tab} style={{ marginBottom: 10 }}>
              <summary style={{ cursor: 'pointer', fontSize: 13, fontWeight: 700, color: C.textPrimary, padding: '8px 0' }}>
                {group.tab} ({group.toggles.length})
              </summary>
              {group.toggles.map((t, i) => (
                <label key={t.key} style={{ display: 'flex', alignItems: 'flex-start', gap: 10, cursor: 'pointer', padding: '8px 4px', borderTop: i > 0 ? `1px solid ${C.border}` : 'none' }}>
                  <input
                    type="checkbox"
                    checked={!!settings[t.key]}
                    onChange={(e) => setSettings((prev) => ({ ...prev, [t.key]: e.target.checked }))}
                    style={{ marginTop: 3 }}
                  />
                  <span>
                    <div style={{ fontSize: 13, color: C.textPrimary }}>{t.label}</div>
                    <div style={{ fontSize: 11, color: C.textFaint, marginTop: 2 }}>{t.desc}</div>
                  </span>
                </label>
              ))}
            </details>
          ))}
        </div>

        <div className="card fade-card" style={{ animationDelay: '0.55s', padding: 20 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 14 }}>
            <Upload size={16} color={C.textSecondary} />
            <div style={{ fontSize: 13, color: C.textSecondary }}>Backup & restore</div>
          </div>
          <div style={{ fontSize: 11, color: C.textFaint, lineHeight: 1.5, marginBottom: 12 }}>
            Everything this add-on stores - appliances, automations, generation history, battery temperature history, ROI data, all
            of it - as one file. Worth doing before updating to a new version, and restoring afterward if anything looks reset.
          </div>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: 8 }}>
            <button
              onClick={exportAllData}
              style={{ fontSize: 13, padding: '8px 14px', borderRadius: 8, border: `1px solid ${C.teal}`, background: C.tealTint, color: C.teal, cursor: 'pointer', fontWeight: 700 }}
            >
              Export backup
            </button>
            <label style={{ fontSize: 13, padding: '8px 14px', borderRadius: 8, border: `1px solid ${C.border}`, background: C.panelAlt, color: C.textSecondary, cursor: 'pointer', fontWeight: 700 }}>
              Restore from backup
              <input
                type="file"
                accept="application/json"
                style={{ display: 'none' }}
                onChange={(e) => {
                  const file = e.target.files[0];
                  if (file) importAllData(file);
                  e.target.value = '';
                }}
              />
            </label>
          </div>
          {backupStatus && <div style={{ fontSize: 12, color: C.textSecondary }}>{backupStatus}</div>}
        </div>

        {!settings.hideSolarArrayCard && (
        <div className="card fade-card" style={{ animationDelay: '0.6s', padding: 20 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 14 }}>
            <SunDim size={16} color={C.textSecondary} />
            <div style={{ fontSize: 13, color: C.textSecondary }}>Solar array and panel cleaning</div>
          </div>

          {Object.entries(stringGroups).map(([stringName, arraysInString]) => {
            const stringWatts = arraysInString.reduce((sum, a) => sum + a.count * a.watt, 0);
            return (
              <div key={stringName} style={{ marginBottom: 14 }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12, color: C.textSecondary, marginBottom: 6, fontWeight: 500 }}>
                  <span>{stringName}</span>
                  <span style={{ fontFamily: "'JetBrains Mono', monospace" }}>{(stringWatts / 1000).toFixed(2)} kW</span>
                </div>
                {arraysInString.map((a) => (
                  <div key={a.id} style={{ display: 'flex', gap: 8, alignItems: 'center', marginBottom: 8, paddingLeft: 10, borderLeft: `2px solid ${C.border}` }}>
                    <input className="txt-input" style={{ flex: 1 }} value={a.name} onChange={(e) => updateArray(a.id, 'name', e.target.value)} />
                    <input type="number" className="kwh-input" style={{ width: 50 }} value={a.count} onChange={(e) => updateArray(a.id, 'count', e.target.value)} />
                    <span style={{ fontSize: 11, color: C.textFaint }}>x</span>
                    <input type="number" className="kwh-input" style={{ width: 60 }} value={a.watt} onChange={(e) => updateArray(a.id, 'watt', e.target.value)} />
                    <span style={{ fontSize: 11, color: C.textFaint, width: 30 }}>W</span>
                    <button className="icon-btn" onClick={() => removeArray(a.id)} aria-label={`Remove ${a.name}`}><Trash2 size={15} color={C.textFaint} /></button>
                  </div>
                ))}
              </div>
            );
          })}

          <div style={{ display: 'flex', gap: 8, marginBottom: 14, flexWrap: 'wrap' }}>
            <input className="txt-input" placeholder="String name" style={{ width: 110 }} value={newArrayString} onChange={(e) => setNewArrayString(e.target.value)} />
            <input className="txt-input" placeholder="Panel name" style={{ flex: 1 }} value={newArrayName} onChange={(e) => setNewArrayName(e.target.value)} />
            <input type="number" className="kwh-input" style={{ width: 50 }} placeholder="qty" value={newArrayCount} onChange={(e) => setNewArrayCount(e.target.value)} />
            <input type="number" className="kwh-input" style={{ width: 60 }} placeholder="watts" value={newArrayWatt} onChange={(e) => setNewArrayWatt(e.target.value)} />
            <button className="icon-btn" onClick={addArray} style={{ background: C.tealDark, borderRadius: 6, padding: '5px 10px' }} aria-label="Add array"><Plus size={16} color={C.teal} /></button>
          </div>

          <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 13, paddingTop: 12, borderTop: `1px solid ${C.border}`, marginBottom: 14 }}>
            <span style={{ color: C.textSecondary }}>Total installed capacity</span>
            <span style={{ fontFamily: "'JetBrains Mono', monospace", fontWeight: 700 }}>{(totalSolarWatts / 1000).toFixed(2)} kW</span>
          </div>

          <div style={{ display: 'flex', gap: 8, alignItems: 'center', marginBottom: 14 }}>
            <span style={{ fontSize: 13, color: C.textSecondary, flex: 1 }}>Last cleaned</span>
            <input type="date" className="txt-input" value={solar.lastCleaned} onChange={(e) => setSolar((prev) => ({ ...prev, lastCleaned: e.target.value }))} />
            <button onClick={markCleanedToday} style={{ fontSize: 11, padding: '6px 10px', borderRadius: 6, border: `1px solid ${C.border}`, background: C.panelAlt, color: C.textSecondary, cursor: 'pointer', fontFamily: "'Manrope', sans-serif" }}>Cleaned today</button>
          </div>

          <div style={{ display: 'flex', gap: 8, alignItems: 'center', marginBottom: 14 }}>
            <span style={{ fontSize: 13, color: C.textSecondary, flex: 1 }}>Days since meaningful rain</span>
            <input type="number" className="kwh-input" min="0" value={daysSinceRain} onChange={(e) => setDaysSinceRain(Math.max(0, Number(e.target.value) || 0))} />
          </div>

          <div style={{
            background: cleanRec.level === 'due' ? C.coralDark : cleanRec.level === 'watch' ? C.amberDark : C.tealDark,
            border: `1px solid ${cleanRec.level === 'due' ? C.coral : cleanRec.level === 'watch' ? C.amber : C.teal}`,
            borderRadius: 12, padding: '12px 16px', fontSize: 13, lineHeight: 1.5,
            color: cleanRec.level === 'due' ? '#F0B3A8' : cleanRec.level === 'watch' ? '#FAC775' : '#A8E8DE',
          }}>
            {cleanRec.message}
          </div>
          <div style={{ fontSize: 11, color: C.textFaint, marginTop: 8 }}>
            Rule of thumb based on time since cleaning and days since meaningful rain (set manually above) - not a measured soiling reading. Cross-check against your actual E_day output if you want more precision.
          </div>
        </div>
        )}

        {!settings.hideExternalApiCard && (
        <div className="card fade-card" style={{ animationDelay: '0.65s', padding: 20 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 14 }}>
            <Settings size={16} color={C.textSecondary} />
            <div style={{ fontSize: 13, color: C.textSecondary }}>External app access</div>
          </div>
          <div style={{ fontSize: 11, color: C.textFaint, lineHeight: 1.5, marginBottom: 10 }}>
            For a native mobile app or any client outside Home Assistant's own ingress - paste this key as the
            X-API-Key header on requests to this add-on's direct port (8301). Only shown here, reached via ingress,
            which is itself already authenticated by Home Assistant.
          </div>
          <div style={{ display: 'flex', gap: 8, alignItems: 'center', marginBottom: 20 }}>
            <input className="txt-input" style={{ flex: 1, fontFamily: "'JetBrains Mono', monospace" }} readOnly value={apiKey || 'Loading...'} onFocus={(e) => e.target.select()} />
            <button
              onClick={() => { navigator.clipboard.writeText(apiKey || ''); }}
              style={{ fontSize: 12, padding: '8px 12px', borderRadius: 8, border: `1px solid ${C.teal}`, background: C.tealTint, color: C.teal, cursor: 'pointer', fontWeight: 700, whiteSpace: 'nowrap' }}
            >
              Copy
            </button>
          </div>
        </div>
        )}

        {!settings.hideDirectLoginCard && (
        <div className="card fade-card" style={{ animationDelay: '0.655s', padding: 20 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 14 }}>
            <Settings size={16} color={C.textSecondary} />
            <div style={{ fontSize: 13, color: C.textSecondary }}>Direct webpage login</div>
          </div>
          <div style={{ fontSize: 11, color: C.textFaint, lineHeight: 1.5, marginBottom: 14 }}>
            Lets you open this dashboard directly at this device's address on port 8301, sign in with a password, and use it
            without going through Home Assistant at all. This password can only be set or changed from here (inside Home
            Assistant's own login) - not from the direct-access side itself, so a leaked session or API key alone could never
            be used to take it over. Sign-in attempts are rate-limited after 5 failures.
          </div>
          {directAccessStatus === 'loading' && <div style={{ fontSize: 12, color: C.textFaint }}>Checking...</div>}
          {directAccessStatus !== 'loading' && (
            <>
              <div style={{ fontSize: 12, color: directAccessPasswordSet ? C.teal : C.textFaint, marginBottom: 12 }}>
                {directAccessPasswordSet ? 'A password is set.' : 'No password set yet - direct webpage access is off until you set one.'}
              </div>

              <button
                onClick={() => setShowDirectUrl((v) => !v)}
                style={{ fontSize: 12, padding: '7px 12px', borderRadius: 8, border: `1px solid ${C.border}`, background: C.panelAlt, color: C.textSecondary, cursor: 'pointer', marginBottom: showDirectUrl ? 10 : 16 }}
              >
                {showDirectUrl ? 'Hide' : 'Show'} direct-access URL
              </button>
              {showDirectUrl && (
                <div style={{ marginBottom: 16 }}>
                  <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
                    <input
                      className="txt-input"
                      style={{ flex: 1, fontFamily: "'JetBrains Mono', monospace" }}
                      readOnly
                      value={`http://${window.location.hostname}:8301`}
                      onFocus={(e) => e.target.select()}
                    />
                    <button
                      onClick={() => navigator.clipboard.writeText(`http://${window.location.hostname}:8301`)}
                      style={{ fontSize: 12, padding: '8px 12px', borderRadius: 8, border: `1px solid ${C.teal}`, background: C.tealTint, color: C.teal, cursor: 'pointer', fontWeight: 700, whiteSpace: 'nowrap' }}
                    >
                      Copy
                    </button>
                  </div>
                  <div style={{ fontSize: 10, color: C.textFaint, marginTop: 4, lineHeight: 1.5 }}>
                    http, not https - there's no certificate set up for this port, so https will just fail to connect. Open this
                    on the same network/Tailscale connection you're using right now.
                  </div>
                </div>
              )}

              <input
                type="password"
                className="txt-input"
                style={{ width: '100%', marginBottom: 8 }}
                placeholder="New password (min. 8 characters)"
                value={newDirectPassword}
                onChange={(e) => setNewDirectPassword(e.target.value)}
              />
              <input
                type="password"
                className="txt-input"
                style={{ width: '100%', marginBottom: 10 }}
                placeholder="Confirm new password"
                value={confirmDirectPassword}
                onChange={(e) => setConfirmDirectPassword(e.target.value)}
              />
              {directPasswordError && <div style={{ fontSize: 12, color: C.coral, marginBottom: 10 }}>{directPasswordError}</div>}
              <button
                onClick={saveDirectAccessPassword}
                style={{ fontSize: 12, padding: '8px 14px', borderRadius: 8, border: 'none', background: C.teal, color: C.bg, cursor: 'pointer', fontWeight: 700 }}
              >
                {directAccessPasswordSet ? 'Change password' : 'Set password'}
              </button>
            </>
          )}
        </div>
        )}

        <div className="card fade-card" style={{ animationDelay: '0.65s', padding: 20 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 14 }}>
            <Settings size={14} color={C.textSecondary} />
            <div style={{ fontSize: 13, color: C.textSecondary }}>System settings</div>
          </div>
          {[
            { key: 'batteryKwh', label: 'Battery capacity', unit: 'kWh' },
            { key: 'floorPct', label: 'Discharge floor', unit: '%' },
            { key: 'inverterKw', label: 'Inverter rated power', unit: 'kW' },
            { key: 'dailyAvgKwh', label: 'Average daily usage', unit: 'kWh' },
            { key: 'mpptLimitWatts', label: 'Per-string MPPT limit', unit: 'W' },
            { key: 'batteryFullThresholdPct', label: 'Battery "full" threshold', unit: '%' },
          ].map((f) => (
            <div key={f.key} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '8px 0', borderTop: f.key === 'batteryKwh' ? 'none' : `1px solid ${C.border}` }}>
              <span style={{ fontSize: 13, color: C.textSecondary }}>{f.label}</span>
              <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                <input type="number" className="kwh-input" value={settings[f.key]} onChange={(e) => updateSetting(f.key, e.target.value)} />
                <span style={{ fontSize: 12, color: C.textFaint, width: 26 }}>{f.unit}</span>
              </div>
            </div>
          ))}
        </div>

        {!settings.hideRoiCalculator && (
        <div className="card fade-card" style={{ animationDelay: '0.72s', padding: 20 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 8 }}>
            <TrendingUp size={16} color={C.textSecondary} />
            <div style={{ fontSize: 13, color: C.textSecondary }}>ROI calculator</div>
          </div>
          <div style={{ fontSize: 12, color: C.textFaint, lineHeight: 1.5, marginBottom: 12 }}>
            Fed automatically from the "Generation by string" import below - no separate upload needed here.
            Re-importing that same export overwrites matching months, so pulling a fresh one keeps this current.
          </div>

          {mergedMonthlyGeneration.length > 0 && (
            <>
              <div style={{ height: 100, marginBottom: 14 }}>
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={mergedMonthlyGeneration} margin={{ top: 4, right: 8, left: -8, bottom: 0 }}>
                    <XAxis dataKey="month" tickFormatter={(m) => m.slice(5)} tick={{ fill: C.textFaint, fontSize: 10, fontFamily: 'Manrope, sans-serif' }} axisLine={false} tickLine={false} />
                    <YAxis hide />
                    <Bar dataKey="kwh" radius={[3, 3, 0, 0]}>
                      {mergedMonthlyGeneration.map((m, i) => (
                        <Cell key={i} fill={installMonthKey && m.month >= installMonthKey && m.month <= currentMonthKey ? C.amber : C.textFaint} />
                      ))}
                    </Bar>
                  </BarChart>
                </ResponsiveContainer>
              </div>

              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginBottom: 16 }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 6, flex: '1 1 140px' }}>
                  <span style={{ fontSize: 12, color: C.textSecondary, flex: 1 }}>System cost</span>
                  <span style={{ fontSize: 12, color: C.textFaint }}>{roiSettings.currency}</span>
                  <input type="number" className="kwh-input" style={{ width: 90 }} min="0" value={roiSettings.systemCost} onChange={(e) => updateRoiSetting('systemCost', e.target.value)} />
                </div>
                <div style={{ display: 'flex', alignItems: 'center', gap: 6, flex: '1 1 140px' }}>
                  <span style={{ fontSize: 12, color: C.textSecondary, flex: 1 }}>Tariff / kWh</span>
                  <span style={{ fontSize: 12, color: C.textFaint }}>{roiSettings.currency}</span>
                  <input type="number" className="kwh-input" style={{ width: 70 }} step="0.01" min="0" value={roiSettings.tariff} onChange={(e) => updateRoiSetting('tariff', e.target.value)} />
                </div>
                <div style={{ display: 'flex', alignItems: 'center', gap: 6, flex: '1 1 140px' }}>
                  <span style={{ fontSize: 12, color: C.textSecondary, flex: 1 }}>Feed-in rate / kWh</span>
                  <span style={{ fontSize: 12, color: C.textFaint }}>{roiSettings.currency}</span>
                  <input type="number" className="kwh-input" style={{ width: 70 }} step="0.01" min="0" value={roiSettings.feedInRate} onChange={(e) => updateRoiSetting('feedInRate', e.target.value)} />
                </div>
                <div style={{ display: 'flex', alignItems: 'center', gap: 6, flex: '1 1 160px' }}>
                  <span style={{ fontSize: 12, color: C.textSecondary, flex: 1 }}>Self-consumed</span>
                  <input type="number" className="kwh-input" style={{ width: 55 }} min="0" max="100" value={roiSettings.selfConsumptionPct} onChange={(e) => updateRoiSetting('selfConsumptionPct', e.target.value)} />
                  <span style={{ fontSize: 12, color: C.textFaint }}>%</span>
                </div>
                <div style={{ display: 'flex', alignItems: 'center', gap: 6, flex: '1 1 180px' }}>
                  <span style={{ fontSize: 12, color: C.textSecondary, flex: 1 }}>Install month</span>
                  <input type="month" className="txt-input" value={roiSettings.installMonth || installMonthKey || ''} onChange={(e) => updateRoiSetting('installMonth', e.target.value)} />
                </div>
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(120px, 1fr))', gap: 10, marginBottom: 14 }}>
                <div style={{ background: C.amberTint, borderRadius: 12, padding: '10px 12px' }}>
                  <div style={{ fontSize: 10, color: C.textSecondary }}>Generated to date</div>
                  <div style={{ fontSize: 16, fontWeight: 800, fontFamily: "'JetBrains Mono', monospace" }}>{round1(totalKwhToDate)} kWh</div>
                </div>
                <div style={{ background: C.tealTint, borderRadius: 12, padding: '10px 12px' }}>
                  <div style={{ fontSize: 10, color: C.textSecondary }}>Est. savings to date</div>
                  <div style={{ fontSize: 16, fontWeight: 800, fontFamily: "'JetBrains Mono', monospace" }}>{roiSettings.currency}{round1(totalSavingsToDate).toLocaleString()}</div>
                </div>
                <div style={{ background: C.panelAlt, borderRadius: 12, padding: '10px 12px' }}>
                  <div style={{ fontSize: 10, color: C.textSecondary }}>Avg monthly saving</div>
                  <div style={{ fontSize: 16, fontWeight: 800, fontFamily: "'JetBrains Mono', monospace" }}>{roiSettings.currency}{round1(avgMonthlySavings).toLocaleString()}</div>
                </div>
                <div style={{ background: paidBack ? C.tealTint : C.panelAlt, borderRadius: 12, padding: '10px 12px' }}>
                  <div style={{ fontSize: 10, color: C.textSecondary }}>Payback</div>
                  <div style={{ fontSize: 13, fontWeight: 800, color: paidBack ? C.teal : C.textPrimary, lineHeight: 1.3 }}>{projectedPaybackLabel}</div>
                </div>
              </div>

              {roiSettings.systemCost > 0 && (
                <div style={{ marginBottom: 8 }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 11, color: C.textSecondary, marginBottom: 4 }}>
                    <span>{roiPctToDate}% of system cost recovered</span>
                    <span>{monthsElapsed} month{monthsElapsed === 1 ? '' : 's'} of data</span>
                  </div>
                  <div style={{ height: 8, borderRadius: 4, background: C.panelAlt, overflow: 'hidden' }}>
                    <div style={{ height: '100%', width: `${paybackProgressPct}%`, background: paidBack ? C.teal : C.amber, borderRadius: 4, transition: 'width 0.3s ease' }} />
                  </div>
                </div>
              )}

              {generationRegimes.length > 0 && (
                <div style={{ marginTop: 18, paddingTop: 16, borderTop: `1px solid ${C.border}` }}>
                  <div style={{ fontSize: 12, color: C.textSecondary, marginBottom: 10 }}>Real generation rate by capacity added (from your own data, not assumed)</div>
                  {generationRegimes.map((r, i) => (
                    <div key={i} style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12, padding: '6px 0', borderTop: i === 0 ? 'none' : `1px solid ${C.border}` }}>
                      <span style={{ color: C.textSecondary }}>
                        {new Date(r.fromMonth + '-01').toLocaleDateString('en-GB', { month: 'short', year: '2-digit' })} - {new Date(r.toMonth + '-01').toLocaleDateString('en-GB', { month: 'short', year: '2-digit' })} at {r.cumulativeKw}kW installed
                      </span>
                      <span style={{ fontFamily: "'JetBrains Mono', monospace", fontWeight: 700 }}>{r.kwhPerKwPerMonth} kWh/kW/mo</span>
                    </div>
                  ))}

                  <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginTop: 14, flexWrap: 'wrap' }}>
                    <span style={{ fontSize: 13, color: C.textSecondary, flex: 1 }}>If I add</span>
                    <input type="number" className="kwh-input" style={{ width: 70 }} step="0.1" min="0" placeholder="kW" value={expansionKw} onChange={(e) => setExpansionKw(e.target.value)} />
                    <span style={{ fontSize: 13, color: C.textSecondary }}>more kW,</span>
                    <span style={{ fontSize: 13, color: C.textSecondary }}>with</span>
                    <input type="number" className="kwh-input" style={{ width: 55 }} step="1" value={efficiencyUpliftPct} onChange={(e) => setEfficiencyUpliftPct(e.target.value)} />
                    <span style={{ fontSize: 13, color: C.textSecondary }}>% higher-efficiency panels...</span>
                  </div>

                  {projectedExtraKwPerMonth !== null && (
                    <div style={{ background: C.tealTint, borderRadius: 12, padding: '12px 14px', marginTop: 10 }}>
                      <div style={{ fontSize: 13, fontWeight: 700, color: C.teal }}>
                        ~{projectedExtraKwPerMonth} kWh/month extra - about R{projectedExtraSavingsPerMonth.toLocaleString()}/month more in savings
                      </div>
                      <div style={{ fontSize: 11, color: C.textSecondary, marginTop: 4 }}>
                        Based on {latestRegime.kwhPerKwPerMonth} kWh/kW/month - the real rate observed at your current {latestRegime.cumulativeKw}kW
                        {Number(efficiencyUpliftPct) !== 0 ? `, adjusted by ${efficiencyUpliftPct}% to ${adjustedKwhPerKwPerMonth} kWh/kW/month` : ''} -
                        not a generic assumption. The efficiency % above is your own estimate for how much better (or worse) new panels would perform
                        versus what you're currently running - e.g. a panel rated 22% efficient versus your current ~20% would be roughly a "+10%" uplift,
                        not "+22%". Leave it at 0 to project "more of exactly what you already have."
                      </div>
                    </div>
                  )}
                </div>
              )}

              <div style={{ fontSize: 11, color: C.textFaint, marginTop: 10, lineHeight: 1.5 }}>
                Estimate only, not financial advice. Self-consumption % is an assumption you set - the export only shows
                total generation, not the split between what you used and what was exported - so treat savings and
                payback as directional rather than exact. Months before your install date and any not-yet-happened
                months (greyed out above) are excluded from the averages.
              </div>
            </>
          )}
        </div>
        )}

        {!settings.hideGridRelianceCard && (
        <div className="card fade-card" style={{ animationDelay: '0.71s' }}>
          <div style={{ fontSize: 13, color: C.textSecondary, marginBottom: 12 }}>Grid reliance & reserve</div>

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(140px, 1fr))', gap: 10, marginBottom: 16 }}>
            <div style={{ background: C.panelAlt, borderRadius: 10, padding: 14 }}>
              <div style={{ fontSize: 20, fontWeight: 800, fontFamily: "'JetBrains Mono', monospace" }}>
                {totalCapturedDays > 0 ? `${gridUsageDays.length}/${totalCapturedDays}` : '-'}
              </div>
              <div style={{ fontSize: 11, color: C.textFaint, marginTop: 2 }}>captured days needed grid</div>
            </div>
            <div style={{ background: C.panelAlt, borderRadius: 10, padding: 14 }}>
              <div style={{ fontSize: 20, fontWeight: 800, fontFamily: "'JetBrains Mono', monospace" }}>{totalGridKwh} kWh</div>
              <div style={{ fontSize: 11, color: C.textFaint, marginTop: 2 }}>total pulled from grid</div>
            </div>
            <div style={{ background: daysOfReserveAlone !== null && daysOfReserveAlone < 2 ? C.coralTint : C.tealTint, borderRadius: 10, padding: 14 }}>
              <div style={{ fontSize: 20, fontWeight: 800, fontFamily: "'JetBrains Mono', monospace", color: daysOfReserveAlone !== null && daysOfReserveAlone < 2 ? C.coral : C.teal }}>
                {daysOfReserveAlone !== null ? `${daysOfReserveAlone}d` : '-'}
              </div>
              <div style={{ fontSize: 11, color: C.textFaint, marginTop: 2 }}>battery-only reserve</div>
            </div>
          </div>

          <div style={{ fontSize: 11, color: C.textFaint, lineHeight: 1.5, marginBottom: 14 }}>
            Reserve is pure capacity math: usable battery ({usableBatteryKwh} kWh, after your {settings.floorPct}% floor) divided by
            {realAvgDailyUsage ? ' your real recent average usage' : ' the manual daily-usage setting (no real captured days yet)'}
            ({effectiveDailyUsage} kWh/day) - in other words, how many consecutive days of essentially zero solar (heavy rain) the
            battery alone could cover before needing the grid.
            {daysOfReserveAlone !== null && daysOfReserveAlone < 2 && ' Currently under 2 days - worth knowing if grid reliability in a prolonged rain spell matters to you.'}
          </div>

          {gridUsageDays.length > 0 && (
            <div style={{ marginBottom: 14 }}>
              <div style={{ fontSize: 11, color: C.textFaint, marginBottom: 6 }}>Days that needed grid:</div>
              <div style={{ maxHeight: 140, overflowY: 'auto' }}>
                {gridUsageDays.slice(0, 20).map((d) => (
                  <div key={d.date} style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12, color: C.textSecondary, padding: '3px 0' }}>
                    <span>{d.date}</span>
                    <span style={{ fontFamily: "'JetBrains Mono', monospace" }}>{d.gridKwh} kWh</span>
                  </div>
                ))}
              </div>
            </div>
          )}

          <div style={{ paddingTop: 14, borderTop: `1px solid ${C.border}` }}>
            <div style={{ fontSize: 12, color: C.textSecondary, marginBottom: 8 }}>Backfill a historical month (no XLS needed)</div>
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: 8 }}>
              <input type="month" className="txt-input" style={{ flex: '1 1 130px' }} value={backfillMonth} onChange={(e) => setBackfillMonth(e.target.value)} />
              <input type="number" className="kwh-input" placeholder="PV1 kWh" style={{ width: 90 }} value={backfillPv1} onChange={(e) => setBackfillPv1(e.target.value)} />
              <input type="number" className="kwh-input" placeholder="PV2 kWh" style={{ width: 90 }} value={backfillPv2} onChange={(e) => setBackfillPv2(e.target.value)} />
              <input type="number" className="kwh-input" placeholder="Grid kWh (opt.)" style={{ width: 110 }} value={backfillGridKwh} onChange={(e) => setBackfillGridKwh(e.target.value)} />
            </div>
            <button onClick={commitBackfillMonth} style={{ width: '100%', padding: '8px', borderRadius: 8, border: 'none', background: C.teal, color: C.bg, fontWeight: 700, cursor: 'pointer', fontFamily: "'Manrope', sans-serif" }}>
              Add this month
            </button>
          </div>
        </div>
        )}

        {!settings.hideBatteryHealthCard && (
        <div className="card fade-card" style={{ animationDelay: '0.72s' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 4 }}>
            <Activity size={14} color={C.textSecondary} />
            <div style={{ fontSize: 12, color: C.textSecondary }}>Battery health & degradation</div>
          </div>

          {batteryAssetEntries.length > 0 ? (
            <div style={{ fontSize: 12, color: C.textFaint, marginTop: 12, marginBottom: 14 }}>
              Using {new Date(earliestBatteryDate).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })} as the oldest battery's install date, from your asset register below.
            </div>
          ) : (
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginTop: 12, marginBottom: 14 }}>
              <span style={{ fontSize: 13, color: C.textSecondary, flex: 1 }}>Battery install date (no asset register entries yet)</span>
              <input type="date" className="txt-input" value={batteryInstallDate} onChange={(e) => setBatteryInstallDate(e.target.value)} />
            </div>
          )}

          {!batteryHealth && (
            <div style={{ fontSize: 13, color: C.textFaint, lineHeight: 1.5 }}>
              No battery cycle data yet - import your Luxpower daily export above (the same one used for the usage profile) and this
              builds automatically from its charge/discharge columns. The more days you import, the more reliable this estimate gets.
            </div>
          )}

          {batteryHealth && (
            <>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(120px, 1fr))', gap: 10, marginBottom: 14 }}>
                <div style={{ background: batteryHealth.healthPct > 60 ? C.tealTint : batteryHealth.healthPct > 30 ? C.amberTint : C.coralTint, borderRadius: 12, padding: '10px 12px' }}>
                  <div style={{ fontSize: 10, color: C.textSecondary }}>Estimated health</div>
                  <div style={{ fontSize: 18, fontWeight: 800, fontFamily: "'JetBrains Mono', monospace", color: batteryHealth.healthPct > 60 ? C.teal : batteryHealth.healthPct > 30 ? C.amber : C.coral }}>{batteryHealth.healthPct}%</div>
                </div>
                <div style={{ background: C.panelAlt, borderRadius: 12, padding: '10px 12px' }}>
                  <div style={{ fontSize: 10, color: C.textSecondary }}>Avg daily depth</div>
                  <div style={{ fontSize: 18, fontWeight: 800, fontFamily: "'JetBrains Mono', monospace" }}>{batteryHealth.avgDod}%</div>
                </div>
                <div style={{ background: C.panelAlt, borderRadius: 12, padding: '10px 12px' }}>
                  <div style={{ fontSize: 10, color: C.textSecondary }}>Equivalent cycles used</div>
                  <div style={{ fontSize: 18, fontWeight: 800, fontFamily: "'JetBrains Mono', monospace" }}>{batteryHealth.equivalentCyclesUsed}</div>
                </div>
                <div style={{ background: C.panelAlt, borderRadius: 12, padding: '10px 12px' }}>
                  <div style={{ fontSize: 10, color: C.textSecondary }}>Days of data</div>
                  <div style={{ fontSize: 18, fontWeight: 800, fontFamily: "'JetBrains Mono', monospace" }}>{batteryHealth.daysLogged}</div>
                </div>
              </div>

              <div style={{ marginBottom: 14 }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 11, color: C.textSecondary, marginBottom: 4 }}>
                  <span>Health remaining</span>
                  <span>{batteryHealth.equivalentCyclesUsed} / {batteryHealth.lifetimeCyclesAtAvgDod} cycles (at your {batteryHealth.avgDod}% avg depth)</span>
                </div>
                <div style={{ height: 8, borderRadius: 4, background: C.panelAlt, overflow: 'hidden' }}>
                  <div style={{ height: '100%', width: `${batteryHealth.healthPct}%`, background: batteryHealth.healthPct > 60 ? C.teal : batteryHealth.healthPct > 30 ? C.amber : C.coral, borderRadius: 4, transition: 'width 0.3s ease' }} />
                </div>
              </div>

              <div style={{ background: batteryHealth.yearsRemaining < 2 ? C.coralTint : C.panelAlt, borderRadius: 12, padding: '12px 14px', marginBottom: 10 }}>
                <div style={{ fontSize: 13, fontWeight: 700, color: batteryHealth.yearsRemaining < 2 ? C.coral : C.textPrimary }}>
                  ~{batteryHealth.yearsRemaining} years remaining - around {batteryHealth.estimatedReplacementDate.toLocaleDateString('en-GB', { month: 'short', year: 'numeric' })}
                </div>
                <div style={{ fontSize: 12, color: C.textSecondary, marginTop: 4 }}>
                  Limited by {batteryHealth.bindingFactor} - {batteryHealth.bindingFactor === 'calendar age'
                    ? `manufacturer design life is ${BATTERY_DESIGN_LIFE_YEARS} years regardless of how gently you cycle it`
                    : `at your current usage rate, cycle wear will catch up before calendar age does`}.
                </div>
                {batteryHealth.yearsRemaining < 2 && (
                  <div style={{ fontSize: 12, color: C.coral, marginTop: 6, fontWeight: 600 }}>
                    Worth starting to budget for replacement batteries now.
                  </div>
                )}
              </div>

              <div style={{ fontSize: 11, color: C.textFaint, lineHeight: 1.5 }}>
                Model: cycle life is fitted from your Hubble AM-2's own datasheet (3000 cycles at 80% depth, 6000 at 50% depth), applied
                to your actual average discharge depth from imported data. Compared against the {BATTERY_DESIGN_LIFE_YEARS}-year
                manufacturer design life, whichever runs out first is shown above. This is a projection from real usage data, not a
                measured State-of-Health reading from the battery's own BMS - treat it as a planning estimate, and revisit it as you
                import more data over time.
              </div>
            </>
          )}
        </div>
        )}

        {!settings.hideAssetRegisterCard && (
        <div className="card fade-card" style={{ animationDelay: '0.74s' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 4 }}>
            <TrendingUp size={14} color={C.textSecondary} />
            <div style={{ fontSize: 12, color: C.textSecondary }}>System asset register - cost & replacement tracking</div>
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(120px, 1fr))', gap: 10, margin: '14px 0' }}>
            <div style={{ background: C.amberTint, borderRadius: 12, padding: '10px 12px' }}>
              <div style={{ fontSize: 10, color: C.textSecondary }}>Total system value</div>
              <div style={{ fontSize: 18, fontWeight: 800, fontFamily: "'JetBrains Mono', monospace" }}>R{totalSystemValue.toLocaleString()}</div>
            </div>
            <div style={{ background: C.panelAlt, borderRadius: 12, padding: '10px 12px' }}>
              <div style={{ fontSize: 10, color: C.textSecondary }}>Line items</div>
              <div style={{ fontSize: 18, fontWeight: 800, fontFamily: "'JetBrains Mono', monospace" }}>{assetLog.length}</div>
            </div>
          </div>

          {cumulativeInvestment.length > 1 && (
            <div style={{ height: 100, marginBottom: 16 }}>
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={cumulativeInvestment.map((c) => ({ name: new Date(c.date).toLocaleDateString('en-GB', { month: 'short', year: '2-digit' }), value: round1(c.total) }))} margin={{ top: 4, right: 8, left: 0, bottom: 0 }}>
                  <XAxis dataKey="name" tick={{ fill: C.textFaint, fontSize: 10, fontFamily: 'Manrope, sans-serif' }} axisLine={false} tickLine={false} />
                  <YAxis hide />
                  <Bar dataKey="value" radius={[6, 6, 0, 0]} fill={C.amber} barSize={22}>
                    <LabelList dataKey="value" position="top" formatter={(v) => `R${Math.round(v / 1000)}k`} style={{ fill: C.textSecondary, fontSize: 10, fontFamily: 'JetBrains Mono, monospace' }} />
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}

          {[...assetLog].sort((a, b) => (a.date < b.date ? -1 : 1)).map((a) => (
            <div key={a.id} style={{ padding: '12px 0', borderTop: `1px solid ${C.border}` }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 10 }}>
                <div style={{ flex: 1 }}>
                  <div style={{ fontSize: 13, fontWeight: 700, color: C.textPrimary }}>{a.description}</div>
                  <div style={{ fontSize: 11, color: C.textFaint, marginTop: 2 }}>
                    {new Date(a.date).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })} - {ASSET_CATEGORY_LABELS[a.category] || a.category}
                    {a.quantity > 1 ? ` - qty ${a.quantity} (R${round1(a.totalCost / a.quantity).toLocaleString()} each)` : ''}
                  </div>
                </div>
                <div style={{ textAlign: 'right', flexShrink: 0 }}>
                  <div style={{ fontSize: 14, fontWeight: 700, fontFamily: "'JetBrains Mono', monospace" }}>R{Number(a.totalCost).toLocaleString()}</div>
                </div>
              </div>
              <div style={{ display: 'flex', gap: 8, marginTop: 8, flexWrap: 'wrap' }}>
                <a href={searchUrlFor(a.description)} target="_blank" rel="noopener noreferrer" style={{ fontSize: 11, padding: '5px 10px', borderRadius: 6, border: `1px solid ${C.border}`, background: C.panelAlt, color: C.textSecondary, textDecoration: 'none' }}>
                  Find replacement price
                </a>
                <button className="icon-btn" onClick={() => removeAssetEntry(a.id)} style={{ fontSize: 11, padding: '5px 10px', borderRadius: 6, border: `1px solid ${C.border}`, color: C.textFaint }}>
                  <Trash2 size={12} />
                </button>
              </div>
            </div>
          ))}

          <div style={{ marginTop: 16, paddingTop: 16, borderTop: `1px solid ${C.border}` }}>
            <div style={{ fontSize: 12, color: C.textSecondary, marginBottom: 8 }}>Add an item</div>
            <div style={{ display: 'flex', gap: 8, marginBottom: 8, flexWrap: 'wrap' }}>
              <input type="date" className="txt-input" style={{ flex: '1 1 130px' }} value={newAsset.date} onChange={(e) => setNewAsset((p) => ({ ...p, date: e.target.value }))} />
              <select className="txt-input" style={{ flex: '1 1 120px' }} value={newAsset.category} onChange={(e) => setNewAsset((p) => ({ ...p, category: e.target.value }))}>
                {Object.entries(ASSET_CATEGORY_LABELS).map(([k, label]) => (
                  <option key={k} value={k}>{label}</option>
                ))}
              </select>
            </div>
            <input className="txt-input" style={{ width: '100%', marginBottom: 8 }} placeholder="Description (e.g. Hubble AM-2 116Ah battery)" value={newAsset.description} onChange={(e) => setNewAsset((p) => ({ ...p, description: e.target.value }))} />
            <div style={{ display: 'flex', gap: 8, marginBottom: 10, flexWrap: 'wrap' }}>
              <input type="number" className="kwh-input" style={{ width: 70 }} placeholder="qty" min="1" value={newAsset.quantity} onChange={(e) => setNewAsset((p) => ({ ...p, quantity: e.target.value }))} />
              <input type="number" className="kwh-input" style={{ width: 110 }} placeholder="Total cost R" min="0" value={newAsset.totalCost} onChange={(e) => setNewAsset((p) => ({ ...p, totalCost: e.target.value }))} />
              {newAsset.category === 'battery' && (
                <input type="number" className="kwh-input" style={{ width: 90 }} placeholder="kWh each" step="0.1" min="0" value={newAsset.capacityKwhEach} onChange={(e) => setNewAsset((p) => ({ ...p, capacityKwhEach: e.target.value }))} />
              )}
              {newAsset.category === 'panel' && (
                <input type="number" className="kwh-input" style={{ width: 90 }} placeholder="Watts each" step="1" min="0" value={newAsset.wattEach} onChange={(e) => setNewAsset((p) => ({ ...p, wattEach: e.target.value }))} />
              )}
              <button className="icon-btn" onClick={addAssetEntry} style={{ background: C.tealDark, borderRadius: 6, padding: '5px 14px' }}>
                <Plus size={16} color={C.teal} />
              </button>
            </div>
          </div>

          <button
            onClick={exportAssetLogCsv}
            style={{ width: '100%', marginTop: 4, padding: '10px 14px', borderRadius: 10, border: `1px solid ${C.teal}`, background: C.tealTint, color: C.teal, fontSize: 13, fontWeight: 700, cursor: 'pointer', fontFamily: "'Manrope', sans-serif", display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8 }}
          >
            <Upload size={15} /> Download insurance-ready CSV
          </button>

          <div style={{ fontSize: 11, color: C.textFaint, marginTop: 10, lineHeight: 1.5 }}>
            "Find replacement price" opens a Google search built from the item's description - useful for a quick current-price check, not a guaranteed match.
            The CSV download lists every item with date, cost, and per-unit price for insurance documentation or a lightning/theft claim - keep it somewhere safe alongside your policy.
          </div>
        </div>
        )}

        {!settings.hideCookPlanner && (
        <div className="card fade-card" style={{ animationDelay: '0.7s' }}>
          <div style={{ fontSize: 12, color: C.textSecondary, marginBottom: 4 }}>Nexgrill Oakford 790 - Cook planner</div>
          <div style={{ display: 'flex', gap: 10, marginBottom: 14, flexWrap: 'wrap', marginTop: 12 }}>
            <select
              value={cookMeal}
              onChange={(e) => setCookMeal(e.target.value)}
              className="txt-input"
              style={{ flex: 1, minWidth: 160 }}
            >
              {Object.entries(COOK_PROFILES).map(([key, p]) => (
                <option key={key} value={key}>{p.label}</option>
              ))}
            </select>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <span style={{ fontSize: 13, color: C.textSecondary }}>Start</span>
              <input type="time" className="txt-input" value={cookStartTime} onChange={(e) => setCookStartTime(e.target.value)} />
            </div>
          </div>

          {cookProfile && (
            <>
              <div style={{ display: 'flex', gap: 16, marginBottom: 14, flexWrap: 'wrap' }}>
                <div style={{ background: C.amberTint, borderRadius: 12, padding: '10px 14px', flex: 1, minWidth: 140 }}>
                  <div style={{ fontSize: 11, color: C.textSecondary }}>Mode</div>
                  <div style={{ fontSize: 14, fontWeight: 700, color: C.textPrimary }}>{cookProfile.mode}</div>
                </div>
                <div style={{ background: C.tealTint, borderRadius: 12, padding: '10px 14px', flex: 1, minWidth: 140 }}>
                  <div style={{ fontSize: 11, color: C.textSecondary }}>Target internal</div>
                  <div style={{ fontSize: 14, fontWeight: 700, color: C.textPrimary, fontFamily: "'JetBrains Mono', monospace" }}>{cookProfile.targetInternalC}C / {cookProfile.targetInternalF}F</div>
                </div>
              </div>

              {cookSchedule.map((stage, i) => (
                <div key={i} style={{ display: 'flex', gap: 12, padding: '12px 0', borderTop: i === 0 ? 'none' : `1px solid ${C.border}` }}>
                  <div style={{ minWidth: 52, textAlign: 'right' }}>
                    <div style={{ fontFamily: "'JetBrains Mono', monospace", fontSize: 13, fontWeight: 700, color: C.textPrimary }}>{fmtClock(stage.startTime)}</div>
                  </div>
                  <div style={{ width: 2, background: C.border, borderRadius: 1, flexShrink: 0 }} />
                  <div style={{ flex: 1 }}>
                    <div style={{ fontSize: 14, fontWeight: 700, color: C.textPrimary }}>{stage.label}</div>
                    <div style={{ fontSize: 12, color: C.textSecondary, marginTop: 2 }}>
                      {stage.tempC !== null ? `${stage.tempC}C / ${stage.tempF}F` : 'Off heat'} - {stage.durationMin} min
                    </div>
                    <div style={{ fontSize: 12, color: C.textFaint, marginTop: 4 }}>{stage.note}</div>
                  </div>
                </div>
              ))}

              <div style={{ paddingTop: 12, borderTop: `1px solid ${C.border}`, fontSize: 13, fontWeight: 700, color: C.teal }}>
                Done by {cookEndTime ? fmtClock(cookEndTime) : '-'}
              </div>

              <div style={{ fontSize: 11, color: C.textFaint, marginTop: 12, lineHeight: 1.5 }}>{cookProfile.safetyText}</div>
              <div style={{ fontSize: 11, color: C.textFaint, marginTop: 6 }}>
                Durations are estimates for typical sizes - always confirm doneness with a meat thermometer rather than the clock alone.
              </div>
            </>
          )}
        </div>
        )}

        {!settings.hideDocumentationCard && (
        <div className="card fade-card" style={{ animationDelay: '0.7s', padding: 20 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 6 }}>
            <BookOpen size={16} color={C.textSecondary} />
            <div style={{ fontSize: 13, color: C.textSecondary }}>Documentation</div>
          </div>
          <div style={{ fontSize: 11, color: C.textFaint, lineHeight: 1.5, marginBottom: 14 }}>
            A function-by-function reference for both source files, in the order each one appears - what it does and why, for looking something up directly rather than re-reading the whole file.
          </div>
          {CODE_REFERENCE.map((fileRef) => (
            <details key={fileRef.file} style={{ marginBottom: 10 }}>
              <summary style={{ cursor: 'pointer', fontSize: 13, fontFamily: "'JetBrains Mono', monospace", color: C.textPrimary, padding: '8px 0' }}>
                {fileRef.file}
              </summary>
              <div style={{ fontSize: 11, color: C.textFaint, lineHeight: 1.5, marginBottom: 10, paddingLeft: 4 }}>{fileRef.description}</div>
              {fileRef.entries.map((entry, i) => (
                <div key={i} style={{ padding: '8px 0 8px 4px', borderTop: `1px solid ${C.border}` }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8, marginBottom: 4 }}>
                    <span style={{ fontSize: 12, fontWeight: 700, color: C.textPrimary }}>{entry.name}</span>
                    <span style={{ fontSize: 10, color: C.textFaint, fontFamily: "'JetBrains Mono', monospace", flexShrink: 0 }}>L{entry.lines}</span>
                  </div>
                  <div style={{ fontSize: 11, color: C.textSecondary, lineHeight: 1.5 }}>{entry.what}</div>
                </div>
              ))}
            </details>
          ))}
        </div>
        )}
        </>)}

        <div style={{ fontSize: 12, color: C.textFaint, textAlign: 'center', lineHeight: 1.6 }}>
          Everything above is editable and saves automatically - add loads, adjust specs, or change arrays as your system evolves.
        </div>
      </div>
    </div>
  );
}
