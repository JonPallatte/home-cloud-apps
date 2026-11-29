/* Cudy Sentinel - iOS-style single page app (no build step, no dependencies). */
(() => {
"use strict";

// ---------------------------------------------------------------- icons
const P = (d, extra = "") => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" ${extra}>${d}</svg>`;
const F = (d) => `<svg viewBox="0 0 24 24" fill="currentColor">${d}</svg>`;
const I = {
  gauge: P('<path d="M12 14l4-5"/><path d="M3.5 18a9 9 0 1 1 17 0"/><circle cx="12" cy="14" r="1.6" fill="currentColor"/>'),
  devices: P('<rect x="2.5" y="4" width="13" height="10" rx="1.5"/><path d="M1 17h16"/><rect x="17.5" y="8" width="5" height="11" rx="1.2"/>'),
  shield: P('<path d="M12 2.8 4.5 5.6v5.9c0 4.6 3.1 8.4 7.5 9.7 4.4-1.3 7.5-5.1 7.5-9.7V5.6z"/><path d="m8.8 12 2.2 2.2 4.4-4.6"/>'),
  bell: P('<path d="M6 16V11a6 6 0 1 1 12 0v5l1.5 2h-15z"/><path d="M10 20.5a2.2 2.2 0 0 0 4 0"/>'),
  gear: P('<circle cx="12" cy="12" r="3.2"/><path d="M19.4 13.5a7.6 7.6 0 0 0 0-3l2-1.6-2-3.4-2.4 1a7.5 7.5 0 0 0-2.6-1.5L14 2.5h-4l-.4 2.5A7.5 7.5 0 0 0 7 6.5l-2.4-1-2 3.4 2 1.6a7.6 7.6 0 0 0 0 3l-2 1.6 2 3.4 2.4-1a7.5 7.5 0 0 0 2.6 1.5l.4 2.5h4l.4-2.5a7.5 7.5 0 0 0 2.6-1.5l2.4 1 2-3.4z"/>'),
  phone: P('<rect x="6.5" y="2.5" width="11" height="19" rx="2.5"/><path d="M10.5 18.5h3"/>'),
  computer: P('<rect x="3" y="4.5" width="18" height="11.5" rx="1.6"/><path d="M1.5 19.5h21"/>'),
  tv: P('<rect x="2.5" y="4" width="19" height="13" rx="2"/><path d="M8 21h8M12 17v4"/>'),
  console: P('<path d="M7 8h10a4.5 4.5 0 0 1 4.4 5.4l-.7 3.4a2.4 2.4 0 0 1-4.1 1.1L14.5 16h-5l-2.1 1.9a2.4 2.4 0 0 1-4.1-1.1l-.7-3.4A4.5 4.5 0 0 1 7 8z"/><path d="M8 11v3M6.5 12.5h3"/><circle cx="16" cy="11.6" r=".6" fill="currentColor"/><circle cx="17.4" cy="13.4" r=".6" fill="currentColor"/>'),
  iot: P('<path d="M3.5 11 12 4l8.5 7"/><path d="M5.5 9.5V20h13V9.5"/><path d="M10 20v-5h4v5"/>'),
  camera: P('<path d="M3 8.5a2 2 0 0 1 2-2h2l1.5-2h7L17 6.5h2a2 2 0 0 1 2 2V18a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/><circle cx="12" cy="13" r="3.6"/>'),
  network: P('<path d="M2 9a15 15 0 0 1 20 0"/><path d="M5.5 12.5a10 10 0 0 1 13 0"/><path d="M9 16a5 5 0 0 1 6 0"/><circle cx="12" cy="19.3" r="1" fill="currentColor"/>'),
  server: P('<rect x="3.5" y="3.5" width="17" height="7" rx="1.5"/><rect x="3.5" y="13.5" width="17" height="7" rx="1.5"/><path d="M7 7h.01M7 17h.01"/>'),
  other: P('<circle cx="12" cy="12" r="9"/><path d="M12 16.5v.01M9.6 9.5a2.5 2.5 0 1 1 3.5 2.3c-.7.3-1.1 1-1.1 1.8"/>'),
  speaker: P('<rect x="6" y="2.5" width="12" height="19" rx="2.5"/><circle cx="12" cy="14.5" r="3.5"/><circle cx="12" cy="7" r="1" fill="currentColor"/>'),
  printer: P('<path d="M7 9V3.5h10V9"/><rect x="3" y="9" width="18" height="8" rx="2"/><path d="M7 14h10v6.5H7z"/>'),
  wearable: P('<rect x="6.5" y="6" width="11" height="12" rx="3"/><path d="M9 6l.6-3.5h4.8L15 6M9 18l.6 3.5h4.8L15 18M12 9.5V12l1.5 1"/>'),
  globe2: P('<circle cx="12" cy="12" r="9"/><path d="M3 12h18"/>'),
  wave: P('<path d="M2 12h3l2.5-6 4 12 3-9 2 3H22"/>'),
  fish: P('<path d="M3 12c3-5 9-6 13-3l4-3v12l-4-3c-4 3-10 2-13-3z"/><circle cx="8" cy="11" r=".9" fill="currentColor"/>'),
  plug: P('<path d="M9 3v5M15 3v5M6 8h12v3a6 6 0 0 1-12 0zM12 17v4"/>'),
  sun: P('<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/>'),
  chev: `<svg class="chev" viewBox="0 0 8 13" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="m1.5 1.5 5 5-5 5"/></svg>`,
  search: P('<circle cx="10.5" cy="10.5" r="6.5"/><path d="m20 20-4.8-4.8"/>'),
  bolt: F('<path d="M13.5 2 4 13.5h6.5L9.5 22 20 9.5h-6.6z"/>'),
  bug: P('<rect x="7" y="7" width="10" height="13" rx="5"/><path d="M12 11v9M7 12H3M21 12h-4M7 16.5l-3 2M17 16.5l3 2M7 8.5 4.5 6M17 8.5 19.5 6M9 7a3 3 0 0 1 6 0"/>'),
  warn: P('<path d="M10.3 3.9 2.4 17.6A2 2 0 0 0 4.1 20.6h15.8a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0z"/><path d="M12 9v4.5M12 17h.01"/>'),
  plus: P('<path d="M12 5v14M5 12h14"/>'),
  check: P('<path d="m5 12.5 4.5 4.5L19 7.5"/>'),
  block: P('<circle cx="12" cy="12" r="9"/><path d="m5.6 5.6 12.8 12.8"/>'),
  arrows: P('<path d="M7 4v16M3.5 16.5 7 20l3.5-3.5M17 20V4M13.5 7.5 17 4l3.5 3.5"/>'),
  speed: P('<path d="M12 13.5l4.5-4.5"/><path d="M3 18a9 9 0 1 1 18 0"/>'),
  router: P('<rect x="2.5" y="13" width="19" height="7" rx="2"/><path d="M6.5 16.5h.01M10 16.5h.01M17 13l2-6M7 13 5 7"/>'),
  hand: P('<path d="M8 13V5.5a1.5 1.5 0 0 1 3 0V11m0-1V4a1.5 1.5 0 0 1 3 0v7m0-5.5a1.5 1.5 0 0 1 3 0V13m0-4.5a1.5 1.5 0 0 1 3 0V15a7 7 0 0 1-7 7h-1a7 7 0 0 1-5.6-2.8L3.6 15a1.6 1.6 0 0 1 2.4-2l2 2"/>'),
  moon: P('<path d="M20.5 14.5A8.5 8.5 0 0 1 9.5 3.5a8.5 8.5 0 1 0 11 11z"/>'),
  ad: P('<rect x="2.5" y="5" width="19" height="14" rx="2.5"/><path d="m6.5 15 2.3-6 2.3 6M7.4 13.2h2.8M14 9v6h1.5a3 3 0 0 0 0-6z"/>'),
  wifi: P('<path d="M2.5 9a14 14 0 0 1 19 0M5.5 12.5a9.5 9.5 0 0 1 13 0M8.5 16a5 5 0 0 1 7 0"/><path d="M12 19.5h.01"/>'),
  map: P('<path d="M3 6.5 9 4l6 2.5L21 4v13.5L15 20l-6-2.5L3 20z"/><path d="M9 4v13.5M15 6.5V20"/>'),
  globe: P('<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3a14 14 0 0 1 0 18M12 3a14 14 0 0 0 0 18"/>'),
  lock: P('<rect x="4.5" y="10.5" width="15" height="10.5" rx="2"/><path d="M8 10.5V7.5a4 4 0 0 1 8 0v3"/>'),
  dns: P('<path d="M4 6h16M4 12h16M4 18h10"/><circle cx="18.5" cy="18" r="2.5"/>'),
  reboot: P('<path d="M20 12a8 8 0 1 1-2.3-5.7"/><path d="M20 4v5h-5"/>'),
  trash: P('<path d="M4 7h16M9.5 7V4.5h5V7M6 7l1 13h10l1-13"/>'),
  info: P('<circle cx="12" cy="12" r="9"/><path d="M12 11v5.5M12 7.5h.01"/>'),
  people: P('<circle cx="9" cy="8" r="3.2"/><path d="M3 19.5a6 6 0 0 1 12 0"/><circle cx="17" cy="9" r="2.6"/><path d="M15.5 14.2A5 5 0 0 1 21.5 19"/>'),
  faceid: P('<path d="M4 8V6a2 2 0 0 1 2-2h2M16 4h2a2 2 0 0 1 2 2v2M20 16v2a2 2 0 0 1-2 2h-2M8 20H6a2 2 0 0 1-2-2v-2M9 9.5v1M15 9.5v1M12 9.5v3.5h-1M9.5 15.5a3.5 3.5 0 0 0 5 0"/>'),
  alarm: P('<path d="M12 3a6 6 0 0 0-6 6v7h12V9a6 6 0 0 0-6-6z"/><path d="M4 16h16v3H4zM12 3V1.5M3.5 5.5 2 4.5M20.5 5.5 22 4.5"/>'),
  guest: P('<circle cx="9" cy="9" r="3.2"/><path d="M3 19.5a6 6 0 0 1 12 0"/><path d="M15.5 7.5a6 6 0 0 1 6 0M17 10a3 3 0 0 1 3 0"/>'),
  wave: P('<path d="M2 12h3.5l2.5-6 4 12 3-9 2 3H22"/>'),
  clock: P('<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3.5 2"/>'),
  sparkle: F('<path d="M12 2l1.9 5.6L19.5 9.5l-5.6 1.9L12 17l-1.9-5.6L4.5 9.5l5.6-1.9zM19 15l.9 2.1L22 18l-2.1.9L19 21l-.9-2.1L16 18l2.1-.9z"/>'),
};
const CAT_COLOR = { phone: "var(--blue)", computer: "var(--indigo)", tv: "var(--pink)", console: "var(--purple)",
  iot: "var(--orange)", camera: "var(--red)", network: "var(--teal)", server: "var(--mint)", speaker: "var(--cyan)", printer: "var(--gray)", wearable: "var(--green)", other: "var(--gray)" };
const CAT_HEX = { phone: "#0a84ff", computer: "#5e5ce6", tv: "#ff375f", console: "#bf5af2", iot: "#ff9f0a", camera: "#ff453a", network: "#40c8e0", server: "#63e6e2", speaker: "#64d2ff", printer: "#8e8e93", wearable: "#30d158", other: "#8e8e93" };
const TRAFFIC_ICON = { ads: "ad", trackers: "globe", malware: "bug", adult: "lock", gambling: "lock", social: "people",
  streaming: "tv", gaming: "console", messaging: "phone", cloud: "server", smarthome: "iot", updates: "reboot", dns_bypass: "shield", other: "globe", custom: "block" };
const PRIO = { critical: { label: "Critical", color: "var(--red)" }, high: { label: "High", color: "var(--orange)" }, normal: { label: "Normal", color: "var(--blue)" }, low: { label: "Low", color: "var(--gray)" } };
const DAYS = ["M", "T", "W", "T", "F", "S", "S"];

// ---------------------------------------------------------------- state
const S = { dnsMac: "", blockedToday: [], ovRange: "live", ovHist: null, devRange: "3h", logMode: "alerts", logDay: "", logQ: "", logMac: "", logBlocked: false, logs: [], vpn: null, tab: "overview", meta: null, ov: null, devices: [], dns: null, settings: null, events: [],
  devFilter: "all", devQuery: "", dnsQuery: "", dnsBlocked: false, live: [], sheetMac: null, histRange: "1h" };

// ---------------------------------------------------------------- utils
const $ = (sel, root = document) => root.querySelector(sel);
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const fmtRate = (v) => { v = +v || 0; if (v <= 0) return "0"; if (v < 1) return `${Math.round(v * 1000)}<small>kb/s</small>`; return `${v >= 100 ? v.toFixed(0) : v.toFixed(1)}<small>Mb/s</small>`; };
const fmtRateTxt = (v) => { v = +v || 0; if (v <= 0) return "Idle"; if (v < 1) return `${Math.round(v * 1000)} kb/s`; return `${v >= 100 ? v.toFixed(0) : v.toFixed(1)} Mb/s`; };
const fmtMB = (mb) => { mb = +mb || 0; if (mb >= 1024) return `${(mb / 1024).toFixed(mb >= 10240 ? 0 : 1)} GB`; return `${mb.toFixed(mb >= 10 ? 0 : 1)} MB`; };
const fmtNum = (n) => (+n || 0).toLocaleString();
const ago = (ts) => { if (!ts) return "never"; const s = Date.now() / 1000 - ts; if (s < 60) return "just now"; if (s < 3600) return `${Math.floor(s / 60)}m ago`; if (s < 86400) return `${Math.floor(s / 3600)}h ago`; return `${Math.floor(s / 86400)}d ago`; };
const clock = (ts) => new Date(ts * 1000).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
const catIcon = (c, size = "") => `<div class="icon-sq ${size}" style="background:${CAT_COLOR[c] || CAT_COLOR.other}">${I[c] || I.other}</div>`;
// Device icon: type symbol plus a small manufacturer monogram badge (from the MAC address lookup).
const devIcon = (d, size = "") => {
  if (!d) return catIcon("other", size);
  const badge = d.brand && d.brand !== "Private address" && d.brand_mono
    ? `<span class="brand-badge ${size}" style="background:${esc(d.brand_color || "#8e8e93")}" title="${esc(d.brand)}">${esc(d.brand_mono)}</span>` : "";
  return `<div class="dev-ico">${catIcon(d.category, size)}${badge}</div>`;
};
const sw = (id, on, extra = "") => `<label class="switch"><input type="checkbox" data-sw="${id}" ${on ? "checked" : ""} ${extra}><span></span></label>`;
const has = (cap) => (S.meta?.capabilities || []).includes(cap);

async function api(path, opts = {}) {
  const init = { method: opts.method || "GET", headers: {} };
  if (opts.body !== undefined) { init.body = JSON.stringify(opts.body); init.headers["Content-Type"] = "application/json"; }
  const r = await fetch(`api/${path}`, init);
  if (r.status === 401) { location.href = "login"; throw new Error("auth"); }
  if (!r.ok) throw new Error(await r.text() || r.statusText);
  return r.json();
}

let toastT;
function toast(msg) {
  const t = $("#toast"); t.textContent = msg; t.classList.add("show");
  clearTimeout(toastT); toastT = setTimeout(() => t.classList.remove("show"), 2200);
}

// ---------------------------------------------------------------- charts
function drawChart(canvas, series, opts = {}) {
  if (!canvas) return;
  const dpr = window.devicePixelRatio || 1;
  const w = canvas.clientWidth, h = canvas.clientHeight;
  if (!w || !h) return;
  canvas.width = w * dpr; canvas.height = h * dpr;
  const ctx = canvas.getContext("2d"); ctx.scale(dpr, dpr);
  const n = Math.max(...series.map((s) => s.data.length), 2);
  let max = Math.max(opts.min || 1, ...series.flatMap((s) => s.data));
  max *= 1.15;
  const styles = getComputedStyle(document.documentElement);
  ctx.strokeStyle = styles.getPropertyValue("--sep"); ctx.lineWidth = .5;
  ctx.font = "11px -apple-system, system-ui"; ctx.fillStyle = styles.getPropertyValue("--label2");
  for (let g = 1; g <= 2; g++) {
    const y = h - (h - 4) * g / 2.3;
    ctx.beginPath(); ctx.setLineDash([2, 3]); ctx.moveTo(0, y); ctx.lineTo(w, y); ctx.stroke();
    ctx.setLineDash([]);
    const v = max * g / 2.3; ctx.fillText(v >= 1 ? `${v.toFixed(0)}` : `${(v * 1000).toFixed(0)}k`, 2, y - 3);
  }
  series.forEach((s) => {
    const pts = s.data.map((v, i) => [ (i / (n - 1)) * w, h - 2 - (v / max) * (h - 6) ]);
    if (pts.length < 2) return;
    ctx.beginPath();
    pts.forEach(([x, y], i) => {
      if (i === 0) ctx.moveTo(x, y);
      else { const [px, py] = pts[i - 1]; const cx = (px + x) / 2; ctx.bezierCurveTo(cx, py, cx, y, x, y); }
    });
    ctx.strokeStyle = s.color; ctx.lineWidth = 2; ctx.stroke();
    if (s.fill) {
      ctx.lineTo(w, h); ctx.lineTo(0, h); ctx.closePath();
      const grad = ctx.createLinearGradient(0, 0, 0, h);
      grad.addColorStop(0, s.color + "55"); grad.addColorStop(1, s.color + "00");
      ctx.fillStyle = grad; ctx.fill();
    }
    const [lx, ly] = pts[pts.length - 1];
    ctx.beginPath(); ctx.arc(lx - 1, ly, 3, 0, Math.PI * 2); ctx.fillStyle = s.color; ctx.fill();
  });
}

function ring(pct, color, label) {
  const r = 36, c = 2 * Math.PI * r, off = c * (1 - Math.max(0, Math.min(100, pct)) / 100);
  return `<div class="ring"><svg viewBox="0 0 84 84"><circle cx="42" cy="42" r="${r}" stroke="var(--fill)" stroke-width="8" fill="none"/>
  <circle cx="42" cy="42" r="${r}" stroke="${color}" stroke-width="8" fill="none" stroke-linecap="round" stroke-dasharray="${c}" stroke-dashoffset="${off}" style="transition:stroke-dashoffset .8s"/></svg>
  <div class="val num">${label}</div></div>`;
}

// ---------------------------------------------------------------- shell
const TABS = [
  ["overview", "Overview", I.gauge], ["devices", "Devices", I.devices], ["shield", "Traffic", I.wave],
  ["alarm", "Alarm", I.alarm], ["settings", "Settings", I.gear],
];
const alarmBadge = () => (S.alarm ? S.alarm.unacked : S.ov?.alarm?.unacked) || 0;
function renderTabbar() {
  const unapproved = S.devices.filter((d) => !d.approved).length;
  $("#tabbar").innerHTML = TABS.map(([id, label, icon]) => `<button class="tab ${S.tab === id ? "active" : ""}" data-tab="${id}">${icon}<span>${label}</span>
    ${id === "devices" && unapproved ? `<span class="badge-dot">${unapproved}</span>` : ""}${id === "alarm" && alarmBadge() ? `<span class="badge-dot">${alarmBadge()}</span>` : ""}</button>`).join("");
}
function largeTitle(title, sub = "", btn = "") {
  if (S.hideTitle) return "";
  return `<div class="large-title"><div><div class="sub">${sub}</div>${esc(title)}</div>${btn}</div>`;
}
const tabTitle = (tab) => (TABS.find((t) => t[0] === tab) || [0, "Activity"])[1];
function setTab(tab) {
  S.tab = tab; location.hash = tab; window.scrollTo(0, 0);
  $("#inline-title").textContent = tabTitle(tab);
  renderTabbar(); render(); refresh();
}
function render() {
  const v = $("#view");
  const html = { overview: viewOverview, devices: viewDevices, shield: viewTraffic, activity: viewActivity, alarm: viewAlarm, settings: viewSettings }[S.tab]();
  v.innerHTML = html;
  afterRender();
}
function afterRender() {
  if (S.tab === "overview" && S.ov) {
    if (S.ovRange !== "live" && !S.ovHist) loadOvHistory(); else drawLive();
  }
  if (S.tab === "alarm") startCamLoop();
  if (S.tab === "settings") {
    api("storage").then((st) => { const el = $("#storage-info"); if (el) el.textContent = `${fmtMB(st.bytes / 1048576)}${st.oldest ? ` · since ${new Date(st.oldest * 1000).toLocaleDateString()}` : ""}`; }).catch(() => {});
  }
}
const RANGE_LABEL = { live: "Live", "24h": "24H", "7d": "7D", "30d": "30D", "1y": "1Y", "3h": "3H", "2y": "2Y" };
const rangeChips = (id, cur, list) => `<div class="chips" style="margin-top:8px" data-rgroup="${id}">${list.map((r) =>
  `<button class="chip small ${cur === r ? "on" : ""}" data-range="${r}" style="padding:4px 10px;font-size:13px">${RANGE_LABEL[r]}</button>`).join("")}</div>`;
async function loadOvHistory() {
  if (S.ovRange === "live") { S.ovHist = null; return drawLive(); }
  try { S.ovHist = await api(`history?range=${S.ovRange}`); } catch (e) { S.ovHist = []; }
  drawLive();
}
function drawLive() {
  const c = $("#live-chart"); if (!c) return;
  const pts = S.ovRange === "live" || !S.ovHist ? S.live.slice(-300) : S.ovHist;
  drawChart(c, [
    { data: pts.map((p) => p.down), color: "#0a84ff", fill: true },
    { data: pts.map((p) => p.up), color: "#30c8c0" },
  ], { min: 2 });
}

// ---------------------------------------------------------------- overview
function viewOverview() {
  const o = S.ov;
  if (!o) return largeTitle("Overview", "Loading…") + `<div class="skeleton"></div><div class="skeleton"></div>`;
  const util = o.wan_down ? Math.min(100, o.down_mbps / o.wan_down * 100) : 0;
  const sec = o.security;
  const secColor = sec.score >= 85 ? "var(--green)" : sec.score >= 60 ? "var(--orange)" : "var(--red)";
  const now = new Date();
  const greet = now.getHours() < 12 ? "Good morning" : now.getHours() < 18 ? "Good afternoon" : "Good evening";
  const offline = o.routers.filter((r) => !r.online);
  const totalCat = o.categories.reduce((a, c) => a + c.down + c.up, 0) || 1;
  const dnsCats = Object.entries(o.traffic_categories || {}).sort((a, b) => b[1].queries - a[1].queries);
  const dnsTotal = dnsCats.reduce((a, [, v]) => a + v.queries, 0) || 1;
  const tc = S.meta?.traffic_categories || {};
  const qos = o.qos;
  return `
  ${largeTitle("Overview", `${greet} · <span class="live-dot"></span> ${o.online} online`)}
  ${o.demo ? `<div class="banner blue">${I.info}<div><b>Demo mode</b><span>Showing a simulated network. Turn off <span class="code">demo_mode</span> in the add-on options to use your Cudy router.</span></div></div>` : ""}
  ${o.router_setup_needed ? `<div class="card fade-in" style="text-align:center;padding:24px 20px">
      <div class="icon-sq xl" style="background:var(--blue);margin:0 auto 12px">${I.router}</div>
      <div style="font-size:22px;font-weight:700;margin-bottom:4px">Connect your Cudy router</div>
      <div class="muted" style="margin-bottom:16px">Sign in once with your router's admin password to see your devices, traffic and controls.</div>
      <button class="btn" data-router="new">Sign in to router</button></div>` : ""}
  ${offline.map((r, i) => `<div class="banner">${I.warn}<div style="flex:1"><b>Can't reach ${esc(r.name)}</b><span>${esc(r.error || "Offline")}</span>
    <div style="margin-top:8px"><button class="btn sm" data-router="${o.routers.indexOf(r)}">Fix login</button></div></div></div>`).join("")}

  <div class="card fade-in">
    <div class="card-title">${I.speed} Live throughput <span class="spacer"></span><span class="muted small" style="text-transform:none">every ${o.poll_seconds}s · ${o.wan_down} Mb/s line</span></div>
    <div class="speed-pair">
      <div><div class="arrow down-c">↓ Download</div><div class="big num" data-live="down">${fmtRate(o.down_mbps)}</div></div>
      <div><div class="arrow up-c">↑ Upload</div><div class="big num" data-live="up">${fmtRate(o.up_mbps)}</div></div>
    </div>
    <canvas id="live-chart" class="chart"></canvas>
    ${rangeChips("ov", S.ovRange, ["live", "24h", "7d", "30d", "1y"])}
    <div class="util"><div data-live="util" style="width:${util}%"></div></div>
    <div class="hstack small muted" style="margin-top:6px"><span data-live="utiltxt">${util.toFixed(0)}% of line in use</span><span class="spacer"></span>
      ${qos.congested ? `<span class="pill orange">Congested</span>` : `<span class="pill green">Smooth</span>`}</div>
  </div>

  ${guestCard(o)}
  <div class="card tile fade-in" data-open="homemap"><div class="card-title">${I.map} Home map</div><div class="small muted" style="margin-top:2px">See which router every device is connected to, room by room</div></div>
  ${usageCard(o)}
  ${alarmCard(o)}
  ${netCard(o)}
  ${iotCard(o)}
  <div class="grid2">
    <div class="card tile" data-go="security">
      <div class="card-title">${I.shield} Security</div>
      <div class="hstack">${ring(sec.score, secColor, sec.score)}</div>
      <div class="small muted" style="margin-top:8px">${sec.items.filter((i) => !i.ok).length ? `${sec.items.filter((i) => !i.ok).length} to improve` : "All protections on"}</div>
    </div>
    <div class="card tile" data-tab-go="shield" data-seg="shield">
      <div class="card-title">${I.ad} Blocked</div>
      <div class="big num">${fmtNum(o.dns?.blocked || 0)}</div>
      <div class="small muted">${o.dns ? `${o.dns.pct}% of ${fmtNum(o.dns.total)} lookups` : "Shield off"}</div>
      <div class="small" style="margin-top:10px;color:${o.dns?.running ? "var(--green)" : "var(--red)"}">● ${o.dns?.running ? "Shield active" : "Shield not running"}</div>
    </div>
  </div>

  ${o.new_devices.length ? `
  <div class="section fade-in">
    <div class="section-header prominent">Needs review <button data-act="approve-all">Approve all</button></div>
    <div class="list">${o.new_devices.slice(0, 4).map((d) => `
      <div class="row has-icon">${devIcon(d)}
        <div class="body tap" data-dev="${d.mac}"><div class="title">${esc(d.name)}</div>
        <div class="subtitle">${esc(d.vendor || "Unknown maker")} · ${d.online ? "online" : ago(d.last_seen)}${d.blocked ? " · quarantined" : ""}</div></div>
        <button class="btn sm green" data-approve="${d.mac}">Approve</button>
      </div>`).join("")}</div>
    <div class="section-footer">New devices are flagged so nothing joins your network unnoticed.</div>
  </div>` : ""}

  <div class="section">
    <div class="section-header prominent">Top talkers <button data-tab-go="devices">See all</button></div>
    <div class="list">${o.top.length ? o.top.map((d) => {
      const r = d.down_mbps + d.up_mbps; const max = Math.max(...o.top.map((x) => x.down_mbps + x.up_mbps), 1);
      return `<div class="row has-icon tap" data-dev="${d.mac}">${devIcon(d)}
        <div class="body"><div class="title">${esc(d.name)}</div><div class="subtitle"><span style="color:${PRIO[d.priority].color}">●</span> ${PRIO[d.priority].label}${d.throttled ? ` · <span style="color:var(--orange)">throttled</span>` : ""}</div></div>
        <div class="vstack" style="align-items:flex-end;gap:6px"><div class="detail num small" data-live-dev="${d.mac}">${fmtRateTxt(r)}</div><div class="minibar"><div style="width:${r / max * 100}%"></div></div></div></div>`;
    }).join("") : `<div class="row"><div class="body muted">Nothing is using the network right now</div></div>`}</div>
  </div>

  <div class="section">
    <div class="section-header prominent">By device type</div>
    <div class="card" style="margin:0">
      <div class="stackbar">${o.categories.map((c) => `<div style="width:${(c.down + c.up) / totalCat * 100}%;background:${CAT_HEX[c.category]}"></div>`).join("")}</div>
      ${o.categories.map((c) => `<div class="hstack" style="padding:6px 0"><span class="dot" style="background:${CAT_HEX[c.category]}"></span>
        <div style="flex:1;min-width:0"><div>${esc(c.label)}</div><div class="muted small num">${c.count} device${c.count === 1 ? "" : "s"} · ${fmtMB(c.today_mb)} today</div></div>
        <span class="num">${fmtRateTxt(c.down + c.up)}</span></div>`).join("")}
    </div>
  </div>

  ${dnsCats.length ? `<div class="section">
    <div class="section-header prominent">What your network talks to</div>
    <div class="card" style="margin:0">
      <div class="stackbar">${dnsCats.map(([c, v]) => `<div style="width:${v.queries / dnsTotal * 100}%;background:${tc[c]?.color || "#8e8e93"}"></div>`).join("")}</div>
      <div class="legend">${dnsCats.slice(0, 10).map(([c, v]) => `<span><span class="dot" style="background:${tc[c]?.color || "#8e8e93"}"></span>${esc(tc[c]?.label || c)} ${Math.round(v.queries / dnsTotal * 100)}%</span>`).join("")}</div>
    </div>
    <div class="section-footer">Based on today's DNS lookups through the shield.</div>
  </div>` : ""}

  ${qos.log.length || qos.throttled.length || qos.paused.length ? `<div class="section">
    <div class="section-header prominent">Smart priority</div>
    <div class="list">
      ${qos.throttled.map((t) => `<div class="row has-icon">${`<div class="icon-sq" style="background:var(--orange)">${I.arrows}</div>`}<div class="body"><div class="title">${esc(t.name)}</div><div class="subtitle">Throttled to ${(t.kbit / 1000).toFixed(0)} Mb/s until ${clock(t.until)}</div></div></div>`).join("")}
      ${qos.paused.map((t) => `<div class="row has-icon"><div class="icon-sq" style="background:var(--red)">${I.block}</div><div class="body"><div class="title">${esc(t.name)}</div><div class="subtitle">Paused until ${clock(t.until)}</div></div></div>`).join("")}
      ${qos.log.slice(-3).reverse().map((l) => `<div class="row"><div class="body"><div class="subtitle" style="white-space:normal;color:var(--label)">${esc(l.msg)}</div><div class="subtitle small">${ago(l.ts)}</div></div></div>`).join("")}
    </div></div>` : ""}

  ${(o.vpns || []).length ? `<div class="section">
    <div class="section-header prominent">VPNs <button data-open="vpns">Manage</button></div>
    <div class="list">${o.vpns.map(vpnRow).join("")}</div></div>` : ""}

  <div class="section">
    <div class="section-header prominent">Recent activity <button data-tab-go="activity">See all</button></div>
    <div class="list">${o.events.slice(0, 5).map(eventRow).join("") || `<div class="row"><div class="body muted">No events yet</div></div>`}</div>
  </div>

  <div class="section">
    <div class="section-header prominent">Routers</div>
    <div class="list">${o.routers.map((r) => `<div class="row has-icon">${`<div class="icon-sq" style="background:${r.online ? "var(--green)" : "var(--red)"}">${I.router}</div>`}
      <div class="body"><div class="title">${esc(r.name)}</div><div class="subtitle">${esc(r.info?.model || r.kind)} · ${esc(r.host)}</div></div>
      <div class="detail">${r.online ? "Online" : "Offline"}</div></div>
      ${(r.info?.mesh_nodes || []).map((m) => `<div class="row has-icon"><div class="icon-sq" style="background:var(--teal)">${I.network}</div><div class="body"><div class="title">${esc(m.name || m.model || "Mesh node")}</div><div class="subtitle">${esc(m.model || "")} · ${esc(m.ip || m.mac)}</div></div><div class="detail">${esc(m.status || "")}</div></div>`).join("")}`).join("")}</div>
  </div>`;
}

const EV_ICON = { new_device: ["plus", "var(--blue)"], threat: ["bug", "var(--red)"], dga: ["warn", "var(--orange)"], bandwidth: ["speed", "var(--orange)"],
  qos: ["arrows", "var(--indigo)"], router: ["router", "var(--teal)"], control: ["hand", "var(--gray)"],
  blocked_attempt: ["block", "var(--red)"], access: ["faceid", "var(--green)"], vpn: ["lock", "var(--indigo)"] };
function eventRow(e) {
  const [ic, col] = EV_ICON[e.kind] || ["info", "var(--gray)"];
  return `<div class="row has-icon ${e.mac ? "tap" : ""}" ${e.mac ? `data-dev="${e.mac}"` : ""}><div class="icon-sq" style="background:${col}">${I[ic]}</div>
    <div class="body"><div class="title" style="white-space:normal">${esc(e.title)}</div><div class="subtitle" style="white-space:normal">${esc(e.message)}</div></div>
    <div class="detail small" style="align-self:flex-start;padding-top:12px">${ago(e.ts)}</div></div>`;
}

// ---------------------------------------------------------------- devices
function filteredDevices() {
  const q = S.devQuery.toLowerCase();
  return S.devices.filter((d) => {
    if (S.devFilter === "online" && !d.online) return false;
    if (S.devFilter === "new" && d.approved) return false;
    if (S.devFilter === "blocked" && !d.blocked && !d.throttled) return false;
    if (q && !`${d.name} ${d.hostname} ${d.ip} ${d.mac} ${d.vendor}`.toLowerCase().includes(q)) return false;
    return true;
  });
}
function deviceRow(d) {
  const badges = [];
  if (!d.approved) badges.push(`<span class="pill blue">New</span>`);
  if (d.blocked) badges.push(`<span class="pill red">${d.blocked_reason === "schedule" ? "Bedtime" : d.blocked_reason === "quarantine" ? "Quarantined" : d.blocked_reason === "qos_pause" ? "Paused" : "Blocked"}</span>`);
  if (d.throttled) badges.push(`<span class="pill orange">Throttled</span>`);
  if (d.vpn_name) badges.push(`<span class="pill purple">${esc(d.vpn_name)}</span>`);
  const r = d.down_mbps + d.up_mbps;
  return `<button class="row has-icon tap" data-dev="${d.mac}" style="${d.online ? "" : "opacity:.55"}">${devIcon(d)}
    <div class="body"><div class="title">${esc(d.name)} ${badges.join(" ")}</div>
    <div class="subtitle">${d.online ? esc([d.ip, d.connection].filter(Boolean).join(" · ")) : `Last seen ${ago(d.last_seen)}`}</div></div>
    <div class="detail num small" data-live-dev="${d.mac}">${d.online ? fmtRateTxt(r) : ""}</div>${I.chev}</button>`;
}
function viewDevices() {
  const list = filteredDevices();
  const cats = S.meta?.device_categories || {};
  const groups = {};
  list.forEach((d) => (groups[d.category] = groups[d.category] || []).push(d));
  const order = Object.keys(cats).filter((c) => groups[c]);
  const counts = { all: S.devices.length, online: S.devices.filter((d) => d.online).length, new: S.devices.filter((d) => !d.approved).length,
    blocked: S.devices.filter((d) => d.blocked || d.throttled).length };
  return `${largeTitle("Devices", `${counts.online} online · ${counts.all} known`)}
  <div class="search">${I.search}<input type="search" id="dev-search" placeholder="Search name, IP, MAC" value="${esc(S.devQuery)}"></div>
  <div class="segmented">${[["all", "All"], ["online", "Online"], ["new", `New${counts.new ? ` (${counts.new})` : ""}`], ["blocked", "Limited"]].map(([k, l]) =>
    `<button data-filter="${k}" class="${S.devFilter === k ? "on" : ""}">${l}</button>`).join("")}</div>
  <div id="dev-list">${order.length ? order.map((c) => `<div class="section"><div class="section-header">${esc(cats[c])} · ${groups[c].length}</div>
    <div class="list">${groups[c].map(deviceRow).join("")}</div></div>`).join("")
    : `<div class="empty">${I.devices}<div>No devices match</div></div>`}</div>`;
}

// ---------------------------------------------------------------- device sheet
async function openDevice(mac) {
  openSheet("", `<div class="skeleton" style="height:200px;margin-top:20px"></div>`);
  S.sheetMac = mac;
  await loadDevice();
}
async function loadDevice() {
  try {
    const mac = S.sheetMac;
    const d = await api(`devices/${encodeURIComponent(mac)}?range=${S.devRange}`);
    if (S.sheetMac !== mac) return;  // user navigated elsewhere meanwhile
    renderDeviceSheet(d);
    fillDeviceUsage(mac);
  } catch (e) { toast("Could not load device"); }
}
function renderDeviceSheet(d) {
  const body = $(".sheet-body"); if (!body) return;
  const meta = S.meta; const tc = meta.traffic_categories;
  const dnsEntries = Object.entries(d.dns || {}).sort((a, b) => b[1].queries - a[1].queries);
  const dnsTotal = dnsEntries.reduce((a, [, v]) => a + v.queries, 0) || 1;
  const portOK = has("port_block");
  const sched = d.schedule || { enabled: false, start: "21:00", end: "06:00", days: [0, 1, 2, 3, 4, 5, 6] };
  $(".sheet-head h3").textContent = d.name;
  body.innerHTML = `
    <div class="dev-hero">${devIcon(d, "xl")}<h2>${esc(d.name)}</h2>
      <div class="muted small">${d.random_mac ? "Private Wi-Fi address · maker hidden by the device" : esc(d.brand || d.vendor || "Unknown maker")}${d.vendor && !d.random_mac && d.brand !== d.vendor ? ` <span style="opacity:.7">(${esc(d.vendor)})</span>` : ""}</div>
      <div style="margin-top:10px;justify-content:center" class="chips">${d.online ? `<span class="pill green">● Online</span>` : `<span class="pill">Offline · ${ago(d.last_seen)}</span>`}
        ${d.blocked ? `<span class="pill red">${{ schedule: "Bedtime active", quarantine: "Quarantined", qos_pause: "Paused by Smart priority", manual: "Internet blocked", reconnect: "Reconnecting…", guest: "Guest time over" }[d.blocked_reason] || "Blocked"}</span>` : ""}
        ${d.throttled ? `<span class="pill orange">Throttled</span>` : ""}</div>
    </div>
    ${!d.approved ? `<div class="banner blue">${I.sparkle}<div style="flex:1"><b>New device</b><span>First seen ${ago(d.first_seen)}. Do you recognise it?</span>
      <div class="hstack" style="margin-top:10px"><button class="btn sm" data-dact="approve">Approve</button><button class="btn sm red" data-dact="block-new">Block it</button></div></div></div>` : ""}

    <div class="grid2">
      <div class="card"><div class="card-title down-c">↓ Down</div><div class="big num" style="font-size:28px">${fmtRate(d.down_mbps)}</div><div class="small muted">${fmtMB(d.today_down_mb)} today</div></div>
      <div class="card"><div class="card-title up-c">↑ Up</div><div class="big num" style="font-size:28px">${fmtRate(d.up_mbps)}</div><div class="small muted">${fmtMB(d.today_up_mb)} today</div></div>
    </div>
    <div class="card"><div class="card-title">Traffic history</div>${(d.history || []).length > 1 ? `<canvas id="dev-chart" class="chart sm"></canvas>` : `<div class="muted small" style="padding:24px 0;text-align:center">Collecting data…</div>`}
      ${rangeChips("dev", S.devRange, ["3h", "24h", "7d", "30d", "1y"])}</div>

    <div class="section"><div class="list">
      <div class="row has-icon"><div class="icon-sq" style="background:${d.internet_blocked ? "var(--red)" : "var(--green)"}">${I.globe}</div><div class="body">Internet access</div>${sw("internet", !d.internet_blocked)}</div>
      <div class="row has-icon"><div class="icon-sq" style="background:var(--orange)">${I.ad}</div><div class="body">Block ads & trackers</div>${sw("adblock", d.adblock)}</div>
    </div>${d.blocked_reason === "schedule" ? `<div class="section-footer">Bedtime is active right now, so internet stays off until ${esc(sched.end)}.</div>` : ""}</div>

    <div class="section"><div class="section-header">Priority</div>
      <div class="list"><div class="row"><div class="segmented inrow" id="prio">${meta.priorities.map((p) => `<button data-prio="${p}" class="${d.priority === p ? "on" : ""}">${PRIO[p].label}</button>`).join("")}</div></div></div>
      <div class="section-footer">When your line is congested, Smart priority slows down lower-priority devices first. Critical and High are never limited.</div></div>

    <div class="section"><div class="section-header">Block traffic types</div><div class="list">
      ${meta.blockable.filter((c) => !["ads", "trackers", "malware"].includes(c)).map((c) => `<div class="row has-icon"><div class="icon-sq" style="background:${tc[c].color}">${I[TRAFFIC_ICON[c]] || I.globe}</div>
        <div class="body">${esc(tc[c].label)}</div>${sw(`cat:${c}`, d.blocked_categories.includes(c))}</div>`).join("")}
    </div><div class="section-footer">Filtered by the DNS shield, works on any router firmware. Malware & phishing are always blocked.</div></div>

    <div class="section"><div class="section-header">Block protocols</div><div class="list">
      ${Object.entries(meta.port_blocks).map(([k, l]) => `<div class="row"><div class="body" style="${portOK ? "" : "opacity:.5"}">${esc(l)}</div>${sw(`port:${k}`, d.port_blocks.includes(k), portOK ? "" : "disabled")}</div>`).join("")}
    </div><div class="section-footer">${portOK ? "Enforced in the router firewall." : "Needs a Cudy router running OpenWrt (SSH driver). The stock firmware has no per-device firewall."}</div></div>

    <div class="section"><div class="section-header">Bedtime</div><div class="list">
      <div class="row has-icon"><div class="icon-sq" style="background:var(--indigo)">${I.moon}</div><div class="body">Turn off internet on a schedule</div>${sw("sched", sched.enabled)}</div>
      <div class="row ${sched.enabled ? "" : "hidden"}"><div class="body">From</div><input type="time" id="s-start" value="${esc(sched.start)}"></div>
      <div class="row ${sched.enabled ? "" : "hidden"}"><div class="body">Until</div><input type="time" id="s-end" value="${esc(sched.end)}"></div>
      <div class="row ${sched.enabled ? "" : "hidden"}"><div class="daychips">${DAYS.map((l, i) => `<button class="chip ${sched.days.includes(i) ? "on" : ""}" data-day="${i}">${l}</button>`).join("")}</div></div>
    </div></div>

    ${d.blocked_today ? `<div class="section"><div class="section-header">Blocked today</div><div class="list">
      <button class="row tap" data-dattempts="1"><span class="dot" style="background:var(--red)"></span><div class="body"><div class="title">${fmtNum(d.blocked_today.attempts)} blocked attempts</div>
        <div class="subtitle" style="white-space:normal">${esc(d.blocked_today.reasons.slice(0, 3).map(([r, n]) => `${r} (${n})`).join(", "))}</div></div>${I.chev}</button></div></div>` : ""}
    <div class="section"><div class="section-header">Block rules</div><div class="list">
      ${(d.rules || []).map((r) => `<button class="row tap" data-drule="${r.id}"><div style="display:flex;gap:2px;min-width:32px">${groupIcons(r.groups)}</div><div class="body"><div class="title">${esc(r.name)}</div>
        <div class="subtitle">${esc(ruleSummary(r))}</div></div>${r.active && r.enabled ? `<span class="pill red">Now</span>` : ""}${I.chev}</button>`).join("")}
      <button class="row tap action" data-dnewrule="1"><div class="body">Block apps on this device…</div></button>
    </div></div>

    <div class="section"><div class="section-header">VPN</div><div class="list">
      <div class="row has-icon"><div class="icon-sq" style="background:var(--indigo)">${I.lock}</div><div class="body" style="flex:none">Send via</div><div class="spacer"></div>
        <select class="inline" id="d-vpn"><option value="">Normal internet</option>${(S.ov?.vpns || []).map((v) => `<option value="${v.id}" ${d.vpn === v.id ? "selected" : ""}>${esc(v.name)}</option>`).join("")}</select>${I.chev}</div>
      ${d.vpn ? (() => { const v = (S.ov?.vpns || []).find((x) => x.id === d.vpn); if (!v) return ""; const [l, c] = vpnState(v);
        return `<button class="row tap" data-vpn-open="${v.id}"><div class="body"><div class="title">${esc(v.name)}</div><div class="subtitle"><span style="color:${c}">●</span> ${l}${v.location === "gateway" ? (d.vpn_seen ? " · ✓ routed" : ` · set gateway to ${esc(S.meta.local_ip || "Home Assistant")}`) : ""}</div></div>${I.chev}</button>`; })() : ""}
    </div>${(S.ov?.vpns || []).length ? "" : `<div class="section-footer">Add VPNs in Settings → VPN connections.</div>`}</div>

    <div class="section"><div class="section-header">About</div><div class="list">
      <div class="row"><div class="body">Name</div><input type="text" id="d-name" value="${esc(d.custom_name || "")}" placeholder="${esc(d.hostname || "Add a name")}"></div>
      <div class="row"><div class="body">Type</div><select class="inline" id="d-cat"><option value="auto" ${!d.category_locked ? "selected" : ""}>Automatic (${esc(meta.device_categories[d.category] || "Other")})</option>${Object.entries(meta.device_categories).map(([k, v]) => `<option value="${k}" ${d.category_locked && d.category === k ? "selected" : ""}>${esc(v)}</option>`).join("")}</select>${I.chev}</div>
      <div class="row"><div class="body">IP address</div><div class="detail code">${esc(d.ip || "—")}</div></div>
      <div class="row"><div class="body">MAC address</div><div class="detail code">${esc(d.mac)}</div></div>
      <div class="row"><div class="body">Manufacturer</div><div class="detail" style="white-space:normal;text-align:right">${d.random_mac ? "Hidden (private address)" : esc(d.vendor || "Not in the IEEE registry")}</div></div>
      ${d.hostname ? `<div class="row"><div class="body">Hostname</div><div class="detail">${esc(d.hostname)}</div></div>` : ""}
      <div class="row"><div class="body">Connection</div><div class="detail">${esc([d.connection, d.signal].filter(Boolean).join(" · ") || "—")}</div></div>
      ${d.node ? `<div class="row"><div class="body">Connected via</div><div class="detail">${esc(d.node)}</div></div>` : ""}
      <div class="row"><div class="body">First seen</div><div class="detail">${d.first_seen ? new Date(d.first_seen * 1000).toLocaleDateString() : "—"}</div></div>
    </div></div>

    ${dnsEntries.length ? `<div class="section"><div class="section-header">Traffic today</div><div class="card" style="margin:0">
      <div class="stackbar">${dnsEntries.map(([c, v]) => `<div style="width:${v.queries / dnsTotal * 100}%;background:${tc[c]?.color || "#8e8e93"}"></div>`).join("")}</div>
      ${dnsEntries.slice(0, 8).map(([c, v]) => `<div class="hstack" style="padding:5px 0"><span class="dot" style="background:${tc[c]?.color || "#8e8e93"}"></span><span style="flex:1">${esc(tc[c]?.label || c)}</span>
        <span class="muted small num">${fmtNum(v.queries)} lookups${v.blocked ? ` · <span style="color:var(--red)">${fmtNum(v.blocked)} blocked</span>` : ""}</span></div>`).join("")}
    </div></div>` : ""}

    ${d.dns_status && d.dns_status.ok === false ? `<div class="banner orange">${I.warn}<div><b>Not using Sentinel for lookups</b><span>This device is online and busy but hasn't asked Sentinel for a single address${d.dns_status.last ? ` since ${ago(d.dns_status.last)}` : ""}. App blocks and ad blocking can't reach it. Usual causes: the router hands out its own or an IPv6 DNS, a custom DNS / "Private DNS" set on the device, or iCloud Private Relay / "Limit IP address tracking". Fix it in the router's DHCP settings (DNS = Home Assistant's address) and on the device.</span></div></div>` : ""}
    ${d.where ? `<div class="section"><div class="list"><button class="row has-icon tap" data-dmap="1"><div class="icon-sq" style="background:var(--teal)">${I.map}</div><div class="body"><div class="title">${esc(d.where.room ? `${d.where.room}${d.where.floor ? ` · ${d.where.floor}` : ""}` : (d.where.ap ? `Near ${d.where.ap}` : "Somewhere at home"))}</div>
      <div class="subtitle">${d.where.pinned ? "Pinned to this room" : `Connected to ${esc(d.where.ap || "?")}${d.where.connection ? ` · ${esc(d.where.connection)}` : ""}${d.where.signal ? ` · ${esc(d.where.signal)}` : ""}`}</div></div>${I.chev}</button>
      <button class="row tap" data-dpin="1"><div class="body" style="color:var(--blue)">${d.where.pinned ? "Change room" : "Pin to a room (for wired or fixed devices)"}</div></button></div></div>` : ""}
    <div class="hstack" style="margin:0 16px 16px"><button class="btn tinted" data-devreport="1">Privacy report</button><button class="btn tinted" data-devinspect="1">Inspect traffic</button></div>
    <div id="dev-usage">${S.devUsage[d.mac] || ""}</div>
    ${(d.queries || []).length ? `<div class="section"><div class="section-header">Recent lookups</div><div class="list">
      ${d.queries.slice(0, 25).map(queryRow).join("")}</div></div>` : ""}

    ${(d.events || []).length ? `<div class="section"><div class="section-header">Events</div><div class="list">${d.events.slice(0, 10).map(eventRow).join("")}</div></div>` : ""}

    <div class="section"><div class="list"><button class="row tap destructive" data-dact="forget">Forget this device</button></div></div>`;

  drawChart($("#dev-chart"), [
    { data: (d.history || []).map((p) => p.down), color: "#0a84ff", fill: true },
    { data: (d.history || []).map((p) => p.up), color: "#30c8c0" },
  ], { min: 1 });

  const patch = async (body, msg) => {
    try { const nd = await api(`devices/${encodeURIComponent(d.mac)}`, { method: "PATCH", body }); Object.assign(d, nd);
      if (msg) toast(msg); refreshDevices(); loadDevice(); } catch (e) { toast("Update failed"); }
  };
  body.onchange = (ev) => {
    const t = ev.target;
    const k = t.dataset.sw;
    if (k === "internet") patch({ internet_blocked: !t.checked }, t.checked ? "Internet restored" : `${d.name} blocked`);
    else if (k === "adblock") patch({ adblock: t.checked });
    else if (k?.startsWith("cat:")) {
      const c = k.slice(4); const set = new Set(d.blocked_categories); t.checked ? set.add(c) : set.delete(c);
      patch({ blocked_categories: [...set] }, `${tc[c].label} ${t.checked ? "blocked" : "allowed"}`);
    } else if (k?.startsWith("port:")) {
      const c = k.slice(5); const set = new Set(d.port_blocks); t.checked ? set.add(c) : set.delete(c);
      patch({ port_blocks: [...set] });
    } else if (k === "sched") patch({ schedule: { ...sched, enabled: t.checked } }, t.checked ? "Bedtime on" : "Bedtime off");
    else if (t.id === "s-start" || t.id === "s-end") patch({ schedule: { ...sched, start: $("#s-start").value, end: $("#s-end").value } });
    else if (t.id === "d-name") patch({ name: t.value }, "Renamed");
    else if (t.id === "d-cat") patch({ category: t.value });
    else if (t.id === "d-vpn") patch({ vpn: t.value || null }, t.value ? `Routing through ${t.selectedOptions[0].text}` : "Back on normal internet");
  };
  body.onclick = async (ev) => {
    const b = ev.target.closest("button, [data-q]"); if (!b) return;
    if (b.dataset.devreport) return openLeakReport(d.mac, 7);
    if (b.dataset.dmap) return openHomeMap();
    if (b.dataset.dpin) return pinDevice(d.mac, d.name);
    if (b.dataset.devinspect) { closeSheet(); S.tdev = d.mac; S.tquick = "all"; S.tfilter = ""; S.tseg = "live"; S.frames = []; return setTab("shield"); }
    if (b.dataset.usageDev !== undefined) return openUsage(b.dataset.usageDev);
    if (b.dataset.portsDev !== undefined) return openPorts(b.dataset.portsDev);
    if (b.dataset.uapp) { const m = d.mac; return openUsageApp(b.dataset.uapp, 1, { label: d.name, go: () => openDevice(m) }); }
    if (b.dataset.range) { S.devRange = b.dataset.range; return loadDevice(); }
    if (b.dataset.prio) patch({ priority: b.dataset.prio }, `${PRIO[b.dataset.prio].label} priority`);
    else if (b.dataset.day) {
      const set = new Set(sched.days); const i = +b.dataset.day; set.has(i) ? set.delete(i) : set.add(i);
      patch({ schedule: { ...sched, days: [...set].sort() } });
    } else if (b.dataset.dact === "approve") patch({ approved: true }, "Approved");
    else if (b.dataset.dact === "block-new") patch({ approved: true, internet_blocked: true }, "Blocked");
    else if (b.dataset.dact === "forget") {
      const ok = await actionSheet(`Forget ${d.name}? It will show up as new if it connects again.`, [{ label: "Forget device", destructive: true, value: 1 }]);
      if (ok) { await api(`devices/${encodeURIComponent(d.mac)}`, { method: "DELETE" }); closeSheet(); refreshDevices(); toast("Device forgotten"); }
    } else if (b.dataset.q) domainActions(b.dataset.q, b.dataset.qb === "1", b.dataset.qmac, b.dataset.qname);
    else if (b.dataset.vpnOpen) openVPN(b.dataset.vpnOpen);
    else if (b.dataset.drule) { loadRules().then((R) => openRuleForm(R.rules.find((x) => x.id === b.dataset.drule), { back: { label: d.name, go: () => openDevice(d.mac) } })); }
    else if (b.dataset.dattempts) openAttempts({ ...d.blocked_today, name: d.name, category: d.category }, { label: d.name, go: () => openDevice(d.mac) });
    else if (b.dataset.dnewrule) openRuleForm(null, { macs: [d.mac], back: { label: d.name, go: () => openDevice(d.mac) } });
  };
}

function queryRow(q) {
  const tc = S.meta?.traffic_categories || {};
  const dev = q.mac ? S.devices.find((d) => d.mac === q.mac) : null;
  const cat = dev?.category || q.dev_category || "other";
  const why = q.blocked ? (q.reason || (q.rule ? `Rule: ${q.rule}` : "Blocked")) : (tc[q.category]?.label || q.category_label || q.category);
  return `<button class="row has-icon tap" data-q="${esc(q.domain)}" data-qb="${q.blocked ? 1 : 0}" data-qmac="${esc(q.mac || "")}" data-qname="${esc(q.name)}">
    <div style="position:relative">${dev ? devIcon(dev) : catIcon(cat)}${q.blocked ? `<span style="position:absolute;right:-4px;bottom:-4px;width:16px;height:16px;border-radius:50%;background:var(--red);color:#fff;font-size:11px;font-weight:700;display:grid;place-items:center;border:2px solid var(--card)">✕</span>` : ""}</div>
    <div class="body"><div class="title code" style="font-size:15px">${esc(q.domain)}</div>
    <div class="subtitle"><span style="color:var(--label);font-weight:500">${esc(q.name)}</span> · ${clock(q.ts)}${q.count > 1 ? ` · ×${q.count}` : ""}</div>
    <div class="subtitle" style="${q.blocked ? "color:var(--red)" : ""}">${q.blocked ? "Blocked · " : ""}${esc(why)}</div></div></button>`;
}
async function domainActions(domain, blocked, mac = "", name = "") {
  const v = await actionSheet(`${domain}${name ? ` · ${name}` : ""}`, [
    ...(mac ? [{ label: `Open ${name}`, value: "device" }, { label: `All lookups from ${name}`, value: "devlog" }] : []),
    { label: "Add to an app & block on a schedule…", value: "group" },
    blocked ? { label: "Always allow", value: "allow" } : { label: "Block everywhere, always", value: "block", destructive: true }]);
  if (!v) return;
  if (v === "device") return openDevice(mac);
  if (v === "devlog") { closeSheet(); S.logMode = "dns"; S.logMac = mac; S.logDay = ""; S.logBlocked = blocked; S.logs = []; setTab("activity"); return; }
  if (v === "group") return addDomainToGroup(domain);
  await api(`dns/${v}`, { body: { domain }, method: "POST" });
  toast(v === "allow" ? `${domain} allowed` : `${domain} blocked`);
  if (S.tab === "shield" && S.tseg === "shield") refreshDNS();
}

// ---------------------------------------------------------------- shield
function viewShield() {
  const d = S.dns, s = S.settings;
  if (!d || !s) return largeTitle("Shield", "Loading…") + `<div class="skeleton"></div>`;
  const tc = S.meta.traffic_categories;
  const lists = d.lists || {};
  const breakdown = Object.entries(d.breakdown || {}).sort((a, b) => b[1].blocked - a[1].blocked).filter(([, v]) => v.blocked);
  return `${largeTitle("Shield", d.running ? `<span class="live-dot"></span> Filtering ${fmtNum(d.total)} lookups` : "Not running")}
  ${!d.running ? `<div class="banner">${I.warn}<div><b>DNS shield is off</b><span>${esc(d.error || "Enable dns_enabled in the add-on options.")}</span></div></div>` : ""}
  ${d.running && d.total < 20 ? `<div class="banner blue">${I.info}<div><b>Point your network at the shield</b>
    <span>In your Cudy router's web page, open the LAN / DHCP server settings and set the DNS server to <span class="code">${esc(S.meta.local_ip || "your Home Assistant IP")}</span>. Devices pick it up when they reconnect. Give Home Assistant a fixed IP first.</span></div></div>` : ""}
  <div class="grid2">
    <div class="card"><div class="card-title">${I.block} Blocked</div><div class="big num">${fmtNum(d.blocked)}</div><div class="small muted">${d.pct}% of all lookups</div></div>
    <div class="card"><div class="card-title">${I.dns} Lookups</div><div class="big num">${fmtNum(d.total)}</div><div class="small muted">since restart</div></div>
  </div>
  ${rulesSection()}
  ${blockedSection()}
  <div class="section"><div class="section-header">Protection</div><div class="list">
    <div class="row has-icon"><div class="icon-sq" style="background:var(--orange)">${I.ad}</div><div class="body"><div class="title">Ad blocking</div><div class="subtitle">${fmtNum((lists.ads || {}).count || 0)} ad & tracker domains</div></div>${sw("set:adblock_enabled", s.adblock_enabled)}</div>
    <div class="row has-icon"><div class="icon-sq" style="background:var(--red)">${I.bug}</div><div class="body"><div class="title">Malware & phishing</div><div class="subtitle">${fmtNum((lists.malware || {}).count || 0)} threat domains · always on</div></div>${sw("x", true, "disabled")}</div>
    <div class="row has-icon"><div class="icon-sq" style="background:var(--pink)">${I.shield}</div><div class="body"><div class="title">Stop DNS bypass</div><div class="subtitle">Apps can't dodge the filter</div></div>${sw("set:block_doh", s.block_doh)}</div>
  </div></div>
  <div class="section"><div class="section-header">Block for every device</div><div class="list">
    ${["trackers", "adult", "gambling", "social", "streaming", "gaming"].map((c) => `<div class="row has-icon"><div class="icon-sq" style="background:${tc[c].color}">${I[TRAFFIC_ICON[c]]}</div>
      <div class="body">${esc(tc[c].label)}</div>${sw(`gcat:${c}`, s.global_blocked_categories.includes(c))}</div>`).join("")}
  </div><div class="section-footer">Per-device rules are on each device's page. Your own allow and block lists are in Settings.</div></div>
  ${breakdown.length ? `<div class="section"><div class="section-header">Blocked today by type</div><div class="list">
    ${breakdown.map(([c, v]) => `<div class="row"><span class="dot" style="background:${tc[c]?.color || "#8e8e93"}"></span><div class="body">${esc(tc[c]?.label || c)}</div><div class="detail num">${fmtNum(v.blocked)}</div></div>`).join("")}</div></div>` : ""}
  ${d.top_blocked.length ? `<div class="section"><div class="section-header">Most blocked</div><div class="list">
    ${d.top_blocked.slice(0, 8).map(([dom, n]) => `<button class="row tap" data-q="${esc(dom)}" data-qb="1"><div class="body code" style="font-size:15px;overflow:hidden;text-overflow:ellipsis">${esc(dom)}</div><div class="detail num">${fmtNum(n)}</div></button>`).join("")}</div></div>` : ""}
  <div class="section"><div class="section-header">Live query log</div>
    <div class="search" style="margin:0 0 8px">${I.search}<input type="search" id="dns-search" placeholder="Filter domains or devices" value="${esc(S.dnsQuery)}"></div>
    <div class="segmented" style="margin:0 0 8px"><button data-dnsf="0" class="${S.dnsBlocked ? "" : "on"}">All</button><button data-dnsf="1" class="${S.dnsBlocked ? "on" : ""}">Blocked</button></div>
    <div class="list" style="margin-bottom:8px"><div class="row"><div class="body" style="flex:none">Device</div><select class="inline" id="dns-mac" style="flex:1"><option value="">All devices</option>
      ${S.devices.map((x) => `<option value="${x.mac}" ${S.dnsMac === x.mac ? "selected" : ""}>${esc(x.name)}</option>`).join("")}</select>${I.chev}</div></div>
    <div class="list" id="dns-log">${d.log.slice(0, 60).map(queryRow).join("") || `<div class="row"><div class="body muted">No lookups yet</div></div>`}</div>
    <div class="section-footer">Every lookup shows the device that made it. Tap one to open the device, see all its lookups, or block it.</div></div>`;
}

// ---------------------------------------------------------------- activity
function viewActivity() {
  const today = new Date().toISOString().slice(0, 10);
  const devOpts = S.devices.map((d) => `<option value="${d.mac}" ${S.logMac === d.mac ? "selected" : ""}>${esc(d.name)}</option>`).join("");
  const rows = S.logs;
  let list;
  if (S.logMode === "alerts") {
    const groups = {};
    rows.forEach((e) => { const k = new Date(e.ts * 1000).toDateString(); (groups[k] = groups[k] || []).push(e); });
    const td = new Date().toDateString(), yd = new Date(Date.now() - 864e5).toDateString();
    list = Object.entries(groups).map(([k, l]) => `<div class="section"><div class="section-header">${k === td ? "Today" : k === yd ? "Yesterday" : k}</div>
      <div class="list">${l.map(eventRow).join("")}</div></div>`).join("") || `<div class="empty">${I.bell}<div>Nothing here. Alerts about new devices, threats and bandwidth show up here.</div></div>`;
  } else {
    const groups = {};
    rows.forEach((e) => { const k = new Date(e.ts * 1000).toDateString(); (groups[k] = groups[k] || []).push(e); });
    list = Object.entries(groups).map(([k, l]) => `<div class="section"><div class="section-header">${esc(k)}</div><div class="list">${l.map((q) => queryRow({ ...q, name: q.name + (q.count > 1 ? ` · ×${q.count}` : "") })).join("")}</div></div>`).join("")
      || `<div class="empty">${I.dns}<div>No lookups match.</div></div>`;
  }
  return `${largeTitle("Activity", "History kept for " + ((S.settings?.retention_days || 730) >= 730 ? `${Math.round((S.settings?.retention_days || 730) / 365)} years` : `${S.settings?.retention_days} days`))}
  <div class="segmented"><button data-logmode="alerts" class="${S.logMode === "alerts" ? "on" : ""}">Alerts</button><button data-logmode="dns" class="${S.logMode === "dns" ? "on" : ""}">Lookups</button></div>
  <div class="search">${I.search}<input type="search" id="log-q" placeholder="${S.logMode === "dns" ? "Search domains" : "Search alerts"}" value="${esc(S.logQ)}"></div>
  <div class="section" style="margin-bottom:16px"><div class="list">
    <div class="row"><div class="body" style="flex:none">Day</div><div class="spacer"></div><input type="date" id="log-day" max="${today}" value="${esc(S.logDay)}" style="background:var(--fill);border:0;border-radius:8px;padding:6px 10px;color:var(--label)">
      ${S.logDay ? `<button class="btn sm tinted" data-logclear="1">All</button>` : ""}</div>
    <div class="row"><div class="body" style="flex:none">Device</div><select class="inline" id="log-mac" style="flex:1"><option value="">All devices</option>${devOpts}</select>${I.chev}</div>
    ${S.logMode === "dns" ? `<div class="row"><div class="body">Blocked only</div>${sw("logblocked", S.logBlocked)}</div>` : ""}
  </div></div>
  <div id="log-list">${list}</div>
  ${rows.length >= 150 ? `<div style="margin:0 16px 30px"><button class="btn tinted" data-logmore="1">Load older</button></div>` : ""}`;
}
async function loadLogs(more = false) {
  const p = new URLSearchParams();
  if (S.logQ) p.set("q", S.logQ);
  if (S.logDay) p.set("day", S.logDay);
  if (S.logMac) p.set("mac", S.logMac);
  if (S.logMode === "dns" && S.logBlocked) p.set("blocked", "1");
  if (more && S.logs.length) p.set("before", S.logs[S.logs.length - 1].ts);
  p.set("limit", 150);
  try {
    const rows = await api(`logs/${S.logMode === "dns" ? "dns" : "events"}?${p}`);
    S.logs = more ? S.logs.concat(rows) : rows;
  } catch (e) { if (!more) S.logs = []; }
  if (S.tab === "activity") {
    if (document.activeElement?.id === "log-q") { const tmp = document.createElement("div"); tmp.innerHTML = viewActivity(); $("#log-list").replaceWith($("#log-list", tmp)); }
    else render();
  }
}

// ---------------------------------------------------------------- settings
function viewSettings() {
  const s = S.settings, o = S.ov;
  if (!s || !o) return largeTitle("Settings") + `<div class="skeleton"></div>`;
  const thr = has("throttle"), blk = has("block_internet");
  return `${largeTitle("Settings")}
  <div class="section"><div class="section-header">Appearance</div>
    <div class="segmented" style="margin:0">${[["auto", "Automatic"], ["light", "Light"], ["dark", "Dark"]].map(([k, l]) => `<button data-theme-set="${k}" class="${currentTheme() === k ? "on" : ""}">${l}</button>`).join("")}</div>
    <div class="section-footer">Automatic follows your iPhone. Saved on this device.</div></div>
  <div class="section"><div class="list">
    <button class="row has-icon tap" data-open="internet"><div class="icon-sq" style="background:var(--blue)">${I.speed}</div><div class="body"><div class="title">Internet &amp; speed tests</div><div class="subtitle">Speed tests, ping, traceroute, outages</div></div>${I.chev}</button>
    <button class="row has-icon tap" data-open="wan"><div class="icon-sq" style="background:var(--indigo)">${I.router}</div><div class="body"><div class="title">Internet connections</div><div class="subtitle">Saved ISP logins · one-tap switching</div></div>${I.chev}</button>
    <button class="row has-icon tap" data-open="iot"><div class="icon-sq" style="background:var(--orange)">${I.iot}</div><div class="body"><div class="title">Smart home watch</div><div class="subtitle">Offline alerts for IoT devices</div></div>${I.chev}</button>
    <button class="row has-icon tap" data-open="homemap"><div class="icon-sq" style="background:var(--teal)">${I.map}</div><div class="body"><div class="title">Home map</div><div class="subtitle">Draw your home, place your routers, see where devices connect</div></div>${I.chev}</button>
    <button class="row has-icon tap" data-open="usage"><div class="icon-sq" style="background:var(--indigo)">${I.clock}</div><div class="body"><div class="title">Usage tracker</div><div class="subtitle">Which apps and sites, on which device, for how long</div></div>${I.chev}</button>
    <button class="row has-icon tap" data-ports-dev=""><div class="icon-sq" style="background:var(--teal)">${I.globe}</div><div class="body"><div class="title">Ports &amp; connections</div><div class="subtitle">Which devices use which ports</div></div>${I.chev}</button>
    <button class="row has-icon tap" data-open="guests"><div class="icon-sq" style="background:var(--green)">${I.guest}</div><div class="body"><div class="title">Guest Wi-Fi</div><div class="subtitle">Timed access with a code from you</div></div>${I.chev}</button>
    <button class="row has-icon tap" data-tab-go="alarm"><div class="icon-sq" style="background:var(--red)">${I.alarm}</div><div class="body"><div class="title">Alarm &amp; cameras</div><div class="subtitle">Live view, motion alerts, clips, alarm panel</div></div>${I.chev}</button>
    <button class="row has-icon tap" data-tab-go="activity"><div class="icon-sq" style="background:var(--pink)">${I.bell}</div><div class="body"><div class="title">Activity &amp; logs</div><div class="subtitle">Alerts and every lookup, kept 2 years</div></div>${I.chev}</button>
  </div></div>
  <div class="section"><div class="section-header">Routers</div><div class="list">
    ${o.routers.map((r, i) => `<button class="row has-icon tap" data-router="${i}"><div class="icon-sq" style="background:${r.online ? "var(--green)" : "var(--red)"}">${I.router}</div>
      <div class="body"><div class="title">${esc(r.name)}</div><div class="subtitle">${r.online ? esc(r.info?.model || "Connected") : `<span style="color:var(--red)">${esc(r.error ? "Not connected" : "Connecting…")}</span>`} · ${esc(r.host.replace(/^https?:\/\//, ""))}</div></div>
      ${r.online && r.kind !== "demo" ? `<span class="btn sm tinted" data-reboot="${i}">Reboot</span>` : ""}${I.chev}</button>
      ${(r.info?.warnings || []).map((w) => `<div class="row"><div class="body small" style="color:var(--orange);white-space:normal">${esc(w)}</div></div>`).join("")}`).join("")}
    <button class="row tap action" data-router="new"><div class="body">${o.routers.length ? "Add another router…" : "Sign in to your Cudy router…"}</div></button>
  </div><div class="section-footer">Mesh nodes show up through the main router; you only need to sign in to the main one.</div></div>
  <div class="section"><div class="list">
    <button class="row has-icon tap" data-open="access"><div class="icon-sq" style="background:var(--green)">${I.faceid}</div><div class="body"><div class="title">Direct link &amp; Face ID</div>
      <div class="subtitle">Open Sentinel straight from your iPhone</div></div>${I.chev}</button>
    <button class="row has-icon tap" data-open="vpns"><div class="icon-sq" style="background:var(--indigo)">${I.lock}</div><div class="body">VPN connections</div>
      <div class="detail">${(o.vpns || []).length || ""}</div>${I.chev}</button></div></div>
  <div class="section"><div class="section-header">Security</div><div class="list">
    <div class="row has-icon"><div class="icon-sq" style="background:var(--blue)">${I.plus}</div><div class="body">Alert on new devices</div>${sw("set:alert_new_devices", s.alert_new_devices)}</div>
    <div class="row has-icon"><div class="icon-sq" style="background:var(--red)">${I.lock}</div><div class="body"><div class="title">Quarantine new devices</div><div class="subtitle">No internet until you approve</div></div>${sw("set:quarantine_new_devices", s.quarantine_new_devices, blk ? "" : "disabled")}</div>
    <div class="row has-icon"><div class="icon-sq" style="background:var(--red)">${I.bug}</div><div class="body">Threat alerts</div>${sw("set:threat_alerts", s.threat_alerts)}</div>
    <div class="row has-icon"><div class="icon-sq" style="background:var(--orange)">${I.warn}</div><div class="body"><div class="title">Malware behaviour</div><div class="subtitle">Random-domain (DGA) lookups</div></div>${sw("set:dga_alerts", s.dga_alerts)}</div>
  </div></div>

  <div class="section"><div class="section-header">Smart priority (load balancing)</div><div class="list">
    <div class="row has-icon"><div class="icon-sq" style="background:var(--indigo)">${I.arrows}</div><div class="body">Smart priority</div>${sw("set:qos_enabled", s.qos_enabled)}</div>
    <div class="row"><div class="segmented inrow">${[["notify", "Notify"], ["throttle", "Throttle"], ["pause", "Pause"]].map(([k, l]) =>
      `<button data-qos="${k}" class="${s.qos_action === k ? "on" : ""}" ${(k === "throttle" && !thr) || (k === "pause" && !blk) ? "disabled style='opacity:.4'" : ""}>${l}</button>`).join("")}</div></div>
    <div class="row"><div class="body">Congested above</div><input type="number" min="50" max="100" data-num="qos_congestion_pct" value="${s.qos_congestion_pct}" style="max-width:60px"><span class="muted">%</span></div>
    <div class="row ${s.qos_action === "throttle" ? "" : "hidden"}"><div class="body">Throttle to</div><input type="number" min="5" max="90" data-num="qos_throttle_pct" value="${s.qos_throttle_pct}" style="max-width:60px"><span class="muted">% of line</span></div>
    <div class="row"><div class="body">Hold for</div><input type="number" min="1" max="120" data-num="qos_pause_minutes" value="${s.qos_pause_minutes}" style="max-width:60px"><span class="muted">min</span></div>
  </div><div class="section-footer">When downloads fill ${s.qos_congestion_pct}% of your ${o.wan_down} Mb/s line, Sentinel ${s.qos_action === "notify" ? "tells you which low-priority device is hogging it" : s.qos_action === "throttle" ? "slows the lowest-priority heavy user" : "briefly pauses the lowest-priority heavy user"}. Set priorities on each device. ${thr ? "" : "Throttling needs the OpenWrt driver; the stock Cudy firmware can only pause."}</div></div>

  <div class="section"><div class="section-header">Bandwidth alerts</div><div class="list">
    <div class="row"><div class="body">Alert above</div><input type="number" min="1" max="10000" data-num="hog_threshold_mbps" value="${s.hog_threshold_mbps}" style="max-width:70px"><span class="muted">Mb/s</span></div>
    <div class="row"><div class="body">Sustained for</div><input type="number" min="15" max="3600" data-num="hog_sustain_seconds" value="${s.hog_sustain_seconds}" style="max-width:70px"><span class="muted">sec</span></div>
  </div></div>

  <div class="section"><div class="section-header">Your lists <button data-act="add-domain">Add</button></div><div class="list">
    ${s.custom_blocklist.map((d) => `<div class="row"><span class="dot" style="background:var(--red)"></span><div class="body code" style="font-size:15px">${esc(d)}</div><button class="btn sm tinted" data-rm="block:${esc(d)}">Remove</button></div>`).join("")}
    ${s.custom_allowlist.map((d) => `<div class="row"><span class="dot" style="background:var(--green)"></span><div class="body code" style="font-size:15px">${esc(d)}</div><button class="btn sm tinted" data-rm="allow:${esc(d)}">Remove</button></div>`).join("")}
    ${!s.custom_blocklist.length && !s.custom_allowlist.length ? `<div class="row"><div class="body muted">No custom domains yet</div></div>` : ""}
  </div><div class="section-footer"><span style="color:var(--red)">●</span> always blocked &nbsp; <span style="color:var(--green)">●</span> always allowed</div></div>

  <div class="section"><div class="section-header">History &amp; logs</div><div class="list">
    <div class="row"><div class="body">Keep history for</div><select class="inline" id="retention">${[[90, "90 days"], [365, "1 year"], [730, "2 years"], [1825, "5 years"]].map(([v, l]) =>
      `<option value="${v}" ${+s.retention_days === v ? "selected" : ""}>${l}</option>`).join("")}</select>${I.chev}</div>
    <div class="row"><div class="body">Live updates</div><select class="inline" id="livespeed">${[[1, "Every second"], [2, "Every 2 seconds"], [5, "Every 5 seconds"], [10, "Every 10 seconds"]].map(([v, l]) =>
      `<option value="${v}" ${+s.live_poll_seconds === v ? "selected" : ""}>${l}</option>`).join("")}</select>${I.chev}</div>
    <div class="row"><div class="body">Stored</div><div class="detail" id="storage-info">…</div></div>
  </div><div class="section-footer">Every lookup, traffic minute and alert is kept for the period above, then removed automatically. Live updates only run fast while the app is open.</div></div>

  <div class="section"><div class="section-header">Export logs</div><div class="list">
    <div class="row"><div class="body" style="flex:none">From</div><div class="spacer"></div><input type="date" id="ex-start" value="${new Date(Date.now() - 30 * 864e5).toISOString().slice(0, 10)}" style="background:var(--fill);border:0;border-radius:8px;padding:6px 10px;color:var(--label)"></div>
    <div class="row"><div class="body" style="flex:none">To</div><div class="spacer"></div><input type="date" id="ex-end" value="${new Date().toISOString().slice(0, 10)}" style="background:var(--fill);border:0;border-radius:8px;padding:6px 10px;color:var(--label)"></div>
    <button class="row tap action" data-export="dns"><div class="body">Download lookups (CSV)</div></button>
    <button class="row tap action" data-export="traffic"><div class="body">Download traffic (CSV)</div></button>
    <button class="row tap action" data-export="events"><div class="body">Download alerts (CSV)</div></button>
  </div></div>

  ${S.meta?.via === "direct" ? `<div class="section"><div class="list"><button class="row tap destructive" data-signout="1">Sign out</button></div></div>` : ""}

  <div class="section"><div class="list">
    <div class="row"><div class="body">Line speed</div><div class="detail">${o.wan_down} / ${o.wan_up} Mb/s</div></div>
    <div class="row"><div class="body">Shield address</div><div class="detail code">${esc(o.local_ip || "—")}:${S.meta.dns_port || 53}</div></div>
    <a class="row has-icon tap" href="api/backup" download style="text-decoration:none;color:inherit"><div class="icon-sq" style="background:var(--green)">${I.shield}</div><div class="body"><div class="title">Download a backup</div><div class="subtitle">Settings, devices, rules, passkeys, 2 years of history</div></div>${I.chev}</a>
    <label class="row has-icon tap" style="cursor:pointer"><div class="icon-sq" style="background:var(--orange)">${I.shield}</div><div class="body"><div class="title">Restore from a backup</div><div class="subtitle">Replaces everything here, then Sentinel restarts</div></div>${I.chev}<input type="file" id="restore-file" accept=".gz,.tgz,application/gzip" hidden></label>
    <a class="row has-icon tap" href="guide.html" style="text-decoration:none;color:inherit"><div class="icon-sq" style="background:var(--blue)">${I.info || I.shield}</div><div class="body"><div class="title">User guide</div><div class="subtitle">Every feature explained, with screenshots</div></div>${I.chev}</a>
    <div class="row"><div class="body">Version</div><div class="detail">${esc(S.meta.version)}</div></div>
  </div></div>`;
}

// ---------------------------------------------------------------- security sheet
function openSecurity() {
  const sec = S.ov.security;
  const color = sec.score >= 85 ? "var(--green)" : sec.score >= 60 ? "var(--orange)" : "var(--red)";
  openSheet("Security", `<div class="dev-hero">${ring(sec.score, color, sec.score)}<h2>${sec.score >= 85 ? "Well protected" : sec.score >= 60 ? "Could be safer" : "Needs attention"}</h2></div>
    <div class="section"><div class="list">${sec.items.map((i) => `<div class="row has-icon ${i.fix ? "tap" : ""}" ${i.fix ? `data-fix="${i.fix}"` : ""}>
      <div class="icon-sq" style="background:${i.ok ? "var(--green)" : "var(--orange)"}">${i.ok ? I.check : I.warn}</div>
      <div class="body"><div class="title">${esc(i.title)}</div><div class="subtitle" style="white-space:normal">${esc(i.detail)}</div></div>${i.fix && !i.ok ? I.chev : ""}</div>`).join("")}</div></div>`);
  $(".sheet-body").onclick = (ev) => {
    const r = ev.target.closest("[data-fix]"); if (!r) return;
    const fix = r.dataset.fix; closeSheet();
    if (fix === "review") { S.devFilter = "new"; setTab("devices"); }
    else if (["dns_setup", "adblock", "block_doh"].includes(fix)) { S.tseg = "shield"; setTab("shield"); }
    else if (fix === "router") openRouterForm(S.ov.routers.length ? 0 : null);
  };
}

// ---------------------------------------------------------------- sheets
function openSheet(title, html, opts = {}) {
  const root = $("#sheet-root");
  S.sheetMac = null;
  if ($(".sheet.show", root)) {  // already open: navigate inside it
    $(".sheet-head h3", root).textContent = title;
    const body = $(".sheet-body", root); body.onclick = null; body.onchange = null; body.oninput = null;
    body.innerHTML = html; body.scrollTop = 0; setSheetBack(opts.back);
    return;
  }
  root.innerHTML = `<div class="backdrop"></div><div class="sheet"><div class="sheet-head"><div class="grabber"></div><span class="sheet-left" style="min-width:60px"></span><h3>${esc(title)}</h3><button class="done">Done</button></div><div class="sheet-body">${html}</div></div>`;
  setSheetBack(opts.back);
  document.body.style.overflow = "hidden";
  requestAnimationFrame(() => { $(".backdrop", root).classList.add("show"); $(".sheet", root).classList.add("show"); });
  $(".backdrop", root).onclick = closeSheet;
  $(".sheet-head .done", root).onclick = closeSheet;
  // swipe down to dismiss
  const sheet = $(".sheet", root); const head = $(".sheet-head", root);
  let y0 = null, dy = 0;
  head.addEventListener("touchstart", (e) => { y0 = e.touches[0].clientY; sheet.style.transition = "none"; }, { passive: true });
  head.addEventListener("touchmove", (e) => { if (y0 == null) return; dy = Math.max(0, e.touches[0].clientY - y0); sheet.style.transform = `translateY(${dy}px)`; }, { passive: true });
  head.addEventListener("touchend", () => { sheet.style.transition = ""; if (dy > 120) closeSheet(); else sheet.style.transform = ""; y0 = null; dy = 0; });
}
function setSheetBack(back) {
  const left = $("#sheet-root .sheet-left"); if (!left) return;
  left.innerHTML = back ? `<button class="back">‹ ${esc(back.label)}</button>` : "";
  if (back) $(".back", left).onclick = back.go;
}
function closeSheet() {
  S.guestOpen = false;
  const root = $("#sheet-root"); const sh = $(".sheet", root); if (!sh) return;
  sh.classList.remove("show"); sh.style.transform = ""; $(".backdrop", root).classList.remove("show");
  document.body.style.overflow = ""; S.sheetMac = null;
  setTimeout(() => { if (!$(".sheet.show", root)) root.innerHTML = ""; }, 400);
}
function actionSheet(head, buttons) {
  return new Promise((resolve) => {
    const wrap = document.createElement("div");
    wrap.innerHTML = `<div class="backdrop top"></div><div class="actionsheet"><div class="group"><div class="head">${esc(head)}</div>
      ${buttons.map((b, i) => `<button data-i="${i}" class="${b.destructive ? "destructive" : ""}">${esc(b.label)}</button>`).join("")}</div>
      <div class="group"><button class="cancel">Cancel</button></div></div>`;
    document.body.appendChild(wrap);
    requestAnimationFrame(() => { $(".backdrop", wrap).classList.add("show"); $(".actionsheet", wrap).classList.add("show"); });
    const done = (v) => { $(".actionsheet", wrap).classList.remove("show"); $(".backdrop", wrap).classList.remove("show"); setTimeout(() => wrap.remove(), 350); resolve(v); };
    wrap.onclick = (e) => { const b = e.target.closest("button[data-i]"); if (b) done(buttons[+b.dataset.i].value); else if (e.target.closest(".cancel") || e.target.classList.contains("backdrop")) done(null); };
  });
}
function promptSheet(title, placeholder) {
  return new Promise((resolve) => {
    openSheet(title, `<div class="section" style="margin-top:12px"><div class="list"><div class="row"><input type="text" id="p-in" placeholder="${esc(placeholder)}" style="text-align:left;color:var(--label)" autocapitalize="off" autocorrect="off"></div></div></div>
      <div class="hstack" style="margin:0 16px"><button class="btn red" data-pv="block">Block</button><button class="btn green" data-pv="allow">Allow</button></div>`);
    setTimeout(() => $("#p-in")?.focus(), 400);
    $(".sheet-body").onclick = (e) => { const b = e.target.closest("[data-pv]"); if (!b) return; const v = $("#p-in").value.trim(); closeSheet(); resolve(v ? [b.dataset.pv, v] : null); };
  });
}

// ---------------------------------------------------------------- VPNs
const VPN_STATE = { connected: ["Connected", "var(--green)"], connecting: ["Connecting…", "var(--orange)"], error: ["Problem", "var(--red)"],
  off: ["Off", "var(--gray)"], idle: ["No devices", "var(--gray)"], pending: ["Starting…", "var(--orange)"], unknown: ["Unknown", "var(--gray)"] };
const LOC_LABEL = { router: "Cudy router", gateway: "Home Assistant", builtin: "Cudy built-in" };
const fmtBytes = (b) => fmtMB((+b || 0) / 1048576);
function vpnState(v) { const k = v.enabled === false ? "off" : (v.status?.state || "unknown"); return VPN_STATE[k] || [k, "var(--gray)"]; }
function vpnRow(v) {
  const [label, color] = vpnState(v);
  const sp = v.status?.down_mbps != null ? ` · ↓ ${fmtRateTxt(v.status.down_mbps)}` : "";
  return `<button class="row has-icon tap" data-vpn="${v.id}"><div class="icon-sq" style="background:${v.kind === "openvpn" ? "var(--orange)" : v.kind === "builtin" ? "var(--teal)" : "var(--indigo)"}">${I.lock}</div>
    <div class="body"><div class="title">${esc(v.name)}${v.country ? ` <span class="muted small">${esc(v.country)}</span>` : ""}</div>
    <div class="subtitle"><span style="color:${color}">●</span> ${label} · ${v.devices.length} device${v.devices.length === 1 ? "" : "s"}${sp}</div></div>${I.chev}</button>`;
}
async function loadVPNs() { S.vpn = await api("vpns"); return S.vpn; }
async function openVPNs() {
  openSheet("VPNs", `<div class="skeleton" style="margin-top:20px"></div>`);
  const d = await loadVPNs();
  const avail = d.locations.filter((l) => l.available);
  openSheet("VPNs", `
    <div class="dev-hero"><div class="icon-sq xl" style="background:var(--indigo)">${I.lock}</div><h2>VPN connections</h2>
      <div class="muted small" style="padding:0 20px">Sign in to several VPNs and choose which devices use each one. Everything else stays on your normal line.</div></div>
    <div class="section"><div class="list">${d.profiles.map(vpnRow).join("") || `<div class="row"><div class="body muted">No VPNs yet</div></div>`}
      <button class="row tap action" data-vact="add" ${avail.length ? "" : "disabled style='opacity:.4'"}><div class="body">Add VPN…</div></button></div>
      ${avail.length ? "" : `<div class="section-footer">${esc(d.locations.map((l) => l.note).join(" "))}</div>`}</div>
    <div class="section"><div class="section-header">Where VPNs can run</div><div class="list">${d.locations.map((l) => `<div class="row">
      <span class="dot" style="background:${l.available ? "var(--green)" : "var(--gray)"}"></span><div class="body"><div class="title">${esc(l.label)}</div>
      <div class="subtitle" style="white-space:normal">${esc(l.note)}</div></div></div>`).join("")}</div></div>`);
  $(".sheet-body").onclick = (e) => {
    const r = e.target.closest("[data-vpn]"); if (r) return openVPN(r.dataset.vpn);
    if (e.target.closest('[data-vact="add"]')) openVPNForm();
  };
}
async function openVPN(id) {
  const d = await loadVPNs();
  const v = d.profiles.find((p) => p.id === id); if (!v) return openVPNs();
  if (!S.devices.length) await refreshDevices();
  const [label, color] = vpnState(v);
  const st = v.status || {};
  const assigned = new Set(v.devices);
  const others = d.profiles.filter((p) => p.id !== id);
  const devs = S.devices.slice().sort((a, b) => (assigned.has(b.mac) - assigned.has(a.mac)) || a.name.localeCompare(b.name));
  const gw = v.location === "gateway";
  openSheet(v.name, `
    <div class="dev-hero"><div class="icon-sq xl" style="background:${color}">${I.lock}</div><h2>${esc(v.name)}</h2>
      <div class="muted small">${esc({ wireguard: "WireGuard", openvpn: "OpenVPN", builtin: "Cudy built-in VPN" }[v.kind])} · runs on ${esc(LOC_LABEL[v.location])}</div>
      <div class="chips" style="justify-content:center;margin-top:10px"><span class="pill" style="color:${color}">● ${label}</span>
      ${st.handshake_age != null ? `<span class="pill">Handshake ${st.handshake_age}s ago</span>` : ""}</div></div>
    ${st.detail ? `<div class="banner">${I.warn}<div><b>${st.state === "error" ? "Can't connect" : "Heads up"}</b><span>${esc(st.detail)}</span></div></div>` : ""}
    ${(v.errors || []).map((e) => `<div class="banner">${I.warn}<div><b>Setup problem</b><span>${esc(e)}</span></div></div>`).join("")}
    ${v.kind !== "builtin" ? `<div class="grid2">
      <div class="card"><div class="card-title down-c">↓ Through VPN</div><div class="big num" style="font-size:26px">${fmtRate(st.down_mbps || 0)}</div><div class="small muted">${fmtBytes(st.rx)} total</div></div>
      <div class="card"><div class="card-title up-c">↑ Through VPN</div><div class="big num" style="font-size:26px">${fmtRate(st.up_mbps || 0)}</div><div class="small muted">${fmtBytes(st.tx)} total</div></div></div>` : ""}
    <div class="section"><div class="list">
      <div class="row"><div class="body">Connected</div>${sw("v:enabled", v.enabled)}</div>
      ${v.kind !== "builtin" ? `<div class="row"><div class="body"><div class="title">Kill switch</div><div class="subtitle">No internet if the VPN drops</div></div>${sw("v:kill_switch", v.kill_switch)}</div>
      <div class="row"><div class="body"><div class="title">Use the VPN's DNS</div><div class="subtitle">${v.dns.length ? esc(v.dns.join(", ")) : "Config has no DNS"}</div></div>${sw("v:use_vpn_dns", v.use_vpn_dns)}</div>
      <div class="row"><div class="body" style="flex:none">Server</div><div class="spacer"></div><div class="detail code small" style="overflow:hidden;text-overflow:ellipsis">${esc(v.endpoint || "—")}</div></div>` : ""}
    </div></div>
    ${gw ? `<div class="banner blue">${I.info}<div><b>One step on each device</b><span>Set the device's network to manual and use <span class="code">${esc(d.local_ip || "Home Assistant's IP")}</span> as its router/gateway (keep its own IP). A ✓ appears once its traffic reaches the tunnel.</span></div></div>` : ""}
    <div class="section"><div class="section-header">Devices using this VPN · ${assigned.size}</div><div class="list">
      ${devs.map((x) => {
        const elsewhere = x.vpn && x.vpn !== id ? others.find((o) => o.id === x.vpn)?.name : null;
        const seen = st.devices_seen?.[x.mac];
        return `<div class="row has-icon">${devIcon(x)}<div class="body"><div class="title">${esc(x.name)}</div>
          <div class="subtitle">${elsewhere ? `On ${esc(elsewhere)}` : esc(x.ip || "")}${assigned.has(x.mac) && gw ? (seen ? ` · <span style="color:var(--green)">✓ routed</span>` : ` · <span style="color:var(--orange)">waiting for gateway change</span>`) : ""}</div></div>
          ${sw(`vd:${x.mac}`, assigned.has(x.mac))}</div>`;
      }).join("")}
    </div><div class="section-footer">A device can use one VPN at a time; switching it here moves it from any other VPN.</div></div>
    <div class="section"><div class="list">${v.kind !== "builtin" ? `<button class="row tap action" data-vact="edit"><div class="body">Edit connection…</div></button>` : ""}
      <button class="row tap destructive" data-vact="delete">Remove VPN</button></div></div>`, { back: { label: "VPNs", go: openVPNs } });
  const body = $(".sheet-body");
  body.onchange = async (e) => {
    const k = e.target.dataset.sw || "";
    try {
      if (k.startsWith("v:")) { await api(`vpns/${id}`, { method: "PATCH", body: { name: v.name, location: v.location, kind: v.kind, enabled: v.enabled, kill_switch: v.kill_switch, use_vpn_dns: v.use_vpn_dns, country: v.country, [k.slice(2)]: e.target.checked } }); }
      else if (k.startsWith("vd:")) {
        e.target.checked ? assigned.add(k.slice(3)) : assigned.delete(k.slice(3));
        await api(`vpns/${id}/devices`, { method: "PUT", body: { macs: [...assigned] } });
        toast(e.target.checked ? "Routed through " + v.name : "Back on normal internet");
      }
      refreshDevices(); setTimeout(() => { if ($(".sheet.show")) openVPN(id); }, 600);
    } catch (err) { toast("Update failed"); }
  };
  body.onclick = async (e) => {
    const a = e.target.closest("[data-vact]"); if (!a) return;
    if (a.dataset.vact === "edit") openVPNForm(v);
    if (a.dataset.vact === "delete") {
      const ok = await actionSheet(`Remove ${v.name}? Its devices go back to the normal internet.`, [{ label: "Remove VPN", destructive: true, value: 1 }]);
      if (ok) { await api(`vpns/${id}`, { method: "DELETE" }); toast("VPN removed"); refreshDevices(); openVPNs(); }
    }
  };
}
function openVPNForm(v = null) {
  const locs = S.vpn.locations;
  const f = { name: v?.name || "", location: v?.location || (locs.find((l) => l.available && l.id !== "builtin") || locs.find((l) => l.available))?.id,
    kind: v?.kind && v.kind !== "builtin" ? v.kind : "wireguard", username: v?.username || "", country: v?.country || "",
    kill_switch: v ? v.kill_switch : true, use_vpn_dns: v ? v.use_vpn_dns : true, dns: (v?.dns || []).join(", ") };
  const draw = () => {
    const builtin = f.location === "builtin";
    openSheet(v ? "Edit VPN" : "Add VPN", `
      <div class="section" style="margin-top:12px"><div class="list">
        <div class="row"><div class="body" style="flex:none">Name</div><input type="text" id="vf-name" value="${esc(f.name)}" placeholder="e.g. Surfshark UK"></div>
        <div class="row"><div class="body" style="flex:none">Label</div><input type="text" id="vf-country" value="${esc(f.country)}" placeholder="🇬🇧 London (optional)"></div>
      </div></div>
      <div class="section"><div class="section-header">Runs on</div><div class="list">${locs.map((l) => `<button class="row tap" data-loc="${l.id}" ${l.available ? "" : "disabled style='opacity:.45'"}>
        <div class="body"><div class="title">${esc(l.label)}</div><div class="subtitle" style="white-space:normal">${esc(l.note)}</div></div>
        ${f.location === l.id ? `<span style="color:var(--blue)">${I.check.replace("<svg", '<svg width="22" height="22"')}</span>` : ""}</button>`).join("")}</div></div>
      ${builtin ? `<div class="section-footer" style="margin:-20px 16px 30px">Set up the VPN itself in the Cudy app or web page (VPN client). Sentinel then switches devices on and off for it.</div>` : `
      <div class="segmented"><button data-kind="wireguard" class="${f.kind === "wireguard" ? "on" : ""}">WireGuard</button><button data-kind="openvpn" class="${f.kind === "openvpn" ? "on" : ""}">OpenVPN</button></div>
      <div class="section"><div class="section-header">Configuration file <button data-vact="file">Choose file…</button></div>
        <div class="list"><textarea id="vf-config" rows="9" placeholder="${v ? "Leave empty to keep the current config" : f.kind === "wireguard" ? "[Interface]&#10;PrivateKey = …&#10;Address = …&#10;&#10;[Peer]&#10;PublicKey = …&#10;Endpoint = …" : "Paste your .ovpn file"}"></textarea></div>
        <input type="file" id="vf-file" accept=".conf,.ovpn,.txt" class="hidden">
        <div class="section-footer">${f.kind === "wireguard" ? "Download a WireGuard config from your VPN provider's website (Surfshark, Proton, Mullvad, NordVPN via NordLynx, your own server…)." : "Download an OpenVPN (.ovpn) file from your provider. Use the service credentials, not your website login, if they differ."}</div></div>
      ${f.kind === "openvpn" ? `<div class="section"><div class="section-header">Sign in</div><div class="list">
        <div class="row"><div class="body" style="flex:none">Username</div><input type="text" id="vf-user" value="${esc(f.username)}" autocapitalize="off" autocorrect="off"></div>
        <div class="row"><div class="body" style="flex:none">Password</div><input type="password" id="vf-pass" placeholder="${v?.has_password ? "Unchanged" : ""}" style="text-align:right;border:0;background:none;outline:none;flex:1;color:var(--label2)"></div></div></div>` : ""}
      <div class="section"><div class="list">
        <div class="row"><div class="body"><div class="title">Kill switch</div><div class="subtitle">Block internet if the VPN drops</div></div>${sw("f:kill_switch", f.kill_switch)}</div>
        <div class="row"><div class="body"><div class="title">Use the VPN's DNS</div><div class="subtitle">Ad blocking still applies</div></div>${sw("f:use_vpn_dns", f.use_vpn_dns)}</div>
        <div class="row"><div class="body" style="flex:none">DNS override</div><input type="text" id="vf-dns" value="${esc(f.dns)}" placeholder="optional, e.g. 10.2.0.1"></div>
      </div></div>`}
      <div style="margin:0 16px 30px"><button class="btn" data-vact="save">${v ? "Save" : "Add VPN"}</button></div>`, { back: v ? { label: v.name, go: () => openVPN(v.id) } : { label: "VPNs", go: openVPNs } });
    const body = $(".sheet-body");
    const keep = () => { f.name = $("#vf-name").value; f.country = $("#vf-country").value; if ($("#vf-user")) f.username = $("#vf-user").value; if ($("#vf-dns")) f.dns = $("#vf-dns").value;
      if ($("#vf-config")) f.config = $("#vf-config").value; };
    if (f.config && $("#vf-config")) $("#vf-config").value = f.config;
    body.onchange = (e) => {
      const k = e.target.dataset.sw; if (k?.startsWith("f:")) f[k.slice(2)] = e.target.checked;
      if (e.target.id === "vf-file" && e.target.files[0]) {
        const file = e.target.files[0]; file.text().then((t) => { $("#vf-config").value = t; if (!$("#vf-name").value) $("#vf-name").value = file.name.replace(/\.(conf|ovpn|txt)$/i, "");
          if (/\.ovpn$/i.test(file.name) && f.kind !== "openvpn") { keep(); f.kind = "openvpn"; f.config = t; draw(); } });
      }
    };
    body.onclick = async (e) => {
      const loc = e.target.closest("[data-loc]"); if (loc && !loc.disabled) { keep(); f.location = loc.dataset.loc; return draw(); }
      const kd = e.target.closest("[data-kind]"); if (kd) { keep(); f.kind = kd.dataset.kind; return draw(); }
      const a = e.target.closest("[data-vact]"); if (!a) return;
      if (a.dataset.vact === "file") $("#vf-file").click();
      if (a.dataset.vact === "save") {
        keep();
        const payload = { name: f.name, location: f.location, kind: f.kind, kill_switch: f.kill_switch, use_vpn_dns: f.use_vpn_dns, country: f.country, dns: f.dns };
        if (f.config && f.config.trim()) payload.config = f.config;
        if (f.kind === "openvpn") { payload.username = f.username; const pw = $("#vf-pass")?.value; if (pw) payload.password = pw; }
        a.disabled = true; a.textContent = "Connecting…";
        try {
          const r = await fetch(v ? `api/vpns/${v.id}` : "api/vpns", { method: v ? "PATCH" : "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload) });
          const j = await r.json();
          if (!r.ok) { toast(j.error || "Couldn't save"); a.disabled = false; a.textContent = v ? "Save" : "Add VPN"; return; }
          toast(v ? "VPN updated" : `${j.name} added`); openVPN(j.id);
        } catch (err) { toast("Couldn't save"); a.disabled = false; }
      }
    };
  };
  draw();
}

// ---------------------------------------------------------------- router login
async function openRouterForm(i = null) {
  openSheet("Router", `<div class="skeleton" style="margin-top:20px"></div>`);
  let info;
  try { info = await api("routers"); } catch (e) { toast("Can't load routers"); return; }
  const saved = i != null && i < info.routers.length ? info.routers[i] : null;
  const live = i != null ? S.ov?.routers?.[i] : null;
  const f = { type: saved?.type || (live?.kind === "openwrt_ssh" ? "openwrt_ssh" : "cudy_stock"), name: saved?.name || live?.name || "Main router",
    host: saved?.host || live?.host || info.suggested_host, username: saved?.username || "", password: "", result: null, busy: false };
  const draw = () => {
    const ow = f.type === "openwrt_ssh";
    const r = f.result;
    openSheet(saved ? saved.name : "Connect router", `
      <div class="dev-hero"><div class="icon-sq xl" style="background:${r?.ok ? "var(--green)" : "var(--blue)"}">${I.router}</div>
        <h2>${r?.ok ? "Connected" : saved ? "Router login" : "Sign in to your Cudy"}</h2>
        <div class="muted small" style="padding:0 24px">${ow ? "Uses SSH to the router running OpenWrt." : "Use the same address and admin password you use for the Cudy web page."}</div></div>
      ${r && !r.ok ? `<div class="banner" style="background:color-mix(in srgb, var(--red) 14%, var(--card))">${I.warn.replace("<svg", '<svg style="color:var(--red)"')}<div><b>${r.kind === "auth" ? "Wrong username or password" : r.kind === "timeout" ? "Router is slow to answer" : "Can't reach the router"}</b><span>${esc(r.error)}</span>
        ${r.kind !== "auth" ? `<div class="small muted" style="margin-top:6px">Your router is usually at <span class="code">${esc(info.suggested_host)}</span>. Home Assistant and the router must be on the same network.</div>` : ""}</div></div>` : ""}
      ${r?.ok ? `<div class="banner blue">${I.check}<div><b>${esc(r.model || "Cudy router")}</b><span>${r.devices} devices found. Data will appear on the Overview in a few seconds.</span></div></div>` : ""}
      <div class="segmented"><button data-rtype="cudy_stock" class="${!ow ? "on" : ""}">Cudy firmware</button><button data-rtype="openwrt_ssh" class="${ow ? "on" : ""}">OpenWrt (SSH)</button></div>
      <div class="section"><div class="list">
        <div class="row"><div class="body" style="flex:none">Name</div><input type="text" id="rf-name" value="${esc(f.name)}"></div>
        <div class="row"><div class="body" style="flex:none">Address</div><input type="text" id="rf-host" value="${esc(f.host)}" autocapitalize="off" autocorrect="off" inputmode="url"></div>
        <div class="row"><div class="body" style="flex:none">Username</div><input type="text" id="rf-user" value="${esc(f.username)}" placeholder="${ow ? "root" : "admin"}" autocapitalize="off" autocorrect="off"></div>
        <div class="row"><div class="body" style="flex:none">Password</div><input type="password" id="rf-pass" value="${esc(f.password)}" placeholder="${saved?.has_password ? "Saved · type to change" : "Required"}" style="text-align:right;border:0;background:none;outline:none;flex:1;min-width:0;width:0;color:var(--label2)">
          <button class="btn sm tinted" data-ract="show" style="padding:4px 10px;font-size:13px;flex:none">Show</button></div>
      </div><div class="section-footer">${ow ? "Address is usually 192.168.1.1 on OpenWrt. Username root." : `Your network's router appears to be at ${esc(info.suggested_host)}. Username is normally admin.`} The password is stored only inside the add-on.</div></div>
      <div style="margin:0 16px 12px"><button class="btn" data-ract="save" ${f.busy ? "disabled" : ""}>${f.busy ? "Signing in…" : r?.ok ? "Done" : "Sign in"}</button></div>
      ${r && !r.ok && r.kind !== "auth" ? `<div style="margin:0 16px 12px"><button class="btn tinted" data-ract="force">Save anyway and keep retrying</button></div>` : ""}
      ${saved ? `<div class="section" style="margin-top:20px"><div class="list"><button class="row tap destructive" data-ract="delete">Remove this router</button></div></div>` : ""}`);
    const body = $(".sheet-body");
    const keep = () => { f.name = $("#rf-name").value; f.host = $("#rf-host").value; f.username = $("#rf-user").value; f.password = $("#rf-pass").value; };
    body.onclick = async (e) => {
      const t = e.target.closest("[data-rtype]"); if (t) { keep(); f.type = t.dataset.rtype; if (f.type === "openwrt_ssh" && /^https?:\/\//.test(f.host)) f.host = f.host.replace(/^https?:\/\//, ""); return draw(); }
      const a = e.target.closest("[data-ract]"); if (!a) return;
      if (a.dataset.ract === "show") { const p = $("#rf-pass"); p.type = p.type === "password" ? "text" : "password"; a.textContent = p.type === "password" ? "Show" : "Hide"; return; }
      if (a.dataset.ract === "delete") {
        const ok = await actionSheet(`Remove ${saved.name}? Sentinel stops monitoring it.`, [{ label: "Remove router", destructive: true, value: 1 }]);
        if (ok) { await api(`routers/${i}`, { method: "DELETE" }); toast("Router removed"); closeSheet(); refresh(); }
        return;
      }
      if (a.dataset.ract === "save" && f.result?.ok) { closeSheet(); return refresh(); }
      keep();
      if (!f.password && !saved?.has_password) { toast("Enter the router password"); $("#rf-pass").focus(); return; }
      f.busy = true; draw();
      const payload = { name: f.name, host: f.host, username: f.username, password: f.password, type: f.type, save_anyway: a.dataset.ract === "force" };
      try {
        const res = await fetch(saved ? `api/routers/${i}` : "api/routers", { method: saved ? "PUT" : "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload) });
        f.result = await res.json().catch(() => ({ ok: false, error: `HTTP ${res.status}` }));
        if (a.dataset.ract === "force" && res.ok) { toast("Saved - Sentinel will keep trying"); f.busy = false; closeSheet(); return refresh(); }
      } catch (err) { f.result = { ok: false, kind: "network", error: "Couldn't reach Cudy Sentinel" }; }
      f.busy = false; draw();
      if (f.result.ok) { toast("Signed in"); setTimeout(() => { refreshOverview(); refreshDevices(); }, 3000); }
    };
  };
  draw();
}


// ---------------------------------------------------------------- direct link & Face ID
async function openAccess() {
  openSheet("Direct link", `<div class="skeleton" style="margin-top:20px"></div>`);
  let a;
  try { a = await api("access"); } catch (e) { return toast("Couldn't load"); }
  const lockOpts = [[5, "5 minutes"], [15, "15 minutes"], [60, "1 hour"], [1440, "1 day"], [0, "Only when I sign out"]];
  openSheet("Direct link", `
    <div class="dev-hero"><div class="icon-sq xl" style="background:${a.enabled ? "var(--green)" : "var(--gray)"}">${I.faceid}</div>
      <h2>${a.enabled ? "Direct link is on" : "Open Sentinel from anywhere at home"}</h2>
      <div class="muted small" style="padding:0 22px">A private https link for your iPhone. Sign in with a simple password, then just Face ID.</div></div>
    ${a.enabled ? `<div class="section"><div class="section-header">Your link</div><div class="list">
      <div class="row"><div class="body code" style="font-size:15px;overflow:hidden;text-overflow:ellipsis">${esc(a.secure_url)}</div><button class="btn sm tinted" data-acc="copy">Copy</button></div>
      ${a.ip_url ? `<div class="row"><div class="body"><div class="subtitle">Backup (password only)</div><div class="code small">${esc(a.ip_url)}</div></div></div>` : ""}
    </div><div class="section-footer">Works on your home Wi-Fi when your iPhone uses Sentinel's DNS shield. Face ID needs the name, not the IP.</div></div>
    <div class="section"><div class="section-header">Set up your iPhone · once</div><div class="list">
      <button class="row has-icon tap" data-acc="setup"><div class="icon-sq" style="background:var(--blue)">${I.lock}</div><div class="body"><div class="title">Install the security profile</div>
        <div class="subtitle">Opens step-by-step setup in Safari</div></div>${I.chev}</button>
    </div><div class="section-footer">${a.tls.external ? "Using your own certificate - nothing to install." : `Fingerprint ${esc((a.tls.fingerprint || "").slice(0, 23))}…`}</div></div>
    <div class="section"><div class="section-header">Face ID</div><div class="list">
      ${a.passkeys.map((p) => `<div class="row has-icon"><div class="icon-sq" style="background:var(--green)">${I.faceid}</div><div class="body"><div class="title">${esc(p.name)}</div>
        <div class="subtitle">Added ${new Date(p.created * 1000).toLocaleDateString()}${p.last_used ? ` · used ${ago(p.last_used)}` : ""}</div></div><button class="btn sm red" data-acc-rm="${esc(p.id)}">Remove</button></div>`).join("")
        || `<div class="row"><div class="body muted" style="white-space:normal">No devices yet. Open your link on your iPhone, sign in with the password and tap <b>Turn on Face ID</b>.</div></div>`}
      ${a.this_device_on_link ? `<button class="row tap action" data-acc="addpk"><div class="body">Turn on Face ID for this device</div></button>` : ""}
    </div></div>
    <div class="section"><div class="section-header">Security</div><div class="list">
      <div class="row"><div class="body">Lock after</div><select class="inline" id="acc-lock">${lockOpts.map(([v, l]) => `<option value="${v}" ${+a.lock_after_minutes === v ? "selected" : ""}>${l}</option>`).join("")}</select>${I.chev}</div>
      <button class="row tap action" data-acc="pw"><div class="body">Change password</div></button>
      <button class="row tap action" data-acc="signout"><div class="body">Sign out all devices${a.sessions ? ` (${a.sessions})` : ""}</div></button>
      <button class="row tap destructive" data-acc="off">Turn off direct link</button>
    </div><div class="section-footer">Opening Sentinel from the Home Assistant app never needs this password. Never port-forward the link to the internet.</div></div>`
    : `<div class="section"><div class="section-header">Choose a password</div><div class="list">
      <div class="row"><input type="password" id="acc-pw" placeholder="Simple password (4+ characters)" style="text-align:left;flex:1;border:0;background:none;outline:none;color:var(--label);padding:12px 0" autocomplete="new-password"></div>
      </div><div class="section-footer">You'll type it once on each device, then use Face ID.</div></div>
      <div style="margin:0 16px 30px"><button class="btn" data-acc="enable">Turn on direct link</button></div>`}`);
  const body = $(".sheet-body");
  body.onchange = async (e) => { if (e.target.id === "acc-lock") { await api("access", { method: "PUT", body: { lock_after_minutes: +e.target.value } }); toast("Saved"); } };
  body.onclick = async (e) => {
    const rm = e.target.closest("[data-acc-rm]");
    if (rm) { const ok = await actionSheet("Remove Face ID for this device? It will need the password next time.", [{ label: "Remove", destructive: true, value: 1 }]); if (ok) { await api(`access/passkeys/${encodeURIComponent(rm.dataset.accRm)}`, { method: "DELETE" }); openAccess(); } return; }
    const b = e.target.closest("[data-acc]"); if (!b) return;
    const act = b.dataset.acc;
    if (act === "copy") { try { await navigator.clipboard.writeText(a.secure_url); toast("Link copied"); } catch (err) { toast(a.secure_url); } }
    else if (act === "setup") { window.open(a.setup_url || "/setup", "_blank"); }
    else if (act === "enable" || act === "pw") {
      let pw = $("#acc-pw")?.value;
      if (act === "pw") { const r = await promptPassword(); if (!r) return; pw = r; }
      if (!pw || pw.length < 4) return toast("Use at least 4 characters");
      const r = await fetch("api/access", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ password: pw }) });
      if (!r.ok) return toast((await r.json()).error || "Couldn't save");
      toast(act === "enable" ? "Direct link is on" : "Password changed"); openAccess();
    } else if (act === "signout") { await api("access/signout-all", { method: "POST" }); toast("Signed out everywhere"); openAccess(); }
    else if (act === "off") { const ok = await actionSheet("Turn off the direct link? Everyone using it is signed out.", [{ label: "Turn off", destructive: true, value: 1 }]); if (ok) { await api("access", { method: "PUT", body: { disable: true } }); openAccess(); } }
    else if (act === "addpk") { location.href = "/login?enroll=1"; }
  };
}
function promptPassword() {
  return new Promise((resolve) => {
    const wrap = document.createElement("div");
    wrap.innerHTML = `<div class="backdrop top show"></div><div class="actionsheet show"><div class="group"><div class="head">New password</div>
      <div style="padding:8px 16px 14px"><input type="password" id="np" autocomplete="new-password" style="width:100%;border:0;border-radius:10px;padding:12px;background:var(--fill);color:var(--label);font-size:17px;outline:none"></div>
      <button data-ok="1">Save</button></div><div class="group"><button class="cancel">Cancel</button></div></div>`;
    document.body.appendChild(wrap); setTimeout(() => $("#np")?.focus(), 50);
    wrap.onclick = (e) => { if (e.target.closest("[data-ok]")) { const v = $("#np").value; wrap.remove(); resolve(v); } else if (e.target.closest(".cancel") || e.target.classList.contains("backdrop")) { wrap.remove(); resolve(null); } };
  });
}

// ---------------------------------------------------------------- block rules
const DAY_NAMES = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
async function loadRules() { S.rules = await api("rules"); return S.rules; }
function daysText(days) {
  const d = [...days].sort();
  if (d.length === 7) return "Every day";
  if (d.join() === "0,1,2,3,4") return "Weekdays";
  if (d.join() === "5,6") return "Weekends";
  return d.map((i) => DAY_NAMES[i]).join(", ");
}
function ruleSummary(r) {
  const when = r.schedule.always ? "Always" : `${r.schedule.start}–${r.schedule.end} · ${daysText(r.schedule.days)}`;
  const who = r.all_devices || !r.macs.length ? "All devices" : r.macs.length === 1 ? (S.devices.find((d) => d.mac === r.macs[0])?.name || "1 device") : `${r.macs.length} devices`;
  return `${when} · ${who}`;
}
function groupIcons(ids) {
  const g = Object.fromEntries((S.rules?.groups || []).map((x) => [x.id, x]));
  return ids.slice(0, 3).map((id) => `<span style="font-size:20px;line-height:1">${esc(g[id]?.icon || "🚫")}</span>`).join("");
}
function ruleRow(r) {
  const state = !r.enabled ? `<span class="pill">Off</span>` : r.active ? `<span class="pill red">Blocking now</span>` : `<span class="pill blue">Scheduled</span>`;
  return `<button class="row tap" data-rule="${r.id}"><div style="display:flex;gap:2px;min-width:32px">${groupIcons(r.groups)}</div>
    <div class="body"><div class="title">${esc(r.name)}</div><div class="subtitle" style="white-space:normal">${esc(ruleSummary(r))}</div></div>${state}${I.chev}</button>`;
}
function rulesSection() {
  const R = S.rules; if (!R) return "";
  return `<div class="section"><div class="section-header">Block rules <button data-groups="1">Apps &amp; sites</button></div><div class="list">
    ${R.rules.map(ruleRow).join("")}
    <button class="row tap action" data-newrule="1"><div class="body">New block rule…</div></button>
  </div><div class="section-footer">Block apps like WhatsApp, Facebook or TikTok on chosen devices, always or at set times. Tap any lookup below to add it to an app or a rule.</div></div>`;
}

async function openRuleForm(rule = null, preset = {}) {
  const R = await loadRules();
  if (!S.devices.length) await refreshDevices();
  const f = rule ? JSON.parse(JSON.stringify(rule)) : { name: "", groups: preset.groups || [], macs: preset.macs || [], all_devices: !(preset.macs || []).length,
    schedule: { always: false, start: "21:00", end: "06:00", days: [0, 1, 2, 3, 4, 5, 6] }, enabled: true };
  const back = preset.back;
  const draw = () => {
    const sc = f.schedule;
    const devs = S.devices.slice().sort((a, b) => (f.macs.includes(b.mac) - f.macs.includes(a.mac)) || a.name.localeCompare(b.name));
    openSheet(rule ? "Edit rule" : "New block rule", `
      <div class="section" style="margin-top:12px"><div class="section-header">Block these</div>
        <div class="card" style="margin:0"><div class="chips">${R.groups.map((g) => `<button class="chip ${f.groups.includes(g.id) ? "on" : ""}" data-g="${g.id}">${esc(g.icon)} ${esc(g.name)}</button>`).join("")}
          <button class="chip" data-g-new="1">＋ New…</button></div></div></div>
      <div class="section"><div class="section-header">On these devices</div><div class="list">
        <div class="row"><div class="body">All devices</div>${sw("r:all", f.all_devices)}</div>
        ${f.all_devices ? "" : devs.map((x) => `<div class="row has-icon">${devIcon(x)}<div class="body"><div class="title">${esc(x.name)}</div><div class="subtitle">${esc(x.ip || "")}</div></div>${sw(`r:dev:${x.mac}`, f.macs.includes(x.mac))}</div>`).join("")}
      </div></div>
      <div class="section"><div class="section-header">When</div>
        <div class="segmented" style="margin:0 0 8px"><button data-when="always" class="${sc.always ? "on" : ""}">Always</button><button data-when="sched" class="${sc.always ? "" : "on"}">At set times</button></div>
        ${sc.always ? "" : `<div class="list">
          <div class="row"><div class="body">From</div><input type="time" id="r-start" value="${esc(sc.start)}"></div>
          <div class="row"><div class="body">Until</div><input type="time" id="r-end" value="${esc(sc.end)}"></div>
          <div class="row"><div class="daychips">${DAYS.map((l, i) => `<button class="chip ${sc.days.includes(i) ? "on" : ""}" data-rday="${i}">${l}</button>`).join("")}</div></div>
        </div><div class="section-footer">Overnight works too, e.g. 21:00 until 06:00.</div>`}
      </div>
      <div class="section"><div class="list">
        <div class="row"><div class="body" style="flex:none">Name</div><input type="text" id="r-name" value="${esc(f.name)}" placeholder="Optional, e.g. School night"></div>
        <div class="row"><div class="body">Rule on</div>${sw("r:enabled", f.enabled)}</div>
        <div class="row"><div class="body"><div class="title">Alert me when someone tries</div><div class="subtitle">At most once every 30 min per device</div></div>${sw("r:notify", !!f.notify)}</div>
        <div class="row"><div class="body"><div class="title">Apply straight away</div><div class="subtitle">Closes the devices' open app connections when the block starts, so apps like WhatsApp can't stay connected</div></div>${sw("r:kick", f.kick !== false)}</div>
      </div></div>
      <div style="margin:0 16px 14px"><button class="btn" data-rsave="1">${rule ? "Save" : "Create rule"}</button></div>
      ${rule ? `<div class="section"><div class="list"><button class="row tap destructive" data-rdel="1">Delete rule</button></div></div>` : ""}
      <div class="section-footer" style="margin:0 32px 30px">Apps notice the block the next time they connect, usually within a minute.</div>`,
      back ? { back } : {});
    const body = $(".sheet-body");
    const keep = () => { f.name = $("#r-name")?.value || ""; if ($("#r-start")) { sc.start = $("#r-start").value; sc.end = $("#r-end").value; } };
    body.onchange = (e) => {
      const k = e.target.dataset.sw || "";
      keep();
      if (k === "r:all") { f.all_devices = e.target.checked; draw(); }
      else if (k.startsWith("r:dev:")) { const m = k.slice(6); f.macs = e.target.checked ? [...new Set([...f.macs, m])] : f.macs.filter((x) => x !== m); }
      else if (k === "r:enabled") f.enabled = e.target.checked;
      else if (k === "r:notify") f.notify = e.target.checked;
      else if (k === "r:kick") f.kick = e.target.checked;
    };
    body.onclick = async (e) => {
      const g = e.target.closest("[data-g]");
      if (g) { keep(); const id = g.dataset.g; f.groups = f.groups.includes(id) ? f.groups.filter((x) => x !== id) : [...f.groups, id]; g.classList.toggle("on"); return; }
      if (e.target.closest("[data-g-new]")) { keep(); const name = await askText("Name of the app or site", "e.g. Fortnite"); if (!name) return;
        const dom = await askText(`A website or domain for ${name}`, "e.g. fortnite.com"); if (!dom) return;
        try { const ng = await api("groups", { method: "POST", body: { name, domains: [dom], icon: "🚫" } }); R.groups.push(ng); f.groups.push(ng.id); draw(); } catch (err) { toast("Couldn't add that"); } return; }
      const w = e.target.closest("[data-when]"); if (w) { keep(); sc.always = w.dataset.when === "always"; return draw(); }
      const d = e.target.closest("[data-rday]"); if (d) { keep(); const i = +d.dataset.rday; sc.days = sc.days.includes(i) ? sc.days.filter((x) => x !== i) : [...sc.days, i].sort(); d.classList.toggle("on"); return; }
      if (e.target.closest("[data-rdel]")) { const ok = await actionSheet(`Delete "${rule.name}"?`, [{ label: "Delete rule", destructive: true, value: 1 }]); if (!ok) return;
        await api(`rules/${rule.id}`, { method: "DELETE" }); toast("Rule deleted"); await loadRules(); closeSheet(); if (S.tab === "shield") render(); return; }
      if (e.target.closest("[data-rsave]")) {
        keep();
        if (!f.groups.length) return toast("Pick at least one app or site");
        if (!f.all_devices && !f.macs.length) return toast("Pick at least one device");
        if (!sc.always && !sc.days.length) return toast("Pick at least one day");
        const btn = e.target.closest("[data-rsave]"); btn.disabled = true; btn.textContent = "Saving…";
        let j;
        try { j = await api(rule ? `rules/${rule.id}` : "rules", { method: rule ? "PUT" : "POST", body: f }); }
        catch (err) { let m = err.message; try { m = JSON.parse(m).error; } catch (x) { /* */ } btn.disabled = false; btn.textContent = rule ? "Save" : "Create rule"; return toast(m === "auth" ? "Signed out - sign in again" : (m || "Couldn't save the rule")); }
        await loadRules();
        const notes = [];
        if (j.reconnected?.length) notes.push(`${j.reconnected.join(", ")} reconnecting for a few seconds so the block takes effect`);
        if (j.not_using_dns?.length) notes.push(`${j.not_using_dns.join(", ")} isn't using Sentinel for lookups, so the block can't reach it yet - see its device page`);
        toast(j.active ? `${j.name}: blocking now` : `${j.name} saved - starts ${j.schedule.start}`);
        if (notes.length) setTimeout(() => toast(notes.join(". ")), 2600);
        if (back) back.go(); else { closeSheet(); if (S.tab === "shield") render(); }
        if (S.tab === "shield" && S.tseg === "shield") refreshDNS();
      }
    };
  };
  draw();
}

async function openGroups() {
  const R = await loadRules();
  openSheet("Apps & sites", `
    <div class="section" style="margin-top:12px"><div class="list">${R.groups.map((g) => `<button class="row tap" data-grp="${g.id}">
      <span style="font-size:24px;width:32px;text-align:center">${esc(g.icon)}</span><div class="body"><div class="title">${esc(g.name)}</div>
      <div class="subtitle">${g.domains.length} domain${g.domains.length === 1 ? "" : "s"}${g.builtin ? "" : " · yours"}</div></div>${I.chev}</button>`).join("")}
      <button class="row tap action" data-grp-new="1"><div class="body">New app or site…</div></button></div>
    <div class="section-footer">Each one is a list of domains the app uses. Add more from any lookup in the Shield or Activity log.</div></div>`);
  $(".sheet-body").onclick = async (e) => {
    const r = e.target.closest("[data-grp]"); if (r) return openGroup(r.dataset.grp);
    if (e.target.closest("[data-grp-new]")) { const name = await askText("Name", "e.g. Fortnite"); if (!name) return;
      const g = await api("groups", { method: "POST", body: { name, domains: [], icon: "🚫" } }); openGroup(g.id); }
  };
}
async function openGroup(gid) {
  const R = await loadRules();
  const g = R.groups.find((x) => x.id === gid); if (!g) return openGroups();
  openSheet(g.name, `
    <div class="dev-hero"><div style="font-size:64px">${esc(g.icon)}</div><h2>${esc(g.name)}</h2><div class="muted small">${g.domains.length} domains · subdomains included</div></div>
    <div class="section"><div class="section-header">Domains <button data-gadd="1">Add</button></div><div class="list">
      ${g.domains.map((d) => `<div class="row"><div class="body code" style="font-size:15px">${esc(d)}</div><button class="btn sm tinted" data-grm="${esc(d)}">Remove</button></div>`).join("") || `<div class="row"><div class="body muted">No domains yet</div></div>`}
    </div></div>
    <div style="margin:0 16px 14px"><button class="btn" data-gblock="1">Block ${esc(g.name)} on a schedule…</button></div>
    <div class="section"><div class="list"><button class="row tap action" data-gren="1"><div class="body">Rename</div></button>
      ${g.builtin ? "" : `<button class="row tap destructive" data-gdel="1">Delete</button>`}</div></div>`, { back: { label: "Apps & sites", go: openGroups } });
  $(".sheet-body").onclick = async (e) => {
    const rm = e.target.closest("[data-grm]");
    if (rm) { await api(`groups/${gid}`, { method: "PUT", body: { ...g, domains: g.domains.filter((d) => d !== rm.dataset.grm) } }); return openGroup(gid); }
    if (e.target.closest("[data-gadd]")) { const d = await askText(`Add a domain to ${g.name}`, "example.com"); if (!d) return;
      try { await api(`groups/${gid}/domains`, { method: "POST", body: { domain: d } }); } catch (err) { toast("That doesn't look like a domain"); } return openGroup(gid); }
    if (e.target.closest("[data-gren]")) { const n = await askText("New name", g.name); if (n) { await api(`groups/${gid}`, { method: "PUT", body: { ...g, name: n } }); openGroup(gid); } return; }
    if (e.target.closest("[data-gdel]")) { const ok = await actionSheet(`Delete ${g.name}? It's removed from any rules.`, [{ label: "Delete", destructive: true, value: 1 }]); if (ok) { await api(`groups/${gid}`, { method: "DELETE" }); openGroups(); } return; }
    if (e.target.closest("[data-gblock]")) openRuleForm(null, { groups: [gid], back: { label: g.name, go: () => openGroup(gid) } });
  };
}
function askText(title, placeholder) {
  return new Promise((resolve) => {
    const wrap = document.createElement("div");
    wrap.innerHTML = `<div class="backdrop top show"></div><div class="actionsheet show"><div class="group"><div class="head">${esc(title)}</div>
      <div style="padding:8px 16px 14px"><input type="text" id="ask" placeholder="${esc(placeholder)}" autocapitalize="off" autocorrect="off" style="width:100%;border:0;border-radius:10px;padding:12px;background:var(--fill);color:var(--label);font-size:17px;outline:none"></div>
      <button data-ok="1">OK</button></div><div class="group"><button class="cancel">Cancel</button></div></div>`;
    document.body.appendChild(wrap); setTimeout(() => $("#ask")?.focus(), 50);
    const done = (v) => { wrap.remove(); resolve(v); };
    wrap.querySelector("#ask").onkeydown = (e) => { if (e.key === "Enter") done(e.target.value.trim()); };
    wrap.onclick = (e) => { if (e.target.closest("[data-ok]")) done($("#ask").value.trim()); else if (e.target.closest(".cancel") || e.target.classList.contains("backdrop")) done(null); };
  });
}
async function addDomainToGroup(domain) {
  const R = await loadRules();
  let sug = { site: domain, group: null };
  try { sug = await api(`suggest-site?domain=${encodeURIComponent(domain)}`); } catch (e) { /* */ }
  const scope = sug.site !== domain ? await actionSheet(`Add which part of ${domain}?`, [
    { label: `All of ${sug.site}`, value: sug.site }, { label: `Only ${domain}`, value: domain }]) : domain;
  if (!scope) return;
  const choice = await actionSheet(`Add ${scope} to…`, [...R.groups.map((g) => ({ label: `${g.icon} ${g.name}`, value: g.id })), { label: "＋ New app or site…", value: "__new" }]);
  if (!choice) return;
  let gid = choice;
  if (choice === "__new") {
    const name = await askText("Name it", sug.site.split(".")[0].replace(/^./, (c) => c.toUpperCase())); if (!name) return;
    gid = (await api("groups", { method: "POST", body: { name, domains: [scope], icon: "🚫" } })).id;
  } else await api(`groups/${gid}/domains`, { method: "POST", body: { domain: scope } });
  const g = (await loadRules()).groups.find((x) => x.id === gid);
  const next = await actionSheet(`${scope} is now part of ${g.name}.`, [{ label: `Block ${g.name} on a schedule…`, value: "rule" }]);
  if (next === "rule") openRuleForm(null, { groups: [gid] });
}


// ---------------------------------------------------------------- blocked attempts
function attemptsText(e) {
  const top = e.reasons[0] ? e.reasons[0][0] : "Blocked";
  return `${fmtNum(e.attempts)} blocked · mostly ${top}`;
}
function blockedSection() {
  const rows = S.blockedToday || [];
  return `<div class="section"><div class="section-header">Blocked attempts today</div><div class="list">
    ${rows.slice(0, 8).map((e, i) => `<button class="row has-icon tap" data-battempt="${i}">${catIcon(e.category)}
      <div class="body"><div class="title">${esc(e.name)}</div><div class="subtitle" style="white-space:normal">${esc(attemptsText(e))}</div></div>
      <div class="detail small">${e.last ? clock(e.last) : ""}</div>${I.chev}</button>`).join("") || `<div class="row"><div class="body muted">Nothing blocked yet today</div></div>`}
  </div><div class="section-footer">Who tried to reach something blocked, and why. Kept in history for ${Math.round((S.settings?.retention_days || 730) / 365 * 10) / 10} years.</div></div>`;
}
function openAttempts(e, back) {
  openSheet(e.name, `
    <div class="dev-hero">${catIcon(e.category, "xl")}<h2>${esc(e.name)}</h2><div class="muted small">${fmtNum(e.attempts)} blocked attempts today · last at ${clock(e.last)}</div></div>
    <div class="section"><div class="section-header">Why</div><div class="list">${e.reasons.map(([r, n]) => `<div class="row"><span class="dot" style="background:var(--red)"></span><div class="body">${esc(r)}</div><div class="detail num">${fmtNum(n)}</div></div>`).join("")}</div></div>
    <div class="section"><div class="section-header">Tried to reach</div><div class="list">${e.domains.map((dm) => `<button class="row tap" data-q="${esc(dm.domain)}" data-qb="1" data-qmac="${esc(e.mac || "")}" data-qname="${esc(e.name)}">
      <div class="body"><div class="title code" style="font-size:15px">${esc(dm.domain)}</div><div class="subtitle" style="color:var(--red)">${esc(dm.reason)} · last ${clock(dm.last)}</div></div><div class="detail num">×${fmtNum(dm.count)}</div></button>`).join("")}</div></div>
    <div style="margin:0 16px 12px"><button class="btn tinted" data-att-log="1">Full blocked history for this device</button></div>
    ${e.mac ? `<div style="margin:0 16px 30px"><button class="btn tinted" data-att-dev="1">Open device</button></div>` : ""}`, back ? { back } : {});
  $(".sheet-body").onclick = (ev) => {
    const q = ev.target.closest("[data-q]"); if (q) return domainActions(q.dataset.q, true, q.dataset.qmac, q.dataset.qname);
    if (ev.target.closest("[data-att-log]")) { closeSheet(); S.logMode = "dns"; S.logMac = e.mac || ""; S.logQ = e.mac ? "" : ""; S.logDay = ""; S.logBlocked = true; S.logs = []; setTab("activity"); }
    if (ev.target.closest("[data-att-dev]")) openDevice(e.mac);
  };
}

// ---------------------------------------------------------------- appearance
function applyTheme(t) {
  try { if (t === "auto") localStorage.removeItem("cs_theme"); else localStorage.setItem("cs_theme", t); } catch (e) { /* */ }
  if (t === "light" || t === "dark") document.documentElement.setAttribute("data-theme", t); else document.documentElement.removeAttribute("data-theme");
  const dark = t === "dark" || (t !== "light" && matchMedia("(prefers-color-scheme: dark)").matches);
  document.querySelectorAll('meta[name="theme-color"]').forEach((m) => m.setAttribute("content", dark ? "#000000" : "#f2f2f7"));
  render();
}
const currentTheme = () => { try { return localStorage.getItem("cs_theme") || "auto"; } catch (e) { return "auto"; } };

// ---------------------------------------------------------------- internet health
const SPEED_SCHEDULES = [[0, "Off"], [1, "Every hour"], [3, "Every 3 hours"], [6, "Every 6 hours"], [12, "Every 12 hours"], [24, "Once a day"]];
function netCard(o) {
  const n = o.net; if (!n) return "";
  const st = n.status || {};
  const up = st.internet !== false;
  const last = n.last_speedtest;
  const ping1 = Object.entries(st.targets || {}).find(([t]) => t !== st.gateway_ip)?.[1];
  return `<div class="card tile fade-in" data-open="internet">
    <div class="card-title">${I.globe} Internet <span class="spacer"></span>${o.wan_active ? `<span class="muted small" style="text-transform:none">${esc(o.wan_active)}</span>` : ""}</div>
    <div class="hstack"><span class="status-dot" style="background:${st.internet === null || st.internet === undefined ? "var(--gray)" : up ? "var(--green)" : "var(--red)"}"></span>
      <b>${st.internet === false ? "Down" + (st.outage_since ? ` since ${clock(st.outage_since)}` : "") : st.internet ? "Online" : "Checking…"}</b>
      <span class="muted small">${ping1?.avg != null ? `· ${ping1.avg} ms` : ""}</span></div>
    ${n.running ? `<div style="margin-top:10px"><div class="small muted" data-live-speed="label">Speed test running…</div><div class="progress" style="margin-top:6px"><div data-live-speed="bar" style="width:${n.progress?.pct || 0}%"></div></div></div>`
      : last && last.ok ? `<div class="speed-pair" style="margin-top:10px"><div><div class="arrow down-c small">↓ Down</div><div class="big num" style="font-size:26px">${last.down?.toFixed(0)}<small>Mb/s</small></div></div>
        <div><div class="arrow up-c small">↑ Up</div><div class="big num" style="font-size:26px">${last.up?.toFixed(0)}<small>Mb/s</small></div></div>
        <div><div class="arrow small muted">Ping</div><div class="big num" style="font-size:26px">${last.ping?.toFixed(0)}<small>ms</small></div></div></div>
        <div class="small muted" style="margin-top:6px">Speed test ${ago(last.ts)}${last.isp ? ` · ${esc(last.isp)}` : ""}</div>`
      : `<div class="small muted" style="margin-top:8px">No speed test yet</div>`}
    <div class="hstack" style="margin-top:12px"><button class="btn sm" data-speedtest="1" ${n.running ? "disabled" : ""}>${n.running ? "Testing…" : "Run speed test"}</button>
      <button class="btn sm tinted" data-open="wan">Switch ISP</button></div>
  </div>`;
}
function iotCard(o) {
  const t = o.iot; if (!t || (!t.watched && !t.groups.length)) return "";
  const bad = t.offline;
  return `<div class="card tile fade-in" data-open="iot" style="${bad ? "box-shadow:inset 0 0 0 2px var(--red)" : ""}">
    <div class="card-title">${I.iot} Smart home watch</div>
    <div class="hstack"><div class="big num" style="font-size:28px;color:${bad ? "var(--red)" : "var(--label)"}">${bad ? `${bad} offline` : "All online"}</div></div>
    <div class="small muted" style="margin-top:4px">${t.online} online · ${t.watched} watched${t.groups.length ? ` · ${t.groups.map((g) => `${esc(g.icon)} ${esc(g.name)}${g.offline ? ` <span style="color:var(--red)">(${g.offline} offline)</span>` : ""}`).join(" · ")}` : ""}</div>
  </div>`;
}

async function openInternet() {
  openSheet("Internet", `<div class="skeleton" style="margin-top:20px"></div>`);
  let st, hist, pings, trs;
  try { [st, hist, pings, trs] = await Promise.all([api("net/status"), api("net/speedtests?days=90"), api(`net/pings?range=${S.pingRange || "24h"}`), api("net/traceroutes")]); }
  catch (e) { return toast("Couldn't load internet status"); }
  S.netStatus = st;
  const s = S.settings || {};
  const status = st.status || {};
  const ok = hist.filter((h) => h.ok);
  const last = ok[0];
  const p = st.progress || {};
  const running = st.running;
  const tgtColors = ["#0a84ff", "#30d158", "#ff9f0a", "#bf5af2"];
  openSheet("Internet", `
    <div class="dev-hero"><div class="icon-sq xl" style="background:${status.internet === false ? "var(--red)" : "var(--green)"}">${I.globe}</div>
      <h2>${status.internet === false ? "Internet is down" : status.internet ? "Internet is up" : "Checking…"}</h2>
      <div class="muted small">${Object.entries(status.targets || {}).map(([t, v]) => `${t === status.gateway_ip ? "Router" : esc(t)} ${v.avg != null ? v.avg + " ms" : "no reply"}${v.loss ? ` (${v.loss}% loss)` : ""}`).join(" · ") || "First check runs within 30 seconds"}</div></div>

    <div class="card" id="speedcard">
      <div class="card-title">${I.speed} Speed test <span class="spacer"></span><span class="muted small" style="text-transform:none">${last?.server ? esc(last.server) : "Cloudflare"}</span></div>
      <div class="gauge-num num" id="sp-num">${running ? (p.live ?? "…") : last ? last.down.toFixed(0) : "—"}<small style="font-size:20px;color:var(--label2)"> Mb/s</small></div>
      <div class="muted small" style="text-align:center;margin:4px 0 12px" id="sp-label">${running ? esc({ ping: "Measuring ping…", download: "Testing download…", upload: "Testing upload…", starting: "Starting…" }[p.phase] || "Testing…") : last ? `Download · ${ago(last.ts)}` : "Run a test to measure your line"}</div>
      <div class="progress" style="${running ? "" : "visibility:hidden"}"><div id="sp-bar" style="width:${p.pct || 0}%"></div></div>
      <div class="grid2" style="margin:14px 0 12px;grid-template-columns:1fr 1fr 1fr">
        <div><div class="small down-c">↓ Down</div><div class="num" style="font-size:20px;font-weight:700" id="sp-down">${(running ? p.down : last?.down)?.toFixed?.(1) ?? "—"}</div></div>
        <div><div class="small up-c">↑ Up</div><div class="num" style="font-size:20px;font-weight:700" id="sp-up">${(running ? p.up : last?.up)?.toFixed?.(1) ?? "—"}</div></div>
        <div><div class="small muted">Ping · jitter</div><div class="num" style="font-size:20px;font-weight:700" id="sp-ping">${(running ? p.ping : last?.ping) ?? "—"}${last?.jitter != null && !running ? `<small style="font-size:13px;color:var(--label2)"> ±${last.jitter}</small>` : ""}</div></div>
      </div>
      <button class="btn" data-speedtest="1" id="sp-btn" ${running ? "disabled" : ""}>${running ? "Testing…" : "Run speed test"}</button>
      ${last?.isp ? `<div class="small muted" style="margin-top:8px;text-align:center">${esc(last.isp)}${last.ip ? ` · ${esc(last.ip)}` : ""}</div>` : ""}
    </div>

    <div class="section"><div class="section-header">Automatic tests</div><div class="list">
      <div class="row"><div class="body">Run a speed test</div><select class="inline" id="sp-sched">${SPEED_SCHEDULES.map(([v, l]) => `<option value="${v}" ${+s.speedtest_interval_hours === v ? "selected" : ""}>${l}</option>`).join("")}</select>${I.chev}</div>
      <div class="row"><div class="body"><div class="title">Alert if download is below</div><div class="subtitle">Share of your line speed</div></div><select class="inline" id="sp-alert">${[30, 50, 70, 90].map((v) => `<option value="${v}" ${+s.speedtest_alert_pct === v ? "selected" : ""}>${v}%</option>`).join("")}</select>${I.chev}</div>
      <div class="row"><div class="body"><div class="title">Outage alerts</div><div class="subtitle">Pings the internet every 30 s</div></div>${sw("net:monitor", s.monitor_enabled !== false)}</div>
    </div><div class="section-footer">Tests run from Home Assistant through your router. Big downloads in the house at the same time lower the result.</div></div>

    ${ok.length > 1 ? `<div class="card"><div class="card-title">Speed history · ${ok.length} tests</div><canvas id="sp-chart" class="chart"></canvas>
      <div class="legend" style="margin-top:6px"><span><span class="dot" style="background:#0a84ff"></span>Download</span><span><span class="dot" style="background:#30c8c0"></span>Upload</span></div></div>` : ""}
    ${hist.length ? `<div class="section"><div class="section-header">Recent tests</div><div class="list">${hist.slice(0, 8).map((h) => `<div class="row">
      <div class="body"><div class="title num">${h.ok ? `↓ ${h.down.toFixed(1)} · ↑ ${h.up.toFixed(1)} Mb/s · ${h.ping} ms` : `<span style="color:var(--red)">Failed</span>`}</div>
      <div class="subtitle">${new Date(h.ts * 1000).toLocaleString([], { dateStyle: "medium", timeStyle: "short" })} · ${esc(h.trigger)}${h.error ? ` · ${esc(h.error)}` : ""}</div></div></div>`).join("")}</div></div>` : ""}

    <div class="card"><div class="card-title">Latency</div>
      <canvas id="ping-chart" class="chart sm"></canvas>
      <div class="legend" style="margin-top:6px">${Object.keys(pings).map((t, i) => `<span><span class="dot" style="background:${tgtColors[i % 4]}"></span>${t === st.gateway ? "Router" : esc(t)}</span>`).join("")}</div>
      ${rangeChips("ping", S.pingRange || "24h", ["3h", "24h", "7d", "30d"])}</div>

    <div class="section"><div class="section-header">Outages</div><div class="list">
      ${st.outages.length ? st.outages.map((o) => `<div class="row"><span class="dot" style="background:${o.end ? "var(--orange)" : "var(--red)"}"></span><div class="body"><div class="title">${o.kind === "router" ? "Router unreachable" : "Internet down"} · ${o.minutes} min</div>
        <div class="subtitle">${new Date(o.start * 1000).toLocaleString([], { dateStyle: "medium", timeStyle: "short" })}${o.end ? ` – ${clock(o.end)}` : " – ongoing"}</div></div></div>`).join("")
        : `<div class="row"><div class="body muted">No outages in the last 30 days</div></div>`}</div></div>

    <div class="section"><div class="section-header">Tools</div><div class="list">
      <div class="row"><input type="text" id="tool-host" value="${esc(S.toolHost || "1.1.1.1")}" placeholder="Host or IP, e.g. google.com" autocapitalize="off" autocorrect="off" style="text-align:left;color:var(--label)"></div>
      <div class="row" style="gap:8px;padding:10px 16px"><button class="btn sm" data-tool="ping" style="flex:1">Ping</button><button class="btn sm tinted" data-tool="trace" style="flex:1">Traceroute</button></div>
    </div><div id="tool-out"></div></div>

    ${trs.length ? `<div class="section"><div class="section-header">Recent traceroutes</div><div class="list">${trs.slice(0, 6).map((t, i) => `<button class="row tap" data-tr="${i}"><div class="body"><div class="title">${esc(t.target)}</div>
      <div class="subtitle">${t.hops.length} hop${t.hops.length === 1 ? "" : "s"} · ${new Date(t.ts * 1000).toLocaleString([], { dateStyle: "medium", timeStyle: "short" })}</div></div>${I.chev}</button>`).join("")}</div></div>` : ""}

    <div class="section"><div class="list"><button class="row has-icon tap" data-open="wan"><div class="icon-sq" style="background:var(--indigo)">${I.router}</div>
      <div class="body"><div class="title">Internet connections</div><div class="subtitle">Saved ISP logins · switch with one tap</div></div>${I.chev}</button></div></div>`);

  const sc = $("#sp-chart");
  if (sc) { const pts = ok.slice().reverse(); drawChart(sc, [{ data: pts.map((h) => h.down), color: "#0a84ff", fill: true }, { data: pts.map((h) => h.up), color: "#30c8c0" }], { min: 5 }); }
  drawChart($("#ping-chart"), Object.values(pings).map((arr, i) => ({ data: arr.map((x) => x.avg || 0), color: tgtColors[i % 4] })), { min: 5 });
  const body = $(".sheet-body");
  body.onchange = async (e) => {
    const t = e.target;
    if (t.id === "sp-sched") { await saveSetting("speedtest_interval_hours", +t.value); toast(+t.value ? `Speed test ${t.selectedOptions[0].text.toLowerCase()}` : "Automatic tests off"); }
    if (t.id === "sp-alert") { await saveSetting("speedtest_alert_pct", +t.value); toast("Saved"); }
    if (t.dataset.sw === "net:monitor") { await saveSetting("monitor_enabled", t.checked); toast(t.checked ? "Outage alerts on" : "Outage alerts off"); }
  };
  body.onclick = async (e) => {
    if (e.target.closest("[data-speedtest]")) return startSpeedtest();
    const rg = e.target.closest("[data-range]"); if (rg) { S.pingRange = rg.dataset.range; return openInternet(); }
    if (e.target.closest('[data-open="wan"]')) return openWan({ label: "Internet", go: openInternet });
    const tr = e.target.closest("[data-tr]"); if (tr) return showTrace(trs[+tr.dataset.tr]);
    const tool = e.target.closest("[data-tool]");
    if (tool) {
      const host = $("#tool-host").value.trim(); S.toolHost = host; if (!host) return;
      const out = $("#tool-out");
      out.innerHTML = `<div class="card" style="margin:12px 0 0"><div class="muted">${tool.dataset.tool === "ping" ? `Pinging ${esc(host)}…` : `Tracing the route to ${esc(host)} (up to 30 s)…`}</div><div class="progress" style="margin-top:10px"><div style="width:100%;animation:pulse 1.2s infinite"></div></div></div>`;
      try {
        const r = await fetch(`api/net/${tool.dataset.tool === "ping" ? "ping" : "traceroute"}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ target: host, count: 10 }) });
        const j = await r.json(); if (!r.ok) { out.innerHTML = ""; return toast(j.error || "Failed"); }
        out.innerHTML = tool.dataset.tool === "ping" ? pingResult(j) : traceHtml(j);
      } catch (err) { out.innerHTML = ""; toast("Failed"); }
    }
  };
}
function pingResult(j) {
  const max = Math.max(...j.times, 1);
  return `<div class="card" style="margin:12px 0 0"><div class="card-title">Ping ${esc(j.target)} <span class="spacer"></span><span class="muted small" style="text-transform:none">${esc(j.method)}</span></div>
    <div class="grid2" style="margin:0;grid-template-columns:repeat(4,1fr)">${[["Avg", j.avg], ["Min", j.min], ["Max", j.max], ["Loss", j.loss + "%"]].map(([l, v]) => `<div><div class="small muted">${l}</div><div class="num" style="font-size:20px;font-weight:700">${v ?? "—"}${l !== "Loss" && v != null ? `<small style="font-size:12px;color:var(--label2)"> ms</small>` : ""}</div></div>`).join("")}</div>
    <div style="display:flex;align-items:flex-end;gap:3px;height:48px;margin-top:14px">${j.times.map((t) => `<div style="flex:1;background:var(--blue);border-radius:3px;height:${Math.max(6, t / max * 100)}%" title="${t} ms"></div>`).join("")}
      ${Array(Math.max(0, j.sent - j.received)).fill('<div style="flex:1;background:var(--red);border-radius:3px;height:100%;opacity:.35"></div>').join("")}</div>
    ${j.received === 0 ? `<div class="small" style="color:var(--red);margin-top:8px">No replies. The host may be down or blocking pings.</div>` : ""}</div>`;
}
function traceHtml(t) {
  const max = Math.max(...t.hops.map((h) => h.rtt || 0), 1);
  return `<div class="card" style="margin:12px 0 0;padding:12px 0"><div class="card-title" style="padding:0 16px">Route to ${esc(t.target)} <span class="spacer"></span><span class="muted small" style="text-transform:none">${t.hops.length} hop${t.hops.length === 1 ? "" : "s"}${t.reached ? "" : " · not reached"}</span></div>
    ${t.hops.map((h) => `<div class="hstack" style="padding:8px 16px;align-items:flex-start"><div class="num muted" style="width:22px;text-align:right">${h.hop}</div>
      <div style="flex:1;min-width:0"><div class="code" style="font-size:14px;overflow:hidden;text-overflow:ellipsis">${h.lost ? `<span class="muted">* no reply</span>` : esc(h.name || h.ip)}</div>
      ${h.name && h.ip ? `<div class="small muted code">${esc(h.ip)}${h.private ? " · local" : ""}</div>` : h.private ? `<div class="small muted">local network</div>` : ""}
      ${h.rtt != null ? `<div class="hop-bar" style="width:${Math.max(3, h.rtt / max * 100)}%"></div>` : ""}</div>
      <div class="num small" style="width:62px;text-align:right">${h.rtt != null ? h.rtt + " ms" : ""}</div></div>`).join("")}
    ${t.hops[0]?.error ? `<div class="small" style="color:var(--red);padding:0 16px">${esc(t.hops[0].error)}</div>` : ""}</div>`;
}
function showTrace(t) { const out = $("#tool-out"); if (out) { out.innerHTML = traceHtml(t); out.scrollIntoView({ behavior: "smooth", block: "start" }); } }
async function startSpeedtest() {
  try { const r = await fetch("api/net/speedtest", { method: "POST" }); if (r.status === 409) return toast("A speed test is already running"); }
  catch (e) { return toast("Couldn't start the test"); }
  toast("Speed test started");
  const btn = $("#sp-btn"); if (btn) { btn.disabled = true; btn.textContent = "Testing…"; ["#sp-down", "#sp-up", "#sp-ping"].forEach((id) => { const el = $(id); if (el) el.textContent = "…"; }); }
  if (S.ov?.net) S.ov.net.running = true;
  if (S.tab === "overview" && !$(".sheet.show")) render();
}
function onSpeedProgress(m) {
  const lab = { ping: "Measuring ping…", download: "Testing download…", upload: "Testing upload…", starting: "Starting…", done: m.ok ? "Done" : "Test failed" }[m.phase] || "Testing…";
  const num = $("#sp-num");
  if (num) {
    const v = m.phase === "done" ? m.down : m.live;
    num.innerHTML = `${v != null ? Number(v).toFixed(m.phase === "done" ? 0 : 1) : "…"}<small style="font-size:20px;color:var(--label2)"> Mb/s</small>`;
    $("#sp-label").textContent = m.phase === "done" && !m.ok ? (m.error || "Test failed") : lab;
    $("#sp-bar").style.width = `${m.pct || 0}%`; $("#sp-bar").parentElement.style.visibility = m.phase === "done" ? "hidden" : "visible";
    if (m.down != null) $("#sp-down").textContent = Number(m.down).toFixed(1);
    if (m.up != null) $("#sp-up").textContent = Number(m.up).toFixed(1);
    if (m.ping != null) $("#sp-ping").textContent = m.ping;
  }
  document.querySelectorAll('[data-live-speed="bar"]').forEach((b) => (b.style.width = `${m.pct || 0}%`));
  document.querySelectorAll('[data-live-speed="label"]').forEach((b) => (b.textContent = lab + (m.live ? ` ${m.live} Mb/s` : "")));
  if (m.phase === "done") {
    toast(m.ok ? `↓ ${m.down} · ↑ ${m.up} Mb/s · ${m.ping} ms` : "Speed test failed");
    refreshOverview().then(() => { if (S.tab === "overview" && !$(".sheet.show")) render(); });
    if ($("#speedcard")) setTimeout(openInternet, 1200);
  }
}

// ---------------------------------------------------------------- internet connections (ISP switching)
async function openWan(back) {
  openSheet("Connections", `<div class="skeleton" style="margin-top:20px"></div>`, back ? { back } : {});
  let w; try { w = await api("wan"); } catch (e) { return toast("Couldn't load"); }
  S.wanBack = back;
  const pr = w.progress || {};
  openSheet("Connections", `
    <div class="dev-hero"><div class="icon-sq xl" style="background:var(--indigo)">${I.router}</div><h2>Internet connections</h2>
      <div class="muted small" style="padding:0 20px">Save each ISP's login and switch with one tap. If the new one doesn't connect within 90 seconds, Sentinel puts the old one back.</div></div>
    ${w.busy ? `<div class="banner blue" id="wan-progress">${I.info}<div><b>Switching…</b><span id="wan-msg">${esc(pr.msg || "")}</span></div></div>` : ""}
    <div class="section"><div class="list">
      ${w.profiles.map((p) => `<div class="row has-icon"><div class="icon-sq" style="background:${p.active ? "var(--green)" : "var(--gray)"}">${p.active ? I.check : I.globe}</div>
        <div class="body tap" data-wedit="${p.id}"><div class="title">${esc(p.name)}</div><div class="subtitle">${esc(p.type_label)}${p.username ? ` · ${esc(p.username)}` : ""}${p.last_result === "failed" ? ` · <span style="color:var(--red)">last switch failed</span>` : ""}</div></div>
        ${p.active ? `<span class="pill green">In use</span>` : `<button class="btn sm" data-wuse="${p.id}" ${w.busy ? "disabled" : ""}>Use</button>`}</div>`).join("")
        || `<div class="row"><div class="body muted" style="white-space:normal">No saved connections yet. Start by importing what your router uses now.</div></div>`}
      <button class="row tap action" data-wimport="1" ${w.router ? "" : "disabled style='opacity:.4'"}><div class="body">Import current connection from router</div></button>
      <button class="row tap action" data-wadd="1"><div class="body">Add another ISP…</div></button>
    </div><div class="section-footer">Some fibre ISPs also need a VLAN ID - add it in the connection if yours does. Usernames are shown; passwords never leave Home Assistant.</div></div>`, back ? { back } : {});
  $(".sheet-body").onclick = async (e) => {
    const use = e.target.closest("[data-wuse]");
    if (use) {
      const p = w.profiles.find((x) => x.id === use.dataset.wuse);
      const ok = await actionSheet(`Switch the internet to ${p.name}? Everyone drops offline for about 30 seconds.`, [{ label: `Switch to ${p.name}`, value: 1 }]);
      if (!ok) return;
      const r = await fetch(`api/wan/${p.id}/switch`, { method: "POST" }); if (!r.ok) return toast((await r.json()).error || "Couldn't start");
      toast(`Switching to ${p.name}…`); return openWan(back);
    }
    const ed = e.target.closest("[data-wedit]"); if (ed) return openWanForm(w.profiles.find((x) => x.id === ed.dataset.wedit), back);
    if (e.target.closest("[data-wadd]")) return openWanForm(null, back);
    if (e.target.closest("[data-wimport]")) {
      const name = await askText("Name this connection (e.g. the ISP)", "e.g. Home fibre"); if (name === null) return;
      toast("Reading the router…");
      const r = await fetch("api/wan/import", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ name }) });
      const j = await r.json(); if (!r.ok) return toast(j.error || "Couldn't read the router");
      toast(`Saved ${j.name}`); openWan(back);
    }
  };
}
function openWanForm(p, back) {
  const f = { name: p?.name || "", type: p?.type || "pppoe", username: p?.username || "", ipaddr: p?.ipaddr || "", netmask: p?.netmask || "255.255.255.0", gateway: p?.gateway || "", dns: p?.dns || "", vlan: p?.vlan || "", service: p?.service || "" };
  const draw = () => {
    openSheet(p ? "Edit connection" : "Add ISP", `
      <div class="section" style="margin-top:12px"><div class="list"><div class="row"><div class="body" style="flex:none">Name</div><input type="text" id="w-name" value="${esc(f.name)}" placeholder="e.g. Fibre via my ISP"></div></div></div>
      <div class="segmented">${[["pppoe", "PPPoE"], ["dhcp", "DHCP"], ["static", "Static IP"]].map(([k, l]) => `<button data-wtype="${k}" class="${f.type === k ? "on" : ""}">${l}</button>`).join("")}</div>
      <div class="section"><div class="list">
        ${f.type === "pppoe" ? `<div class="row"><div class="body" style="flex:none">Username</div><input type="text" id="w-user" value="${esc(f.username)}" placeholder="you@isp.co.za" autocapitalize="off" autocorrect="off"></div>
          <div class="row"><div class="body" style="flex:none">Password</div><input type="password" id="w-pass" placeholder="${p?.has_password ? "Saved · type to change" : "From your ISP"}" style="text-align:right;border:0;background:none;outline:none;flex:1;min-width:0;color:var(--label2)"></div>
          <div class="row"><div class="body" style="flex:none">Service name</div><input type="text" id="w-svc" value="${esc(f.service)}" placeholder="Usually empty"></div>` : ""}
        ${f.type === "static" ? ["ipaddr:IP address", "netmask:Subnet mask", "gateway:Gateway", "dns:DNS"].map((x) => { const [k, l] = x.split(":"); return `<div class="row"><div class="body" style="flex:none">${l}</div><input type="text" id="w-${k}" value="${esc(f[k])}" inputmode="decimal"></div>`; }).join("") : ""}
        ${f.type === "dhcp" ? `<div class="row"><div class="body muted">The router gets its address automatically (ONT / cable modem in router mode).</div></div>` : ""}
        <div class="row"><div class="body" style="flex:none">VLAN ID</div><input type="text" id="w-vlan" value="${esc(f.vlan)}" placeholder="Only if your ISP needs one" inputmode="numeric"></div>
      </div></div>
      <div style="margin:0 16px 14px"><button class="btn" data-wsave="1">Save</button></div>
      ${p ? `<div class="section"><div class="list"><button class="row tap destructive" data-wdel="1">Delete connection</button></div></div>` : ""}`, { back: { label: "Connections", go: () => openWan(back) } });
    const body = $(".sheet-body");
    const keep = () => { for (const k of ["name", "user", "svc", "ipaddr", "netmask", "gateway", "dns", "vlan"]) { const el = $(`#w-${k}`); if (el) f[{ user: "username", svc: "service" }[k] || k] = el.value; } };
    body.onclick = async (e) => {
      const t = e.target.closest("[data-wtype]"); if (t) { keep(); f.type = t.dataset.wtype; return draw(); }
      if (e.target.closest("[data-wdel]")) { const ok = await actionSheet(`Delete ${p.name}?`, [{ label: "Delete", destructive: true, value: 1 }]); if (ok) { await api(`wan/${p.id}`, { method: "DELETE" }); openWan(back); } return; }
      if (e.target.closest("[data-wsave]")) {
        keep();
        const payload = { ...f }; const pw = $("#w-pass")?.value; if (pw) payload.password = pw;
        const r = await fetch(p ? `api/wan/${p.id}` : "api/wan", { method: p ? "PUT" : "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload) });
        const j = await r.json(); if (!r.ok) return toast(j.error || "Couldn't save");
        toast("Saved"); openWan(back);
      }
    };
  };
  draw();
}
function onWanProgress(m) {
  const el = $("#wan-msg"); if (el) el.textContent = m.msg;
  if (m.phase === "done") { toast(m.ok ? m.msg : `Rolled back: ${m.msg}`); if ($("#wan-progress")) openWan(S.wanBack); refreshOverview(); }
  else if (m.phase === "rollback") toast("New connection didn't work - rolling back");
}

// ---------------------------------------------------------------- IoT watch
const GROUP_ICONS = ["🐠", "🌱", "🌡️", "💡", "🔌", "📷", "🔒", "☀️", "❄️", "🏠", "🐶", "📦"];
async function openIoT() {
  openSheet("Smart home", `<div class="skeleton" style="margin-top:20px"></div>`);
  let w; try { w = await api("iot"); } catch (e) { return toast("Couldn't load"); }
  const byGroup = {};
  w.devices.forEach((d) => (byGroup[d.group || "_"] = byGroup[d.group || "_"] || []).push(d));
  const row = (d) => {
    const dot = d.status === "online" ? "var(--green)" : d.alerting ? "var(--red)" : "var(--orange)";
    const sub = d.status === "online" ? (d.ip || "Online") : d.down_since ? `Offline ${Math.max(1, Math.round((Date.now() / 1000 - d.down_since) / 60))} min · last seen ${clock(d.last_seen || d.down_since)}` : `Last seen ${ago(d.last_seen)}`;
    return `<button class="row has-icon tap" data-iotdev="${d.mac}">${devIcon(d)}<div class="body"><div class="title">${esc(d.name)} ${d.critical ? `<span class="pill red">Critical</span>` : ""}</div>
      <div class="subtitle"><span class="status-dot" style="background:${dot};width:8px;height:8px"></span> ${esc(sub)}</div></div>
      <span class="small muted">${d.watched ? "🔔" : "🔕"}</span>${I.chev}</button>`;
  };
  openSheet("Smart home", `
    <div class="dev-hero"><div class="icon-sq xl" style="background:${w.offline ? "var(--red)" : "var(--orange)"}">${I.iot}</div>
      <h2>${w.offline ? `${w.offline} device${w.offline === 1 ? "" : "s"} offline` : "Everything is online"}</h2>
      <div class="muted small">${w.online} online · ${w.watched} watched · alerts after a few minutes offline</div></div>
    ${w.groups.map((g) => `<div class="section"><div class="section-header"><span>${esc(g.icon)} ${esc(g.name)}${g.critical ? " · critical" : ""}</span><button data-gedit="${g.id}">Edit</button></div>
      <div class="list">${(byGroup[g.id] || []).map(row).join("") || `<div class="row"><div class="body muted">No devices yet</div></div>`}</div>
      <div class="section-footer">Alert after ${g.minutes || 3} min offline${g.critical ? " · critical alerts sound even on silent" : ""}</div></div>`).join("")}
    <div class="section"><div class="section-header">${w.groups.length ? "Other smart devices" : "Smart devices"}</div><div class="list">
      ${(byGroup._ || []).map(row).join("") || `<div class="row"><div class="body muted">None detected yet</div></div>`}</div>
      <div class="section-footer">Detected from device type and maker. Tap a device to change its alerts or put it in a group.</div></div>
    <div style="margin:0 16px 14px"><button class="btn" data-gnew="1">New group (e.g. 🐠 Fish tank)</button></div>
    <div class="section"><div class="list"><div class="row"><div class="body"><div class="title">Watch new smart devices automatically</div></div>${sw("iot:default", S.settings?.iot_watch_default !== false)}</div>
      <div class="row"><div class="body">Alert after</div><select class="inline" id="iot-mins">${[1, 2, 3, 5, 10, 15, 30].map((v) => `<option value="${v}" ${+(S.settings?.iot_offline_minutes || 3) === v ? "selected" : ""}>${v} min offline</option>`).join("")}</select>${I.chev}</div></div>
      <div class="section-footer">For critical alerts on your iPhone: set your phone's notify service in the add-on options, then allow Critical Alerts for the Home Assistant app (iPhone Settings → Home Assistant → Notifications).</div></div>`);
  const body = $(".sheet-body");
  body.onchange = async (e) => {
    if (e.target.dataset.sw === "iot:default") { await saveSetting("iot_watch_default", e.target.checked); openIoT(); }
    if (e.target.id === "iot-mins") { await saveSetting("iot_offline_minutes", +e.target.value); toast("Saved"); }
  };
  body.onclick = (e) => {
    const d = e.target.closest("[data-iotdev]"); if (d) return openIoTDevice(w.devices.find((x) => x.mac === d.dataset.iotdev), w);
    const g = e.target.closest("[data-gedit]"); if (g) return openWatchGroup(w.groups.find((x) => x.id === g.dataset.gedit), w);
    if (e.target.closest("[data-gnew]")) return openWatchGroup(null, w);
  };
}
function openIoTDevice(d, w) {
  openSheet(d.name, `
    <div class="dev-hero">${devIcon(d, "xl")}<h2>${esc(d.name)}</h2><div class="muted small">${esc(d.brand || d.vendor || "")}${d.ip ? ` · ${esc(d.ip)}` : ""}</div></div>
    <div class="section"><div class="list">
      <div class="row"><div class="body"><div class="title">Alert if it goes offline</div></div>${sw("iw:watch", d.watched)}</div>
      <div class="row"><div class="body"><div class="title">Critical</div><div class="subtitle">Sounds even on silent</div></div>${sw("iw:critical", d.critical)}</div>
      <div class="row"><div class="body">Alert after</div><select class="inline" id="iw-mins"><option value="">Default</option>${[1, 2, 3, 5, 10, 15, 30, 60].map((v) => `<option value="${v}" ${+d.watch_minutes === v ? "selected" : ""}>${v} min</option>`).join("")}</select>${I.chev}</div>
      <div class="row"><div class="body">Group</div><select class="inline" id="iw-group"><option value="">None</option>${w.groups.map((g) => `<option value="${g.id}" ${d.group === g.id ? "selected" : ""}>${esc(g.icon)} ${esc(g.name)}</option>`).join("")}</select>${I.chev}</div>
    </div></div>
    <div style="margin:0 16px 30px"><button class="btn tinted" data-iopen="1">Open device details</button></div>`, { back: { label: "Smart home", go: openIoT } });
  const body = $(".sheet-body");
  const put = async (b, msg) => { await api(`iot/device/${encodeURIComponent(d.mac)}`, { method: "PUT", body: b }); if (msg) toast(msg); };
  body.onchange = async (e) => {
    const t = e.target;
    if (t.dataset.sw === "iw:watch") await put({ watch: t.checked }, t.checked ? "Watching" : "Not watching");
    if (t.dataset.sw === "iw:critical") await put({ watch_critical: t.checked }, t.checked ? "Marked critical" : "Normal alerts");
    if (t.id === "iw-mins") await put({ watch_minutes: t.value ? +t.value : null }, "Saved");
    if (t.id === "iw-group") await put({ group: t.value || null }, t.value ? `Added to ${t.selectedOptions[0].text}` : "Removed from group");
  };
  body.onclick = (e) => { if (e.target.closest("[data-iopen]")) openDevice(d.mac); };
}
function openWatchGroup(g, w) {
  const f = { name: g?.name || "", icon: g?.icon || "🐠", critical: g ? g.critical : true, minutes: g?.minutes || 2, macs: g?.macs ? [...g.macs] : [] };
  const devs = S.devices.slice().sort((a, b) => (f.macs.includes(b.mac) - f.macs.includes(a.mac)) || ((b.category === "iot") - (a.category === "iot")) || a.name.localeCompare(b.name));
  const draw = () => openSheet(g ? "Edit group" : "New group", `
    <div class="section" style="margin-top:12px"><div class="list"><div class="row"><div class="body" style="flex:none">Name</div><input type="text" id="g-name" value="${esc(f.name)}" placeholder="e.g. Fish tank"></div></div></div>
    <div class="section"><div class="section-header">Icon</div><div class="card" style="margin:0"><div class="chips">${GROUP_ICONS.map((i) => `<button class="chip ${f.icon === i ? "on" : ""}" data-gicon="${i}" style="font-size:20px">${i}</button>`).join("")}</div></div></div>
    <div class="section"><div class="list">
      <div class="row"><div class="body"><div class="title">Critical</div><div class="subtitle">Alerts sound even on silent - for life support like pumps and heaters</div></div>${sw("g:crit", f.critical)}</div>
      <div class="row"><div class="body">Alert after</div><select class="inline" id="g-mins">${[1, 2, 3, 5, 10, 15].map((v) => `<option value="${v}" ${+f.minutes === v ? "selected" : ""}>${v} min offline</option>`).join("")}</select>${I.chev}</div>
    </div></div>
    <div class="section"><div class="section-header">Devices in this group</div><div class="list">${devs.map((x) => `<div class="row has-icon">${devIcon(x)}<div class="body"><div class="title">${esc(x.name)}</div><div class="subtitle">${esc(x.brand || x.ip || "")}</div></div>${sw(`g:dev:${x.mac}`, f.macs.includes(x.mac))}</div>`).join("")}</div></div>
    <div style="margin:0 16px 14px"><button class="btn" data-gsave="1">${g ? "Save" : "Create group"}</button></div>
    ${g ? `<div class="section"><div class="list"><button class="row tap destructive" data-gdel2="1">Delete group</button></div></div>` : ""}`, { back: { label: "Smart home", go: openIoT } });
  draw();
  const body = $(".sheet-body");
  const keep = () => { f.name = $("#g-name").value; f.minutes = +$("#g-mins").value; };
  body.onchange = (e) => { const k = e.target.dataset.sw || ""; if (k === "g:crit") f.critical = e.target.checked; if (k.startsWith("g:dev:")) { const m = k.slice(6); f.macs = e.target.checked ? [...new Set([...f.macs, m])] : f.macs.filter((x) => x !== m); } };
  body.onclick = async (e) => {
    const ic = e.target.closest("[data-gicon]"); if (ic) { f.icon = ic.dataset.gicon; body.querySelectorAll("[data-gicon]").forEach((c) => c.classList.toggle("on", c === ic)); return; }
    if (e.target.closest("[data-gdel2]")) { const ok = await actionSheet(`Delete ${g.name}? Its devices stay watched individually.`, [{ label: "Delete", destructive: true, value: 1 }]); if (ok) { await api(`iot/groups/${g.id}`, { method: "DELETE" }); openIoT(); } return; }
    if (e.target.closest("[data-gsave]")) {
      keep(); if (!f.name.trim()) return toast("Give the group a name");
      const r = await fetch(g ? `api/iot/groups/${g.id}` : "api/iot/groups", { method: g ? "PUT" : "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(f) });
      if (!r.ok) return toast((await r.json()).error || "Couldn't save");
      toast(`${f.icon} ${f.name} saved`); openIoT(); refreshOverview();
    }
  };
}

// ---------------------------------------------------------------- data
async function refreshOverview() { try { S.ov = await api("overview"); if (!S.live.length) S.live = S.ov.history.slice(); } catch (e) { /* offline */ } }
async function refreshDevices() { try { S.devices = await api("devices"); renderTabbar(); if (S.tab === "devices") renderDevList(); } catch (e) { /* */ } }
async function refreshDNS() {
  try { S.dns = await api(`dns?q=${encodeURIComponent(S.dnsQuery)}&blocked=${S.dnsBlocked ? 1 : 0}&mac=${encodeURIComponent(S.dnsMac || "")}`); } catch (e) { /* */ }
  try { S.blockedToday = await api("blocked-summary"); } catch (e) { /* */ }
  if (S.tab === "shield" && S.tseg === "shield") { const l = $("#dns-log"); if (l && document.activeElement?.id === "dns-search") { l.innerHTML = S.dns.log.slice(0, 60).map(queryRow).join(""); } else render(); }
}
async function refreshSettings() { try { S.settings = await api("settings"); } catch (e) { /* */ } }
async function refreshEvents() { try { S.events = await api("events?limit=150"); } catch (e) { /* */ } }
function renderDevList() {
  const active = document.activeElement?.id;
  if (active === "dev-search") {
    const tmp = document.createElement("div"); tmp.innerHTML = viewDevices();
    $("#dev-list").replaceWith($("#dev-list", tmp));
  } else render();
}
async function refresh() {
  const t = S.tab;
  if (t === "overview") { await Promise.all([refreshOverview(), refreshDevices()]); }
  else if (t === "devices") { await refreshDevices(); }
  else if (t === "shield") { await loadTrafficSeg(); return; }
  else if (t === "alarm") { await loadAlarm(); renderTabbar(); }
  else if (t === "activity") { if (!S.logs.length || !S.logDay) await loadLogs(); return; }
  else if (t === "settings") { await Promise.all([refreshSettings(), refreshOverview()]); }
  if (S.tab === t && !document.activeElement?.matches("input")) render();
}

async function saveSetting(key, value) {
  try { S.settings = await api("settings", { method: "PUT", body: { [key]: value } }); }
  catch (e) { toast("Could not save"); }
}

// ---------------------------------------------------------------- live stream
function connectStream() {
  let es;
  try { es = new EventSource("api/stream"); } catch (e) { return; }
  es.onmessage = (m) => {
    const msg = JSON.parse(m.data);
    if (msg.type === "tick") {
      S.live.push({ t: msg.t, down: msg.down, up: msg.up }); if (S.live.length > 450) S.live.shift();
      if (S.ov) { S.ov.down_mbps = msg.down; S.ov.up_mbps = msg.up; }
      S.devices.forEach((d) => { const v = msg.devices[d.mac]; if (v) { d.down_mbps = v[0]; d.up_mbps = v[1]; } else if (d.online) { d.down_mbps = 0; d.up_mbps = 0; } });
      applyLive(msg);
    } else if (msg.type === "speedtest") {
      onSpeedProgress(msg);
    } else if (msg.type === "wan") {
      onWanProgress(msg);
    } else if (msg.type.startsWith("alarm")) {
      clearTimeout(S.alarmT);
      S.alarmT = setTimeout(async () => {
        await loadAlarm(); renderTabbar();
        if (S.tab === "alarm" && !$(".sheet.show")) render();
        if (S.tab === "overview" && !$(".sheet.show")) { await refreshOverview(); render(); }
      }, 400);
    } else if (msg.type === "capture") {
      S.capRunning = !!msg.running; S.capPackets = msg.packets || 0;
      const b = document.querySelector("[data-capture]");
      if (b) { b.classList.toggle("recording", S.capRunning); b.querySelector("span").textContent = S.capRunning ? `Capturing · ${S.capPackets}` : "Capture"; }
      if (!msg.running && msg.packets !== undefined) toast(`Capture finished: ${msg.packets} packets`);
    } else if (msg.type === "guest") {
      clearTimeout(S.guestT);
      S.guestT = setTimeout(async () => {
        if (S.guestOpen && $(".sheet.show") && !document.activeElement?.matches("input")) openGuests();
        else if (S.tab === "overview" && !$(".sheet.show")) { await refreshOverview(); render(); }
      }, 400);
    } else if (msg.type === "event") {
      S.events.unshift(msg.event);
      if (S.logMode === "alerts" && !S.logQ && !S.logDay && !S.logMac) S.logs.unshift(msg.event);
      if (["warning", "critical"].includes(msg.event.level)) toast(msg.event.title);
      if (msg.event.kind === "new_device") refreshDevices();
    }
  };
  es.onerror = () => { es.close(); setTimeout(connectStream, 5000); };
}
function applyLive(msg) {
  const set = (k, html) => { const el = document.querySelector(`[data-live="${k}"]`); if (el) el.innerHTML = html; };
  set("down", fmtRate(msg.down)); set("up", fmtRate(msg.up));
  if (S.ov) {
    const util = S.ov.wan_down ? Math.min(100, msg.down / S.ov.wan_down * 100) : 0;
    const u = document.querySelector('[data-live="util"]'); if (u) u.style.width = `${util}%`;
    set("utiltxt", `${util.toFixed(0)}% of line in use`);
  }
  document.querySelectorAll("[data-live-dev]").forEach((el) => {
    const v = msg.devices[el.dataset.liveDev]; el.textContent = v ? fmtRateTxt(v[0] + v[1]) : (el.textContent ? "Idle" : "");
  });
  drawLive();
}

// ---------------------------------------------------------------- events
document.addEventListener("click", async (ev) => {
  const t = ev.target;
  const tab = t.closest("[data-tab]"); if (tab) return setTab(tab.dataset.tab);
  if (t.closest(".sheet, .actionsheet")) return;
  const go = t.closest("[data-tab-go]"); if (go) { if (go.dataset.seg) S.tseg = go.dataset.seg; return setTab(go.dataset.tabGo); }
  const tsg = t.closest("[data-tseg]"); if (tsg) { S.tseg = tsg.dataset.tseg; renderTraffic(); return loadTrafficSeg(); }
  const qk = t.closest("[data-quick]"); if (qk) { S.tquick = qk.dataset.quick; renderTraffic(); return loadFrames(true); }
  if (t.closest("[data-tdev]")) return pickTrafficDevice();
  if (t.closest("[data-capture]")) return openCaptureSheet();
  if (t.closest("[data-tpause]")) { S.tpaused = !S.tpaused; renderTraffic(); if (!S.tpaused) loadFrames(false); return; }
  if (t.closest("[data-tools]")) return openTools();
  if (t.closest("[data-fhelp]")) return openFilterHelp();
  if (t.closest("[data-texport]")) { ev.preventDefault(); location.href = `api/inspect/export.csv?filter=${encodeURIComponent(effectiveFilter())}`; return; }
  const fr = t.closest("[data-frame]"); if (fr) return openFrame(+fr.dataset.frame);
  const lk = t.closest("[data-leak]"); if (lk) return openLeakReport(lk.dataset.leak, S.tldays || 7, { label: "Leaks", go: () => closeSheet() });
  const tld = t.closest("[data-tldays]"); if (tld) { S.tldays = +tld.dataset.tldays; S.tleaks = null; renderTraffic(); return loadTrafficSeg(); }
  const tud = t.closest("[data-tudays]"); if (tud) { S.tdays = +tud.dataset.tudays; return loadTrafficSeg(); }
  const tpd = t.closest("[data-tpdays]"); if (tpd) { S.tpdays = +tpd.dataset.tpdays; return loadTrafficSeg(); }
  const tpo = t.closest("[data-tport]"); if (tpo) { const x = S.tports.ports[+tpo.dataset.tport]; const pick = await actionSheet(`${x.service} · ${x.proto.toUpperCase()} ${x.port}${x.risky ? ` - ${x.risky}` : ""}`, x.macs.map((m) => ({ label: m.name, value: m.mac }))); if (pick) openPorts(pick); return; }
  const tua = t.closest("[data-uapp]"); if (tua) return openUsageApp(tua.dataset.uapp, S.tdays || 1, { label: "Back", go: () => closeSheet() });
  const tuv = t.closest("[data-udev]"); if (tuv) return openUsage(tuv.dataset.udev, S.tdays || 1);
  if (t.closest('[data-go="security"]')) return openSecurity();
  if (t.closest('[data-open="vpns"]')) return openVPNs();
  const th = t.closest("[data-theme-set]"); if (th) return applyTheme(th.dataset.themeSet);
  if (t.closest("[data-speedtest]")) return startSpeedtest();
  if (t.closest('[data-open="wan"]')) return openWan();
  if (t.closest('[data-open="internet"]')) return openInternet();
  if (t.closest('[data-open="iot"]')) return openIoT();
  if (t.closest("[data-guesttoggle]")) return toggleGuest(!(S.ov?.guest?.enabled));
  if (t.closest('[data-open="guests"]')) return openGuests();
  if (t.closest('[data-open="usage"]')) return openUsage();
  if (t.closest('[data-open="homemap"]')) return openHomeMap();
  const pd = t.closest("[data-ports-dev]"); if (pd) return openPorts(pd.dataset.portsDev || null);
  const am = t.closest("[data-amode]"); if (am) return setAlarmMode(am.dataset.amode);
  if (t.closest("[data-camnew]")) return openCameraPicker();
  const cm = t.closest("[data-cam]"); if (cm) return openCamera(cm.dataset.cam);
  const aev = t.closest("[data-aev]"); if (aev) return openAlarmEvent(aev.dataset.aev);
  if (t.closest("[data-aevall]")) { ev.preventDefault(); return openAlarmEvents(); }
  if (t.closest("[data-aack]")) { await api("alarm/events/ack", { method: "POST" }); await loadAlarm(); renderTabbar(); return render(); }
  const pn = t.closest("[data-panel]"); if (pn) return panelActions(pn.dataset.panel);
  if (t.closest("[data-asettings]")) return openAlarmSettings();
  if (t.closest("[data-atest]")) {
    const ok = await actionSheet("Send a test alarm? Your iPhone gets a critical alert" + (S.alarm?.mode !== "disarmed" ? " and your sirens/lights turn on." : "."), [{ label: "Send test", value: 1 }]);
    if (ok) { await api("alarm/test", { method: "POST" }); toast("Test sent"); setTimeout(() => { loadAlarm().then(() => S.tab === "alarm" && render()); }, 1500); }
    return;
  }
  const ro = t.closest("[data-router]");
  if (ro && !t.closest("[data-reboot]")) return openRouterForm(ro.dataset.router === "new" ? null : +ro.dataset.router);
  const vp = t.closest("[data-vpn]"); if (vp) return openVPN(vp.dataset.vpn);
  const ap = t.closest("[data-approve]");
  if (ap) { await api(`devices/${encodeURIComponent(ap.dataset.approve)}`, { method: "PATCH", body: { approved: true } }); toast("Approved"); return refresh(); }
  const dev = t.closest("[data-dev]"); if (dev) return openDevice(dev.dataset.dev);
  const rg = t.closest("[data-range]");
  if (rg && rg.closest('[data-rgroup="ov"]')) { S.ovRange = rg.dataset.range; rg.parentElement.querySelectorAll(".chip").forEach((c) => c.classList.toggle("on", c === rg)); return loadOvHistory(); }
  const f = t.closest("[data-filter]"); if (f) { S.devFilter = f.dataset.filter; return render(); }
  const q = t.closest("[data-q]"); if (q) return domainActions(q.dataset.q, q.dataset.qb === "1", q.dataset.qmac, q.dataset.qname);
  const rl = t.closest("[data-rule]"); if (rl && !t.closest(".sheet")) { const r = (S.rules?.rules || []).find((x) => x.id === rl.dataset.rule); return openRuleForm(r); }
  if (t.closest("[data-newrule]")) return openRuleForm();
  const ba = t.closest("[data-battempt]"); if (ba) return openAttempts(S.blockedToday[+ba.dataset.battempt]);
  if (t.closest("[data-groups]")) return openGroups();
  const lm = t.closest("[data-logmode]"); if (lm) { S.logMode = lm.dataset.logmode; S.logs = []; return loadLogs(); }
  if (t.closest("[data-logmore]")) return loadLogs(true);
  if (t.closest("[data-logclear]")) { S.logDay = ""; return loadLogs(); }
  if (t.closest('[data-open="access"]')) return openAccess();
  const ex = t.closest("[data-export]");
  if (ex) { const a = document.createElement("a"); a.href = `api/export/${ex.dataset.export}.csv?start=${$("#ex-start").value}&end=${$("#ex-end").value}`; a.download = ""; document.body.appendChild(a); a.click(); a.remove(); return toast("Preparing download…"); }
  if (t.closest("[data-signout]")) { await fetch("/auth/logout", { method: "POST" }); location.href = "/login"; return; }
  const df = t.closest("[data-dnsf]"); if (df) { S.dnsBlocked = df.dataset.dnsf === "1"; return refreshDNS(); }
  const qos = t.closest("[data-qos]"); if (qos && !qos.disabled) { await saveSetting("qos_action", qos.dataset.qos); return render(); }
  const act = t.closest("[data-act]");
  if (act?.dataset.act === "approve-all") {
    const ok = await actionSheet("Mark every device as known?", [{ label: "Approve all", value: 1 }]);
    if (ok) { await api("devices/approve-all", { method: "POST" }); toast("All approved"); refresh(); }
  } else if (act?.dataset.act === "add-domain") {
    const r = await promptSheet("Add domain", "example.com"); if (!r) return;
    try { S.settings = await api(`dns/${r[0]}`, { method: "POST", body: { domain: r[1] } }); toast(`${r[1]} ${r[0] === "block" ? "blocked" : "allowed"}`); render(); }
    catch (e) { toast("That doesn't look like a domain"); }
  }
  const rm = t.closest("[data-rm]");
  if (rm) { const [k, d] = rm.dataset.rm.split(/:(.*)/); S.settings = await api(`dns/${k}`, { method: "POST", body: { domain: d, remove: true } }); render(); }
  const rb = t.closest("[data-reboot]");
  if (rb) {
    const ok = await actionSheet("Reboot this router? Everyone will be offline for about a minute.", [{ label: "Reboot", destructive: true, value: 1 }]);
    if (ok) { const r = await api(`routers/${rb.dataset.reboot}/reboot`, { method: "POST" }); toast(r.ok ? "Rebooting…" : r.message); }
  }
});
document.addEventListener("change", (ev) => {
  const t = ev.target; if (t.closest(".sheet")) return;
  const k = t.dataset.sw;
  if (t.id === "log-day") { S.logDay = t.value; return loadLogs(); }
  if (t.id === "dns-mac") { S.dnsMac = t.value; return refreshDNS(); }
  if (t.id === "log-mac") { S.logMac = t.value; return loadLogs(); }
  if (k === "logblocked") { S.logBlocked = t.checked; return loadLogs(); }
  if (t.id === "retention") { return saveSetting("retention_days", +t.value).then(() => toast("History setting saved")); }
  if (t.id === "livespeed") { return saveSetting("live_poll_seconds", +t.value).then(() => toast("Saved")); }
  if (k?.startsWith("set:")) { saveSetting(k.slice(4), t.checked).then(() => { if (S.tab === "settings") render(); }); }
  else if (k?.startsWith("gcat:")) {
    const c = k.slice(5); const set = new Set(S.settings.global_blocked_categories); t.checked ? set.add(c) : set.delete(c);
    saveSetting("global_blocked_categories", [...set]);
  } else if (t.dataset.num) saveSetting(t.dataset.num, +t.value).then(() => toast("Saved"));
});
// ---------------------------------------------------------------- alarm & cameras
const MODE_ICON = { disarmed: "🔓", home: "🏠", night: "🌙", away: "🔒" };
const EV_KIND = { motion: ["Motion", "var(--orange)"], offline: ["Camera offline", "var(--red)"], panel: ["Alarm panel", "var(--red)"],
  test: ["Test", "var(--blue)"], manual: ["Recording", "var(--gray)"] };
const PANEL_STATE = { disarmed: ["Disarmed", "var(--gray)"], armed_home: ["Armed home", "var(--blue)"], armed_away: ["Armed away", "var(--red)"],
  armed_night: ["Armed night", "var(--indigo)"], armed_vacation: ["Armed vacation", "var(--red)"], arming: ["Arming…", "var(--orange)"],
  pending: ["Entry delay", "var(--orange)"], triggered: ["TRIGGERED", "var(--red)"], unavailable: ["Unavailable", "var(--gray)"] };
S.camSrc = {};
async function loadAlarm() { try { S.alarm = await api("alarm"); } catch (e) { /* */ } return S.alarm; }
const camImg = (c, cls = "") => `<img class="${cls}" data-camimg="${c.id}" alt="" ${S.camSrc[c.id] ? `src="${S.camSrc[c.id]}"` : ""}>`;
function camTile(c) {
  const st = c.online === false ? `<span class="cam-badge red">Offline</span>` : c.recording ? `<span class="cam-badge red"><i class="rec"></i>REC</span>`
    : c.motion_now ? `<span class="cam-badge orange">Motion</span>` : "";
  return `<button class="cam-tile" data-cam="${c.id}">${camImg(c)}${c.online === false ? `<div class="cam-off">${I.camera}<span>No picture</span></div>` : ""}
    <div class="cam-name"><span>${esc(c.name)}</span>${c.armed ? `<span class="armed-dot"></span>` : ""}</div>${st}</button>`;
}
function alarmEventRow(e) {
  const [label, color] = EV_KIND[e.kind] || [e.kind, "var(--gray)"];
  return `<button class="row has-icon tap" data-aev="${e.id}">${e.snaps ? `<img class="ev-thumb" loading="lazy" src="api/alarm/media/${e.id}/0.jpg">`
    : `<div class="icon-sq" style="background:${color}">${e.kind === "panel" ? I.alarm : I.camera}</div>`}
    <div class="body"><div class="title">${!e.ack && e.kind !== "manual" ? `<span class="unread"></span>` : ""}${esc(e.camera_name || "")}</div>
    <div class="subtitle"><span style="color:${color}">${esc(label)}</span> · ${clock(e.ts)}${new Date(e.ts * 1000).toDateString() !== new Date().toDateString() ? ` · ${new Date(e.ts * 1000).toLocaleDateString()}` : ""}${e.clip ? " · ▶︎ clip" : ""}</div></div>${I.chev}</button>`;
}
function viewAlarm() {
  const a = S.alarm;
  if (!a) return largeTitle("Alarm", "Loading…") + `<div class="skeleton"></div><div class="skeleton"></div>`;
  const m = a.modes[a.mode];
  const trig = a.panels.find((p) => p.state === "triggered");
  const off = a.cameras.filter((c) => c.online === false);
  return `${largeTitle("Alarm", `<span style="color:${m.color}">●</span> ${a.mode === "disarmed" ? "Disarmed" : `Armed · ${m.label}`} since ${clock(a.mode_since)}`)}
  ${trig ? `<div class="banner red">${I.warn}<div><b>${esc(trig.name)} is triggered</b><span>Your alarm panel is going off. Check the cameras below.</span></div></div>` : ""}
  ${off.length ? `<div class="banner orange">${I.camera}<div><b>${off.map((c) => esc(c.name)).join(", ")} offline</b><span>No picture - check power and cable${a.mode !== "disarmed" ? ", or it may have been tampered with" : ""}.</span></div></div>` : ""}
  <div class="mode-grid">${Object.entries(a.modes).map(([k, v]) => `<button class="mode-btn ${a.mode === k ? "on" : ""}" data-amode="${k}" style="--mc:${v.color}">
    <span class="mode-ic">${MODE_ICON[k]}</span><span>${v.label}</span></button>`).join("")}</div>
  <div class="section"><div class="section-header prominent">Cameras <button data-camnew="1">Add</button></div>
    ${a.cameras.length ? `<div class="cam-grid">${a.cameras.map(camTile).join("")}</div>`
      : `<div class="list"><button class="row has-icon tap" data-camnew="1"><div class="icon-sq" style="background:var(--red)">${I.camera}</div><div class="body"><div class="title">Add your first camera</div><div class="subtitle">From Home Assistant, or straight from the camera</div></div>${I.chev}</button></div>`}
    <div class="section-footer">${a.cameras.length ? `Armed cameras are checked every 1-2 s. Tap one for live view.` : ""}</div></div>
  <div class="section"><div class="section-header prominent">Events ${a.unacked ? `<button data-aack="1">Mark ${a.unacked} seen</button>` : `<button data-aevall="1">See all</button>`}</div>
    <div class="list">${a.events.map(alarmEventRow).join("") || `<div class="row"><div class="body muted">No alarm events yet. Motion while armed, camera dropouts and panel alarms show up here with pictures and a ${a.settings.clip_seconds || 30} s clip.</div></div>`}</div>
    ${a.events.length ? `<div class="section-footer"><a href="#" data-aevall="1">All events</a></div>` : ""}</div>
  ${a.panels.length ? `<div class="section"><div class="section-header">Alarm panels</div><div class="list">${a.panels.map((p) => {
    const [l, c] = PANEL_STATE[p.state] || [p.state, "var(--gray)"];
    return `<button class="row has-icon tap" data-panel="${esc(p.entity_id)}"><div class="icon-sq" style="background:${c}">${I.alarm}</div><div class="body"><div class="title">${esc(p.name)}${p.linked ? ` <span class="pill blue">Linked</span>` : ""}</div>
      <div class="subtitle" style="color:${c}">${esc(l)}</div></div>${I.chev}</button>`; }).join("")}</div>
    <div class="section-footer">From Home Assistant. Link one in Alarm settings so arming here arms the panel too.</div></div>` : ""}
  <div class="section"><div class="list">
    <button class="row has-icon tap" data-asettings="1"><div class="icon-sq" style="background:var(--gray)">${I.gear}</div><div class="body"><div class="title">Alarm settings</div><div class="subtitle">Sirens & lights, alarm panel, clips & storage</div></div>${I.chev}</button>
    <button class="row has-icon tap" data-atest="1"><div class="icon-sq" style="background:var(--blue)">${I.bell}</div><div class="body"><div class="title">Send a test alarm</div><div class="subtitle">Checks your iPhone alert, siren and recording</div></div>${I.chev}</button>
  </div></div>`;
}
let camLoop = null;
function startCamLoop() {
  if (camLoop) return;
  const busy = {};
  camLoop = setInterval(() => {
    if (document.hidden || S.tab !== "alarm" || $(".sheet.show") || !S.alarm) return;
    S.alarm.cameras.forEach(async (c) => {
      if (busy[c.id] || c.online === false && S.camSrc[c.id]) return;
      busy[c.id] = true;
      try {
        const r = await fetch(`api/cam/${c.id}/snapshot?t=${Date.now()}`);
        if (r.ok) {
          const url = URL.createObjectURL(await r.blob());
          const old = S.camSrc[c.id]; S.camSrc[c.id] = url;
          document.querySelectorAll(`[data-camimg="${c.id}"]`).forEach((im) => { im.src = url; });
          if (old) setTimeout(() => URL.revokeObjectURL(old), 2000);
        }
      } catch (e) { /* */ } finally { busy[c.id] = false; }
    });
  }, 1200);
}
async function setAlarmMode(mode) {
  if (mode === S.alarm?.mode) return;
  if (mode === "disarmed" && navigator.vibrate) navigator.vibrate(30);
  try { S.alarm = await api("alarm/mode", { method: "PUT", body: { mode } }); toast(mode === "disarmed" ? "Disarmed" : `Armed: ${S.alarm.modes[mode].label}`); }
  catch (e) { toast("Couldn't change mode"); }
  if (S.tab === "alarm") render(); else refresh();
}
function openCamera(id) {
  const c = S.alarm.cameras.find((x) => x.id === id); if (!c) return;
  const modes = c.modes.map((m) => S.alarm.modes[m]?.label).join(", ") || "never";
  openSheet(c.name, `<div class="live-wrap"><img class="live" src="api/cam/${c.id}/live?t=${Date.now()}" alt="">
      <div class="live-tag"><span class="live-dot"></span> LIVE</div></div>
    <div class="hstack" style="margin:12px 16px"><button class="btn tinted" data-camrec="${c.id}">${c.recording ? "Recording…" : "● Record clip"}</button>
      <button class="btn tinted" data-camfull="1">Full screen</button></div>
    <div class="section"><div class="list">
      <div class="row"><div class="body">Status</div><span class="muted">${c.online === false ? "Offline" : c.online ? "Online" : "Checking…"}${c.last_motion ? ` · motion ${ago(c.last_motion)}` : ""}</span></div>
      <div class="row"><div class="body">Watches when</div><span class="muted">${esc(modes)}</span></div>
      <div class="row"><div class="body">Motion from</div><span class="muted">${c.motion === "off" ? "Off" : c.motion_sensor ? esc(c.motion_sensor.replace("binary_sensor.", "")) : `Picture changes (${c.sensitivity})`}</span></div>
      <div class="row"><div class="body">Source</div><span class="muted">${c.source === "ha" ? `Home Assistant · ${esc(c.entity_id)}` : c.source === "demo" ? "Demo" : esc(c.ip || "Direct")}</span></div>
    </div></div>
    <div class="section"><div class="section-header">Recent events</div><div class="list" id="cam-evs"><div class="row"><div class="body muted">Loading…</div></div></div></div>
    <div style="margin:0 16px 16px"><button class="btn" data-camedit="${c.id}">Edit camera</button></div>`);
  api(`alarm/events?camera=${c.id}&limit=10`).then((evs) => { const el = $("#cam-evs"); if (el) el.innerHTML = evs.map(alarmEventRow).join("") || `<div class="row"><div class="body muted">Nothing yet</div></div>`; }).catch(() => {});
  $(".sheet-body").onclick = async (e) => {
    if (e.target.closest("[data-camfull]")) { const im = $(".sheet .live"); (im.requestFullscreen || im.webkitRequestFullscreen || (() => {})).call(im); return; }
    const r = e.target.closest("[data-camrec]");
    if (r) { r.textContent = "Recording…"; r.disabled = true; await api(`alarm/cameras/${c.id}/record`, { method: "POST" }); toast(`Recording ${S.alarm.settings.clip_seconds || 30} s clip`); return; }
    if (e.target.closest("[data-camedit]")) return openCameraForm(c, { label: c.name, go: () => openCamera(c.id) });
    const ev = e.target.closest("[data-aev]"); if (ev) return openAlarmEvent(ev.dataset.aev, { label: c.name, go: () => openCamera(c.id) });
  };
}
async function openCameraPicker() {
  openSheet("Add camera", `<div class="skeleton" style="margin-top:20px"></div>`);
  let h; try { h = await api("alarm/ha"); } catch (e) { h = { cameras: [], network: [], available: false }; }
  const added = new Set(S.alarm.cameras.map((c) => c.entity_id).filter(Boolean));
  const haCams = h.cameras.filter((c) => !added.has(c.entity_id));
  openSheet("Add camera", `
    <div class="section" style="margin-top:12px"><div class="section-header">From Home Assistant</div><div class="list">
      ${haCams.map((c) => `<button class="row has-icon tap" data-pick-ha="${esc(c.entity_id)}" data-name="${esc(c.name)}"><div class="icon-sq" style="background:var(--blue)">${I.camera}</div><div class="body"><div class="title">${esc(c.name)}</div><div class="subtitle">${esc(c.entity_id)}</div></div>${I.plus}</button>`).join("")
        || `<div class="row"><div class="body muted">${h.available ? "No cameras in Home Assistant yet (or all added)." : "Home Assistant isn't reachable from the add-on."}</div></div>`}</div>
      <div class="section-footer">Best for cameras already set up in Home Assistant (Reolink, Tapo, ONVIF, Frigate…). No passwords needed here.</div></div>
    <div class="section"><div class="section-header">Found on your network</div><div class="list">
      ${h.network.map((n, i) => `<button class="row has-icon tap" data-pick-net="${i}"><div class="icon-sq" style="background:var(--red)">${I.camera}</div><div class="body"><div class="title">${esc(n.name)}</div><div class="subtitle">${esc(n.brand || "Camera")} · ${esc(n.ip || "")}</div></div>${I.plus}</button>`).join("")
        || `<div class="row"><div class="body muted">No unadded cameras spotted on the network.</div></div>`}</div></div>
    <div class="section"><div class="list"><button class="row has-icon tap" data-pick-manual="1"><div class="icon-sq" style="background:var(--gray)">${I.plus}</div><div class="body"><div class="title">Enter camera details</div><div class="subtitle">IP address, login, snapshot or RTSP address</div></div>${I.chev}</button></div></div>`);
  const back = { label: "Add", go: openCameraPicker };
  $(".sheet-body").onclick = (e) => {
    const ha = e.target.closest("[data-pick-ha]"); if (ha) return openCameraForm({ source: "ha", entity_id: ha.dataset.pickHa, name: ha.dataset.name }, back, h);
    const n = e.target.closest("[data-pick-net]"); if (n) { const x = h.network[+n.dataset.pickNet]; return openCameraForm({ source: "direct", name: x.name, ip: x.ip, preset: x.preset, mac: x.mac }, back, h); }
    if (e.target.closest("[data-pick-manual]")) return openCameraForm({ source: "direct", preset: "generic" }, back, h);
  };
}
async function openCameraForm(c, back, h) {
  if (!h) { try { h = await api("alarm/ha"); } catch (e) { h = { motion_sensors: [] }; } }
  const isNew = !c.id;
  const modes = c.modes || ["night", "away"];
  const presets = S.alarm.presets;
  const sensors = h.motion_sensors || [];
  const motionVal = c.motion || "auto";
  openSheet(isNew ? "New camera" : "Edit camera", `
    <div class="section" style="margin-top:12px"><div class="list">
      <div class="row"><div class="body">Name</div><input type="text" id="cf-name" value="${esc(c.name || "")}" placeholder="Front door"></div>
      ${c.source === "ha" ? `<div class="row"><div class="body">Camera</div><span class="muted">${esc(c.entity_id)}</span></div>` : ""}
    </div></div>
    ${c.source === "direct" ? `<div class="section"><div class="section-header">Camera login</div><div class="list">
      <div class="row"><div class="body">Make</div><select class="inline" id="cf-preset">${Object.entries(presets).map(([k, l]) => `<option value="${k}" ${c.preset === k ? "selected" : ""}>${esc(l)}</option>`).join("")}</select>${I.chev}</div>
      <div class="row"><div class="body">IP address</div><input type="text" id="cf-ip" inputmode="decimal" value="${esc(c.ip || "")}" placeholder="192.168.10.50"></div>
      <div class="row"><div class="body">Channel</div><input type="text" id="cf-ch" inputmode="numeric" value="${esc(c.channel || "1")}" style="max-width:80px"></div>
      <div class="row"><div class="body">Username</div><input type="text" id="cf-user" value="${esc(c.username || "admin")}" autocapitalize="off" autocorrect="off"></div>
      <div class="row"><div class="body">Password</div><input id="cf-pass" type="password" placeholder="${c.has_password ? "•••••• (saved)" : "Camera password"}"></div>
    </div><div class="section-footer">Use the camera's own account. Filled in for the make you pick - change the addresses below only if your camera is different.</div></div>
    <div class="section"><div class="section-header">Addresses (optional)</div><div class="list">
      <div class="row"><div class="body">Snapshot</div><input type="text" id="cf-snap" placeholder="http://…/snapshot.jpg" value="${esc(c.snapshot_url || "")}" autocapitalize="off"></div>
      <div class="row"><div class="body">RTSP</div><input type="text" id="cf-rtsp" placeholder="rtsp://…" value="${esc(c.rtsp_url || "")}" autocapitalize="off"></div>
    </div></div>` : ""}
    <div class="section"><div class="section-header">Watch when armed</div><div class="chips" style="margin:0 16px" id="cf-modes">
      ${["home", "night", "away"].map((m) => `<button class="chip ${modes.includes(m) ? "on" : ""}" data-m="${m}">${MODE_ICON[m]} ${S.alarm.modes[m].label}</button>`).join("")}</div>
      <div class="section-footer">Indoor cameras usually only for Away; outdoor ones for Night and Away.</div></div>
    <div class="section"><div class="section-header">Motion</div><div class="list">
      <div class="row"><div class="body">Detect motion with</div><select class="inline" id="cf-motion">
        <option value="auto" ${motionVal === "auto" ? "selected" : ""}>Automatic</option>
        ${sensors.map((s) => `<option value="${esc(s.entity_id)}" ${motionVal === s.entity_id ? "selected" : ""}>${esc(s.name)}</option>`).join("")}
        <option value="off" ${motionVal === "off" ? "selected" : ""}>Off</option></select>${I.chev}</div>
      <div class="row"><div class="body">Sensitivity</div><select class="inline" id="cf-sens">${["low", "medium", "high"].map((v) => `<option ${(c.sensitivity || "medium") === v ? "selected" : ""} value="${v}">${v[0].toUpperCase() + v.slice(1)}</option>`).join("")}</select>${I.chev}</div>
      <div class="row"><div class="body">Record a clip on alarm</div>${sw("cf:rec", c.record !== false)}</div>
      <div class="row"><div class="body">Alert if it goes offline</div>${sw("cf:off", c.alert_offline !== false)}</div>
      ${!isNew ? `<div class="row"><div class="body">Enabled</div>${sw("cf:en", c.enabled !== false)}</div>` : ""}
    </div><div class="section-footer">Automatic uses the camera's motion sensor from Home Assistant when there is one, otherwise Sentinel compares pictures (ignores lights switching and night mode).</div></div>
    <div id="cf-preview"></div>
    <div class="hstack" style="margin:0 16px"><button class="btn tinted" data-cftest="1">Test</button><button class="btn" data-cfsave="1">${isNew ? "Add camera" : "Save"}</button></div>
    ${!isNew ? `<div style="margin:12px 16px 20px"><button class="btn plain red" data-cfdel="1">Remove camera</button></div>` : ""}`, { back });
  const body = $(".sheet-body");
  const collect = () => {
    const d = { source: c.source, name: $("#cf-name").value.trim(), modes: [...document.querySelectorAll("#cf-modes .chip.on")].map((b) => b.dataset.m),
      motion: $("#cf-motion").value, sensitivity: $("#cf-sens").value, record: $('[data-sw="cf:rec"]').checked, alert_offline: $('[data-sw="cf:off"]').checked };
    if (c.mac) d.mac = c.mac;
    if (c.id) d.id = c.id;
    const en = $('[data-sw="cf:en"]'); if (en) d.enabled = en.checked;
    if (c.source === "ha") d.entity_id = c.entity_id;
    if (c.source === "direct") {
      Object.assign(d, { preset: $("#cf-preset").value, ip: $("#cf-ip").value.trim(), channel: $("#cf-ch").value.trim(), username: $("#cf-user").value.trim() });
      if ($("#cf-pass").value) d.password = $("#cf-pass").value;
      const snap = $("#cf-snap").value.trim(), rtsp = $("#cf-rtsp").value.trim();
      if (snap !== (c.snapshot_url || "")) d.snapshot_url = snap;
      if (rtsp !== (c.rtsp_url || "")) d.rtsp_url = rtsp;
    }
    return d;
  };
  body.onclick = async (e) => {
    const chip = e.target.closest("#cf-modes .chip"); if (chip) return chip.classList.toggle("on");
    if (e.target.closest("[data-cftest]")) {
      const pv = $("#cf-preview"); pv.innerHTML = `<div class="section"><div class="list"><div class="row"><div class="body muted">Connecting to the camera…</div></div></div></div>`;
      const r = await api("alarm/cameras/test", { method: "POST", body: collect() }).catch((err) => ({ ok: false, error: err.message }));
      pv.innerHTML = r.ok ? `<div class="live-wrap" style="margin-bottom:12px"><img class="live" src="${r.image}"><div class="live-tag" style="background:var(--green)">✓ Works</div></div>`
        : `<div class="banner red">${I.warn}<div><b>No picture</b><span>${esc(r.error || "Failed")}</span></div></div>`;
      return;
    }
    if (e.target.closest("[data-cfsave]")) {
      try {
        const saved = await api(isNew ? "alarm/cameras" : `alarm/cameras/${c.id}`, { method: isNew ? "POST" : "PUT", body: collect() });
        await loadAlarm(); toast(isNew ? "Camera added" : "Saved"); closeSheet(); render();
        if (isNew) setTimeout(() => openCamera(saved.id), 450);
      } catch (err) { let m = err.message; try { m = JSON.parse(m).error; } catch (x) { /* */ } toast(m || "Couldn't save"); }
      return;
    }
    if (e.target.closest("[data-cfdel]")) {
      const ok = await actionSheet(`Remove ${c.name}? Its recorded events stay until they expire.`, [{ label: "Remove camera", value: 1, destructive: true }]);
      if (ok) { await api(`alarm/cameras/${c.id}`, { method: "DELETE" }); await loadAlarm(); closeSheet(); render(); }
    }
  };
}
async function openAlarmEvent(id, back) {
  let e = (S.alarm?.events || []).find((x) => x.id === id);
  if (!e) { const all = await api("alarm/events?limit=200"); e = all.find((x) => x.id === id); }
  if (!e) return toast("Event not found");
  const [label, color] = EV_KIND[e.kind] || [e.kind, "var(--gray)"];
  const snaps = Array.from({ length: e.snaps }, (_, i) => `api/alarm/media/${e.id}/${i}.jpg`);
  openSheet(label, `
    ${e.clip ? `<div class="live-wrap"><video class="live" src="api/alarm/media/${e.id}/clip.mp4" controls playsinline preload="metadata" poster="${snaps[0] || ""}"></video></div>`
      : snaps.length ? `<div class="live-wrap"><img class="live" id="ev-main" src="${snaps[0]}"></div>` : ""}
    ${snaps.length > 1 ? `<div class="snap-strip">${snaps.map((s) => `<img src="${s}" data-snap="${s}">`).join("")}</div>` : ""}
    <div class="section" style="margin-top:12px"><div class="list">
      <div class="row"><div class="body">What</div><span style="color:${color};font-weight:600">${esc(label)}</span></div>
      <div class="row"><div class="body">Where</div><span class="muted">${esc(e.camera_name || "")}</span></div>
      <div class="row"><div class="body">When</div><span class="muted">${new Date(e.ts * 1000).toLocaleString()}</span></div>
      <div class="row"><div class="body">Alarm was</div><span class="muted">${esc(S.alarm?.modes[e.mode]?.label || e.mode)}</span></div>
      ${e.detail ? `<div class="row"><div class="body small muted">${esc(e.detail)}</div></div>` : ""}
      ${!e.clip && e.kind !== "offline" ? `<div class="row"><div class="body small muted">${Date.now() / 1000 - e.ts < 90 ? "The clip is still being recorded…" : "No clip for this event."}</div></div>` : ""}
    </div></div>
    <div class="hstack" style="margin:0 16px 16px">${e.clip ? `<a class="btn tinted" href="api/alarm/media/${e.id}/clip.mp4" download="sentinel-${e.id}.mp4">Save clip</a>` : ""}
      <button class="btn plain red" data-evdel="1">Delete</button></div>`, { back });
  if (!e.ack) { api(`alarm/events/${e.id}/ack`, { method: "POST" }).then(() => { e.ack = 1; if (S.alarm) S.alarm.unacked = Math.max(0, S.alarm.unacked - 1); renderTabbar(); }).catch(() => {}); }
  $(".sheet-body").onclick = async (ev) => {
    const sn = ev.target.closest("[data-snap]"); if (sn && $("#ev-main")) { $("#ev-main").src = sn.dataset.snap; return; }
    if (ev.target.closest("[data-evdel]")) {
      const ok = await actionSheet("Delete this event and its pictures?", [{ label: "Delete", value: 1, destructive: true }]);
      if (ok) { await api(`alarm/events/${e.id}`, { method: "DELETE" }); await loadAlarm(); if (back) back.go(); else { closeSheet(); render(); } }
    }
  };
}
async function openAlarmEvents() {
  openSheet("Alarm events", `<div class="skeleton" style="margin-top:20px"></div>`);
  const evs = await api("alarm/events?limit=200").catch(() => []);
  const groups = {};
  evs.forEach((e) => { const k = new Date(e.ts * 1000).toDateString(); (groups[k] = groups[k] || []).push(e); });
  openSheet("Alarm events", Object.entries(groups).map(([k, l]) => `<div class="section"><div class="section-header">${k === new Date().toDateString() ? "Today" : esc(k)}</div><div class="list">${l.map(alarmEventRow).join("")}</div></div>`).join("")
    || `<div class="empty">${I.camera}<div>No events yet.</div></div>`);
  $(".sheet-body").onclick = (e) => { const r = e.target.closest("[data-aev]"); if (r) openAlarmEvent(r.dataset.aev, { label: "Events", go: openAlarmEvents }); };
}
async function panelActions(entity) {
  const p = S.alarm.panels.find((x) => x.entity_id === entity); if (!p) return;
  const act = await actionSheet(`${p.name} · ${(PANEL_STATE[p.state] || [p.state])[0]}`, [
    { label: "Disarm", value: "disarm" }, { label: "Arm home", value: "home" }, { label: "Arm night", value: "night" }, { label: "Arm away", value: "away" }]);
  if (!act) return;
  let code = null;
  if (p.code_format && !S.alarm.has_panel_code) { code = await askText(`Code for ${p.name}`, "Alarm code"); if (code == null) return; }
  const r = await api(`alarm/panels/${encodeURIComponent(entity)}/${act}`, { method: "POST", body: { code } }).catch(() => ({ ok: false }));
  toast(r.ok ? "Sent to the panel" : "The panel didn't accept that");
  await loadAlarm(); if (S.tab === "alarm") render();
}
async function openAlarmSettings() {
  openSheet("Alarm settings", `<div class="skeleton" style="margin-top:20px"></div>`);
  const [h, a] = await Promise.all([api("alarm/ha").catch(() => ({ actions: [], available: false })), loadAlarm()]);
  const s = a.settings;
  const actions = h.actions.filter((x) => !x.entity_id.startsWith("alarm_control_panel."));
  openSheet("Alarm settings", `
    <div class="section" style="margin-top:12px"><div class="section-header">When the alarm goes off, turn on</div><div class="list">
      ${actions.map((x) => `<div class="row"><div class="body"><div class="title">${esc(x.name)}</div><div class="subtitle">${esc(x.entity_id)}</div></div>${sw(`act:${x.entity_id}`, (s.actions || []).includes(x.entity_id))}</div>`).join("")
        || `<div class="row"><div class="body muted">${h.available ? "No sirens, lights, switches or scripts found in Home Assistant." : "Home Assistant isn't reachable."}</div></div>`}</div>
      <div class="section-footer">Only while armed. Your iPhone always gets a critical alert with a picture.</div></div>
    <div class="section"><div class="section-header">Alarm panel</div><div class="list">
      <div class="row"><div class="body">Follow this panel</div><select class="inline" id="as-link"><option value="">None</option>
        ${a.panels.map((p) => `<option value="${esc(p.entity_id)}" ${s.link_panel === p.entity_id ? "selected" : ""}>${esc(p.name)}</option>`).join("")}</select>${I.chev}</div>
      <div class="row"><div class="body">Panel code</div><input id="as-code" type="password" inputmode="numeric" placeholder="${a.has_panel_code ? "•••• (saved)" : "Optional"}"></div>
    </div><div class="section-footer">Linked: arming or disarming in Sentinel does the same on the panel, and the other way round. A triggered panel always alerts you.</div></div>
    <div class="section"><div class="section-header">Clips & storage</div><div class="list">
      <div class="row"><div class="body">Clip length</div><select class="inline" id="as-clip">${[10, 20, 30, 45, 60].map((v) => `<option value="${v}" ${+s.clip_seconds === v ? "selected" : ""}>${v} seconds</option>`).join("")}</select>${I.chev}</div>
      <div class="row"><div class="body">Keep events for</div><select class="inline" id="as-keep">${[7, 14, 30, 60, 90, 365].map((v) => `<option value="${v}" ${+s.keep_days === v ? "selected" : ""}>${v} days</option>`).join("")}</select>${I.chev}</div>
      <div class="row"><div class="body">Use at most</div><select class="inline" id="as-gb">${[2, 5, 10, 25, 50, 100].map((v) => `<option value="${v}" ${+s.max_gb === v ? "selected" : ""}>${v} GB</option>`).join("")}</select>${I.chev}</div>
      <div class="row"><div class="body">Wait between alarms</div><select class="inline" id="as-cool">${[30, 60, 120, 300].map((v) => `<option value="${v}" ${+s.cooldown === v ? "selected" : ""}>${v < 60 ? `${v} s` : `${v / 60} min`} per camera</option>`).join("")}</select>${I.chev}</div>
      <div class="row"><div class="body">Camera offline alerts</div>${sw("as:off", s.offline_alerts !== false)}</div>
    </div><div class="section-footer">Saved in Home Assistant's media folder (Media → My media → cudy_sentinel).${a.ffmpeg ? "" : " ffmpeg is missing, so only pictures are kept."}</div></div>`);
  const body = $(".sheet-body");
  const save = async (d) => { try { S.alarm = await api("alarm/settings", { method: "PUT", body: d }); toast("Saved"); } catch (e) { toast("Couldn't save"); } };
  body.onchange = (e) => {
    const t = e.target;
    if (t.dataset.sw?.startsWith("act:")) { const list = [...body.querySelectorAll('[data-sw^="act:"]')].filter((x) => x.checked).map((x) => x.dataset.sw.slice(4)); return save({ actions: list }); }
    if (t.dataset.sw === "as:off") return save({ offline_alerts: t.checked });
    const map = { "as-link": "link_panel", "as-clip": "clip_seconds", "as-keep": "keep_days", "as-gb": "max_gb", "as-cool": "cooldown", "as-code": "panel_code" };
    if (map[t.id]) return save({ [map[t.id]]: t.id === "as-link" || t.id === "as-code" ? t.value : +t.value });
  };
}
function alarmCard(o) {
  const a = o.alarm; if (!a || (!a.cameras && a.mode === "disarmed")) return "";
  const m = { disarmed: ["Disarmed", "var(--gray)"], home: ["Armed · Home", "var(--blue)"], night: ["Armed · Night", "var(--indigo)"], away: ["Armed · Away", "var(--red)"] }[a.mode];
  const alert = a.panel || a.offline;
  return `<div class="card tile fade-in" data-tab-go="alarm" style="${alert ? "box-shadow:inset 0 0 0 2px var(--red)" : ""}">
    <div class="card-title">${I.alarm} Alarm</div>
    <div class="big num" style="font-size:28px;color:${a.panel ? "var(--red)" : m[1]}">${a.panel ? "Triggered!" : m[0]}</div>
    <div class="small muted" style="margin-top:4px">${a.cameras} camera${a.cameras === 1 ? "" : "s"}${a.offline ? ` · <span style="color:var(--red)">${a.offline} offline</span>` : ""}${a.unacked ? ` · <b>${a.unacked} new event${a.unacked === 1 ? "" : "s"}</b>` : ""}</div>
  </div>`;
}

// ---------------------------------------------------------------- guest Wi-Fi
function guestCard(o) {
  const g = o.guest; if (!g) return "";
  return `<div class="card tile fade-in guest-card" data-open="guests">
    <div class="hstack" style="align-items:center"><div style="flex:1"><div class="card-title">${I.guest} Guest Wi-Fi</div>
      <div class="big num" style="font-size:24px;color:${g.enabled ? "var(--green)" : "var(--label)"}">${g.enabled ? "On" : "Off"}</div>
      <div class="small muted">${g.enabled ? `New devices get ${g.minutes} min${g.trial ? ` · ${g.trial} waiting for a code` : ""}` : "Tap to let a guest on safely"}</div></div>
      <button class="guest-toggle ${g.enabled ? "on" : ""}" data-guesttoggle="1" aria-label="Guest mode">${g.enabled ? "ON" : "OFF"}</button></div></div>`;
}
const GUEST_ST = { trial: ["Free time", "var(--orange)"], approved: ["Allowed", "var(--green)"], expired: ["Blocked", "var(--red)"], blocked: ["Blocked", "var(--red)"] };
const GRANT_LABEL = { permanent: "For good", "1d": "1 day", "7d": "1 week", "30d": "30 days" };
const mmss = (s) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
async function toggleGuest(on) {
  try { S.guest = await api("guest", { method: "PUT", body: { enabled: on } }); toast(on ? "Guest mode on" : "Guest mode off"); } catch (e) { return toast("Couldn't change guest mode"); }
  if (S.ov?.guest) S.ov.guest.enabled = on;
  if ($(".sheet.show") && S.guestOpen) openGuests(); else render();
}
let guestTimer = null;
async function openGuests() {
  S.guestOpen = true;
  let g; try { g = S.guest = await api("guest"); } catch (e) { return toast("Couldn't load"); }
  const row = (x) => {
    const [l, c] = GUEST_ST[x.status] || [x.status, "var(--gray)"];
    const sub = x.status === "trial" ? `<span data-gleft="${x.left}">${mmss(x.left)}</span> left · code <b>${x.code}</b>`
      : x.status === "approved" ? (x.until ? `Until ${new Date(x.until * 1000).toLocaleString([], { weekday: "short", hour: "2-digit", minute: "2-digit" })}` : "Allowed for good")
      : "Time ran out - blocked";
    return `<button class="row has-icon tap" data-guest="${x.mac}"><div class="icon-sq" style="background:${c}">${I.phone}</div>
      <div class="body"><div class="title">${esc(x.name || x.device)}${x.requested && x.status === "trial" ? ` <span class="pill orange">Asked</span>` : ""}</div>
      <div class="subtitle"><span style="color:${c}">${l}</span> · ${sub}</div></div>${I.chev}</button>`;
  };
  const html = `
    <div class="dev-hero"><button class="guest-toggle xl ${g.enabled ? "on" : ""}" data-guesttoggle="1">${g.enabled ? "ON" : "OFF"}</button>
      <h2>Guest mode is ${g.enabled ? "on" : "off"}</h2>
      <div class="muted small" style="max-width:320px;margin:0 auto">${g.enabled ? `Anyone new who joins your Wi-Fi gets ${g.minutes} minutes, then needs a code from ${esc(g.owner)}. You'll get each guest's code on your iPhone.` : "Turn on before a guest joins. Devices you already know aren't affected."}</div></div>
    ${!g.dns ? `<div class="banner orange">${I.warn}<div><b>The DNS shield is off</b><span>Guests won't see the sign-in page. Turn on dns_enabled in the add-on options and point your router's DNS at Home Assistant.</span></div></div>`
      : !g.portal_ok ? `<div class="banner orange">${I.warn}<div><b>Sign-in page couldn't start</b><span>${esc(g.portal_error || "")}. Guests still get the time limit and you still get their codes.</span></div></div>` : ""}
    <div class="section"><div class="list"><button class="row has-icon tap" data-open="portalport"><div class="icon-sq" style="background:${g.portal_ok ? "var(--blue)" : "var(--orange)"}">${I.globe}</div>
      <div class="body"><div class="title">Sign-in page</div><div class="subtitle">${g.portal_ok ? `Port ${g.portal_port} · ${g.popup ? "pops up by itself" : "guests open the link or QR"}` : esc(g.portal_error || "Not running")}</div></div>${I.chev}</button></div></div>
    <div class="section"><div class="section-header">Guests</div><div class="list">${g.guests.map(row).join("") || `<div class="row"><div class="body muted">No guests yet. They'll appear here as they join.</div></div>`}</div></div>
    ${g.wifi_ssid ? `<div class="section"><div class="section-header">Share the Wi-Fi</div><div class="card" style="margin:0 16px;text-align:center">
      <img src="api/guest/wifi-qr.svg?t=${Date.now()}" class="qr" alt="Wi-Fi QR code"><div style="font-weight:600;margin-top:8px">${esc(g.wifi_ssid)}</div>
      ${g.wifi_password ? `<div class="muted small">Password: <span class="code">${esc(g.wifi_password)}</span></div>` : ""}
      <div class="muted small" style="margin-top:6px">Guests point their camera at this to join.</div>
      ${!g.popup && g.portal_ok ? `<img src="api/guest/portal-qr.svg?t=${Date.now()}" class="qr" style="margin-top:18px" alt="Sign-in page QR code"><div style="font-weight:600;margin-top:8px">Then sign in here</div><div class="muted small code">${esc(g.portal_url)}</div>` : ""}</div></div>` : ""}
    <div class="section"><div class="section-header">Settings</div><div class="list">
      <div class="row"><div class="body">Free time</div><select class="inline" id="g-min">${[5, 10, 15, 30, 45, 60, 120].map((v) => `<option value="${v}" ${+g.minutes === v ? "selected" : ""}>${v} minutes</option>`).join("")}</select>${I.chev}</div>
      <div class="row"><div class="body">A correct code allows them</div><select class="inline" id="g-grant">${g.grants.map((v) => `<option value="${v}" ${g.grant === v ? "selected" : ""}>${GRANT_LABEL[v]}</option>`).join("")}</select>${I.chev}</div>
      <div class="row"><div class="body">Ask for access from</div><input type="text" id="g-owner" value="${esc(g.owner)}"></div>
      <div class="row"><div class="body">Wi-Fi name</div><input type="text" id="g-ssid" value="${esc(g.wifi_ssid)}" placeholder="For the QR code" autocapitalize="off"></div>
      <div class="row"><div class="body">Wi-Fi password</div><input type="text" id="g-pw" value="${esc(g.wifi_password)}" placeholder="Optional" autocapitalize="off" autocorrect="off"></div>
    </div><div class="section-footer">Tip: use your Cudy's guest network so guests can't see your other devices. On joining, iPhones and Android phones pop up the sign-in page by themselves; on a laptop, open any http:// page.</div></div>`;
  openSheet("Guest Wi-Fi", html);
  const body = $(".sheet-body");
  clearInterval(guestTimer);
  guestTimer = setInterval(() => {
    if (!document.querySelector("[data-gleft]")) { clearInterval(guestTimer); return; }
    document.querySelectorAll("[data-gleft]").forEach((el) => { const s = Math.max(0, +el.dataset.gleft - 1); el.dataset.gleft = s; el.textContent = mmss(s); });
  }, 1000);
  body.onchange = async (e) => {
    const map = { "g-min": ["minutes", (v) => +v], "g-grant": ["grant", (v) => v], "g-owner": ["owner", (v) => v], "g-ssid": ["wifi_ssid", (v) => v], "g-pw": ["wifi_password", (v) => v] };
    const m = map[e.target.id]; if (!m) return;
    S.guest = await api("guest", { method: "PUT", body: { [m[0]]: m[1](e.target.value) } }).catch(() => null);
    toast(S.guest ? "Saved" : "Couldn't save");
    if (["g-ssid", "g-pw"].includes(e.target.id)) openGuests();
  };
  body.onclick = async (e) => {
    if (e.target.closest("[data-guesttoggle]")) return toggleGuest(!g.enabled);
    if (e.target.closest('[data-open="portalport"]')) return openPortalPort();
    const r = e.target.closest("[data-guest]"); if (!r) return;
    const x = g.guests.find((y) => y.mac === r.dataset.guest);
    const btns = [];
    if (x.status !== "approved") {
      btns.push({ label: `Allow ${GRANT_LABEL[g.grant].toLowerCase()}`, value: ["approve", { grant: g.grant }] });
      Object.keys(GRANT_LABEL).filter((k) => k !== g.grant).forEach((k) => btns.push({ label: `Allow for ${GRANT_LABEL[k].toLowerCase()}`, value: ["approve", { grant: k }] }));
    }
    if (x.status === "trial") btns.push({ label: "Give 30 more minutes", value: ["extend", { minutes: 30 }] }, { label: "New code", value: ["code", {}] });
    if (x.status !== "trial" && x.status !== "approved") btns.push({ label: "Give 30 minutes", value: ["extend", { minutes: 30 }] });
    if (x.status !== "expired" && x.status !== "blocked") btns.push({ label: "Block now", value: ["block", {}], destructive: true });
    btns.push({ label: "Forget this guest", value: ["forget", {}], destructive: true });
    const pick = await actionSheet(`${x.name || x.device}${x.status === "trial" ? ` · code ${x.code}` : ""}`, btns);
    if (!pick) return;
    await api(`guest/${encodeURIComponent(x.mac)}/${pick[0]}`, { method: "POST", body: pick[1] }).catch(() => toast("Failed"));
    toast({ approve: "Allowed", extend: "Time added", code: "New code made", block: "Blocked", forget: "Forgotten" }[pick[0]]);
    openGuests();
  };
}

// ---------------------------------------------------------------- usage tracker, ports, guest page port
const fmtMin = (m) => { m = Math.round(+m || 0); if (m < 60) return `${m} min`; const h = Math.floor(m / 60); return `${h} h${m % 60 ? ` ${String(m % 60).padStart(2, "0")}` : ""}`; };
const UCAT = (c) => (S.meta?.traffic_categories?.[c]?.color) || "var(--blue)";
const appIcon = (a, size = "") => `<div class="icon-sq ${size}" style="background:${UCAT(a.category)};font:700 ${size ? 30 : 15}px -apple-system,system-ui">${esc((a.label || "?").replace(/^www\./, "")[0].toUpperCase())}</div>`;
function usageBars(apps, max) {
  return apps.map((a) => `<button class="row has-icon tap" data-uapp="${esc(a.app)}">${appIcon(a)}<div class="body"><div class="title">${esc(a.label)}</div>
    <div class="ubar"><i style="width:${Math.max(3, Math.round(a.minutes / (max || 1) * 100))}%;background:${UCAT(a.category)}"></i></div>
    <div class="subtitle">${a.devices > 1 ? `${a.devices} devices · ` : ""}${a.bytes ? fmtBytes(a.bytes) : ""}${a.last ? `${a.bytes ? " · " : ""}last ${clock(a.last)}` : ""}</div></div>
    <span class="num" style="font-weight:600">${fmtMin(a.minutes)}</span></button>`).join("");
}
S.devUsage = {};
async function fillDeviceUsage(mac) {
  const el = $("#dev-usage"); if (!el) return;
  if (S.devUsage[mac]) el.innerHTML = S.devUsage[mac];
  try {
    const [u, conns] = await Promise.all([api(`app-usage?mac=${encodeURIComponent(mac)}&days=1`), api(`devices/${encodeURIComponent(mac)}/connections`)]);
    const top = u.apps.slice(0, 5);
    const html = `<div class="section"><div class="section-header prominent">Usage today <button data-usage-dev="${mac}">${u.total_minutes ? fmtMin(u.total_minutes) : "Details"}</button></div>
      <div class="list">${top.length ? usageBars(top, top[0].minutes) : `<div class="row"><div class="body muted">No app or site use recorded today.</div></div>`}</div>
      <div class="section-footer">${u.accurate ? "Measured from this device's connections." : "Estimated from the sites it looks up."}</div></div>
    ${conns.length ? `<div class="section"><div class="section-header prominent">Connections now <button data-ports-dev="${mac}">Ports</button></div><div class="list">
      ${conns.slice(0, 6).map((c) => `<div class="row"><div class="body"><div class="title">${esc(c.app || c.domain || c.remote)}</div>
        <div class="subtitle">${esc(c.service)} · ${c.proto.toUpperCase()} ${c.port}${c.domain && c.app ? ` · ${esc(c.domain)}` : ""}</div></div><span class="muted small">${fmtBytes(c.bytes)}</span></div>`).join("")}</div></div>` : ""}`;
    S.devUsage[mac] = html;
    if ($("#dev-usage") && S.sheetMac === mac) $("#dev-usage").innerHTML = html;
  } catch (e) { /* tracker not ready */ }
}
async function openUsage(mac = null, days = 1) {
  const title = mac ? "Usage" : "Usage tracker";
  openSheet(title, `<div class="skeleton" style="margin-top:20px"></div>`);
  const u = await api(`app-usage?days=${days}${mac ? `&mac=${encodeURIComponent(mac)}` : ""}`).catch(() => null);
  if (!u) return toast("Couldn't load usage");
  const max = u.apps[0]?.minutes || 1;
  const name = mac ? (S.devices || []).find((x) => x.mac === mac)?.name || mac : null;
  openSheet(title, `
    <div class="dev-hero"><div class="icon-sq xl" style="background:var(--indigo)">${I.clock}</div>
      <h2>${fmtMin(u.total_minutes)}</h2><div class="muted small">${name ? esc(name) + " · " : "All devices · "}${days === 1 ? "today" : `last ${days} days`}</div></div>
    <div class="segmented" style="margin:0 16px 16px">${[[1, "Today"], [7, "7 days"], [30, "30 days"]].map(([d, l]) => `<button class="${d === days ? "on" : ""}" data-udays="${d}">${l}</button>`).join("")}</div>
    <div class="section"><div class="section-header">Apps &amp; sites</div><div class="list">${usageBars(u.apps.slice(0, 25), max) || `<div class="row"><div class="body muted">Nothing recorded yet. Usage builds up as devices go online.</div></div>`}</div>
      <div class="section-footer">${u.accurate ? "Time counts minutes where a device was actively moving data with the app." : "Estimated from DNS lookups: time between lookups less than 4 minutes apart counts as use. With an OpenWrt router (or devices routed through Home Assistant) Sentinel measures real traffic instead."} Content isn't read: it's encrypted, so Sentinel sees which service, when and how much.</div></div>
    ${!mac && u.devices.length ? `<div class="section"><div class="section-header">By device</div><div class="list">${u.devices.map((x) => {
      const d = (S.devices || []).find((y) => y.mac === x.mac) || { mac: x.mac, name: x.name };
      return `<button class="row has-icon tap" data-udev="${x.mac}">${devIcon(d)}<div class="body"><div class="title">${esc(x.name)}</div><div class="subtitle">${x.apps} app${x.apps === 1 ? "" : "s"}${x.bytes ? ` · ${fmtBytes(x.bytes)}` : ""}</div></div><span class="num" style="font-weight:600">${fmtMin(x.minutes)}</span>${I.chev}</button>`; }).join("")}</div></div>` : ""}
    ${!mac ? `<div class="section"><div class="list"><button class="row has-icon tap" data-ports-dev=""><div class="icon-sq" style="background:var(--teal)">${I.globe}</div><div class="body"><div class="title">Ports &amp; connections</div><div class="subtitle">Which devices use which ports</div></div>${I.chev}</button></div></div>` : ""}`,
    mac ? { back: { label: name, go: () => openDevice(mac) } } : undefined);
  $(".sheet-body").onclick = (e) => {
    const dd = e.target.closest("[data-udays]"); if (dd) return openUsage(mac, +dd.dataset.udays);
    const a = e.target.closest("[data-uapp]"); if (a) return openUsageApp(a.dataset.uapp, days, { label: "Usage", go: () => openUsage(mac, days) });
    const dv = e.target.closest("[data-udev]"); if (dv) return openUsage(dv.dataset.udev, days);
    const p = e.target.closest("[data-ports-dev]"); if (p) return openPorts(p.dataset.portsDev || null);
  };
}
async function openUsageApp(app, days, back) {
  const d = await api(`app-usage/${encodeURIComponent(app)}?days=${Math.max(7, days)}`).catch(() => null);
  if (!d) return;
  const max = Math.max(1, ...d.per_day.map((x) => x.minutes));
  const total = d.devices.reduce((s, x) => s + x.minutes, 0);
  openSheet(d.label, `
    <div class="dev-hero">${appIcon(d, "xl")}<h2>${fmtMin(total)}</h2><div class="muted small">${esc(d.label)} · last ${Math.max(7, days)} days</div></div>
    <div class="card" style="margin:0 16px 16px"><div class="day-bars">${d.per_day.map((x) => `<div title="${x.day}: ${fmtMin(x.minutes)}"><i style="height:${Math.max(4, Math.round(x.minutes / max * 100))}%;background:${UCAT(d.category)}"></i><span>${new Date(x.day + "T12:00").toLocaleDateString([], { weekday: "narrow" })}</span></div>`).join("")}</div></div>
    <div class="section"><div class="section-header">Who used it</div><div class="list">${d.devices.map((x) => {
      const dv = (S.devices || []).find((y) => y.mac === x.mac) || { mac: x.mac, name: x.name };
      return `<button class="row has-icon tap" data-udev="${x.mac}">${devIcon(dv)}<div class="body"><div class="title">${esc(x.name)}</div><div class="subtitle">Last used ${ago(x.last)}${x.bytes ? ` · ${fmtBytes(x.bytes)}` : ""}</div></div><span class="num" style="font-weight:600">${fmtMin(x.minutes)}</span>${I.chev}</button>`; }).join("") || `<div class="row"><div class="body muted">No use recorded.</div></div>`}</div>
    <div class="section-footer">Want to limit it? Add it to a block rule with a schedule in Shield.</div></div>`, { back });
  $(".sheet-body").onclick = (e) => { const dv = e.target.closest("[data-udev]"); if (dv) openUsage(dv.dataset.udev, 1); };
}
async function openPorts(mac = null, days = 1) {
  openSheet("Ports", `<div class="skeleton" style="margin-top:20px"></div>`);
  const p = await api(`ports?days=${days}${mac ? `&mac=${encodeURIComponent(mac)}` : ""}`).catch(() => null);
  if (!p) return toast("Couldn't load ports");
  const conns = mac ? await api(`devices/${encodeURIComponent(mac)}/connections`).catch(() => []) : [];
  const name = mac ? (S.devices || []).find((x) => x.mac === mac)?.name || mac : null;
  openSheet(name ? `${name}: ports` : "Ports & connections", `
    ${!p.available ? `<div class="banner orange">${I.warn}<div><b>Port details need connection data</b><span>Your Cudy's standard firmware doesn't share which ports devices use. Use a Cudy on OpenWrt (added with SSH), or route devices through Home Assistant (VPN gateway mode), and this fills in by itself.</span></div></div>` : ""}
    <div class="segmented" style="margin:14px 16px 16px">${[[1, "Today"], [7, "7 days"], [30, "30 days"]].map(([d, l]) => `<button class="${d === days ? "on" : ""}" data-pdays="${d}">${l}</button>`).join("")}</div>
    ${conns.length ? `<div class="section"><div class="section-header">Open right now</div><div class="list">${conns.slice(0, 20).map((c) => `<div class="row"><div class="body"><div class="title">${esc(c.app || c.domain || c.remote)}</div><div class="subtitle">${esc(c.service)} · ${c.proto.toUpperCase()} ${c.port} · ${esc(c.remote)}</div></div><span class="muted small">${fmtBytes(c.bytes)}</span></div>`).join("")}</div></div>` : ""}
    <div class="section"><div class="section-header">${mac ? "Ports used" : "Ports used on your network"}</div><div class="list">${p.ports.map((x, i) => `
      <button class="row has-icon tap" data-port="${i}"><div class="icon-sq" style="background:${x.risky ? "var(--red)" : x.port === 443 || x.port === 80 ? "var(--blue)" : "var(--teal)"};font:700 12px -apple-system,system-ui">${x.port}</div>
      <div class="body"><div class="title">${esc(x.service)}${x.risky ? ` <span class="pill red">Check</span>` : ""}</div>
      <div class="subtitle">${x.proto.toUpperCase()} ${x.port}${mac ? "" : ` · ${x.devices} device${x.devices === 1 ? "" : "s"}`}${x.conns ? ` · ${x.conns} connection${x.conns === 1 ? "" : "s"}` : ""}</div></div>
      <span class="muted small">${fmtBytes(x.bytes)}</span>${mac ? "" : I.chev}</button>`).join("") || `<div class="row"><div class="body muted">${p.available ? "Nothing recorded yet." : "No connection data yet."}</div></div>`}</div>
      <div class="section-footer">The remote port each device connected to. 443 is ordinary secure web traffic; anything marked Check is worth a look.</div></div>`,
    mac ? { back: { label: name, go: () => openDevice(mac) } } : undefined);
  $(".sheet-body").onclick = async (e) => {
    const dd = e.target.closest("[data-pdays]"); if (dd) return openPorts(mac, +dd.dataset.pdays);
    const r = e.target.closest("[data-port]"); if (!r || mac) return;
    const x = p.ports[+r.dataset.port];
    const pick = await actionSheet(`${x.service} · ${x.proto.toUpperCase()} ${x.port}${x.risky ? ` - ${x.risky}` : ""}`, x.macs.map((m) => ({ label: m.name, value: m.mac })));
    if (pick) openPorts(pick);
  };
}
async function openPortalPort() {
  openSheet("Sign-in page", `<div class="skeleton" style="margin-top:20px"></div>`);
  let info; try { info = await api("guest/port"); } catch (e) { return toast("Couldn't load"); }
  const back = { label: "Guest Wi-Fi", go: openGuests };
  openSheet("Sign-in page", `
    <div class="dev-hero"><div class="icon-sq xl" style="background:${info.ok ? "var(--green)" : "var(--orange)"}">${I.guest}</div>
      <h2>Port ${info.port}</h2><div class="muted small">${info.ok ? (info.popup ? "Pops up on guests' phones by itself" : "Guests open it from the link or QR code") : esc(info.error || "Not running")}</div></div>
    ${!info.popup ? `<div class="card" style="margin:0 16px 16px;text-align:center"><img class="qr" src="api/guest/portal-qr.svg?t=${Date.now()}" alt="QR code for the guest sign-in page">
      <div style="font-weight:600;margin-top:8px" class="code">${esc(info.url)}</div><div class="muted small" style="margin-top:4px">Show this to guests after they join the Wi-Fi.</div></div>` : ""}
    <div class="section"><div class="section-header">Choose the port</div><div class="list">
      <div class="row"><div class="body">Port</div><input type="number" id="pp-port" inputmode="numeric" min="1" max="65535" value="${info.port}" style="max-width:110px"></div>
      <button class="row tap" data-ppfree="${info.suggested}"><div class="body" style="color:var(--blue)">Pick a free port</div><span class="muted">${info.suggested}</span></button>
    </div><div class="section-footer">iPhones and Android phones only check port 80 for a sign-in page, so 80 is the only port where it pops up by itself. On any other port guests still get their time limit and you still get their codes; they open the page from the link or QR code.${info.port80 && info.port !== 80 ? ` Port 80 is in use by ${esc(info.port80)}.` : ""}</div></div>
    <div style="margin:0 16px 16px"><button class="btn" data-ppsave="1">Use this port</button></div>
    <div class="section"><div class="section-header">Ports in use on Home Assistant</div><div class="list">${info.listening.map((p) => `
      <button class="row tap" data-ppuse="${p.port}" ${p.port === info.port ? "disabled" : ""}><div class="body"><div class="title">${p.port} <span class="muted small">${p.proto.toUpperCase()}</span></div>
      <div class="subtitle">${esc(p.name || "Unknown app")}</div></div>${p.port === info.port && info.ok ? `<span class="pill green">Sign-in page</span>` : `<span class="muted small">In use</span>`}</button>`).join("")}</div>
      <div class="section-footer">From the Home Assistant machine itself. Names come from your add-ons where Home Assistant shares them.</div></div>`, { back });
  const body = $(".sheet-body");
  body.onclick = async (e) => {
    const f = e.target.closest("[data-ppfree]"); if (f) { $("#pp-port").value = f.dataset.ppfree; return; }
    const u = e.target.closest("[data-ppuse]"); if (u) return toast(`Port ${u.dataset.ppuse} is taken`);
    if (e.target.closest("[data-ppsave]")) {
      const port = +$("#pp-port").value;
      try { await api("guest/port", { method: "PUT", body: { port } }); toast(`Sign-in page on port ${port}`); openPortalPort(); }
      catch (err) { let m = err.message; try { m = JSON.parse(m).error; } catch (x) { /* */ } toast(m || "Couldn't use that port"); }
    }
  };
}
function usageCard(o) {
  const u = o.usage; if (!u || !u.apps?.length) return "";
  return `<div class="card tile fade-in" data-open="usage"><div class="card-title">${I.clock} Usage today</div>
    <div class="big num" style="font-size:26px">${fmtMin(u.total_minutes)}</div>
    <div class="small muted" style="margin-top:4px">${u.apps.slice(0, 3).map((a) => `${esc(a.label)} ${fmtMin(a.minutes)}`).join(" · ")}</div></div>`;
}

const fmtB = (b) => { b = +b || 0; return b < 1024 ? `${b} B` : b < 1048576 ? `${(b / 1024).toFixed(b < 10240 ? 1 : 0)} KB` : fmtBytes(b); };
// ---------------------------------------------------------------- traffic tab: live inspector, leaks, usage, ports, shield
S.tseg = "live"; S.frames = []; S.lastFrame = 0; S.tfilter = ""; S.tdev = ""; S.tpaused = false; S.tquick = "all";
const TSEGS = [["live", "Live"], ["leaks", "Leaks"], ["usage", "Usage"], ["ports", "Ports"], ["shield", "Shield"]];
const QUICK = [["all", "All", ""], ["flagged", "Flagged", "flagged"], ["blocked", "Blocked", "blocked"], ["web", "Web", "tls or http or quic"],
  ["dns", "Lookups", "dns"], ["plain", "Unencrypted", "plain"], ["packets", "Packets", "packet"]];
const LEVEL = { high: ["var(--red)", "Sharing data"], medium: ["var(--orange)", "Some tracking"], low: ["var(--yellow)", "Light tracking"], info: ["var(--green)", "Looks clean"] };
const VERDICT_COLOR = { "Sharing data": "var(--red)", "Some tracking": "var(--orange)", "Worth a look": "var(--yellow)", "Light tracking": "var(--yellow)", "Looks clean": "var(--green)", "Not enough data yet": "var(--gray)" };
const SEV = { error: ["var(--red)", "Error"], warning: ["var(--orange)", "Warning"], note: ["var(--blue)", "Note"], chat: ["var(--gray)", "Info"] };
const devName = (mac) => (S.devices || []).find((d) => d.mac === mac)?.name || mac;
function effectiveFilter() {
  const parts = [];
  if (S.tdev) parts.push(`mac == "${S.tdev}"`);
  const q = QUICK.find((x) => x[0] === S.tquick); if (q && q[2]) parts.push(`(${q[2]})`);
  if (S.tfilter.trim()) parts.push(`(${S.tfilter.trim()})`);
  return parts.join(" and ");
}
function frameRow(f) {
  const where = f.domain || (f.dst && f.dst !== f.src ? f.dst : "") || "";
  return `<button class="frow c-${f.color}" data-frame="${f.id}"><span class="fstripe"></span><div class="fbody">
    <div class="fline1"><span class="ftime">${new Date(f.ts * 1000).toLocaleTimeString([], { hour12: false })}</span><span class="fproto">${esc(f.proto)}</span>
      <span class="fdev">${esc(f.device || f.src || "")}</span>${f.blocked ? `<span class="pill red">Blocked</span>` : f.flag ? `<span class="pill orange">${esc(f.flag.split(":")[0])}</span>` : f.plain ? `<span class="pill yellow">Plain</span>` : ""}</div>
    <div class="fline2">${f.dir === "in" ? "← " : "→ "}${esc(where)}${f.dport ? `<span class="muted">:${f.dport}</span>` : ""}${f.app && f.app !== f.domain ? ` <span class="muted">· ${esc(f.app)}</span>` : ""}</div>
    <div class="fline3">${esc(f.info || "")}</div></div></button>`;
}
function viewLive() {
  const dev = S.tdev ? devName(S.tdev) : "All devices";
  return `<div class="ins-bar">
    <div class="ins-filter"><input type="text" id="tfilter" placeholder='Filter, e.g. device contains "TV" and tls' value="${esc(S.tfilter)}" autocapitalize="off" autocorrect="off" spellcheck="false" enterkeyhint="search">
      <button data-fhelp="1" aria-label="Filter help">?</button></div>
    <div id="tfilter-err" class="ferr">${esc(S.tferr || "")}</div>
    <div class="chips scroll">${QUICK.map(([k, l]) => `<button class="chip ${S.tquick === k ? "on" : ""}" data-quick="${k}">${l}</button>`).join("")}</div>
    <div class="ins-actions">
      <button class="pillbtn" data-tdev="1">${I.devices}<span>${esc(dev)}</span></button>
      <button class="pillbtn ${S.capRunning ? "recording" : ""}" data-capture="1"><i class="recdot"></i><span>${S.capRunning ? `Capturing · ${S.capPackets || 0}` : "Capture"}</span></button>
      <button class="pillbtn" data-tpause="1">${S.tpaused ? "▶ Resume" : "❚❚ Pause"}</button>
      <button class="pillbtn" data-tools="1">${I.gauge}<span>Analyse</span></button>
    </div></div>
  <div class="section" style="margin-top:6px"><div class="section-header"><span>${S.tpaused ? "Paused" : "Live"} · <span id="fcount">${S.frames.length}</span> shown</span> <a href="#" data-texport="1" style="float:right;text-transform:none">Export CSV</a></div>
    <div class="list frames" id="frames">${S.frames.map(frameRow).join("") || `<div class="row"><div class="body muted">Nothing matches yet. Traffic appears here as devices use the network.</div></div>`}</div>
    <div class="section-footer">Colours: <span class="lg c-flag">tracking / data sharing</span> <span class="lg c-blocked">blocked</span> <span class="lg c-plain">unencrypted</span> <span class="lg c-tls">encrypted web</span> <span class="lg c-dns">lookup</span>. Tap any line for its full details.</div></div>`;
}
async function loadFrames(reset = false) {
  if (reset) { S.frames = []; S.lastFrame = 0; S.liveSig = effectiveFilter(); }
  let r;
  try { r = await api(`inspect/frames?limit=${reset ? 250 : 200}&since=${S.lastFrame}&filter=${encodeURIComponent(effectiveFilter())}`); S.tferr = ""; }
  catch (e) { let m = e.message; try { m = JSON.parse(m).error; } catch (x) { /* */ } S.tferr = m; const el = $("#tfilter-err"); if (el) el.textContent = m; return; }
  const el = $("#tfilter-err"); if (el) el.textContent = "";
  S.lastFrame = r.last_id;
  if (!r.frames.length && !reset) return;
  S.frames = r.frames.concat(S.frames).slice(0, 400);
  const box = $("#frames");
  if (box && !reset) { box.insertAdjacentHTML("afterbegin", r.frames.map(frameRow).join("")); while (box.children.length > 400) box.lastElementChild.remove(); const fc = $("#fcount"); if (fc) fc.textContent = S.frames.length; }
  else if (S.tab === "shield" && S.tseg === "live") renderTraffic();
}
setInterval(() => {
  if (document.hidden || S.tab !== "shield" || S.tseg !== "live" || S.tpaused || $(".sheet.show")) return;
  loadFrames(false);
}, 2000);
function renderTraffic() {
  const v = $("#view"); if (!v || S.tab !== "shield") return;
  const focus = document.activeElement?.id === "tfilter";
  const pos = focus ? $("#tfilter").selectionStart : null;
  v.innerHTML = viewTraffic();
  if (focus) { const i = $("#tfilter"); i.focus(); i.setSelectionRange(pos, pos); }
}
function viewTraffic() {
  const seg = S.tseg;
  let body = "";
  if (seg === "live") body = viewLive();
  else if (seg === "leaks") body = viewLeaks();
  else if (seg === "usage") body = S.tusage ? usageBody(S.tusage, null, S.tdays || 1) : `<div class="skeleton"></div>`;
  else if (seg === "ports") body = S.tports ? portsBody(S.tports, null, S.tpdays || 1, []) : `<div class="skeleton"></div>`;
  else { S.hideTitle = true; try { body = viewShield(); } finally { S.hideTitle = false; } }
  const sub = { live: "Everything on your network, as it happens", leaks: "Which devices share your data", usage: "Who uses what, for how long",
    ports: "Which devices use which ports", shield: "Ad, tracker and threat blocking" }[seg];
  return `${largeTitle("Traffic", sub)}<div class="segmented tseg" style="margin:0 16px 14px">${TSEGS.map(([k, l]) => `<button class="${seg === k ? "on" : ""}" data-tseg="${k}">${l}</button>`).join("")}</div>${body}`;
}
async function loadTrafficSeg() {
  const seg = S.tseg;
  if (seg === "live") {
    if (!S.devices.length) await refreshDevices();
    if (!S.frames.length || S.liveSig !== effectiveFilter()) await loadFrames(true);
    refreshCaptureState(); return;
  }
  if (seg === "leaks") { S.tleaks = await api(`leaks?days=${S.tldays || 7}`).catch(() => S.tleaks); }
  if (seg === "usage") { S.tusage = await api(`app-usage?days=${S.tdays || 1}`).catch(() => S.tusage); }
  if (seg === "ports") { S.tports = await api(`ports?days=${S.tpdays || 1}`).catch(() => S.tports); }
  if (seg === "shield") { await Promise.all([refreshSettings(), loadRules().catch(() => {}), refreshDNS()]); }
  if (S.tab === "shield" && S.tseg === seg) renderTraffic();
}
async function refreshCaptureState() {
  try { const c = await api("capture"); const run = c.captures.find((x) => x.running); S.capRunning = !!run; S.capPackets = run?.packets || 0; S.capList = c; } catch (e) { /* */ }
}
// usage & ports bodies reused from the sheets
function usageBody(u, mac, days) {
  const max = u.apps[0]?.minutes || 1;
  return `<div class="dev-hero" style="padding-top:4px"><h2 style="margin-top:0">${fmtMin(u.total_minutes)}</h2><div class="muted small">All devices · ${days === 1 ? "today" : `last ${days} days`}</div></div>
    <div class="segmented" style="margin:0 16px 16px">${[[1, "Today"], [7, "7 days"], [30, "30 days"]].map(([d, l]) => `<button class="${d === days ? "on" : ""}" data-tudays="${d}">${l}</button>`).join("")}</div>
    <div class="section"><div class="section-header">Apps &amp; sites</div><div class="list">${usageBars(u.apps.slice(0, 30), max) || `<div class="row"><div class="body muted">Nothing recorded yet.</div></div>`}</div>
    <div class="section-footer">${u.accurate ? "Measured from real traffic." : "Estimated from lookups."} Tap an app to see who used it.</div></div>
    ${u.devices.length ? `<div class="section"><div class="section-header">By device</div><div class="list">${u.devices.map((x) => {
      const d = (S.devices || []).find((y) => y.mac === x.mac) || { mac: x.mac, name: x.name };
      return `<button class="row has-icon tap" data-udev="${x.mac}">${devIcon(d)}<div class="body"><div class="title">${esc(x.name)}</div><div class="subtitle">${x.apps} app${x.apps === 1 ? "" : "s"}${x.bytes ? ` · ${fmtB(x.bytes)}` : ""}</div></div><span class="num" style="font-weight:600">${fmtMin(x.minutes)}</span>${I.chev}</button>`; }).join("")}</div></div>` : ""}`;
}
function portsBody(p, mac, days) {
  return `${!p.available ? `<div class="banner orange">${I.warn}<div><b>Port details need connection data</b><span>Stock Cudy firmware doesn't share which ports devices use. A Cudy on OpenWrt (added with SSH), or devices routed through Home Assistant, fill this in.</span></div></div>` : ""}
    <div class="segmented" style="margin:0 16px 16px">${[[1, "Today"], [7, "7 days"], [30, "30 days"]].map(([d, l]) => `<button class="${d === days ? "on" : ""}" data-tpdays="${d}">${l}</button>`).join("")}</div>
    <div class="section"><div class="list">${p.ports.map((x, i) => `<button class="row has-icon tap" data-tport="${i}"><div class="icon-sq" style="background:${x.risky ? "var(--red)" : x.port === 443 || x.port === 80 ? "var(--blue)" : "var(--teal)"};font:700 12px -apple-system,system-ui">${x.port}</div>
      <div class="body"><div class="title">${esc(x.service)}${x.risky ? ` <span class="pill red">Check</span>` : ""}</div><div class="subtitle">${x.proto.toUpperCase()} ${x.port} · ${x.devices} device${x.devices === 1 ? "" : "s"}${x.conns ? ` · ${x.conns} connections` : ""}</div></div>
      <span class="muted small">${fmtB(x.bytes)}</span>${I.chev}</button>`).join("") || `<div class="row"><div class="body muted">Nothing recorded yet.</div></div>`}</div></div>`;
}
// ---------------------------------------------------------------- leaks
function viewLeaks() {
  const L = S.tleaks;
  if (!L) return `<div class="skeleton"></div>`;
  const bad = L.filter((x) => ["Sharing data", "Some tracking"].includes(x.verdict)).length;
  return `<div class="card" style="margin:0 16px 16px"><div style="font-weight:600;font-size:17px">${bad ? `${bad} device${bad === 1 ? "" : "s"} sharing or tracking` : "No obvious leaks"}</div>
      <div class="muted small" style="margin-top:4px">Sentinel checked every device's lookups and connections for viewing-data services (TV "ACR"), ad and tracking companies, uploads, unencrypted traffic and hidden lookups. Tap a device for its privacy report.</div></div>
    <div class="segmented" style="margin:0 16px 16px">${[[1, "Today"], [7, "7 days"], [30, "30 days"]].map(([d, l]) => `<button class="${d === (S.tldays || 7) ? "on" : ""}" data-tldays="${d}">${l}</button>`).join("")}</div>
    <div class="section"><div class="list">${L.map((x) => {
      const d = (S.devices || []).find((y) => y.mac === x.mac) || { mac: x.mac, name: x.name, category: x.category };
      const c = VERDICT_COLOR[x.verdict] || "var(--gray)";
      return `<button class="row has-icon tap" data-leak="${x.mac}">${devIcon(d)}<div class="body"><div class="title">${esc(x.name)}</div>
        <div class="subtitle"><span style="color:${c};font-weight:600">${esc(x.verdict)}</span>${x.headline.length ? ` · ${esc(x.headline.join(" · "))}` : ""}</div></div>${I.chev}</button>`; }).join("") || `<div class="row"><div class="body muted">No device activity yet.</div></div>`}</div></div>`;
}
async function openLeakReport(mac, days = 7, back) {
  openSheet("Privacy report", `<div class="skeleton" style="margin-top:20px"></div>`);
  const r = await api(`leaks/${encodeURIComponent(mac)}?days=${days}`).catch(() => null);
  if (!r) return toast("Couldn't build the report");
  const d = (S.devices || []).find((y) => y.mac === mac) || { mac, name: r.name, category: r.category };
  const c = VERDICT_COLOR[r.verdict] || "var(--gray)";
  const item = (f, x) => {
    if (f.kind === "upload" || f.kind === "plain" || f.kind === "lan") {
      return `<div class="row"><div class="body"><div class="title">${esc(x.domain || x.name || x.remote)}</div><div class="subtitle">${x.remote && x.domain ? `${esc(x.remote)} · ` : ""}${x.port ? `port ${x.port} · ` : ""}↑ ${fmtB(x.up)} sent · ↓ ${fmtB(x.down)} received${x.flag ? ` · <span style="color:var(--orange)">${esc(x.flag)}</span>` : ""}</div></div></div>`;
    }
    return `<div class="row"><div class="body"><div class="title">${esc(x.domain)}${x.vendor ? ` <span class="muted small">${esc(x.vendor)}</span>` : ""}</div>
      <div class="subtitle">${x.sent ? `<span style="color:var(--orange)">${x.sent} sent</span>` : ""}${x.sent && x.blocked ? " · " : ""}${x.blocked ? `<span style="color:var(--green)">${x.blocked} blocked</span>` : ""}${x.last ? ` · last ${ago(x.last)}` : ""}</div>
      ${x.explain ? `<div class="small muted" style="margin-top:3px">${esc(x.explain)}</div>` : ""}</div></div>`;
  };
  openSheet("Privacy report", `
    <div class="dev-hero">${devIcon(d, "xl")}<h2>${esc(r.name)}</h2><div style="color:${c};font-weight:700;font-size:20px;margin-top:2px">${esc(r.verdict)}</div>
      <div class="muted small">${r.lookups} lookups${r.tracking_lookups ? ` · ${r.tracking_lookups} to trackers` : ""}${r.has_connections ? ` · ↑ ${fmtB(r.upload)} sent · ↓ ${fmtB(r.download)} received` : ""}</div></div>
    <div class="segmented" style="margin:0 16px 16px">${[[1, "Today"], [7, "7 days"], [30, "30 days"]].map(([dd, l]) => `<button class="${dd === days ? "on" : ""}" data-lrdays="${dd}">${l}</button>`).join("")}</div>
    <div class="hstack" style="margin:0 16px 16px"><button class="btn tinted" data-lrlive="1">Watch it live</button><button class="btn tinted" data-lrcap="1">● Capture 60 s</button></div>
    ${r.findings.map((f, i) => `<div class="section"><div class="section-header"><span class="sh-left"><span class="sevdot" style="background:${(LEVEL[f.severity] || LEVEL.info)[0]}"></span>${esc(f.title)}</span></div>
      <div class="list"><div class="row"><div class="body small" style="line-height:1.45">${esc(f.explain)}</div></div>${f.items.slice(0, 12).map((x) => item(f, x)).join("")}</div>
      ${f.domains.length ? `<div style="margin:8px 16px 0"><button class="btn tinted red-t" data-lrblock="${i}">Block ${f.domains.length === 1 ? "this" : `these ${f.domains.length}`} for ${esc(r.name)}</button></div>` : ""}</div>`).join("")
      || `<div class="empty">${I.shield}<div>Nothing suspicious found in this period.</div></div>`}
    ${r.blocked_domains.length ? `<div class="section"><div class="section-header">Blocked for this device</div><div class="list">${r.blocked_domains.map((b) => `<div class="row"><div class="body">${esc(b)}</div><button class="link-btn" data-lrunblock="${esc(b)}">Unblock</button></div>`).join("")}</div></div>` : ""}
    <div class="section-footer" style="margin-bottom:20px">Sentinel sees where traffic goes, when, and how much, not its contents: almost everything is encrypted. ${r.has_connections ? "" : "Upload checks need connection data (OpenWrt router or gateway mode); this report uses lookups only."}</div>`,
    back || { label: r.name, go: () => openDevice(mac) });
  $(".sheet-body").onclick = async (e) => {
    const dd = e.target.closest("[data-lrdays]"); if (dd) return openLeakReport(mac, +dd.dataset.lrdays, back);
    if (e.target.closest("[data-lrlive]")) { closeSheet(); S.tdev = mac; S.tquick = "all"; S.tfilter = ""; S.tseg = "live"; setTab("shield"); return; }
    if (e.target.closest("[data-lrcap]")) return startCapture({ target: mac, seconds: 60 });
    const b = e.target.closest("[data-lrblock]");
    if (b) {
      const f = r.findings[+b.dataset.lrblock];
      const ok = await actionSheet(`Block ${f.domains.length} address${f.domains.length === 1 ? "" : "es"} for ${r.name}? Other devices aren't affected. Some TV features (recommendations, ads in menus) may stop working.`, [{ label: "Block", value: 1, destructive: true }]);
      if (!ok) return;
      await api(`leaks/${encodeURIComponent(mac)}/block`, { method: "POST", body: { domains: f.domains } });
      toast("Blocked for this device"); return openLeakReport(mac, days, back);
    }
    const u = e.target.closest("[data-lrunblock]");
    if (u) { await api(`leaks/${encodeURIComponent(mac)}/block`, { method: "POST", body: { unblock: u.dataset.lrunblock } }); toast("Unblocked"); return openLeakReport(mac, days, back); }
  };
}
// ---------------------------------------------------------------- frame detail
async function openFrame(id) {
  const r = await api(`inspect/frame/${id}`).catch(() => null);
  if (!r) return toast("That line has scrolled out of memory");
  const f = r.frame; const p = r.packet;
  const sentinel = { name: "Sentinel", fields: [["Seen by", { dns: "DNS lookup through Sentinel", conn: "Connection tracking", packet: "Packet capture" }[f.source]],
    ["Time", new Date(f.ts * 1000).toLocaleString()], ["Device", `${f.device || "-"} (${f.mac || "?"})`], ["Direction", f.dir === "in" ? "Incoming" : "Outgoing"],
    ["Server name", f.domain || "-"], ["App", f.app || "-"], ["Category", f.category || "-"],
    ...(f.flag ? [["Flag", f.flag]] : []), ...(f.blocked ? [["Blocked", f.reason || "yes"]] : []), ...(f.plain ? [["Encryption", "None - readable on the wire"]] : [])] };
  const layers = [sentinel].concat(p ? p.decoded.layers : [{ name: f.proto, fields: [["Source", f.src || "-"], ["Destination", f.dst || "-"], ["Port", f.dport ?? "-"], ["Info", f.info]] }]);
  const peer = f.domain || f.remote || f.dst;
  openSheet(`${f.proto} #${f.id}`, `
    <div class="card" style="margin:12px 16px"><div style="font-weight:600">${esc(f.info)}</div><div class="muted small" style="margin-top:4px">${esc(f.device || f.src || "")} ${f.dir === "in" ? "←" : "→"} ${esc(peer || "")}${f.dport ? `:${f.dport}` : ""}${p ? ` · ${p.captured} of ${p.orig_len} bytes captured` : ""}</div></div>
    ${layers.map((l, i) => `<details class="layer" ${i < 2 || i === layers.length - 1 ? "open" : ""}><summary>${esc(l.name)}</summary>
      <div class="kv">${l.fields.map(([k, v]) => `<div><span>${esc(k)}</span><b>${esc(String(v))}</b></div>`).join("")}</div></details>`).join("")}
    ${p ? `<div class="section"><div class="section-header">Bytes</div><pre class="hex">${esc(p.hex.join("\n"))}</pre><div class="section-footer">Offset · hexadecimal bytes · printable characters. Encrypted payloads look like random noise; readable text here means it travelled unencrypted.</div></div>` : ""}
    <div class="section"><div class="list">
      ${peer && f.mac ? `<button class="row tap" data-ffollow="1"><div class="body" style="color:var(--blue)">Follow this conversation</div>${I.chev}</button>` : ""}
      ${f.mac ? `<button class="row tap" data-freport="1"><div class="body" style="color:var(--blue)">Privacy report for ${esc(f.device || "this device")}</div>${I.chev}</button>` : ""}
      ${f.domain && f.mac && !f.blocked ? `<button class="row tap" data-fblock="1"><div class="body" style="color:var(--red)">Block ${esc(f.domain)} for this device</div></button>` : ""}
    </div></div>`);
  $(".sheet-body").onclick = async (e) => {
    if (e.target.closest("[data-ffollow]")) { closeSheet(); S.tdev = f.mac; S.tquick = "all"; S.tfilter = f.domain ? `domain == "${f.domain}"` : `ip.addr == ${peer}`; await loadFrames(true); renderTraffic(); return; }
    if (e.target.closest("[data-freport]")) return openLeakReport(f.mac, 7, { label: "Back", go: () => openFrame(id) });
    if (e.target.closest("[data-fblock]")) { await api(`leaks/${encodeURIComponent(f.mac)}/block`, { method: "POST", body: { domains: [f.domain] } }); toast(`Blocked for ${f.device}`); closeSheet(); }
  };
}
// ---------------------------------------------------------------- tools (Wireshark's menus)
const TOOLS = [
  { id: "capture", icon: "●", color: "var(--red)", title: "Capture packets", short: "Record the actual packets a device sends and receives",
    what: "Records every packet to and from a device (or the whole network) for a set time, like pressing Start in Wireshark. Each packet is decoded into layers - Ethernet, IP, TCP/UDP, then DNS, TLS or HTTP - and saved as a standard .pcap file you can download and open in Wireshark on a computer.",
    when: "When you want proof: exactly which servers a TV contacts, whether anything is sent unencrypted, or what a new gadget does when you switch it on.",
    how: "Choose a device, a duration and optionally a capture filter (for example 'port 443' or 'not port 53'). Packets stream into Live as they arrive. Works with an OpenWrt router (install tcpdump-mini) or for traffic routed through Home Assistant." },
  { id: "filters", icon: "⌕", color: "var(--blue)", title: "Display filters", short: "Show only the traffic you care about",
    what: "Wireshark's most-used feature: type a rule and the list shows only matching lines. Sentinel understands a simplified version of Wireshark's language: fields (device, ip.addr, ip.src, ip.dst, port, tcp.port, udp.port, domain / dns.qry.name / tls.sni / http.host, app, category, proto, frame.len), comparisons (==, !=, >, <, contains, matches) and and / or / not with brackets.",
    when: "Narrowing thousands of lines to one device, one site or one kind of traffic.",
    how: "Examples: device contains \"TV\" and not dns · tls.sni contains \"lg\" · ip.dst == 34.120.1.10 · tcp.port == 443 · category == ads || blocked · frame.len > 1000. Bare words work too: dns, tls, http, quic, blocked, ads, trackers, plain, flagged, packet." },
  { id: "conversations", icon: "⇄", color: "var(--indigo)", title: "Conversations", short: "Who talked to whom, how much and for how long",
    what: "Wireshark's Statistics → Conversations. Groups everything into device ↔ server pairs and shows how many packets and bytes went each way, when it started, how long it lasted and which ports were used.",
    when: "Spotting the chattiest connections, long-running background uploads, or a device talking to a server it shouldn't.",
    how: "Sorted by data moved. Tap a conversation to filter Live to just that pair (Wireshark's 'Follow stream')." },
  { id: "endpoints", icon: "◎", color: "var(--teal)", title: "Endpoints", short: "Every server and address seen, and which devices used it",
    what: "Wireshark's Statistics → Endpoints. A list of every outside address and server name, with the number of devices that contacted it, packets, data and any tracking flag.",
    when: "Finding a server several devices report to (a common tracking company), or an unknown address.",
    how: "Server names come from DNS lookups and TLS 'SNI' (Wireshark's name resolution). Tap one to filter Live to it." },
  { id: "protocols", icon: "≡", color: "var(--purple)", title: "Protocol hierarchy", short: "What kinds of traffic make up your network",
    what: "Wireshark's Statistics → Protocol Hierarchy. Breaks traffic down by protocol (DNS, TLS, QUIC, HTTP, TCP, UDP…) and by category (streaming, social, ads, trackers…), with a percentage for each, and how much is encrypted.",
    when: "Getting the big picture, or checking how much traffic is unencrypted.",
    how: "Applies to whatever the current filter shows, so you can look at one device's mix." },
  { id: "io", icon: "▁▃▆", color: "var(--green)", title: "I/O graph", short: "Traffic over time, with tracking highlighted",
    what: "Wireshark's Statistics → I/O Graph. A bar chart of activity per time slot, with lines flagged as tracking or data sharing shown in orange.",
    when: "Seeing whether a TV reports in regular bursts (every few minutes is typical for viewing data), or what happened at a particular moment.",
    how: "Uses the current filter. Pick the last 10, 30 or 60 minutes." },
  { id: "expert", icon: "!", color: "var(--orange)", title: "Expert info", short: "Problems and suspicious behaviour, explained",
    what: "Wireshark's Analyze → Expert Information, rewritten for a home network. Sentinel lists things worth a look: data-collection services, unencrypted connections, malware lookups, devices trying to bypass your DNS, unusual ports and newly contacted trackers, each with a plain explanation.",
    when: "First stop when you suspect a device is leaking data.",
    how: "Errors first, then warnings, notes and info. Tap an item to see the matching lines." },
  { id: "leaks", icon: "⚑", color: "var(--red)", title: "Leak finder", short: "Privacy report for every device",
    what: "Goes beyond Wireshark: checks each device against known viewing-data (ACR), advertising and telemetry services, compares how much it uploads vs downloads per server, and flags unencrypted traffic and hidden DNS. You get a verdict per device with one-tap blocking.",
    when: "Answering 'is my TV sharing what I watch?' or 'what is this gadget sending home?'",
    how: "Open the Leaks section, or 'Privacy report' on any device." },
  { id: "export", icon: "⇩", color: "var(--gray)", title: "Export", short: "Save captures (.pcap) or the list (CSV)",
    what: "Wireshark's File → Export. Download any capture as .pcap to open in Wireshark, or export the filtered Live list as a CSV spreadsheet.",
    when: "Keeping evidence, sharing with someone who knows Wireshark, or deeper analysis on a computer.",
    how: "Captures: Capture → your capture → Download. List: Export CSV above the Live list." },
  { id: "colours", icon: "◐", color: "var(--pink)", title: "Colouring rules", short: "What each colour in the list means",
    what: "Like Wireshark's coloured rows. Red = blocked by Sentinel. Orange = tracking, ads or data sharing. Yellow = unencrypted (readable on the wire). Blue = encrypted web (TLS/QUIC). Purple = DNS lookups. Grey = everything else.",
    when: "Scanning the live list quickly.", how: "Automatic." },
];
function openTools() {
  openSheet("Analyse", `<div class="section" style="margin-top:12px"><div class="list">${TOOLS.map((t) => `<button class="row has-icon tap" data-tool="${t.id}">
      <div class="icon-sq" style="background:${t.color};font:700 15px -apple-system,system-ui">${t.icon}</div><div class="body"><div class="title">${t.title}</div><div class="subtitle">${t.short}</div></div>${I.chev}</button>`).join("")}</div>
    <div class="section-footer">Each tool works on what the current filter and device show. Tap <b>ⓘ</b> inside any tool for a full explanation.</div></div>
    <div class="section"><div class="list"><button class="row tap" data-guide="1"><div class="body" style="color:var(--blue)">How every tool works (guide)</div>${I.chev}</button></div></div>`);
  $(".sheet-body").onclick = (e) => {
    if (e.target.closest("[data-guide]")) return openGuide();
    const t = e.target.closest("[data-tool]"); if (t) openTool(t.dataset.tool);
  };
}
function toolHelp(id) {
  const t = TOOLS.find((x) => x.id === id);
  return `<details class="layer help"><summary>ⓘ What this does</summary><div class="helptext"><p>${esc(t.what)}</p><p><b>When to use it.</b> ${esc(t.when)}</p><p><b>How.</b> ${esc(t.how)}</p></div></details>`;
}
function openGuide(focus) {
  openSheet("Inspector guide", `<div style="margin:12px 16px 4px" class="muted small">Sentinel's inspector brings the best of Wireshark, the professional network analyser, to your phone. Here's what each part does.</div>
    ${TOOLS.map((t) => `<div class="section" id="g-${t.id}"><div class="section-header"><span class="sh-left"><span class="sevdot" style="background:${t.color}"></span>${t.title}</span></div><div class="card guide" style="margin:0 16px">
      <p>${esc(t.what)}</p><p><b>When to use it.</b> ${esc(t.when)}</p><p><b>How.</b> ${esc(t.how)}</p></div></div>`).join("")}
    <div class="section"><div class="section-header">What Sentinel can and can't see</div><div class="card guide" style="margin:0 16px">
      <p><b>Always:</b> every DNS lookup each device makes (Sentinel is your network's DNS), so you see which services each device talks to and when.</p>
      <p><b>With connection data</b> (a Cudy on OpenWrt, or devices routed through Home Assistant): every connection, its port, and how much was sent and received.</p>
      <p><b>With packet capture:</b> the packets themselves, decoded layer by layer, plus .pcap files for Wireshark.</p>
      <p><b>Never:</b> the content of encrypted traffic (HTTPS, QUIC, encrypted DNS). That's true for Wireshark too. You see who, where, when and how much, which is what you need to find a leak.</p></div></div><div style="height:24px"></div>`, { back: { label: "Analyse", go: openTools } });
  if (focus) setTimeout(() => $(`#g-${focus}`)?.scrollIntoView({ behavior: "smooth" }), 450);
}
async function openTool(id, opts = {}) {
  const back = { label: "Analyse", go: openTools };
  const flt = effectiveFilter();
  const scope = `<div class="muted small" style="margin:0 16px 10px">${S.tdev ? `${esc(devName(S.tdev))} · ` : "All devices · "}${flt ? `filter: <span class="code">${esc(flt)}</span>` : "no filter"}</div>`;
  if (id === "capture") return openCaptureSheet(back);
  if (id === "filters") return openFilterHelp(back);
  if (id === "leaks") { closeSheet(); S.tseg = "leaks"; setTab("shield"); return; }
  if (id === "export") return openCaptureSheet(back);
  if (id === "colours") return openGuide("colours");
  const mins = opts.mins || (id === "io" ? 10 : 0);
  openSheet(TOOLS.find((t) => t.id === id).title, `<div class="skeleton" style="margin-top:20px"></div>`, { back });
  let r;
  try { r = await api(`inspect/stats/${id}?filter=${encodeURIComponent(flt)}${mins ? `&minutes=${mins}` : ""}`); }
  catch (e) { return toast("Fix the filter first"); }
  const d = r.data;
  let html = "";
  if (id === "conversations") {
    html = `<div class="list">${d.slice(0, 120).map((c, i) => `<button class="row tap" data-conv="${i}"><div class="body"><div class="title">${esc(c.device || c.mac)} ⇄ ${esc(c.peer)}</div>
      <div class="subtitle">${c.frames} lines · ${fmtB(c.bytes)}${c.out || c.in ? ` (↑ ${fmtB(c.out)} ↓ ${fmtB(c.in)})` : ""} · ${c.duration > 1 ? `${Math.round(c.duration)} s` : "instant"} · ${esc(c.protos.join("/"))}${c.ports.length ? ` · port ${c.ports.join(", ")}` : ""}</div>
      ${c.flag ? `<div class="small" style="color:var(--orange)">${esc(c.flag)}</div>` : ""}</div>${I.chev}</button>`).join("") || `<div class="row"><div class="body muted">Nothing yet.</div></div>`}</div>`;
  } else if (id === "endpoints") {
    html = `<div class="list">${d.slice(0, 150).map((x, i) => `<button class="row tap" data-ep="${i}"><div class="body"><div class="title">${esc(x.name)}${x.flag ? ` <span class="pill orange">${esc(x.flag.split(":")[0])}</span>` : ""}</div>
      <div class="subtitle">${x.n_devices} device${x.n_devices === 1 ? "" : "s"}${x.devices.length ? ` (${esc(x.devices.slice(0, 3).join(", "))}${x.n_devices > 3 ? "…" : ""})` : ""} · ${x.frames} lines${x.blocked ? ` · ${x.blocked} blocked` : ""}${x.ips.length ? ` · ${esc(x.ips[0])}` : ""}</div></div>${I.chev}</button>`).join("") || `<div class="row"><div class="body muted">Nothing yet.</div></div>`}</div>`;
  } else if (id === "protocols") {
    const bar = (rows, key, lab) => rows.map((x) => `<div class="row"><div class="body"><div class="title">${esc(lab(x))}</div><div class="ubar"><i style="width:${Math.max(2, x.pct)}%;background:var(--blue)"></i></div>
      <div class="subtitle">${x.frames} lines · ${fmtB(x.bytes)}</div></div><span class="num" style="font-weight:600">${x.pct}%</span></div>`).join("");
    html = `<div class="card" style="margin:0 16px 14px;display:flex;gap:16px"><div><div class="big num" style="font-size:26px">${d.encrypted_pct}%</div><div class="muted small">encrypted</div></div><div><div class="big num" style="font-size:26px;color:${d.plain ? "var(--yellow)" : "inherit"}">${d.plain}</div><div class="muted small">unencrypted lines</div></div><div><div class="big num" style="font-size:26px">${d.frames}</div><div class="muted small">lines</div></div></div>
      <div class="section"><div class="section-header">By protocol</div><div class="list">${bar(d.protocols, "proto", (x) => x.proto)}</div></div>
      <div class="section"><div class="section-header">By category</div><div class="list">${bar(d.categories, "category", (x) => (S.meta?.traffic_categories?.[x.category]?.label) || x.category)}</div></div>`;
  } else if (id === "io") {
    const max = Math.max(1, ...d.frames);
    html = `<div class="segmented" style="margin:0 16px 12px">${[10, 30, 60].map((m) => `<button class="${m === mins ? "on" : ""}" data-iomin="${m}">${m} min</button>`).join("")}</div>
      <div class="card" style="margin:0 16px"><div class="iograph">${d.frames.map((v, i) => `<i style="height:${Math.round(v / max * 100)}%"><b style="height:${v ? Math.round(d.flagged[i] / v * 100) : 0}%"></b></i>`).join("")}</div>
      <div class="hstack small muted" style="justify-content:space-between;margin-top:6px"><span>${clock(d.start)}</span><span>now</span></div>
      <div class="small muted" style="margin-top:8px"><span class="lg c-tls">all traffic</span> <span class="lg c-flag">tracking / data sharing</span> · peak ${max} lines per ${Math.round(d.width)} s</div></div>`;
  } else if (id === "expert") {
    html = d.length ? Object.entries(SEV).map(([sev, [col, lab]]) => {
      const rows = d.filter((x) => x.severity === sev); if (!rows.length) return "";
      return `<div class="section"><div class="section-header"><span class="sh-left"><span class="sevdot" style="background:${col}"></span>${lab} · ${rows.length}</span></div><div class="list">${rows.slice(0, 60).map((x) => `
        <button class="row tap" data-exp="${d.indexOf(x)}"><div class="body"><div class="title">${esc(x.title)}</div><div class="subtitle">${esc(x.device || "?")} → ${esc(x.what || "")} · ${x.count}× · ${ago(x.last)}</div>
        <div class="small muted" style="margin-top:3px">${esc(x.explain)}</div></div>${I.chev}</button>`).join("")}</div></div>`; }).join("")
      : `<div class="empty">${I.shield}<div>Nothing to report in what's shown.</div></div>`;
  }
  openSheet(TOOLS.find((t) => t.id === id).title, `${toolHelp(id)}${scope}${html}<div class="section-footer" style="margin-bottom:20px">Covers the last ${r.total} lines Sentinel holds${r.since ? `, since ${clock(r.since)}` : ""}.</div>`, { back });
  $(".sheet-body").onclick = async (e) => {
    const io = e.target.closest("[data-iomin]"); if (io) return openTool("io", { mins: +io.dataset.iomin });
    let nf = null; let mac = null;
    const cv = e.target.closest("[data-conv]"); if (cv) { const c = d[+cv.dataset.conv]; mac = c.mac; nf = /^[\d.:a-f]+$/i.test(c.peer) ? `ip.addr == ${c.peer}` : `domain == "${c.peer}"`; }
    const ep = e.target.closest("[data-ep]"); if (ep) { const x = d[+ep.dataset.ep]; nf = x.ips.length && x.name === x.ips[0] ? `ip.addr == ${x.name}` : `domain == "${x.name}"`; }
    const ex = e.target.closest("[data-exp]"); if (ex) { const x = d[+ex.dataset.exp]; mac = x.mac; nf = x.what && /[a-z]/i.test(x.what) && !x.what.includes(":") ? `domain == "${x.what}"` : (x.what ? `host contains "${String(x.what).split(":")[0]}"` : ""); }
    if (nf !== null) { closeSheet(); if (mac) S.tdev = mac; S.tquick = "all"; S.tfilter = nf; S.tseg = "live"; if (S.tab !== "shield") setTab("shield"); await loadFrames(true); renderTraffic(); }
  };
}
function openFilterHelp(back) {
  const ex = [["device contains \"TV\"", "Everything from devices with TV in the name"], ["tls.sni contains \"lg\"", "Encrypted connections to servers with lg in the name"],
    ["dns and blocked", "Lookups Sentinel blocked"], ["flagged", "Tracking and data-sharing services"], ["plain", "Unencrypted traffic"],
    ["ip.dst == 34.120.1.10", "Traffic to one address"], ["tcp.port == 443 or udp.port == 443", "Secure web (HTTPS and QUIC)"],
    ["not dns and internet", "Connections and packets leaving your network, no lookups"], ["category == ads || category == trackers", "Advertising and tracking"],
    ["frame.len > 1000", "Large packets"], ["domain matches \"(acr|metrics|telemetry)\"", "Pattern match on names"], ["app == \"Netflix\"", "One app"]];
  openSheet("Display filters", `${toolHelp("filters")}<div class="section"><div class="section-header">Tap an example to use it</div><div class="list">${ex.map(([f, d]) => `<button class="row tap" data-fx="${esc(f)}"><div class="body"><div class="title code">${esc(f)}</div><div class="subtitle">${esc(d)}</div></div></button>`).join("")}</div></div>
    <div class="section"><div class="section-header">Fields</div><div class="card guide" style="margin:0 16px">
    <p><b>device</b>, <b>mac</b> · <b>ip.addr</b>, <b>ip.src</b>, <b>ip.dst</b>, <b>host</b> · <b>port</b>, <b>tcp.port</b>, <b>udp.port</b>, <b>dst.port</b> · <b>domain</b> (also <b>dns.qry.name</b>, <b>tls.sni</b>, <b>http.host</b>) · <b>app</b>, <b>category</b>, <b>proto</b>, <b>frame.len</b>, <b>info</b>, <b>source</b></p>
    <p><b>Comparisons:</b> == != &gt; &lt; &gt;= &lt;= contains matches</p><p><b>Combine:</b> and (&amp;&amp;), or (||), not (!), brackets</p>
    <p><b>Words on their own:</b> dns, mdns, tcp, udp, tls, quic, http, icmp, arp, ssdp, dhcp, blocked, ads, trackers, tracking, plain, flagged, local, internet, packet, conn, lookup</p></div></div><div style="height:20px"></div>`, { back: back || undefined });
  $(".sheet-body").onclick = async (e) => {
    const x = e.target.closest("[data-fx]"); if (!x) return;
    closeSheet(); S.tfilter = x.dataset.fx; S.tquick = "all"; S.tseg = "live"; if (S.tab !== "shield") setTab("shield"); await loadFrames(true); renderTraffic();
  };
}
// ---------------------------------------------------------------- capture
async function startCapture(body) {
  try { await api("capture", { method: "POST", body }); toast(`Capturing for ${body.seconds} s`); S.capRunning = true; S.capPackets = 0;
    closeSheet(); S.tseg = "live"; S.tquick = "packets"; if (body.target) S.tdev = body.target; S.tfilter = ""; setTab("shield"); }
  catch (err) { let m = err.message; try { m = JSON.parse(m).error; } catch (x) { /* */ } toast(m || "Couldn't start"); }
}
async function openCaptureSheet(back) {
  openSheet("Capture packets", `<div class="skeleton" style="margin-top:20px"></div>`, back ? { back } : undefined);
  let c; try { c = await api("capture"); } catch (e) { return toast("Couldn't load"); }
  S.capList = c;
  const ok = c.sources.filter((s) => s.ok);
  const running = c.captures.find((x) => x.running);
  openSheet("Capture packets", `${toolHelp("capture")}
    ${running ? `<div class="banner red">${I.warn}<div><b>Capturing ${esc(running.device)}</b><span>${running.packets} packets so far · ends at ${clock(running.started + running.seconds)}</span></div></div>
      <div style="margin:0 16px 16px"><button class="btn" style="background:var(--red)" data-capstop="${running.id}">Stop capture</button></div>` : `
    <div class="section"><div class="section-header">New capture</div><div class="list">
      <div class="row"><div class="body">Device</div><select class="inline" id="cap-dev"><option value="">All devices</option>${(S.devices || []).filter((d) => d.online).map((d) => `<option value="${d.mac}" ${d.mac === S.tdev ? "selected" : ""}>${esc(d.name)}</option>`).join("")}</select>${I.chev}</div>
      <div class="row"><div class="body">For</div><select class="inline" id="cap-sec">${[[15, "15 seconds"], [30, "30 seconds"], [60, "1 minute"], [120, "2 minutes"], [300, "5 minutes"], [600, "10 minutes"]].map(([v, l]) => `<option value="${v}" ${v === 60 ? "selected" : ""}>${l}</option>`).join("")}</select>${I.chev}</div>
      <div class="row"><div class="body">From</div><select class="inline" id="cap-src">${c.sources.map((s) => `<option value="${s.id}" ${s.ok ? "" : "disabled"}>${esc(s.label)}${s.ok ? "" : " (not available)"}</option>`).join("")}</select>${I.chev}</div>
      <div class="row"><div class="body">Capture filter</div><input type="text" id="cap-bpf" placeholder="optional, e.g. not port 53" autocapitalize="off" autocorrect="off"></div>
      <div class="row"><div class="body">Whole packets<div class="subtitle">Off keeps the first 512 bytes - enough for headers and server names</div></div>${sw("cap:full", false)}</div>
    </div><div class="section-footer">${c.sources.map((s) => `<b>${esc(s.label)}:</b> ${esc(s.sees)}${s.fix ? ` <i>${esc(s.fix)}</i>` : ""}`).join("<br>")}</div></div>
    <div style="margin:0 16px 16px"><button class="btn" data-capgo="1" ${ok.length ? "" : "disabled"}>● Start capture</button></div>`}
    <div class="section"><div class="section-header">Saved captures</div><div class="list">${c.captures.filter((x) => !x.running).map((x) => `<div class="row"><div class="body"><div class="title">${esc(x.device)} · ${new Date(x.started * 1000).toLocaleString([], { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })}</div>
      <div class="subtitle">${x.packets} packets · ${fmtB(x.size)}${x.filter ? ` · ${esc(x.filter)}` : ""}${x.error ? ` · <span style="color:var(--red)">${esc(x.error)}</span>` : ""}</div></div>
      <a class="link-btn" href="api/capture/${x.id}/file.pcap" download>.pcap</a><button class="link-btn red" data-capdel="${x.id}" aria-label="Delete">✕</button></div>`).join("") || `<div class="row"><div class="body muted">None yet.</div></div>`}</div>
      <div class="section-footer">Open .pcap files in Wireshark on a computer for even deeper analysis. Captures are kept on Home Assistant (last 30, up to 500 MB).</div></div>
    <div class="section"><div class="list"><button class="row tap" data-texport="1"><div class="body" style="color:var(--blue)">Export the Live list as CSV</div>${I.chev}</button></div></div><div style="height:16px"></div>`, back ? { back } : undefined);
  $(".sheet-body").onclick = async (e) => {
    if (e.target.closest("[data-capgo]")) return startCapture({ target: $("#cap-dev").value || null, seconds: +$("#cap-sec").value, source: $("#cap-src").value, filter: $("#cap-bpf").value, full: $('[data-sw="cap:full"]').checked });
    const st = e.target.closest("[data-capstop]"); if (st) { await api(`capture/${st.dataset.capstop}/stop`, { method: "POST" }); S.capRunning = false; toast("Stopped"); return openCaptureSheet(back); }
    const dl = e.target.closest("[data-capdel]"); if (dl) { await api(`capture/${dl.dataset.capdel}`, { method: "DELETE" }); return openCaptureSheet(back); }
    if (e.target.closest("[data-texport]")) { location.href = `api/inspect/export.csv?filter=${encodeURIComponent(effectiveFilter())}`; }
  };
}
async function pickTrafficDevice() {
  const list = [{ label: "All devices", value: "__all" }].concat((S.devices || []).slice().sort((a, b) => (b.online - a.online) || a.name.localeCompare(b.name)).slice(0, 40).map((d) => ({ label: `${d.name}${d.online ? "" : " (offline)"}`, value: d.mac })));
  const v = await actionSheet("Show traffic for", list);
  if (!v) return;
  S.tdev = v === "__all" ? "" : v; await loadFrames(true); renderTraffic();
}

document.addEventListener("change", async (e) => {
  if (e.target.id !== "restore-file" || !e.target.files.length) return;
  const file = e.target.files[0]; e.target.value = "";
  const ok = await actionSheet(`Restore ${file.name}? Everything currently in Sentinel is replaced, then it restarts.`, [{ label: "Restore", value: 1, destructive: true }]);
  if (!ok) return;
  const fd = new FormData(); fd.append("file", file);
  toast("Restoring…");
  try {
    const r = await fetch("api/restore", { method: "POST", body: fd });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) return toast(j.error || "Restore failed");
    toast(`Restored backup from ${j.from_version}. Restarting…`);
    setTimeout(() => location.reload(), 20000);
  } catch (err) { toast("Restore failed"); }
});
document.addEventListener("keyup", (e) => {
  if (e.target.id === "tfilter" && e.key === "Enter") { S.tfilter = e.target.value; e.target.blur(); loadFrames(true); }
});
document.addEventListener("change", (e) => {
  if (e.target.id === "tfilter" && e.target.value !== S.tfilter) { S.tfilter = e.target.value; loadFrames(true); }
});
// ---------------------------------------------------------------- home network map
const MAP = { data: null, floor: null, mode: "view", sel: null, drag: null, saveT: null, timer: null };
const mapEsc = (s) => esc(String(s ?? ""));
function mapSave() {
  clearTimeout(MAP.saveT);
  MAP.saveT = setTimeout(async () => {
    // the editor's copy stays the master; the server only stores it (no overwrite mid-edit)
    try { await api("homemap", { method: "PUT", body: { floors: MAP.data.floors, aps: Object.fromEntries(MAP.data.aps.filter((a) => a.placed).map((a) => [a.name, a.placed])) } }); }
    catch (e) { toast("Couldn't save the map"); }
  }, 500);
}
function curFloor() { return MAP.data.floors.find((f) => f.id === MAP.floor) || MAP.data.floors[0]; }
function apGlyph(a, x, y, sel) {
  const col = a.online ? (a.kind === "mesh" ? "#5e5ce6" : "#0a84ff") : "#8e8e93";
  return `<g class="m-ap" data-ap="${mapEsc(a.name)}" transform="translate(${x} ${y})">
    <circle r="8.5" fill="${col}" opacity=".10"/><circle r="5.4" fill="${col}" opacity=".18"/>
    <circle r="3.6" fill="${col}" stroke="${sel ? "#ff9f0a" : "#fff"}" stroke-width="${sel ? 0.8 : 0.45}"/>
    <path d="M-1.6 0.9h3.2M-1.1 -0.4a1.6 1.6 0 0 1 2.2 0M-1.9 -1.2a2.7 2.7 0 0 1 3.8 0" stroke="#fff" stroke-width=".42" fill="none" stroke-linecap="round"/>
    <text y="6.1" text-anchor="middle" class="m-aplabel">${mapEsc(a.name)}</text>
    ${a.devices ? `<g transform="translate(2.6 -2.6)"><circle r="1.9" fill="#ff453a"/><text y=".75" text-anchor="middle" class="m-badge">${a.devices}</text></g>` : ""}</g>`;
}
function mapSVG() {
  const d = MAP.data; const f = curFloor();
  if (!f) return `<div class="empty">${I.devices}<div>Start by choosing a layout below, or add a floor and draw your rooms.</div></div>`;
  const rooms = f.rooms.map((r) => `<g class="m-room" data-room="${r.id}">
      <rect x="${r.x}" y="${r.y}" width="${r.w}" height="${r.h}" rx="1.2" fill="${r.color}" fill-opacity=".16" stroke="${r.color}" stroke-width=".45"/>
      <text x="${r.x + r.w / 2}" y="${r.y + 3.6}" text-anchor="middle" class="m-roomlabel">${mapEsc(r.name)}</text>
      ${MAP.mode === "rooms" ? `<rect class="m-handle" data-handle="${r.id}" x="${r.x + r.w - 3}" y="${r.y + r.h - 3}" width="3" height="3" rx=".6" fill="${r.color}"/>` : ""}</g>`).join("");
  const placed = d.aps.filter((a) => a.placed && a.placed.floor === f.id);
  let devs = "";
  if (MAP.mode === "view") {
    const byAp = {};
    d.devices.forEach((x) => { if (x.online && x.ap) (byAp[x.ap] = byAp[x.ap] || []).push(x); });
    placed.forEach((a) => {
      const list = (byAp[a.name] || []).slice(0, 30); const { x: ax, y: ay } = a.placed;
      list.forEach((x, i) => {
        const ring = i < 8 ? 0 : i < 20 ? 1 : 2; const inRing = ring === 0 ? 8 : 12; const idx = ring === 0 ? i : ring === 1 ? i - 8 : i - 20;
        const rad = 10.5 + ring * 5; const ang = (idx / inRing) * Math.PI * 2 + ring * 0.3 - Math.PI / 2;
        let px = ax + Math.cos(ang) * rad, py = ay + Math.sin(ang) * rad * 0.8;
        px = Math.max(1.8, Math.min(d.w - 1.8, px)); py = Math.max(1.8, Math.min(d.h - 1.8, py));
        const wired = /wire|lan|eth/i.test(x.connection || "");
        devs += `<line x1="${ax}" y1="${ay}" x2="${px}" y2="${py}" class="m-link ${wired ? "wired" : ""}"/>
          <g class="m-dev" data-mdev="${x.mac}" transform="translate(${px} ${py})"><circle r="2.25" fill="${x.blocked ? "#ff453a" : (x.brand_color || "#8e8e93")}" stroke="#fff" stroke-width=".3"/>
          <text y=".7" text-anchor="middle" class="m-mono">${mapEsc((x.brand_mono || x.name || "?").slice(0, 2))}</text></g>`;
      });
    });
    // devices pinned to a room on this floor (wired PCs, TVs...)
    d.devices.filter((x) => x.pin && x.pin.floor === f.id).forEach((x, i) => {
      const r = f.rooms.find((rr) => rr.id === x.pin.room); if (!r) return;
      const px = r.x + 3 + (i % 6) * 4, py = r.y + r.h - 3 - Math.floor(i / 6) * 4;
      devs += `<g class="m-dev pinned" data-mdev="${x.mac}" transform="translate(${px} ${py})"><rect x="-1.8" y="-1.8" width="3.6" height="3.6" rx=".8" fill="${x.brand_color || "#8e8e93"}" stroke="#fff" stroke-width=".3"/>
        <text y=".7" text-anchor="middle" class="m-mono">${mapEsc((x.brand_mono || x.name || "?").slice(0, 2))}</text></g>`;
    });
  }
  const aps = placed.map((a) => apGlyph(a, a.placed.x, a.placed.y, MAP.sel === a.name)).join("");
  const grid = MAP.mode === "view" ? "" : `<defs><pattern id="mgrid" width="2.5" height="2.5" patternUnits="userSpaceOnUse"><path d="M2.5 0H0V2.5" fill="none" class="m-gridline"/></pattern></defs><rect width="${d.w}" height="${d.h}" fill="url(#mgrid)"/>`;
  return `<svg id="mapsvg" class="mapsvg mode-${MAP.mode}" viewBox="0 0 ${d.w} ${d.h}" role="img" aria-label="Floor plan of ${mapEsc(f.name)}">
    <rect width="${d.w}" height="${d.h}" rx="2" class="m-bg"/>${grid}${rooms}${devs}${aps}<rect id="m-draft" x="0" y="0" width="0" height="0" class="m-draft"/></svg>`;
}
function mapBelow() {
  const d = MAP.data; const f = curFloor();
  if (MAP.mode === "rooms") {
    return `<div class="section-footer" style="margin-top:8px">Drag on an empty space to draw a room. Drag a room to move it, or its corner square to resize. Tap a room to rename, recolour or delete it.</div>
      <div class="section"><div class="list">
        <button class="row tap" data-mtpl="1"><div class="body" style="color:var(--blue)">Start from a layout…</div>${I.chev}</button>
        <button class="row tap" data-mfloor-add="1"><div class="body" style="color:var(--blue)">Add a floor</div></button>
        ${f ? `<button class="row tap" data-mfloor-ren="1"><div class="body" style="color:var(--blue)">Rename "${mapEsc(f.name)}"</div></button>
        <button class="row tap" data-mfloor-del="1"><div class="body" style="color:var(--red)">Delete this floor</div></button>` : ""}
      </div></div>`;
  }
  if (MAP.mode === "routers") {
    return `<div class="section-footer" style="margin-top:8px">${MAP.sel ? `Tap the map where <b>${mapEsc(MAP.sel)}</b> stands.` : "Choose a router, then tap where it stands. Drag a placed router to move it."}</div>
      <div class="section"><div class="list">${d.aps.map((a) => `<button class="row has-icon tap ${MAP.sel === a.name ? "selrow" : ""}" data-msel="${mapEsc(a.name)}">
        <div class="icon-sq" style="background:${a.kind === "mesh" ? "var(--indigo)" : "var(--blue)"}">${I.wifi || I.globe}</div>
        <div class="body"><div class="title">${mapEsc(a.name)}</div><div class="subtitle">${a.kind === "mesh" ? "Mesh satellite" : "Main router"}${a.model ? ` · ${mapEsc(a.model)}` : ""} · ${a.devices} device${a.devices === 1 ? "" : "s"}</div></div>
        ${a.placed ? `<span class="pill green">Placed${a.placed.floor !== MAP.floor ? ` · ${mapEsc((d.floors.find((x) => x.id === a.placed.floor) || {}).name || "")}` : ""}</span>` : `<span class="pill orange">Not placed</span>`}</button>`).join("")}</div></div>`;
  }
  const unplaced = d.aps.filter((a) => !a.placed);
  const onAp = (name) => d.devices.filter((x) => x.online && x.ap === name);
  return `${unplaced.length ? `<div class="banner orange" style="margin-top:12px">${I.warn}<div><b>${unplaced.length} router${unplaced.length === 1 ? "" : "s"} not on the map</b><span>Switch to Routers and tap where ${unplaced.map((a) => mapEsc(a.name)).join(", ")} stand${unplaced.length === 1 ? "s" : ""}.</span></div></div>` : ""}
    <div class="m-legend"><span><i class="lg-dot" style="background:#0a84ff"></i>Router</span><span><i class="lg-dot" style="background:#5e5ce6"></i>Mesh satellite</span><span><i class="lg-line"></i>Wi-Fi</span><span><i class="lg-line wired"></i>Cable</span><span><i class="lg-sq"></i>Pinned to a room</span></div>
    ${d.aps.map((a) => { const list = onAp(a.name); const where = a.placed ? (() => { const fl = d.floors.find((x) => x.id === a.placed.floor); const rm = fl?.rooms.find((r) => a.placed.x >= r.x && a.placed.x <= r.x + r.w && a.placed.y >= r.y && a.placed.y <= r.y + r.h); return [rm?.name, fl?.name].filter(Boolean).join(", "); })() : "not placed";
      return `<div class="section"><div class="section-header"><span>${mapEsc(a.name)} · ${list.length} device${list.length === 1 ? "" : "s"}</span><span style="text-transform:none">${mapEsc(where)}</span></div><div class="list">${list.slice(0, 40).map((x) => `
        <button class="row has-icon tap" data-mdev="${x.mac}">${devIcon(x)}<div class="body"><div class="title">${mapEsc(x.name)}</div><div class="subtitle">${mapEsc(x.connection || "")}${x.signal ? ` · ${mapEsc(x.signal)}` : ""}${x.down > 0.05 ? ` · ${x.down.toFixed(1)} Mb/s` : ""}</div></div>${I.chev}</button>`).join("") || `<div class="row"><div class="body muted">Nothing connected right now.</div></div>`}</div></div>`; }).join("")}
    <div class="section-footer" style="margin-bottom:24px">Devices appear around the router or mesh satellite they're connected to, updated live. Wired PCs or TVs can be pinned to a room from their device page.</div>`;
}
function renderMap() {
  const d = MAP.data;
  const body = $(".sheet-body"); if (!body || !$("#map-root")) return;
  $("#map-root").innerHTML = `
    <div class="segmented" style="margin:12px 16px 10px">${[["view", "Live"], ["rooms", "Rooms"], ["routers", "Routers"]].map(([k, l]) => `<button class="${MAP.mode === k ? "on" : ""}" data-mmode="${k}">${l}</button>`).join("")}</div>
    ${d.floors.length > 1 ? `<div class="chips" style="margin:0 16px 10px">${d.floors.map((f) => `<button class="chip ${f.id === MAP.floor ? "on" : ""}" data-mfloor="${f.id}">${mapEsc(f.name)}</button>`).join("")}</div>` : ""}
    <div class="map-wrap">${mapSVG()}</div>
    ${!d.floors.length ? `<div class="section"><div class="section-header">Choose a starting layout</div><div class="list">${Object.entries(d.templates).map(([k, l]) => `<button class="row tap" data-mtplk="${k}"><div class="body">${mapEsc(l)}</div>${I.chev}</button>`).join("")}
      <button class="row tap" data-mblank="1"><div class="body">Blank - I'll draw it myself</div>${I.chev}</button></div></div>` : mapBelow()}`;
  bindMapPointer();
}
function svgPt(svg, e) { const p = svg.createSVGPoint(); p.x = e.clientX; p.y = e.clientY; return p.matrixTransform(svg.getScreenCTM().inverse()); }
const snap = (v) => Math.round(v / 2.5) * 2.5;
function bindMapPointer() {
  const svg = $("#mapsvg"); if (!svg) return;
  const d = MAP.data;
  svg.onpointerdown = (e) => {
    const f = curFloor(); if (!f) return;
    const p = svgPt(svg, e);
    if (MAP.mode === "rooms") {
      const h = e.target.closest("[data-handle]"); const r = e.target.closest("[data-room]");
      if (h) MAP.drag = { kind: "resize", room: f.rooms.find((x) => x.id === h.dataset.handle), p0: p, moved: false };
      else if (r) { const room = f.rooms.find((x) => x.id === r.dataset.room); MAP.drag = { kind: "move", room, p0: p, ox: room.x, oy: room.y, moved: false }; }
      else MAP.drag = { kind: "draw", p0: { x: snap(p.x), y: snap(p.y) }, moved: false };
    } else if (MAP.mode === "routers") {
      const a = e.target.closest("[data-ap]");
      if (a) { const ap = d.aps.find((x) => x.name === a.dataset.ap); MAP.drag = { kind: "ap", ap, p0: p, moved: false }; }
      else MAP.drag = { kind: "place", p0: p, moved: false };
    } else return;
    svg.setPointerCapture(e.pointerId); e.preventDefault();
  };
  svg.onpointermove = (e) => {
    const g = MAP.drag; if (!g) return;
    const p = svgPt(svg, e); const dx = p.x - g.p0.x, dy = p.y - g.p0.y;
    if (Math.abs(dx) + Math.abs(dy) > 1.2) g.moved = true;
    if (!g.moved) return;
    if (g.kind === "draw") {
      const x = Math.min(g.p0.x, snap(p.x)), y = Math.min(g.p0.y, snap(p.y)), w = Math.abs(snap(p.x) - g.p0.x), h = Math.abs(snap(p.y) - g.p0.y);
      const r = $("#m-draft"); r.setAttribute("x", x); r.setAttribute("y", y); r.setAttribute("width", w); r.setAttribute("height", h); g.rect = { x, y, w, h };
    } else if (g.kind === "move") { g.room.x = Math.max(0, Math.min(d.w - g.room.w, snap(g.ox + dx))); g.room.y = Math.max(0, Math.min(d.h - g.room.h, snap(g.oy + dy))); $(".map-wrap").innerHTML = mapSVG(); bindMapPointer(); MAP.drag = g; }
    else if (g.kind === "resize") { g.room.w = Math.max(5, Math.min(d.w - g.room.x, snap(p.x - g.room.x))); g.room.h = Math.max(5, Math.min(d.h - g.room.y, snap(p.y - g.room.y))); $(".map-wrap").innerHTML = mapSVG(); bindMapPointer(); MAP.drag = g; }
    else if (g.kind === "ap") { g.ap.placed = { floor: MAP.floor, x: Math.max(2, Math.min(d.w - 2, snap(p.x))), y: Math.max(2, Math.min(d.h - 2, snap(p.y))) }; $(".map-wrap").innerHTML = mapSVG(); bindMapPointer(); MAP.drag = g; }
  };
  svg.onpointerup = async (e) => {
    const g = MAP.drag; MAP.drag = null; if (!g) return;
    const f = curFloor();
    if (g.kind === "draw" && g.moved && g.rect && g.rect.w >= 5 && g.rect.h >= 5) {
      const name = await askText("Name this room", "e.g. Lounge");
      if (name) { f.rooms.push({ id: Math.random().toString(16).slice(2, 8), name, ...g.rect, color: d.colors[f.rooms.length % d.colors.length] }); mapSave(); }
      return renderMap();
    }
    if ((g.kind === "move" || g.kind === "resize") && g.moved) { mapSave(); return renderMap(); }
    if (g.kind === "move" && !g.moved) return roomMenu(g.room);
    if (g.kind === "ap") {
      if (g.moved) { mapSave(); return renderMap(); }
      const ok = await actionSheet(g.ap.name, [{ label: "Remove from the map", value: 1, destructive: true }]);
      if (ok) { g.ap.placed = null; mapSave(); } return renderMap();
    }
    if (g.kind === "place" && !g.moved) {
      if (!MAP.sel) return toast("Choose a router below first");
      const ap = d.aps.find((x) => x.name === MAP.sel); const p = svgPt(svg, e);
      ap.placed = { floor: MAP.floor, x: snap(p.x), y: snap(p.y) }; mapSave();
      const next = d.aps.find((x) => !x.placed); MAP.sel = next ? next.name : null;
      toast(`${ap.name} placed`); return renderMap();
    }
    renderMap();
  };
  svg.onclick = (e) => {
    if (MAP.mode !== "view") return;
    const dv = e.target.closest("[data-mdev]"); if (dv) return openDevice(dv.dataset.mdev);
    const a = e.target.closest("[data-ap]");
    if (a) { const list = d.devices.filter((x) => x.online && x.ap === a.dataset.ap);
      actionSheet(`${a.dataset.ap} · ${list.length} device${list.length === 1 ? "" : "s"}`, list.slice(0, 25).map((x) => ({ label: `${x.name}${x.signal ? ` (${x.signal})` : ""}`, value: x.mac }))).then((m) => m && openDevice(m)); }
  };
}
async function roomMenu(room) {
  const f = curFloor();
  const act = await actionSheet(room.name, [{ label: "Rename", value: "ren" }, { label: "Change colour", value: "col" }, { label: "Delete room", value: "del", destructive: true }]);
  if (act === "ren") { const n = await askText("Room name", room.name); if (n) { room.name = n; mapSave(); } }
  if (act === "col") { const i = MAP.data.colors.indexOf(room.color); room.color = MAP.data.colors[(i + 1) % MAP.data.colors.length]; mapSave(); }
  if (act === "del") { f.rooms = f.rooms.filter((r) => r.id !== room.id); mapSave(); }
  renderMap();
}
async function applyTemplate(key) {
  const t = await api(`homemap/template/${key}`);
  MAP.data.floors = t.floors; MAP.floor = t.floors[0].id; MAP.mode = "routers"; MAP.sel = MAP.data.aps.find((a) => !a.placed)?.name || null;
  mapSave(); renderMap(); toast("Layout added - now place your routers");
}
async function openHomeMap() {
  openSheet("Home map", `<div class="skeleton" style="margin-top:20px"></div>`);
  try { MAP.data = await api("homemap"); } catch (e) { return toast("Couldn't load the map"); }
  if (!MAP.floor || !MAP.data.floors.find((f) => f.id === MAP.floor)) MAP.floor = MAP.data.floors[0]?.id || null;
  if (!MAP.data.floors.length) MAP.mode = "view";
  openSheet("Home map", `<div id="map-root"></div>`);
  renderMap();
  clearInterval(MAP.timer);
  MAP.timer = setInterval(async () => {
    if (!$("#map-root")) { clearInterval(MAP.timer); return; }
    if (MAP.mode !== "view" || MAP.drag || document.hidden) return;
    try { const d = await api("homemap"); MAP.data.devices = d.devices; MAP.data.aps.forEach((a) => { const n = d.aps.find((x) => x.name === a.name); if (n) { a.devices = n.devices; a.online = n.online; } }); renderMap(); } catch (e) { /* */ }
  }, 10000);
  $(".sheet-body").onclick = async (e) => {
    const m = e.target.closest("[data-mmode]"); if (m) { MAP.mode = m.dataset.mmode; if (MAP.mode === "routers" && !MAP.sel) MAP.sel = MAP.data.aps.find((a) => !a.placed)?.name || null; return renderMap(); }
    const fl = e.target.closest("[data-mfloor]"); if (fl) { MAP.floor = fl.dataset.mfloor; return renderMap(); }
    const tk = e.target.closest("[data-mtplk]"); if (tk) return applyTemplate(tk.dataset.mtplk);
    if (e.target.closest("[data-mblank]")) { MAP.data.floors = [{ id: Math.random().toString(16).slice(2, 8), name: "Ground floor", rooms: [] }]; MAP.floor = MAP.data.floors[0].id; MAP.mode = "rooms"; mapSave(); return renderMap(); }
    if (e.target.closest("[data-mtpl]")) { const k = await actionSheet("Replace all floors with a layout?", Object.entries(MAP.data.templates).map(([v, l]) => ({ label: l, value: v }))); if (k) applyTemplate(k); return; }
    if (e.target.closest("[data-mfloor-add]")) { const n = await askText("Floor name", "e.g. Upstairs"); if (!n) return; const f = { id: Math.random().toString(16).slice(2, 8), name: n, rooms: [] }; MAP.data.floors.push(f); MAP.floor = f.id; mapSave(); return renderMap(); }
    if (e.target.closest("[data-mfloor-ren]")) { const f = curFloor(); const n = await askText("Floor name", f.name); if (n) { f.name = n; mapSave(); } return renderMap(); }
    if (e.target.closest("[data-mfloor-del]")) { const f = curFloor(); const ok = await actionSheet(`Delete ${f.name} and its rooms?`, [{ label: "Delete floor", value: 1, destructive: true }]); if (!ok) return;
      MAP.data.floors = MAP.data.floors.filter((x) => x.id !== f.id); MAP.data.aps.forEach((a) => { if (a.placed?.floor === f.id) a.placed = null; }); MAP.floor = MAP.data.floors[0]?.id || null; mapSave(); return renderMap(); }
    const s = e.target.closest("[data-msel]"); if (s) { MAP.sel = s.dataset.msel; renderMap(); $("#mapsvg")?.scrollIntoView({ block: "center", behavior: "smooth" }); return; }
    const dv = e.target.closest("[data-mdev]"); if (dv && !e.target.closest("svg")) return openDevice(dv.dataset.mdev);
  };
}
async function pinDevice(mac, name) {
  let d = MAP.data; try { d = MAP.data = await api("homemap"); } catch (e) { /* */ }
  if (!d || !d.floors.length) { toast("Build your home map first"); return openHomeMap(); }
  const opts = [{ label: "Not pinned (follow its router)", value: "__none" }];
  d.floors.forEach((f) => f.rooms.forEach((r) => opts.push({ label: d.floors.length > 1 ? `${r.name} (${f.name})` : r.name, value: `${f.id}|${r.id}` })));
  const v = await actionSheet(`Where is ${name}?`, opts); if (!v) return;
  const [floor, room] = v === "__none" ? [null, null] : v.split("|");
  await api(`homemap/pin/${encodeURIComponent(mac)}`, { method: "POST", body: { floor, room } }); toast(v === "__none" ? "Unpinned" : "Pinned"); loadDevice();
}

let searchT;
document.addEventListener("input", (ev) => {
  if (ev.target.id === "dev-search") { S.devQuery = ev.target.value; renderDevList(); }
  if (ev.target.id === "log-q") { S.logQ = ev.target.value; clearTimeout(searchT); searchT = setTimeout(() => loadLogs(), 300); }
  if (ev.target.id === "dns-search") { S.dnsQuery = ev.target.value; clearTimeout(searchT); searchT = setTimeout(refreshDNS, 250); }
});
window.addEventListener("scroll", () => $("#navbar").classList.toggle("solid", window.scrollY > 36), { passive: true });
window.addEventListener("resize", () => afterRender());
matchMedia("(prefers-color-scheme: dark)").addEventListener?.("change", () => { if (currentTheme() === "auto") render(); });
// press feedback on touch
document.addEventListener("touchstart", (e) => { const r = e.target.closest(".row.tap"); if (r) r.classList.add("pressed"); }, { passive: true });
document.addEventListener("touchend", () => document.querySelectorAll(".pressed").forEach((r) => r.classList.remove("pressed")), { passive: true });

// ---------------------------------------------------------------- boot
(async function boot() {
  const h = location.hash.slice(1);
  if (TABS.some((t) => t[0] === h) || h === "activity") S.tab = h;
  $("#inline-title").textContent = tabTitle(S.tab);
  renderTabbar(); render();
  try { S.meta = await api("meta"); } catch (e) { $("#view").innerHTML = `<div class="empty">${I.warn}<div>Can't reach Cudy Sentinel.</div></div>`; return; }
  {
    // Running older screens than the add-on? (cached by Safari / the home-screen app) - reload once.
    const loaded = (document.querySelector('script[src*="app.js"]')?.src.match(/v=([^&]+)/) || [])[1];
    let last = 0; try { last = +sessionStorage.getItem("cs_reload") || 0; } catch (e) { /* */ }
    if (loaded && loaded !== S.meta.version && Date.now() - last > 60000) {
      try { sessionStorage.setItem("cs_reload", Date.now()); } catch (e) { /* */ }
      location.replace(location.pathname.replace(/index\.html$/, "") + "?v=" + encodeURIComponent(S.meta.version) + location.hash);
      return;
    }
  }
  await Promise.all([refreshSettings(), refreshEvents(), refreshOverview()]);
  await refresh();
  connectStream();
  setInterval(() => { if (!S.sheetMac && !document.hidden) refresh(); }, 15000);
  setInterval(() => { if (S.sheetMac && !document.hidden && !document.activeElement?.matches("input")) loadDevice(); }, 10000);
})();
})();
