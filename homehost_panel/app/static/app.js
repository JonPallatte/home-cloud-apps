/* HomeHost panel - vanilla JS single-page app (no build step). */
"use strict";

// ------------------------------------------------------------ helpers
const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => [...el.querySelectorAll(s)];
const ESC = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };
const esc = (v) => String(v ?? "").replace(/[&<>"']/g, (c) => ESC[c]);
class Raw { constructor(s) { this.s = s; } toString() { return this.s; } }
const raw = (s) => new Raw(s);
function html(strings, ...vals) {
  let out = strings[0];
  vals.forEach((v, i) => {
    if (Array.isArray(v)) v = v.map((x) => (x instanceof Raw ? x.s : esc(x))).join("");
    else if (v instanceof Raw) v = v.s;
    else if (v === false || v == null) v = "";
    else v = esc(v);
    out += v + strings[i + 1];
  });
  return raw(out);
}
const human = (n) => {
  n = Number(n || 0);
  for (const u of ["B", "KB", "MB", "GB", "TB"]) { if (n < 1024) return u === "B" ? `${n} B` : `${n.toFixed(1)} ${u}`; n /= 1024; }
  return `${n.toFixed(1)} PB`;
};
const ago = (ts) => {
  const s = Date.now() / 1000 - ts;
  if (s < 60) return "just now";
  if (s < 3600) return `${Math.floor(s / 60)} min ago`;
  if (s < 86400) return `${Math.floor(s / 3600)} h ago`;
  if (s < 86400 * 7) return `${Math.floor(s / 86400)} d ago`;
  return new Date(ts * 1000).toLocaleDateString();
};
const when = (ts) => new Date(ts * 1000).toLocaleString([], { dateStyle: "medium", timeStyle: "short" });
const genPw = (n = 18) => {
  const a = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789-_";
  const r = crypto.getRandomValues(new Uint32Array(n));
  return [...r].map((x) => a[x % a.length]).join("");
};

const I = {
  dash: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="3" width="7" height="9" rx="1.5"/><rect x="14" y="3" width="7" height="5" rx="1.5"/><rect x="14" y="12" width="7" height="9" rx="1.5"/><rect x="3" y="16" width="7" height="5" rx="1.5"/></svg>',
  rack: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><rect x="3" y="3" width="18" height="5" rx="1.5"/><rect x="3" y="10" width="18" height="5" rx="1.5"/><rect x="3" y="17" width="18" height="4" rx="1.5"/><path d="M7 5.5h.01M7 12.5h.01"/></svg>',
  users: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><circle cx="9" cy="8" r="3.5"/><path d="M2.5 20c.8-3.5 3.4-5.5 6.5-5.5s5.7 2 6.5 5.5"/><circle cx="17.5" cy="9" r="2.5"/><path d="M17 14.2c2.4.2 4 1.9 4.5 4.8"/></svg>',
  pulse: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M3 12h4l2.5-6 5 12 2.5-6h4"/></svg>',
  gear: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"/></svg>',
  user: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><circle cx="12" cy="8" r="4"/><path d="M4 21c1-4 4.2-6.5 8-6.5s7 2.5 8 6.5"/></svg>',
  plus: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M12 5v14M5 12h14"/></svg>',
  copy: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><rect x="9" y="9" width="12" height="12" rx="2"/><path d="M5 15V5a2 2 0 0 1 2-2h10"/></svg>',
  folder: '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M3 6.5A2.5 2.5 0 0 1 5.5 4h3.6l2 2.2h7.4A2.5 2.5 0 0 1 21 8.7v8.8a2.5 2.5 0 0 1-2.5 2.5h-13A2.5 2.5 0 0 1 3 17.5z"/></svg>',
  file: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6"><path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z"/><path d="M14 3v5h5"/></svg>',
  dots: '<svg viewBox="0 0 24 24" fill="currentColor"><circle cx="5" cy="12" r="1.8"/><circle cx="12" cy="12" r="1.8"/><circle cx="19" cy="12" r="1.8"/></svg>',
  ext: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><path d="M14 4h6v6M20 4l-9 9M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5"/></svg>',
  back: '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M15 6l-6 6 6 6"/></svg>',
  up: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><path d="M12 16V4M6 10l6-6 6 6M4 20h16"/></svg>',
  x: '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M6 6l12 12M18 6L6 18"/></svg>',
};
const icon = (n) => raw(I[n] || "");

// ------------------------------------------------------------ API
const S = { me: null, plans: null, clients: null };
class ApiError extends Error {}
async function api(method, path, body, opts = {}) {
  const init = { method, headers: { "X-HH": "1" }, credentials: "same-origin" };
  if (body instanceof FormData) init.body = body;
  else if (body !== undefined) { init.body = JSON.stringify(body); init.headers["Content-Type"] = "application/json"; }
  const r = await fetch(path, init);
  if (r.status === 401 && !opts.noAuthRedirect) { S.me = null; renderLogin(); throw new ApiError("Please sign in"); }
  const ct = r.headers.get("content-type") || "";
  const data = ct.includes("json") ? await r.json() : await r.text();
  if (!r.ok) throw new ApiError((data && data.detail) || `Request failed (${r.status})`);
  return data;
}
const GET = (p) => api("GET", p);
const POST = (p, b = {}) => api("POST", p, b);

function toast(msg, bad = false) {
  const t = document.createElement("div");
  t.className = "toast" + (bad ? " bad" : "");
  t.textContent = msg;
  $("#toasts").append(t);
  setTimeout(() => t.remove(), bad ? 7000 : 3500);
}
async function guarded(fn) { try { return await fn(); } catch (e) { if (!(e instanceof ApiError && e.message === "Please sign in")) toast(e.message, true); } }

// ------------------------------------------------------------ dialogs
const dlg = () => $("#dlg");
function openDialog(content, { wide = false } = {}) {
  const d = dlg();
  d.className = wide ? "wide" : "";
  d.innerHTML = String(content);
  if (!d.open) d.showModal();
  $$("[data-close]", d).forEach((b) => (b.onclick = () => d.close()));
  const first = $("input:not([type=hidden]), select, textarea", d);
  if (first) setTimeout(() => first.focus(), 30);
  return d;
}
const closeDialog = () => dlg().open && dlg().close();
function dialogHead(title, sub) {
  return html`<div class="dlg-head"><div><h2>${title}</h2>${sub ? html`<p class="muted" style="margin:6px 0 0">${sub}</p>` : ""}</div>
    <button class="btn ghost small" data-close aria-label="Close">${icon("x")}</button></div>`;
}
function confirmDialog({ title, body, confirm = "Confirm", danger = false, typeToConfirm = null }) {
  return new Promise((resolve) => {
    const d = openDialog(html`${dialogHead(title)}<div class="dlg-body">${raw(String(body || ""))}
      ${typeToConfirm ? html`<label class="field">Type <b>${typeToConfirm}</b> to confirm<input type="text" id="ttc" autocomplete="off"></label>` : ""}</div>
      <div class="dlg-foot"><button class="btn" data-close>Cancel</button>
      <button class="btn ${danger ? "danger solid" : "primary"}" id="ok" ${typeToConfirm ? "disabled" : ""}>${confirm}</button></div>`);
    const ok = $("#ok", d);
    if (typeToConfirm) $("#ttc", d).oninput = (e) => (ok.disabled = e.target.value.trim().toLowerCase() !== typeToConfirm.toLowerCase());
    let done = false;
    ok.onclick = () => { done = true; resolve(typeToConfirm ? $("#ttc", d).value : true); d.close(); };
    d.addEventListener("close", () => { if (!done) resolve(false); }, { once: true });
  });
}

// job progress: shows live steps; resolves with job when finished
function watchJob(jobId, title, { onDone } = {}) {
  const d = openDialog(html`${dialogHead(title)}<div class="dlg-body"><div class="job" id="job"><div class="bar"><i></i></div>
    <ul class="joblog" id="joblog"><li>Starting…</li></ul></div></div>
    <div class="dlg-foot"><span class="faint grow">You can close this - the task keeps running.</span><button class="btn" data-close>Close</button></div>`);
  let stop = false;
  d.addEventListener("close", () => { stop = true; }, { once: true });
  const tick = async () => {
    let j;
    try { j = await GET(`api/jobs/${jobId}`); } catch (e) { return; }
    const box = $("#job", d), list = $("#joblog", d);
    if (box && list && !stop) {
      list.innerHTML = String(html`${j.log.map((l) => html`<li><span class="faint">${new Date(l.ts * 1000).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", second: "2-digit" })}</span><span>${l.msg}</span></li>`)}`);
      list.scrollTop = list.scrollHeight;
      box.className = "job " + (j.status === "running" ? "" : j.status);
    }
    if (j.status === "running") { setTimeout(tick, 1200); return; }
    if (j.status === "done") { toast(`${j.title}: done`); onDone && onDone(j); }
    else toast(`${j.title} failed: ${j.error}`, true);
    if (j.status === "done" && !stop) setTimeout(() => { if (!stop && dlg().open) closeDialog(); }, 1400);
    refresh();
  };
  setTimeout(tick, 500);
}
async function startJob(promise, title, opts) {
  const r = await guarded(() => promise);
  if (r && r.job_id) watchJob(r.job_id, title, opts);
  return r;
}

// copy-to-clipboard + menus (event delegation)
document.addEventListener("click", async (e) => {
  const c = e.target.closest("[data-copy]");
  if (c) {
    e.preventDefault();
    try { await navigator.clipboard.writeText(c.dataset.copy); toast("Copied"); }
    catch { const t = document.createElement("textarea"); t.value = c.dataset.copy; document.body.append(t); t.select(); document.execCommand("copy"); t.remove(); toast("Copied"); }
    return;
  }
  const m = e.target.closest("[data-menu]");
  $$(".menu-pop").forEach((p) => { if (!m || p !== m.nextElementSibling) p.hidden = true; });
  if (m) { e.preventDefault(); const p = m.nextElementSibling; p.hidden = !p.hidden; }
});
document.addEventListener("keydown", (e) => { if (e.key === "Escape") $$(".menu-pop").forEach((p) => (p.hidden = true)); });
const copyBtn = (v, label = "Copy") => html`<button class="copy" data-copy="${v}" title="${label}" aria-label="${label}">${icon("copy")}</button>`;
const secret = (v) => html`<span class="secret">${v}</span>${copyBtn(v)}`;

// ------------------------------------------------------------ shell / router
const isAdmin = () => S.me && S.me.user.role === "admin";
function navItems() {
  return isAdmin()
    ? [["#/", "Dashboard", "dash"], ["#/sites", "Sites", "rack"], ["#/clients", "Clients", "users"], ["#/activity", "Activity", "pulse"], ["#/settings", "Settings", "gear"]]
    : [["#/", "My websites", "rack"], ["#/account", "Account", "user"]];
}
function renderShell() {
  const u = S.me.user;
  $("#app").innerHTML = String(html`
    <div class="shell">
      <aside class="rail">
        <div class="brand"><img src="static/icon.png" alt="">${S.me.brand}</div>
        <nav class="nav" aria-label="Main">${navItems().map(([h, t, i]) => html`<a href="${h}" data-nav="${h}">${icon(i)}<span>${t}</span></a>`)}</nav>
        <div class="spacer"></div>
        <div class="who"><b>${u.name}</b>${u.role === "admin" ? "Administrator" : "Client"} · v${S.me.version}
          ${u.via === "portal" ? html`<br><button id="logout">Sign out</button>` : ""}</div>
      </aside>
      <div class="main"><div>${S.me.engine_error ? html`<div class="banner"><b>Can't reach Docker.</b> ${S.me.engine_error}
          <div style="margin-top:8px;display:flex;gap:10px;align-items:center;flex-wrap:wrap"><button class="btn small" id="dock-retry" style="color:var(--ink)">Try again</button>
          <span style="opacity:.85;font-size:13px">Socket check: ${Object.entries(S.me.docker_socket || {}).filter(([k]) => k !== "DOCKER_HOST").map(([k, v]) => `${k} ${v}`).join(", ")}</span></div></div>` : ""}
        ${S.me.mock ? html`<div class="banner mock">Demo mode - containers are simulated, nothing is really deployed.</div>` : ""}</div>
        <main id="view" tabindex="-1"></main></div>
    </div>`);
  const dr = $("#dock-retry");
  if (dr) dr.onclick = async () => { dr.disabled = true; dr.innerHTML = '<span class="spin"></span> Checking…'; await boot(); if (!S.me.engine_error) toast("Connected to Docker"); };
  const lo = $("#logout");
  if (lo) lo.onclick = async () => { await POST("api/logout"); S.me = null; renderLogin(); };
}
let currentRoute = null;
let pollTimer = null;
async function route() {
  if (!S.me) return;
  const hash = location.hash || "#/";
  const parts = hash.slice(2).split("/").filter(Boolean);
  const top = "#/" + (parts[0] || "");
  $$(".nav a").forEach((a) => {
    const n = a.dataset.nav;
    const on = n === top || (n === "#/sites" && parts[0] === "site") || (n === "#/" && !isAdmin() && parts[0] === "site");
    on ? a.setAttribute("aria-current", "page") : a.removeAttribute("aria-current");
  });
  clearInterval(pollTimer);
  const changedPage = currentRoute !== hash.split("?")[0].split("/").slice(0, 3).join("/");
  currentRoute = hash.split("?")[0].split("/").slice(0, 3).join("/");
  const v = $("#view");
  try {
    if (!parts[0]) await (isAdmin() ? viewDashboard(v) : viewClientHome(v));
    else if (parts[0] === "sites") await viewSites(v);
    else if (parts[0] === "site") await viewSite(v, Number(parts[1]), parts[2] || "overview");
    else if (parts[0] === "clients") await viewClients(v);
    else if (parts[0] === "activity") await viewActivity(v);
    else if (parts[0] === "settings") await viewSettings(v);
    else if (parts[0] === "account") await viewAccount(v);
    else v.innerHTML = "<h1>Not found</h1>";
  } catch (e) {
    if (e.message !== "Please sign in") v.innerHTML = String(html`<div class="note bad">${e.message}</div>`);
  }
  if (changedPage) { window.scrollTo(0, 0); }
}
function refresh() { if (S.me && !$("#dlg").open) route(); }
window.addEventListener("hashchange", route);

// ------------------------------------------------------------ login
function renderLogin(err) {
  $("#app").innerHTML = String(html`<div class="login">
    <div class="art"><div class="brand" style="padding:0"><img src="static/icon.png" alt="" style="width:34px;height:34px;border-radius:9px">HomeHost</div>
      <div class="mini-rack"><div><span class="led running"></span>your-business.co.za</div><div><span class="led running"></span>shop.your-business.co.za</div><div><span class="led"></span>staging.your-business.co.za</div></div>
      <p style="max-width:34ch">Your website, files, database, backups and email in one place.</p></div>
    <form id="lf"><h1>Sign in</h1><p class="muted">Use the username and password your web host gave you.</p>
      ${err ? html`<div class="note bad">${err}</div>` : ""}
      <label class="field">Username<input type="text" name="username" autocomplete="username" required></label>
      <label class="field">Password<input type="password" name="password" autocomplete="current-password" required></label>
      <button class="btn primary" style="justify-content:center;padding:11px">Sign in</button></form></div>`);
  $("#lf").onsubmit = async (e) => {
    e.preventDefault();
    const f = new FormData(e.target);
    try { await api("POST", "api/login", { username: f.get("username"), password: f.get("password") }, { noAuthRedirect: true }); boot(); }
    catch (er) { renderLogin(er.message); }
  };
  $("input", $("#lf")).focus();
}

// ------------------------------------------------------------ rack (site list)
function ledClass(s) {
  if (s.status === "provisioning") return "provisioning";
  if (s.status === "error") return "error";
  if (s.status === "suspended") return "suspended";
  if (s.status === "stopped") return "";
  return s.runtime && s.runtime.wp === "running" ? "running" : "error";
}
function statusTag(s) {
  const m = { running: ["live", "Online"], provisioning: ["amber", "Setting up"], suspended: ["amber", "Suspended"], stopped: ["", "Stopped"], error: ["bad", "Needs attention"] };
  let [c, t] = m[s.status] || ["", s.status];
  if (s.status === "running" && s.runtime && s.runtime.wp !== "running") [c, t] = ["bad", "Web server down"];
  return html`<span class="tag ${c}">${t}</span>`;
}
function unit(s, staging = false) {
  const plan = (S.plans && S.plans[s.plan] && S.plans[s.plan].label) || s.plan;
  return html`<a class="unit${staging ? " staging" : ""}" href="#/site/${s.id}">
    <span class="led ${ledClass(s)}" title="${s.status}"></span>
    <div style="min-width:0"><div class="domain">${s.domain}</div>
      <div class="meta">${statusTag(s)}${staging ? html`<span>Staging copy</span>` : ""}
        ${isAdmin() && !staging ? html`<span>${s.client ? s.client.company || s.client.name || s.client.username : "No client"}</span>` : ""}
        <span>${s.mode === "tunnel" ? "Cloudflare Tunnel" : "Direct"}</span>${s.mail_enabled ? html`<span>Email on</span>` : ""}</div></div>
    <div class="right"><div class="stat"><b>${plan}</b>plan</div><div class="stat"><b>${human(s.disk)}</b>disk</div>
      <div class="vents" aria-hidden="true"><i></i><i></i><i></i><i></i></div></div></a>`;
}
function rack(sites, emptyAction) {
  if (!sites.length) return html`<div class="rack"><div class="rack-empty"><h3>No sites yet</h3>
    <p class="muted">${isAdmin() ? "Create a server for your first client. HomeHost sets up WordPress, the database, SSL and SFTP for you." : "Your web host hasn't added a website to your account yet."}</p>${emptyAction || ""}</div></div>`;
  const lives = sites.filter((s) => !s.staging_of);
  const out = [];
  for (const s of lives) {
    out.push(unit(s));
    sites.filter((x) => x.staging_of === s.id).forEach((x) => out.push(unit(x, true)));
  }
  sites.filter((s) => s.staging_of && !lives.find((l) => l.id === s.staging_of)).forEach((x) => out.push(unit(x, true)));
  return html`<div class="rack">${out}</div>`;
}
const newSiteBtn = () => raw(`<button class="btn amber" data-newsite>${I.plus}New site</button>`);
function bindNewSite(root) { $$("[data-newsite]", root).forEach((b) => (b.onclick = () => newSiteWizard())); }

// ------------------------------------------------------------ dashboard
function greeting() { const h = new Date().getHours(); return h < 12 ? "Good morning" : h < 18 ? "Good afternoon" : "Good evening"; }
async function viewDashboard(v) {
  const o = await GET("api/overview");
  const running = o.sites.filter((s) => s.status === "running" && s.runtime.wp === "running").length;
  const pct = o.disk.total ? Math.round((o.disk.used / o.disk.total) * 100) : 0;
  const first = (S.me.user.name || "").split(" ")[0];
  const setup = [];
  if (!o.settings_ok.routing) setup.push(html`<li>Connect your domains: set up <a href="#/settings">Cloudflare Tunnel or direct port forwarding</a>.</li>`);
  if (!o.settings_ok.acme) setup.push(html`<li>Add an email address for Let's Encrypt certificates in <a href="#/settings">Settings</a>.</li>`);
  if (!o.clients) setup.push(html`<li><a href="#/clients">Add your first client</a> so they can sign in to their own portal.</li>`);
  const svcName = { edge: "Web proxy (Caddy)", tunnel: "Cloudflare Tunnel", sftp: "SFTP server", mail: "Mail server", webmail: "Webmail" };
  v.innerHTML = String(html`
    <div class="pagehead"><div><h1>${greeting()}${first && first !== "Home" ? ", " + first : ""}</h1>
      <p class="muted">${running} of ${o.sites.length} ${o.sites.length === 1 ? "site is" : "sites are"} online.</p></div>${newSiteBtn()}</div>
    ${setup.length ? html`<div class="note warn" style="margin-bottom:20px"><b>Finish setting up</b><ul style="margin:6px 0 0;padding-left:20px">${setup}</ul></div>` : ""}
    <div class="vitals">
      <div><b>${o.sites.length}</b><span>Sites</span></div>
      <div><b>${o.clients}</b><span>Clients</span></div>
      <div><b>${o.mailboxes}</b><span>Mailboxes</span></div>
      <div><b>${pct}%</b><span>Disk used · ${human(o.disk.free)} free</span><div class="meter"><i style="width:${pct}%"></i></div></div>
    </div>
    <div class="split">
      <section aria-label="Sites">${rack(o.sites, newSiteBtn())}</section>
      <div>
        <section class="panel"><header><h3>Shared services</h3></header><div class="services">
          ${Object.entries(o.services).map(([k, st]) => html`<div class="svc"><span class="led ${st === "running" ? "running" : st === "disabled" || st === "not configured" ? "" : "error"}"></span>
            <span>${svcName[k]}</span><span class="faint">${st === "missing" ? "not started" : st}</span></div>`)}
        </div></section>
        <section class="panel"><header><h3>Recent activity</h3><a href="#/activity" class="faint">View all</a></header>
          ${o.events.length ? html`<ul class="feed">${o.events.map((e) => html`<li><time>${ago(e.ts)}</time><span class="${e.level}">${e.message}<br><span class="faint">${e.actor}</span></span></li>`)}</ul>` : html`<p class="faint">Nothing yet.</p>`}
        </section>
      </div>
    </div>`);
  bindNewSite(v);
  if (o.sites.some((s) => s.status === "provisioning")) pollTimer = setInterval(refresh, 4000);
}

async function viewClientHome(v) {
  const o = await GET("api/overview");
  v.innerHTML = String(html`<div class="pagehead"><div><h1>Your websites</h1><p class="muted">Manage files, backups, email and passwords for your sites.</p></div></div>
    ${rack(o.sites)}`);
}

async function viewSites(v) {
  const sites = await GET("api/sites");
  v.innerHTML = String(html`<div class="pagehead"><div><h1>Sites</h1><p class="muted">Every client server running on this Home Assistant box.</p></div>
    <div class="row">${sites.length > 4 ? html`<input type="search" id="q" placeholder="Search domains or clients" style="width:240px">` : ""}${newSiteBtn()}</div></div>
    <div id="rackwrap">${rack(sites, newSiteBtn())}</div>`);
  bindNewSite(v);
  const q = $("#q", v);
  if (q) q.oninput = () => {
    const t = q.value.toLowerCase();
    $("#rackwrap", v).innerHTML = String(rack(sites.filter((s) => (s.domain + " " + JSON.stringify(s.client || {})).toLowerCase().includes(t))));
  };
  if (sites.some((s) => s.status === "provisioning")) pollTimer = setInterval(refresh, 4000);
}

// ------------------------------------------------------------ new site wizard
async function loadClients() { S.clients = await GET("api/clients"); return S.clients; }
async function newSiteWizard() {
  const [settings, clients] = await Promise.all([GET("api/settings"), loadClients()]);
  const hasTunnel = !!settings.tunnel_id, hasDirect = !!settings.direct_enabled;
  const st = { step: 1, domain: "", www: true, client_id: "", mode: hasTunnel ? "tunnel" : "direct", plan: settings.default_plan || "small",
    upload_mb: 128, install: true, title: "", admin_user: "", admin_password: genPw(), admin_email: "" };
  const render = () => {
    const steps = ["Domain", "Server", "WordPress"];
    let body;
    if (st.step === 1) body = html`
      <label class="field">Domain name<input type="text" id="w-domain" value="${st.domain}" placeholder="clientbusiness.co.za" autocapitalize="off" spellcheck="false"></label>
      <label class="check"><input type="checkbox" id="w-www" ${st.www ? "checked" : ""}><span>Also answer on <b>www.</b> (redirects to the main domain)</span></label>
      <label class="field">Client<select id="w-client"><option value="">No client yet</option>
        ${clients.filter((c) => c.role === "client").map((c) => html`<option value="${c.id}" ${String(c.id) === String(st.client_id) ? "selected" : ""}>${c.company ? c.company + " - " : ""}${c.name || c.username}</option>`)}</select>
        <span class="hint">The client can sign in and manage only this site. <a href="#/clients" data-close>Add a client</a></span></label>
      <div class="field" style="font-size:13px;font-weight:500;color:var(--ink-2)">How visitors reach it
        <div class="choice" role="radiogroup">
          <label><input type="radio" name="mode" value="tunnel" ${st.mode === "tunnel" ? "checked" : ""}><b>Cloudflare Tunnel</b><span>${hasTunnel ? "No open ports. DNS and SSL set up automatically." : "Set up the tunnel in Settings first."}</span></label>
          <label><input type="radio" name="mode" value="direct" ${st.mode === "direct" ? "checked" : ""}><b>Direct</b><span>${hasDirect ? "Ports 80/443 forwarded. Free Let's Encrypt SSL." : "Turn on direct mode in Settings first."}</span></label>
        </div></div>
      ${(st.mode === "tunnel" && !hasTunnel) || (st.mode === "direct" && !hasDirect) ? html`<div class="note warn">This connection type isn't configured yet. The site will be created, but won't be reachable until you finish it in <a href="#/settings" data-close>Settings</a>.</div>` : ""}`;
    else if (st.step === 2) body = html`
      <div class="field" style="font-size:13px;font-weight:500;color:var(--ink-2)">Server size
        <div class="choice">${Object.entries(S.plans).map(([k, p]) => html`<label><input type="radio" name="plan" value="${k}" ${st.plan === k ? "checked" : ""}>
          <b>${p.label}</b><span>${p.wp_mb >= 1024 ? p.wp_mb / 1024 + " GB" : p.wp_mb + " MB"} RAM · ${p.cpus} CPU</span><span>${p.desc}</span></label>`)}</div></div>
      <label class="field">Max upload size (MB)<input type="number" id="w-up" min="2" max="2048" value="${st.upload_mb}"><span class="hint">Largest file WordPress will accept - themes, media, migration archives.</span></label>`;
    else body = html`
      <label class="check"><input type="checkbox" id="w-install" ${st.install ? "checked" : ""}><span><b>Install WordPress now</b><br><span class="faint">Leave this off if you're going to import an existing site from a backup.</span></span></label>
      <div class="grid2" ${st.install ? "" : "hidden"} id="w-wp">
        <label class="field" style="grid-column:1/-1">Site title<input type="text" id="w-title" value="${st.title}" placeholder="Client Business"></label>
        <label class="field">Admin username<input type="text" id="w-user" value="${st.admin_user}" autocomplete="off"></label>
        <label class="field">Admin email<input type="email" id="w-email" value="${st.admin_email}"></label>
        <label class="field" style="grid-column:1/-1">Admin password<div class="row"><input type="text" id="w-pw" value="${st.admin_password}" class="mono grow" style="flex:1">
          <button class="btn small" type="button" id="w-gen">Generate</button>${copyBtn(st.admin_password)}</div></label>
      </div>`;
    const d = openDialog(html`${dialogHead("New client site")}
      <div class="dlg-body"><div class="steps">${steps.map((s, i) => html`<span class="${i + 1 === st.step ? "on" : ""}">${s}</span>`)}</div>${body}</div>
      <div class="dlg-foot">${st.step > 1 ? html`<button class="btn" id="w-back">Back</button>` : html`<button class="btn" data-close>Cancel</button>`}
        <button class="btn primary" id="w-next">${st.step < 3 ? "Continue" : "Create site"}</button></div>`);
    const save = () => {
      if (st.step === 1) {
        st.domain = $("#w-domain", d).value.trim().toLowerCase().replace(/^https?:\/\//, "").replace(/\/.*$/, "");
        st.www = $("#w-www", d).checked; st.client_id = $("#w-client", d).value;
        st.mode = $("input[name=mode]:checked", d).value;
        if (!st.title) st.title = st.domain.split(".")[0].replace(/[-_]/g, " ").replace(/\b\w/g, (c) => c.toUpperCase());
        const c = clients.find((x) => String(x.id) === st.client_id);
        if (c && !st.admin_email) st.admin_email = c.email || "";
        if (!st.admin_user) st.admin_user = "admin_" + (st.domain.split(".")[0] || "site").replace(/[^a-z0-9]/g, "").slice(0, 10);
      } else if (st.step === 2) {
        st.plan = $("input[name=plan]:checked", d).value; st.upload_mb = Number($("#w-up", d).value) || 128;
      } else {
        st.install = $("#w-install", d).checked;
        if (st.install) { st.title = $("#w-title", d).value; st.admin_user = $("#w-user", d).value.trim(); st.admin_email = $("#w-email", d).value.trim(); st.admin_password = $("#w-pw", d).value; }
      }
    };
    $$("input[name=mode]", d).forEach((r) => (r.onchange = () => { save(); render(); }));
    if (st.step === 3) {
      $("#w-install", d).onchange = (e) => ($("#w-wp", d).hidden = !e.target.checked);
      $("#w-gen", d).onclick = () => { $("#w-pw", d).value = genPw(); };
    }
    const back = $("#w-back", d);
    if (back) back.onclick = () => { save(); st.step--; render(); };
    $("#w-next", d).onclick = async () => {
      save();
      if (st.step === 1 && !/^([a-z0-9-]+\.)+[a-z]{2,}$/.test(st.domain)) { toast("Enter a domain like clientbusiness.co.za", true); return; }
      if (st.step < 3) { st.step++; render(); return; }
      if (st.install && (!st.admin_user || !st.admin_email || st.admin_password.length < 10)) { toast("Fill in the admin username, email and a 10+ character password", true); return; }
      const btn = $("#w-next", d); btn.disabled = true; btn.innerHTML = '<span class="spin"></span> Creating…';
      const body = { domain: st.domain, www: st.www, client_id: st.client_id ? Number(st.client_id) : null, mode: st.mode, plan: st.plan, upload_mb: st.upload_mb,
        install: st.install ? { title: st.title || st.domain, admin_user: st.admin_user, admin_password: st.admin_password, admin_email: st.admin_email } : null };
      try {
        const r = await POST("api/sites", body);
        watchJob(r.job_id, `Creating ${st.domain}`, { onDone: () => (location.hash = `#/site/${r.site_id}`) });
      } catch (e) { toast(e.message, true); btn.disabled = false; btn.textContent = "Create site"; }
    };
  };
  render();
}

// ------------------------------------------------------------ site page
const TABS = [["overview", "Overview"], ["domains", "Domains & SSL"], ["files", "Files"], ["database", "Database"], ["backups", "Backups"],
  ["staging", "Staging"], ["email", "Email"], ["sftp", "SFTP"], ["logs", "Logs"], ["manage", "Manage"]];
async function viewSite(v, id, tab) {
  const s = await GET(`api/sites/${id}`);
  const tabs = TABS.filter(([k]) => !(k === "manage" && !s.is_admin) && !(k === "staging" && false));
  v.innerHTML = String(html`
    <a class="back" href="${isAdmin() ? "#/sites" : "#/"}">${icon("back")}${isAdmin() ? "All sites" : "My websites"}</a>
    <div class="sitehead"><span class="led ${ledClass(s)}"></span>
      <div style="min-width:0"><h1>${s.domain}</h1><div class="sub">${statusTag(s)}
        ${s.staging_of_domain ? html`<span class="tag amber">Staging copy of ${s.staging_of_domain}</span>` : ""}
        <span>${(S.plans[s.plan] || {}).label || s.plan} plan</span><span>${s.mode === "tunnel" ? "Cloudflare Tunnel" : "Direct"}</span>
        ${isAdmin() && s.client ? html`<span>${s.client.company || s.client.name}</span>` : ""}</div></div>
      <div class="row actions">
        <a class="btn" href="https://${s.domain}" target="_blank" rel="noopener">${icon("ext")}Visit</a>
        <a class="btn" href="https://${s.domain}/wp-admin/" target="_blank" rel="noopener">WP Admin</a>
        <div class="menu"><button class="btn" data-menu aria-label="Power options">${icon("dots")}</button>
          <div class="menu-pop" hidden>
            ${s.status === "stopped" ? html`<button data-power="start">Start server</button>` : html`<button data-power="restart">Restart server</button><button data-power="stop">Stop server</button>`}
            ${s.is_admin ? (s.status === "suspended" ? html`<button data-power="resume">Unsuspend site</button>` : html`<button data-power="suspend" class="danger">Suspend site</button>`) : ""}
            <button data-rebuild>Rebuild containers</button>
          </div></div>
      </div></div>
    <nav class="tabs" aria-label="Site sections">${tabs.map(([k, t]) => html`<a href="#/site/${id}/${k}" ${k === tab ? raw('aria-current="page"') : ""}>${t}</a>`)}</nav>
    <div id="tab"></div>`);
  $$("[data-power]", v).forEach((b) => (b.onclick = async () => {
    const a = b.dataset.power;
    if (a === "stop" || a === "suspend") {
      const ok = await confirmDialog({ title: a === "stop" ? `Stop ${s.domain}?` : `Suspend ${s.domain}?`, danger: true, confirm: a === "stop" ? "Stop server" : "Suspend site",
        body: a === "stop" ? "<p>Visitors will get an error until you start it again.</p>" : "<p>Visitors will see a 'temporarily unavailable' page. Files, database and email are kept.</p>" });
      if (!ok) return;
    }
    await guarded(async () => { await POST(`api/sites/${id}/power`, { action: a }); toast({ start: "Started", stop: "Stopped", restart: "Restarted", suspend: "Suspended", resume: "Unsuspended" }[a]); refresh(); });
  }));
  $("[data-rebuild]", v).onclick = async () => {
    if (await confirmDialog({ title: "Rebuild containers?", body: "<p>Recreates the web and database servers with the latest images. Files and data are kept; the site is offline for about a minute.</p>", confirm: "Rebuild" }))
      startJob(POST(`api/sites/${id}/rebuild`), `Rebuilding ${s.domain}`);
  };
  const t = $("#tab", v);
  const fn = { overview: tabOverview, domains: tabDomains, files: tabFiles, database: tabDatabase, backups: tabBackups, staging: tabStaging,
    email: tabEmail, sftp: tabSftp, logs: tabLogs, manage: tabManage }[tab] || tabOverview;
  await fn(t, s);
  if (s.status === "provisioning") pollTimer = setInterval(refresh, 4000);
}

async function tabOverview(t, s) {
  t.innerHTML = String(html`<div class="split">
    <div>
      ${s.status === "error" ? html`<div class="note bad" style="margin-bottom:16px"><b>Setup didn't finish.</b> Check the Logs tab, fix the cause, then use ⋯ → Rebuild containers.</div>` : ""}
      ${s.status === "provisioning" ? html`<div class="note warn" style="margin-bottom:16px"><b>Setting up this server…</b> This takes a minute or two on first run while images download.</div>` : ""}
      <section class="panel"><header><h3>Resources</h3><span class="faint" id="st-upd"></span></header>
        <div class="grid3" id="stats"><div class="faint"><span class="spin"></span> Reading live stats…</div></div></section>
      <section class="panel"><header><div><h3>DNS records</h3><p class="faint">${s.mode === "tunnel" ? "Created in Cloudflare for you." : "Add these at your domain's DNS provider."}</p></div></header>
        ${dnsTable(s.dns)}</section>
    </div>
    <div>
      <section class="panel"><header><h3>Quick access</h3></header><dl class="kv">
        <dt>Website</dt><dd><a href="https://${s.domain}" target="_blank" rel="noopener">https://${s.domain}</a></dd>
        <dt>WordPress admin</dt><dd><a href="https://${s.domain}/wp-admin/" target="_blank" rel="noopener">/wp-admin</a>${s.wp_admin_user ? html`<span class="faint">user ${s.wp_admin_user}</span>` : ""}</dd>
        <dt>SFTP</dt><dd><span class="secret">${s.sftp.user}@${s.sftp.host}:${s.sftp.port}</span></dd>
        <dt>Email</dt><dd>${s.mail_enabled ? "On" : "Off"}</dd>
        <dt>Created</dt><dd>${when(s.created)}</dd></dl></section>
      <section class="panel"><header><h3>Forgot the WordPress password?</h3></header>
        <form class="stack" id="wpf"><div class="grid2"><label class="field">Username<input type="text" name="user" value="${s.wp_admin_user || ""}"></label>
          <label class="field">New password<input type="text" name="password" class="mono" value="${genPw(16)}"></label></div>
          <div><button class="btn">Set password</button></div></form></section>
      ${s.notes && s.is_admin ? html`<section class="panel"><header><h3>Notes</h3></header><p style="white-space:pre-wrap">${s.notes}</p></section>` : ""}
    </div></div>`);
  $("#wpf", t).onsubmit = (e) => { e.preventDefault(); const f = new FormData(e.target);
    guarded(async () => { await POST(`api/sites/${s.id}/wp-password`, { user: f.get("user"), password: f.get("password") }); toast("WordPress password updated"); }); };
  const load = async () => {
    const box = $("#stats", t);
    if (!box) return;
    try {
      const x = await GET(`api/sites/${s.id}/stats`);
      const mem = x.wp.mem_mb + x.db.mem_mb, lim = (x.wp.mem_limit_mb || 0) + (x.db.mem_limit_mb || 0);
      const mp = lim ? Math.min(100, Math.round((mem / lim) * 100)) : 0;
      box.innerHTML = String(html`
        <div><span class="faint">CPU</span><div style="font:600 24px var(--display)">${(x.wp.cpu + x.db.cpu).toFixed(1)}%</div></div>
        <div><span class="faint">Memory</span><div style="font:600 24px var(--display)">${Math.round(mem)} MB</div><div class="meter"><i style="width:${mp}%"></i></div><span class="faint">of ${Math.round(lim)} MB</span></div>
        <div><span class="faint">Disk</span><div style="font:600 24px var(--display)">${human(x.disk.files + x.disk.database)}</div><span class="faint">${human(x.disk.files)} files · ${human(x.disk.database)} database · ${human(x.disk.backups)} backups</span></div>`);
      const u = $("#st-upd", t); if (u) u.textContent = "Live";
    } catch { box.innerHTML = '<div class="faint">Stats unavailable</div>'; }
  };
  load();
  pollTimer = setInterval(load, 8000);
}
function dnsTable(recs) {
  return html`<table class="list"><thead><tr><th>Type</th><th>Name</th><th>Value</th><th></th></tr></thead><tbody>
    ${recs.map((r) => html`<tr><td><span class="tag">${r.type}</span></td><td class="dnsval">${r.name}</td><td class="dnsval">${r.priority ? r.priority + " " : ""}${r.value}</td><td class="act">${r.value.startsWith("(") ? "" : copyBtn(r.value)}</td></tr>
      ${r.note ? html`<tr><td></td><td colspan="3" class="faint" style="padding-top:0">${r.note}</td></tr>` : ""}`)}</tbody></table>`;
}

async function tabDomains(t, s) {
  t.innerHTML = String(html`<div class="split"><section class="panel"><header><div><h3>Domains</h3><p class="faint">SSL certificates are issued automatically for every domain listed here.</p></div></header>
    ${s.is_admin ? html`<form class="stack" id="df">
      <label class="field">Main domain<input type="text" name="domain" value="${s.domain}" spellcheck="false"><span class="hint">Changing this rewrites the URLs stored in WordPress.</span></label>
      <label class="field">Extra domains<textarea name="aliases" rows="3" spellcheck="false" style="font-family:var(--mono)">${s.aliases.join("\n")}</textarea><span class="hint">One per line. www.${s.domain} redirects to the main domain; others serve the same site.</span></label>
      <div><button class="btn primary">Save domains</button></div></form>`
      : html`<dl class="kv"><dt>Main</dt><dd>${s.domain}</dd>${s.aliases.map((a) => html`<dt>Also</dt><dd>${a}</dd>`)}</dl><p class="faint" style="margin-top:12px">Ask your web host to add or change domains.</p>`}
    </section>
    <section class="panel"><header><h3>SSL</h3></header>
      <p>${s.mode === "tunnel" ? "Cloudflare serves SSL at its edge and the tunnel encrypts traffic all the way to this server. No certificates to renew." : "Caddy gets and renews Let's Encrypt certificates on its own. Ports 80 and 443 must be forwarded to this Home Assistant box, and DNS has to point here first."}</p>
      ${dnsTable(s.dns)}</section></div>`);
  const f = $("#df", t);
  if (f) f.onsubmit = (e) => { e.preventDefault(); const d = new FormData(f);
    startJob(POST(`api/sites/${s.id}/domains`, { domain: d.get("domain"), aliases: d.get("aliases").split(/\s+/).filter(Boolean) }), "Updating domains",
      { onDone: () => refresh() }); };
}

// ---------- files
async function tabFiles(t, s) {
  const params = new URLSearchParams(location.hash.split("?")[1] || "");
  let path = params.get("path") || "/wp-content";
  const go = (p) => { path = p; history.replaceState(null, "", `#/site/${s.id}/files?path=${encodeURIComponent(p)}`); load(); };
  const load = async () => {
    let data;
    try { data = await GET(`api/sites/${s.id}/files?path=${encodeURIComponent(path)}`); }
    catch (e) { if (path !== "/") { path = "/"; return load(); } t.innerHTML = String(html`<div class="note bad">${e.message}</div>`); return; }
    path = data.path;
    const segs = path.split("/").filter(Boolean);
    t.innerHTML = String(html`<section class="panel">
      <div class="fm-bar"><div class="crumbs"><button data-go="/">site root</button>${segs.map((sg, i) => html`<span class="faint">/</span><button data-go="/${segs.slice(0, i + 1).join("/")}">${sg}</button>`)}</div>
        <button class="btn small" id="fm-mk">New folder</button><button class="btn small" id="fm-nf">New file</button>
        <label class="btn small primary" style="cursor:pointer">${icon("up")}Upload<input type="file" id="fm-up" multiple hidden></label></div>
      <div class="files" id="fm-list">
        ${path !== "/" ? html`<div class="frow"><span class="dir">${icon("folder")}</span><button class="nm" data-go="${"/" + segs.slice(0, -1).join("/")}">..</button><span></span><span></span><span></span></div>` : ""}
        ${data.entries.map((e) => html`<div class="frow"><span class="${e.dir ? "dir" : ""}">${icon(e.dir ? "folder" : "file")}</span>
          <button class="nm" data-open="${e.name}" data-dir="${e.dir ? 1 : 0}" data-edit="${e.editable ? 1 : 0}">${e.name}</button>
          <span class="sz">${e.dir ? "" : human(e.size)}</span><span class="tm">${ago(e.mtime)}</span>
          <div class="menu"><button class="btn ghost small" data-menu aria-label="Actions for ${e.name}">${icon("dots")}</button><div class="menu-pop" hidden>
            ${e.editable ? html`<button data-act="edit" data-n="${e.name}">Edit</button>` : ""}
            ${!e.dir ? html`<button data-act="download" data-n="${e.name}">Download</button>` : ""}
            ${e.name.toLowerCase().endsWith(".zip") ? html`<button data-act="extract" data-n="${e.name}">Extract here</button>` : ""}
            <button data-act="rename" data-n="${e.name}">Rename</button><button data-act="delete" data-n="${e.name}" class="danger">Delete</button></div></div></div>`)}
        ${!data.entries.length ? html`<div class="frow"><span></span><span class="faint">This folder is empty. Drop files here to upload.</span></div>` : ""}
      </div><p class="faint" style="margin-top:10px">Tip: drag files onto the list to upload. For big transfers use SFTP.</p></section>`);
    const join = (n) => (path === "/" ? "" : path) + "/" + n;
    $$("[data-go]", t).forEach((b) => (b.onclick = () => go(b.dataset.go || "/")));
    $$("[data-open]", t).forEach((b) => (b.onclick = () => {
      const n = b.dataset.open;
      if (b.dataset.dir === "1") go(join(n)); else if (b.dataset.edit === "1") editFile(s, join(n)); else location.href = `api/sites/${s.id}/files/download?path=${encodeURIComponent(join(n))}`;
    }));
    $$("[data-act]", t).forEach((b) => (b.onclick = async () => {
      const n = b.dataset.n, p = join(n), a = b.dataset.act;
      if (a === "edit") return editFile(s, p);
      if (a === "download") { location.href = `api/sites/${s.id}/files/download?path=${encodeURIComponent(p)}`; return; }
      if (a === "extract") return guarded(async () => { await POST(`api/sites/${s.id}/files/op`, { op: "extract", path: p }); toast(`Extracted ${n}`); load(); });
      if (a === "rename") { const nn = await promptDialog("Rename", n, "New name"); if (nn && nn !== n) guarded(async () => { await POST(`api/sites/${s.id}/files/op`, { op: "rename", path: p, name: nn }); load(); }); return; }
      if (a === "delete" && await confirmDialog({ title: `Delete ${n}?`, body: `<p>This permanently removes <b>${esc(p)}</b>${b.closest(".frow").querySelector(".dir") ? " and everything inside it" : ""}. Take a backup first if you're unsure.</p>`, confirm: "Delete", danger: true }))
        guarded(async () => { await POST(`api/sites/${s.id}/files/op`, { op: "delete", path: p }); toast(`Deleted ${n}`); load(); });
    }));
    $("#fm-mk", t).onclick = async () => { const n = await promptDialog("New folder", "", "Folder name"); if (n) guarded(async () => { await POST(`api/sites/${s.id}/files/op`, { op: "mkdir", path, name: n }); load(); }); };
    $("#fm-nf", t).onclick = async () => { const n = await promptDialog("New file", "", "File name"); if (n) guarded(async () => { await POST(`api/sites/${s.id}/files/op`, { op: "newfile", path, name: n }); editFile(s, join(n)); load(); }); };
    const upload = async (fileList) => {
      if (!fileList.length) return;
      const fd = new FormData(); fd.append("path", path); [...fileList].forEach((f) => fd.append("upload", f));
      toast(`Uploading ${fileList.length} file(s)…`);
      await guarded(async () => { await api("POST", `api/sites/${s.id}/files/upload`, fd); toast("Upload complete"); load(); });
    };
    $("#fm-up", t).onchange = (e) => upload(e.target.files);
    const list = $("#fm-list", t);
    list.ondragover = (e) => { e.preventDefault(); list.classList.add("drop"); };
    list.ondragleave = () => list.classList.remove("drop");
    list.ondrop = (e) => { e.preventDefault(); list.classList.remove("drop"); upload(e.dataTransfer.files); };
  };
  load();
}
function promptDialog(title, value, label) {
  return new Promise((resolve) => {
    const d = openDialog(html`${dialogHead(title)}<form id="pf"><div class="dlg-body"><label class="field">${label}<input type="text" name="v" value="${value}" spellcheck="false"></label></div>
      <div class="dlg-foot"><button class="btn" type="button" data-close>Cancel</button><button class="btn primary">Save</button></div></form>`);
    let done = false;
    $("#pf", d).onsubmit = (e) => { e.preventDefault(); done = true; resolve(new FormData(e.target).get("v").trim()); d.close(); };
    d.addEventListener("close", () => { if (!done) resolve(null); }, { once: true });
  });
}
async function editFile(s, path) {
  const r = await guarded(() => GET(`api/sites/${s.id}/files/read?path=${encodeURIComponent(path)}`));
  if (!r) return;
  const d = openDialog(html`${dialogHead(path.split("/").pop(), path)}<div class="dlg-body"><textarea class="editor" id="ed" spellcheck="false">${r.content}</textarea></div>
    <div class="dlg-foot"><span class="faint grow">Ctrl/⌘ + S saves</span><button class="btn" data-close>Close</button><button class="btn primary" id="sv">Save file</button></div>`, { wide: true });
  const ed = $("#ed", d);
  ed.onkeydown = (e) => {
    if (e.key === "Tab") { e.preventDefault(); const p = ed.selectionStart; ed.setRangeText("\t", p, ed.selectionEnd, "end"); }
    if ((e.ctrlKey || e.metaKey) && e.key === "s") { e.preventDefault(); save(); }
  };
  const save = () => guarded(async () => { await POST(`api/sites/${s.id}/files/write`, { path, content: ed.value }); toast("Saved"); });
  $("#sv", d).onclick = save;
}

// ---------- database
async function tabDatabase(t, s) {
  t.innerHTML = String(html`<div class="split"><section class="panel"><header><div><h3>Database</h3><p class="faint">MariaDB 11, private to this site.</p></div>
      <a class="btn primary" href="dbadmin/${s.id}/_login" target="_blank" rel="noopener">${icon("ext")}Open database manager</a></header>
    <dl class="kv"><dt>Host</dt><dd>${secret(s.db.host)}</dd><dt>Database</dt><dd>${secret(s.db.name)}</dd><dt>Username</dt><dd>${secret(s.db.user)}</dd><dt>Password</dt><dd>${secret(s.db.password)}</dd></dl>
    <p class="faint" style="margin-top:14px">The database manager (Adminer) opens already signed in. You can browse tables, run SQL and import or export dumps.</p></section>
    <section class="panel"><header><h3>Good to know</h3></header><p>The database isn't reachable from the internet, only from this site's web server and the panel.</p>
      <p>WordPress reads these credentials from its environment, so you never have to edit <code>wp-config.php</code> for them.</p></section></div>`);
}

// ---------- backups
async function tabBackups(t, s) {
  const list = await GET(`api/sites/${s.id}/backups`);
  const kind = { manual: "Manual", auto: "Nightly", "pre-restore": "Before restore", "pre-push": "Before staging push", import: "Imported" };
  t.innerHTML = String(html`<section class="panel"><header><div><h3>Backups</h3><p class="faint">Each backup holds all files plus the database. Nightly backups run automatically.</p></div>
      <div class="row"><label class="btn" style="cursor:pointer">${icon("up")}Import archive<input type="file" id="imp" accept=".gz,.tgz,.tar" hidden></label>
      <button class="btn primary" id="bk">Back up now</button></div></header>
    ${list.length ? html`<table class="list"><thead><tr><th>Created</th><th>Type</th><th>Size</th><th></th></tr></thead><tbody>
      ${list.map((b) => html`<tr><td>${when(b.created)}<br><span class="faint">${ago(b.created)}</span></td><td><span class="tag">${kind[b.kind] || b.kind}</span></td><td>${human(b.size)}</td>
        <td class="act"><a class="btn small ghost" href="api/backups/${b.id}/download">Download</a><button class="btn small" data-restore="${b.id}">Restore</button>
        <button class="btn small ghost danger" data-del="${b.id}">Delete</button></td></tr>`)}</tbody></table>`
      : html`<div class="empty"><h3>No backups yet</h3><p class="muted">Take one now before you make big changes.</p></div>`}</section>`);
  $("#bk", t).onclick = () => startJob(POST(`api/sites/${s.id}/backups`), `Backing up ${s.domain}`);
  $$("[data-restore]", t).forEach((b) => (b.onclick = async () => {
    if (await confirmDialog({ title: "Restore this backup?", danger: true, confirm: "Restore", body: `<p>The site's current files and database get replaced with this backup. HomeHost takes a safety backup first, so you can undo this.</p>` }))
      startJob(POST(`api/backups/${b.dataset.restore}/restore`), `Restoring ${s.domain}`);
  }));
  $$("[data-del]", t).forEach((b) => (b.onclick = async () => {
    if (await confirmDialog({ title: "Delete this backup?", danger: true, confirm: "Delete backup", body: "<p>The archive is deleted permanently.</p>" }))
      guarded(async () => { await api("DELETE", `api/backups/${b.dataset.del}`); toast("Backup deleted"); refresh(); });
  }));
  $("#imp", t).onchange = async (e) => {
    const f = e.target.files[0];
    if (!f) return;
    if (!(await confirmDialog({ title: `Import ${f.name}?`, danger: true, confirm: "Import and replace",
      body: "<p>The archive must be a HomeHost backup (a .tar.gz holding <code>html/</code> and <code>db.sql</code>). It replaces this site's files and database, and URLs are rewritten to this domain.</p>" }))) return;
    const fd = new FormData(); fd.append("archive", f);
    toast("Uploading archive…");
    startJob(api("POST", `api/sites/${s.id}/import`, fd), `Importing into ${s.domain}`);
  };
}

// ---------- staging
async function tabStaging(t, s) {
  if (s.staging_of) {
    t.innerHTML = String(html`<section class="panel"><header><div><h3>This is a staging copy</h3><p class="faint">Search engines are told not to index it.</p></div></header>
      <p>Test changes here, then push them to <b>${s.staging_of_domain}</b>. Pushing replaces the live site's files and database; HomeHost backs up the live site first.</p>
      <div class="row"><button class="btn amber" id="push">Push to live</button><a class="btn" href="#/site/${s.staging_of}">Go to live site</a></div></section>`);
    $("#push", t).onclick = async () => {
      if (await confirmDialog({ title: `Push to ${s.staging_of_domain}?`, danger: true, confirm: "Push to live", typeToConfirm: s.staging_of_domain,
        body: `<p>Live files and database get replaced with this staging copy. Orders, comments or form entries made on the live site since staging was created will be lost.</p>` }))
        startJob(POST(`api/sites/${s.id}/push`), `Pushing to ${s.staging_of_domain}`);
    };
    return;
  }
  if (s.staging_id) {
    t.innerHTML = String(html`<section class="panel"><header><h3>Staging copy exists</h3></header>
      <p>Make and test your changes on the staging site, then push them live from there.</p><a class="btn primary" href="#/site/${s.staging_id}/staging">Open staging site</a></section>`);
    return;
  }
  t.innerHTML = String(html`<section class="panel"><header><div><h3>Create a staging copy</h3><p class="faint">A private clone of this site for testing updates, themes and plugins.</p></div></header>
    <form class="stack" id="sf"><label class="field">Staging domain<input type="text" name="domain" value="staging.${s.domain}" spellcheck="false">
      <span class="hint">${s.mode === "tunnel" ? "DNS is created in Cloudflare automatically." : "Point an A record for this name at your public IP."}</span></label>
      <div><button class="btn primary">Create staging copy</button></div></form></section>`);
  $("#sf", t).onsubmit = (e) => { e.preventDefault(); const d = new FormData(e.target);
    startJob(POST(`api/sites/${s.id}/staging`, { domain: d.get("domain") }), "Creating staging copy", { onDone: (j) => (location.hash = `#/site/${j.result.site_id}`) }); };
}

// ---------- email
async function tabEmail(t, s) {
  if (!s.mail_settings.enabled_globally) {
    t.innerHTML = String(html`<section class="panel"><div class="empty"><h3>Email hosting is off</h3>
      <p class="muted">${s.is_admin ? html`Turn it on under <a href="#/settings">Settings → Email</a>. It needs ports 25, 465, 587 and 993 forwarded, plus ideally a static IP with reverse DNS.` : "Ask your web host about email for this domain."}</p></div></section>`);
    return;
  }
  if (!s.mail_enabled) {
    t.innerHTML = String(html`<section class="panel"><div class="empty"><h3>Email isn't on for ${s.domain}</h3>
      <p class="muted">Create addresses like info@${s.domain}, with webmail and phone/Outlook access.</p><button class="btn primary" id="me">Turn on email</button></div></section>`);
    $("#me", t).onclick = () => guarded(async () => { await POST(`api/sites/${s.id}/mail`, { enabled: true }); toast("Email turned on"); refresh(); });
    return;
  }
  const [boxes, dns] = await Promise.all([GET(`api/sites/${s.id}/mailboxes`), GET(`api/sites/${s.id}/mail-dns`)]);
  const host = s.mail_settings.hostname;
  t.innerHTML = String(html`<div class="split"><div>
    <section class="panel"><header><div><h3>Mailboxes</h3></div><button class="btn primary" id="mb-add">${icon("plus")}New mailbox</button></header>
      ${boxes.length ? html`<table class="list"><thead><tr><th>Address</th><th>Quota</th><th></th></tr></thead><tbody>${boxes.map((b) => html`<tr><td><b>${b.address}</b></td><td>${b.quota_mb >= 1024 ? b.quota_mb / 1024 + " GB" : b.quota_mb + " MB"}</td>
        <td class="act"><button class="btn small" data-mpw="${b.id}" data-a="${b.address}">Change password</button><button class="btn small ghost danger" data-mdel="${b.id}" data-a="${b.address}">Delete</button></td></tr>`)}</tbody></table>`
      : html`<div class="empty"><h3>No mailboxes yet</h3><p class="muted">Start with something like info@${s.domain}.</p></div>`}</section>
    <section class="panel"><header><div><h3>DNS for email</h3><p class="faint">Mail won't be delivered reliably until all four records exist.</p></div>
      ${s.is_admin ? html`<button class="btn" id="mdns">Create in Cloudflare</button>` : ""}</header>${dnsTable(dns)}</section></div>
    <section class="panel"><header><h3>Mail app settings</h3></header><dl class="kv">
      ${s.mail_settings.webmail ? html`<dt>Webmail</dt><dd><a href="https://${s.mail_settings.webmail}" target="_blank" rel="noopener">${s.mail_settings.webmail}</a></dd>` : ""}
      <dt>Server</dt><dd>${secret(host)}</dd><dt>Incoming (IMAP)</dt><dd>Port 993, SSL</dd><dt>Outgoing (SMTP)</dt><dd>Port 465 SSL, or 587 STARTTLS</dd>
      <dt>Username</dt><dd>The full email address</dd></dl>
      ${s.is_admin ? html`<p class="faint" style="margin-top:12px">Email is turned off per domain only after every mailbox is deleted.</p><button class="btn small ghost danger" id="moff">Turn off email for this domain</button>` : ""}</section></div>`);
  $("#mb-add", t).onclick = () => {
    const pw = genPw(16);
    const d = openDialog(html`${dialogHead("New mailbox")}<form id="mf"><div class="dlg-body">
      <label class="field">Address<div class="row" style="flex-wrap:nowrap"><input type="text" name="local" placeholder="info" autocapitalize="off" spellcheck="false"><span class="muted">@${s.domain}</span></div></label>
      <label class="field">Password<div class="row" style="flex-wrap:nowrap"><input type="text" name="password" value="${pw}" class="mono">${copyBtn(pw)}</div></label>
      <label class="field">Storage quota<select name="quota_mb"><option value="1024">1 GB</option><option value="5120" selected>5 GB</option><option value="10240">10 GB</option><option value="25600">25 GB</option></select></label></div>
      <div class="dlg-foot"><button class="btn" type="button" data-close>Cancel</button><button class="btn primary">Create mailbox</button></div></form>`);
    $("#mf", d).onsubmit = (e) => { e.preventDefault(); const f = new FormData(e.target);
      guarded(async () => { const r = await POST(`api/sites/${s.id}/mailboxes`, { local: f.get("local"), password: f.get("password"), quota_mb: Number(f.get("quota_mb")) }); closeDialog(); toast(`Created ${r.address}`); refresh(); }); };
  };
  $$("[data-mpw]", t).forEach((b) => (b.onclick = async () => {
    const p = await promptDialog(`New password for ${b.dataset.a}`, genPw(16), "Password");
    if (p) guarded(async () => { await POST(`api/mailboxes/${b.dataset.mpw}/password`, { password: p }); toast("Password changed"); });
  }));
  $$("[data-mdel]", t).forEach((b) => (b.onclick = async () => {
    if (await confirmDialog({ title: `Delete ${b.dataset.a}?`, danger: true, confirm: "Delete mailbox", typeToConfirm: b.dataset.a, body: "<p>All mail stored in this mailbox is deleted permanently.</p>" }))
      guarded(async () => { await api("DELETE", `api/mailboxes/${b.dataset.mdel}`); toast("Mailbox deleted"); refresh(); });
  }));
  const md = $("#mdns", t);
  if (md) md.onclick = () => guarded(async () => { const r = await POST(`api/sites/${s.id}/mail-dns/apply`); toast(`Created/updated: ${r.applied.join(", ")}`); });
  const mo = $("#moff", t);
  if (mo) mo.onclick = () => guarded(async () => { await POST(`api/sites/${s.id}/mail`, { enabled: false }); toast("Email turned off"); refresh(); });
}

// ---------- sftp
async function tabSftp(t, s) {
  t.innerHTML = String(html`<div class="split"><section class="panel"><header><div><h3>SFTP access</h3><p class="faint">Use FileZilla, Cyberduck, Transmit or VS Code. Locked to this site's files.</p></div></header>
    <dl class="kv"><dt>Protocol</dt><dd>SFTP (SSH File Transfer)</dd><dt>Host</dt><dd>${secret(s.sftp.host)}</dd><dt>Port</dt><dd>${secret(String(s.sftp.port))}</dd>
      <dt>Username</dt><dd>${secret(s.sftp.user)}</dd><dt>Password</dt><dd>${secret(s.sftp.password)}</dd><dt>Folder</dt><dd><code>/wordpress</code></dd></dl>
    <p class="faint" style="margin-top:12px">Forward TCP port ${s.sftp.port} on your router to Home Assistant to use SFTP from outside your network. Cloudflare Tunnel doesn't carry SFTP.</p></section>
    <section class="panel"><header><h3>Change SFTP password</h3></header><form class="stack" id="spf">
      <label class="field">New password<div class="row" style="flex-wrap:nowrap"><input type="text" name="password" class="mono" value="${genPw(18)}"></div></label>
      <div><button class="btn primary">Change password</button></div></form></section></div>`);
  $("#spf", t).onsubmit = (e) => { e.preventDefault();
    guarded(async () => { await POST(`api/sites/${s.id}/sftp-password`, { password: new FormData(e.target).get("password") }); toast("SFTP password changed"); refresh(); }); };
}

// ---------- logs
async function tabLogs(t, s) {
  let which = "wp";
  const load = async () => {
    const [r, ev] = await Promise.all([GET(`api/sites/${s.id}/logs?c=${which}`), GET(`api/events?site_id=${s.id}`)]);
    t.innerHTML = String(html`<div class="split"><section class="panel"><header><div class="row"><button class="btn small ${which === "wp" ? "primary" : ""}" data-c="wp">Web server</button>
      <button class="btn small ${which === "db" ? "primary" : ""}" data-c="db">Database</button></div><button class="btn small ghost" id="rl">Refresh</button></header>
      <pre class="log" id="lg">${r.log || "(empty)"}</pre></section>
      <section class="panel"><header><h3>History</h3></header>${ev.length ? html`<ul class="feed">${ev.map((e) => html`<li><time>${ago(e.ts)}</time><span class="${e.level}">${e.message}<br><span class="faint">${e.actor}</span></span></li>`)}</ul>` : html`<p class="faint">No activity yet.</p>`}</section></div>`);
    const lg = $("#lg", t); lg.scrollTop = lg.scrollHeight;
    $$("[data-c]", t).forEach((b) => (b.onclick = () => { which = b.dataset.c; load(); }));
    $("#rl", t).onclick = load;
  };
  await load();
}

// ---------- manage (admin)
async function tabManage(t, s) {
  const clients = await loadClients();
  t.innerHTML = String(html`<div class="split"><section class="panel"><header><h3>Server settings</h3></header><form class="stack" id="mgf">
    <label class="field">Client<select name="client_id"><option value="">No client</option>${clients.filter((c) => c.role === "client").map((c) => html`<option value="${c.id}" ${c.id === s.client_id ? "selected" : ""}>${c.company ? c.company + " - " : ""}${c.name || c.username}</option>`)}</select></label>
    <div class="field" style="font-size:13px;font-weight:500;color:var(--ink-2)">Plan<div class="choice">${Object.entries(S.plans).map(([k, p]) => html`<label><input type="radio" name="plan" value="${k}" ${s.plan === k ? "checked" : ""}><b>${p.label}</b><span>${p.wp_mb >= 1024 ? p.wp_mb / 1024 + " GB" : p.wp_mb + " MB"} RAM · ${p.cpus} CPU</span></label>`)}</div></div>
    <div class="grid2"><label class="field">Max upload (MB)<input type="number" name="php_upload_mb" value="${s.php_upload_mb}" min="2" max="2048"></label>
      <label class="field">Connection<select name="mode"><option value="tunnel" ${s.mode === "tunnel" ? "selected" : ""}>Cloudflare Tunnel</option><option value="direct" ${s.mode === "direct" ? "selected" : ""}>Direct (port forwarding)</option></select></label></div>
    <label class="field">Private notes<textarea name="notes" rows="3" style="font-family:var(--body)">${s.notes || ""}</textarea><span class="hint">Only admins see these.</span></label>
    <div><button class="btn primary">Save changes</button></div><p class="faint">Changing the plan or upload size restarts the server (about a minute offline).</p></form></section>
    <section class="panel" style="border-color:var(--danger)"><header><h3>Delete site</h3></header>
      <p>Removes the containers, files, database and mailboxes for <b>${s.domain}</b>. Backups are kept unless you tick the box below.</p>
      <label class="check" style="margin-bottom:14px"><input type="checkbox" id="delbk"><span>Also delete all backups</span></label>
      <button class="btn danger solid" id="del">Delete ${s.domain}</button></section></div>`);
  $("#mgf", t).onsubmit = async (e) => {
    e.preventDefault(); const f = new FormData(e.target);
    const body = { client_id: f.get("client_id") ? Number(f.get("client_id")) : null, plan: f.get("plan"), php_upload_mb: Number(f.get("php_upload_mb")), mode: f.get("mode"), notes: f.get("notes") };
    const r = await guarded(() => api("PATCH", `api/sites/${s.id}`, body));
    if (!r) return;
    if (r.job_id) watchJob(r.job_id, "Applying changes"); else { toast("Saved"); refresh(); }
  };
  $("#del", t).onclick = async () => {
    const v = await confirmDialog({ title: `Delete ${s.domain}?`, danger: true, confirm: "Delete site", typeToConfirm: s.domain,
      body: "<p>This can't be undone. The site, its database and all mailboxes are removed permanently.</p>" });
    if (v) startJob(api("DELETE", `api/sites/${s.id}`, { confirm: v, delete_backups: $("#delbk", t).checked }), `Deleting ${s.domain}`, { onDone: () => (location.hash = "#/sites") });
  };
}

// ------------------------------------------------------------ clients
async function viewClients(v) {
  const clients = await loadClients();
  v.innerHTML = String(html`<div class="pagehead"><div><h1>Clients</h1><p class="muted">People who can sign in to the client portal and manage their own sites.</p></div>
    <button class="btn amber" id="addc">${icon("plus")}Add client</button></div>
    <section class="panel">${clients.length ? html`<table class="list"><thead><tr><th>Client</th><th>Username</th><th>Sites</th><th></th></tr></thead><tbody>
      ${clients.map((c) => html`<tr><td><b>${c.company || c.name || c.username}</b>${c.company && c.name ? html`<br><span class="faint">${c.name}</span>` : ""}${c.email ? html`<br><span class="faint">${c.email}</span>` : ""}</td>
        <td><code>${c.username}</code>${c.role === "admin" ? html` <span class="tag amber">Admin</span>` : ""}${!c.active ? html` <span class="tag bad">Disabled</span>` : ""}</td>
        <td>${c.sites.length ? c.sites.map((s) => html`<a href="#/site/${s.id}">${s.domain}</a><br>`) : html`<span class="faint">None</span>`}</td>
        <td class="act"><button class="btn small" data-edit="${c.id}">Edit</button></td></tr>`)}</tbody></table>`
      : html`<div class="empty"><h3>No clients yet</h3><p class="muted">Add a client, then assign their site to them. They sign in at your panel domain and only see their own sites.</p></div>`}</section>
    ${(await GET("api/settings")).panel_domain ? "" : html`<div class="note warn" style="margin-top:16px">Clients need a web address to sign in. Set a <b>panel domain</b> (for example panel.yourhosting.co.za) in <a href="#/settings">Settings</a>.</div>`}`);
  $("#addc", v).onclick = () => clientDialog();
  $$("[data-edit]", v).forEach((b) => (b.onclick = () => clientDialog(clients.find((c) => c.id === Number(b.dataset.edit)))));
}
function clientDialog(c) {
  const isNew = !c; c = c || {};
  const pw = isNew ? genPw(14) : "";
  const d = openDialog(html`${dialogHead(isNew ? "Add client" : `Edit ${c.company || c.name || c.username}`)}<form id="cf"><div class="dlg-body">
    <div class="grid2"><label class="field">Full name<input type="text" name="name" value="${c.name || ""}"></label><label class="field">Company<input type="text" name="company" value="${c.company || ""}"></label>
      <label class="field">Email<input type="email" name="email" value="${c.email || ""}"></label><label class="field">Phone<input type="text" name="phone" value="${c.phone || ""}"></label>
      ${isNew ? html`<label class="field">Username<input type="text" name="username" autocapitalize="off" spellcheck="false" required></label>
        <label class="field">Role<select name="role"><option value="client">Client - own sites only</option><option value="admin">Admin - full access</option></select></label>` : ""}
      <label class="field" style="grid-column:1/-1">${isNew ? "Password" : "New password"}<div class="row" style="flex-wrap:nowrap"><input type="text" name="password" class="mono" value="${pw}" placeholder="${isNew ? "" : "Leave blank to keep the current password"}">${isNew ? copyBtn(pw) : ""}</div>
        <span class="hint">Send it to the client privately, by WhatsApp or SMS rather than email.</span></label>
      ${!isNew ? html`<label class="check"><input type="checkbox" name="active" ${c.active ? "checked" : ""}><span>Can sign in</span></label>` : ""}</div></div>
    <div class="dlg-foot">${!isNew ? html`<button class="btn danger ghost" type="button" id="cdel" style="margin-right:auto">Remove</button>` : ""}<button class="btn" type="button" data-close>Cancel</button><button class="btn primary">${isNew ? "Add client" : "Save changes"}</button></div></form>`);
  $("#cf", d).onsubmit = (e) => {
    e.preventDefault(); const f = Object.fromEntries(new FormData(e.target));
    if (!isNew) f.active = !!e.target.active.checked;
    guarded(async () => { isNew ? await POST("api/clients", f) : await api("PATCH", `api/clients/${c.id}`, f); closeDialog(); toast(isNew ? "Client added" : "Saved"); refresh(); });
  };
  const del = $("#cdel", d);
  if (del) del.onclick = async () => {
    if (await confirmDialog({ title: `Remove ${c.username}?`, danger: true, confirm: "Remove client", body: "<p>Their sites keep running but are no longer assigned to anyone.</p>" }))
      guarded(async () => { await api("DELETE", `api/clients/${c.id}`); toast("Client removed"); refresh(); });
  };
}

// ------------------------------------------------------------ activity
async function viewActivity(v) {
  const ev = await GET("api/events");
  v.innerHTML = String(html`<div class="pagehead"><div><h1>Activity</h1><p class="muted">Everything you and your clients did, newest first.</p></div></div>
    <section class="panel">${ev.length ? html`<ul class="feed">${ev.map((e) => html`<li><time title="${when(e.ts)}">${ago(e.ts)}</time><span class="${e.level}">${e.message} <span class="faint">· ${e.actor}</span></span></li>`)}</ul>` : html`<p class="faint">Nothing yet.</p>`}</section>`);
}

// ------------------------------------------------------------ account (clients)
async function viewAccount(v) {
  const u = S.me.user;
  v.innerHTML = String(html`<div class="pagehead"><div><h1>Account</h1><p class="muted">Signed in as ${u.username}.</p></div></div>
    <section class="panel" style="max-width:520px"><header><h3>Change your password</h3></header><form class="stack" id="pw">
      <label class="field">Current password<input type="password" name="current" autocomplete="current-password"></label>
      <label class="field">New password<input type="password" name="new" autocomplete="new-password" minlength="10"><span class="hint">At least 10 characters.</span></label>
      <div><button class="btn primary">Change password</button></div></form></section>`);
  $("#pw", v).onsubmit = (e) => { e.preventDefault(); const f = new FormData(e.target);
    guarded(async () => { await POST("api/me/password", { current: f.get("current"), new: f.get("new") }); toast("Password changed - please sign in again"); setTimeout(boot, 1200); }); };
}

// ------------------------------------------------------------ settings
async function viewSettings(v) {
  const st = await GET("api/settings");
  const svc = st.services;
  const led = (x) => html`<span class="led ${x === "running" ? "running" : x === "missing" || x === "disabled" || x === "not configured" ? "" : "error"}" style="width:9px;height:9px;display:inline-block;box-shadow:none"></span>`;
  v.innerHTML = String(html`<div class="pagehead"><div><h1>Settings</h1><p class="muted">How the internet reaches your sites, and the services they share.</p></div></div>
  <form id="sf" class="stack" autocomplete="off">
    <section class="panel"><header><div><h3>Cloudflare Tunnel</h3><p class="faint">Recommended. No open ports, works behind CGNAT, free SSL and DDoS protection. Domains need to use Cloudflare DNS.</p></div>
      <span class="row faint">${led(svc.tunnel)} ${st.tunnel_id ? "Connected" : "Not set up"}</span></header>
      <div class="grid2"><label class="field">API token<input type="password" name="cf_api_token" value="${st.cf_api_token}" placeholder="Paste a Cloudflare API token">
          <span class="hint">Create one at dash.cloudflare.com → My Profile → API Tokens with permissions <b>Account · Cloudflare Tunnel · Edit</b>, <b>Zone · DNS · Edit</b> and <b>Zone · Zone · Read</b>.</span></label>
        <label class="field">Account ID<input type="text" name="cf_account_id" value="${st.cf_account_id}" spellcheck="false"><span class="hint">Filled in for you when you verify the token.</span></label></div>
      <div class="row" style="margin-top:14px"><button class="btn" type="button" id="cfv">Verify token</button>
        ${st.tunnel_id ? html`<span class="faint">Tunnel <code>${st.tunnel_id}</code></span><button class="btn small ghost danger" type="button" id="tdel">Disconnect</button>` : html`<button class="btn primary" type="button" id="tnew">Create tunnel</button>`}</div></section>

    <section class="panel"><header><div><h3>Direct connection</h3><p class="faint">For sites, SFTP and email that don't go through the tunnel. Forward these ports on your router to this Home Assistant machine.</p></div>
      <span class="row faint">${led(svc.edge)} Web proxy ${svc.edge}</span></header>
      <label class="check"><input type="checkbox" name="direct_enabled" ${st.direct_enabled ? "checked" : ""}><span><b>Accept direct traffic on ports 80/443</b><br><span class="faint">Caddy gets free Let's Encrypt certificates for direct sites.</span></span></label>
      <div class="grid3" style="margin-top:14px"><label class="field">HTTP port<input type="number" name="http_port" value="${st.http_port}"></label>
        <label class="field">HTTPS port<input type="number" name="https_port" value="${st.https_port}"></label>
        <label class="field">Public IP<input type="text" name="public_ip" value="${st.public_ip}" placeholder="${st.detected_ip || "auto-detect"}"><span class="hint">Leave blank to auto-detect${st.detected_ip ? ` (${st.detected_ip})` : ""}.</span></label></div>
      <label class="field" style="margin-top:14px">Let's Encrypt email<input type="email" name="acme_email" value="${st.acme_email}" placeholder="you@yourdomain.co.za"><span class="hint">Expiry and problem notices go here.</span></label></section>

    <section class="panel"><header><div><h3>Client portal</h3><p class="faint">The web address your clients use to sign in.</p></div></header>
      <div class="grid2"><label class="field">Panel domain<input type="text" name="panel_domain" value="${st.panel_domain}" placeholder="panel.yourhosting.co.za" spellcheck="false"></label>
        <label class="field">Reached via<select name="panel_domain_mode"><option value="tunnel" ${st.panel_domain_mode === "tunnel" ? "selected" : ""}>Cloudflare Tunnel</option><option value="direct" ${st.panel_domain_mode === "direct" ? "selected" : ""}>Direct</option></select></label>
        <label class="field">Brand name<input type="text" name="brand_name" value="${st.brand_name}"><span class="hint">Shown in the sidebar and on the sign-in page.</span></label>
        <label class="field">SFTP port<input type="number" name="sftp_port" value="${st.sftp_port}"><span class="hint">${svc.sftp === "running" ? "SFTP server running" : "Starts with the first site"}</span></label></div></section>

    <section class="panel"><header><div><h3>Backups</h3><p class="faint">Stored in this add-on's data folder, so Home Assistant backups include them. Copy them off-site too.</p></div></header>
      <label class="check"><input type="checkbox" name="backup_auto" ${st.backup_auto ? "checked" : ""}><span>Back up every site nightly</span></label>
      <div class="grid3" style="margin-top:14px"><label class="field">Run at hour (0-23)<input type="number" name="backup_hour" min="0" max="23" value="${st.backup_hour}"></label>
        <label class="field">Keep nightly backups<input type="number" name="backup_keep" min="1" max="60" value="${st.backup_keep}"></label>
        <label class="field">Default plan<select name="default_plan">${Object.entries(S.plans).map(([k, p]) => html`<option value="${k}" ${st.default_plan === k ? "selected" : ""}>${p.label}</option>`)}</select></label></div></section>

    <section class="panel"><header><div><h3>Email hosting</h3><p class="faint">Postfix + Dovecot (docker-mailserver) with Rspamd spam filtering and Roundcube webmail.</p></div>
      <span class="row faint">${led(svc.mail)} Mail ${svc.mail}</span></header>
      <div class="note warn" style="margin-bottom:14px"><b>Before you turn this on:</b> mail can't go through Cloudflare Tunnel. Forward ports <b>25, 465, 587 and 993</b>, and check with your ISP that port 25 isn't blocked. A static IP with a reverse-DNS (PTR) record pointing at the mail hostname makes Gmail and Outlook trust you. Without one, use an outgoing relay (Brevo, Amazon SES, Mailgun) so your mail doesn't land in spam.</div>
      <label class="check"><input type="checkbox" name="mail_enabled" ${st.mail_enabled ? "checked" : ""}><span><b>Host email for client domains</b></span></label>
      <div class="grid2" style="margin-top:14px"><label class="field">Mail server hostname<input type="text" name="mail_hostname" value="${st.mail_hostname}" placeholder="mail.yourhosting.co.za" spellcheck="false"><span class="hint">Needs an A record to your public IP. Caddy gets its certificate.</span></label>
        <label class="field">Webmail domain<input type="text" name="webmail_domain" value="${st.webmail_domain}" placeholder="webmail.yourhosting.co.za" spellcheck="false"></label>
        <label class="field">Outgoing relay host<input type="text" name="relay_host" value="${st.relay_host}" placeholder="smtp-relay.brevo.com (optional)"></label>
        <label class="field">Relay port<input type="number" name="relay_port" value="${st.relay_port}"></label>
        <label class="field">Relay username<input type="text" name="relay_user" value="${st.relay_user}"></label>
        <label class="field">Relay password<input type="password" name="relay_password" value="${st.relay_password}"></label></div>
      <div class="row" style="margin-top:14px"><button class="btn" type="button" id="mapply">Start / update mail server</button><button class="btn ghost small" type="button" data-svclog="mail">Mail log</button></div></section>

    <div class="row savebar"><button class="btn primary">Save settings</button>
      <button class="btn" type="button" id="resync">Resync routing + DNS</button><span class="grow"></span>
      ${["edge", "tunnel", "sftp"].map((k) => html`<button class="btn ghost small" type="button" data-svclog="${k}">${{ edge: "Proxy log", tunnel: "Tunnel log", sftp: "SFTP log" }[k]}</button>`)}</div>
  </form>`);
  const form = $("#sf", v);
  const collect = () => {
    const o = {};
    $$("input, select", form).forEach((el) => { if (!el.name) return; o[el.name] = el.type === "checkbox" ? el.checked : el.value; });
    return o;
  };
  form.onsubmit = async (e) => {
    e.preventDefault();
    const r = await guarded(() => api("PUT", "api/settings", collect()));
    if (!r) return;
    if (r.job_id) watchJob(r.job_id, "Applying network settings"); else { toast("Settings saved"); refresh(); }
  };
  $("#cfv", v).onclick = () => guarded(async () => {
    const r = await POST("api/settings/cf-verify", { token: form.cf_api_token.value });
    toast(`Token is ${r.status}. Account: ${r.accounts.map((a) => a.name).join(", ") || "none"}`);
    if (r.accounts.length === 1 && !form.cf_account_id.value) form.cf_account_id.value = r.accounts[0].id;
    if (r.accounts.length > 1 && !form.cf_account_id.value) toast("Several accounts found - paste the Account ID you want to use", true);
  });
  const tn = $("#tnew", v);
  if (tn) tn.onclick = () => guarded(async () => {
    await api("PUT", "api/settings", { cf_account_id: form.cf_account_id.value, cf_api_token: form.cf_api_token.value });
    tn.disabled = true; tn.innerHTML = '<span class="spin"></span> Creating…';
    await POST("api/settings/tunnel"); toast("Tunnel created and connected"); refresh();
  }).finally(() => { tn.disabled = false; });
  const td = $("#tdel", v);
  if (td) td.onclick = async () => {
    if (await confirmDialog({ title: "Disconnect the tunnel?", danger: true, confirm: "Disconnect", body: "<p>Tunnel sites go offline until you create a new tunnel. You can delete the old tunnel in the Cloudflare dashboard.</p>" }))
      guarded(async () => { await api("DELETE", "api/settings/tunnel"); toast("Tunnel disconnected"); refresh(); });
  };
  $("#resync", v).onclick = () => startJob(POST("api/settings/apply-routing"), "Resyncing routing + DNS");
  $("#mapply", v).onclick = async () => {
    const r = await guarded(() => api("PUT", "api/settings", collect()));
    if (r) startJob(POST("api/settings/mail/apply"), "Configuring mail server");
  };
  $$("[data-svclog]", v).forEach((b) => (b.onclick = async () => {
    const r = await guarded(() => GET(`api/services/${b.dataset.svclog}/logs`));
    if (r) openDialog(html`${dialogHead(b.textContent)}<div class="dlg-body"><pre class="log">${r.log || "(empty)"}</pre></div><div class="dlg-foot"><button class="btn" data-close>Close</button></div>`, { wide: true });
  }));
}

// ------------------------------------------------------------ boot
async function boot() {
  try {
    S.me = await api("GET", "api/me", undefined, { noAuthRedirect: true });
  } catch (e) {
    S.me = null;
    if (e.message.includes("ingress")) { $("#app").innerHTML = String(html`<div class="main"><div class="note bad">${e.message}</div></div>`); return; }
    return renderLogin();
  }
  document.title = S.me.brand;
  S.plans = await GET("api/plans");
  renderShell();
  route();
}
boot();
