/* Find My Tracker front-end. Uses relative URLs so it works behind HA ingress. */
(() => {
  "use strict";
  const $ = (s, el = document) => el.querySelector(s);
  const $$ = (s, el = document) => [...el.querySelectorAll(s)];
  const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

  async function api(path, opts = {}) {
    const res = await fetch("api/" + path, {
      credentials: "same-origin",
      headers: opts.body ? { "Content-Type": "application/json" } : {},
      ...opts,
      body: opts.body ? JSON.stringify(opts.body) : undefined,
    });
    if (res.status === 401) { showLogin(); throw new Error("auth"); }
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.detail || res.statusText);
    return data;
  }

  // ---------------------------------------------------------------- formatting
  const fmtDist = (m) => m < 1000 ? `${Math.round(m)} m` : `${(m / 1000).toFixed(m < 10000 ? 1 : 0)} km`;
  function ago(ts) {
    if (!ts) return "never";
    const s = Math.max(0, (Date.now() - ts) / 1000);
    if (s < 60) return "just now";
    if (s < 3600) return `${Math.floor(s / 60)} min ago`;
    if (s < 86400) return `${Math.floor(s / 3600)} h ago`;
    return `${Math.floor(s / 86400)} d ago`;
  }
  const fmtTime = (ts) => new Date(ts).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
  const fmtDT = (ts) => new Date(ts).toLocaleString([], { weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
  const fmtDur = (ms) => { const m = Math.round(ms / 60000); return m < 60 ? `${m} min` : `${Math.floor(m / 60)} h ${m % 60} min`; };
  const battery = (b, st) => b == null ? "" :
    `<span class="batt" title="${esc(st || "")}"><i><b style="width:${Math.max(2, Math.round(b * 17))}px"></b></i>${Math.round(b * 100)}%${st === "Charging" ? " ⚡" : ""}</span>`;
  const initials = (n) => (n || "?").trim().charAt(0).toUpperCase();
  function haversine(a, b) {
    const R = 6371000, r = Math.PI / 180;
    const dLat = (b.lat - a.lat) * r, dLon = (b.lon - a.lon) * r;
    const h = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * r) * Math.cos(b.lat * r) * Math.sin(dLon / 2) ** 2;
    return 2 * R * Math.asin(Math.sqrt(h));
  }

  // ---------------------------------------------------------------- maps
  const dark = matchMedia("(prefers-color-scheme: dark)").matches;
  const tileUrl = dark
    ? "https://{s}.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}{r}.png"
    : "https://{s}.basemaps.cartocdn.com/rastertiles/voyager/{z}/{x}/{y}{r}.png";
  const tileOpts = { maxZoom: 19, attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OSM</a> &copy; CARTO' };
  function makeMap(id) {
    const m = L.map(id, { zoomControl: false, attributionControl: false }).setView([-26.1, 28.05], 11);
    L.tileLayer(tileUrl, tileOpts).addTo(m);
    L.control.attribution({ position: "topright", prefix: false }).addTo(m);
    return m;
  }
  let map, hmap;
  const sheetPad = (sel) => innerWidth >= 820 ? 0 : Math.round($(sel).offsetHeight * 0.9);
  const personMarkers = {}, accuracyCircles = {};

  // ---------------------------------------------------------------- tabs
  let currentView = "map";
  $$(".tabs button").forEach((b) => b.addEventListener("click", () => show(b.dataset.v)));
  function show(v) {
    currentView = v;
    $$(".tabs button").forEach((b) => b.classList.toggle("on", b.dataset.v === v));
    $$(".view").forEach((s) => s.classList.toggle("active", s.id === "view-" + v));
    if (v === "map") { map.invalidateSize(); loadCurrent(); }
    if (v === "history") { if (!hmap) hmap = makeMap("hmap"); setTimeout(() => hmap.invalidateSize(), 0); initHistory(); }
    if (v === "settings") loadSettings();
  }
  $$(".grabber").forEach((g) => g.addEventListener("click", () => g.parentElement.classList.toggle("collapsed")));

  // ---------------------------------------------------------------- NOW view
  let firstFit = true, lastCurrent = null;
  async function loadCurrent() {
    let data;
    try { data = await api("current"); } catch (e) { if (e.message !== "auth") $("#apart").textContent = "Can't reach the add-on"; return; }
    lastCurrent = data;
    const located = data.people.filter((p) => p.location);

    // Top banner: distance between people.
    if (!data.people.length) {
      $("#apart").innerHTML = `No devices yet<small>Add your Apple ID in Settings</small>`;
    } else if (data.distances.length === 1) {
      const d = data.distances[0];
      $("#apart").innerHTML = `${fmtDist(d.meters)} apart<small>${esc(d.a)} ↔ ${esc(d.b)}</small>`;
    } else if (data.distances.length > 1) {
      $("#apart").innerHTML = data.distances.map((d) => `${esc(d.a)} ↔ ${esc(d.b)}: ${fmtDist(d.meters)}`).join("<br>");
    } else {
      $("#apart").innerHTML = `${located.length} of ${data.people.length} located`;
    }

    // Cards.
    $("#people").innerHTML = data.people.map((p) => {
      const l = p.location, stale = l && Date.now() - l.ts > 3600_000;
      const devs = p.devices.map((d) => `<div><span>${esc(d.name)}</span><span>${d.location ? ago(d.location.ts) : "no location"} ${battery(d.battery, d.battery_status)}</span></div>`).join("");
      return `<div class="person" data-p="${esc(p.name)}">
          <div class="avatar" style="background:${esc(p.color)}">${esc(initials(p.name))}</div>
          <div class="info"><div class="name">${esc(p.name)}</div>
            <div class="addr">${l ? esc(l.address || `${l.lat.toFixed(5)}, ${l.lon.toFixed(5)}`) : "Location unavailable"}</div></div>
          <div class="meta"><div class="${stale ? "stale" : ""}">${l ? ago(l.ts) : ""}</div>
            <div>${l && l.accuracy ? "±" + Math.round(l.accuracy) + " m" : ""}</div></div>
        </div><div class="devlist">${devs}</div>`;
    }).join("");
    $$(".person").forEach((el) => el.addEventListener("click", () => {
      const p = data.people.find((x) => x.name === el.dataset.p);
      if (p && p.location) map.setView([p.location.lat, p.location.lon], 16);
    }));

    // Markers.
    const seen = new Set();
    for (const p of located) {
      seen.add(p.name);
      const ll = [p.location.lat, p.location.lon];
      const icon = L.divIcon({ className: "", iconSize: [40, 40], iconAnchor: [20, 20],
        html: `<div class="marker" style="background:${esc(p.color)}">${esc(initials(p.name))}</div>` });
      if (personMarkers[p.name]) { personMarkers[p.name].setLatLng(ll).setIcon(icon); }
      else personMarkers[p.name] = L.marker(ll, { icon, zIndexOffset: 1000 }).addTo(map);
      personMarkers[p.name].bindPopup(`<b>${esc(p.name)}</b><br>${esc(p.primary_device_name || "")}<br>${fmtDT(p.location.ts)}`);
      const acc = p.location.accuracy || 0;
      if (accuracyCircles[p.name]) accuracyCircles[p.name].setLatLng(ll).setRadius(acc);
      else accuracyCircles[p.name] = L.circle(ll, { radius: acc, color: p.color, weight: 1, fillOpacity: 0.12 }).addTo(map);
    }
    for (const n of Object.keys(personMarkers)) if (!seen.has(n)) {
      map.removeLayer(personMarkers[n]); map.removeLayer(accuracyCircles[n]);
      delete personMarkers[n]; delete accuracyCircles[n];
    }
    if (firstFit && located.length) {
      firstFit = false;
      const b = L.latLngBounds(located.map((p) => [p.location.lat, p.location.lon]));
      map.fitBounds(b.pad(0.3), { maxZoom: 15, paddingBottomRight: [0, sheetPad("#sheet")] });
    }
    $("#poll-info").textContent = data.last_poll
      ? `Checked ${ago(data.last_poll)}${data.next_poll ? " · next " + fmtTime(data.next_poll) : ""}` : "Waiting for first check…";
  }

  $("#btn-refresh").addEventListener("click", async () => {
    const b = $("#btn-refresh"); b.classList.add("spin");
    try { await api("refresh", { method: "POST" }); } catch (e) { /* ignore */ }
    const before = lastCurrent && lastCurrent.last_poll;
    for (let i = 0; i < 20; i++) {
      await new Promise((r) => setTimeout(r, 1500));
      await loadCurrent();
      if (lastCurrent && lastCurrent.last_poll !== before) break;
    }
    b.classList.remove("spin");
  });

  // ---------------------------------------------------------------- HISTORY view
  let hLayers = [], hPoints = [], hScrubMarker = null, hInit = false, hRange = "today";
  async function initHistory() {
    const { devices, people } = await api("devices");
    const sel = $("#h-who"), prev = sel.value;
    const personNames = [...new Set(devices.filter((d) => !d.hidden).map((d) => d.person))];
    sel.innerHTML =
      (personNames.length > 1 ? `<option value="all">Everyone</option>` : "") +
      personNames.map((n) => `<option value="p:${esc(n)}">${esc(n)}</option>`).join("") +
      `<optgroup label="Single device">` +
      devices.map((d) => `<option value="d:${esc(d.id)}">${esc(d.name)}</option>`).join("") + `</optgroup>`;
    if (prev && [...sel.options].some((o) => o.value === prev)) sel.value = prev;
    window._people = Object.fromEntries(people.map((p) => [p.name, p]));
    window._devices = Object.fromEntries(devices.map((d) => [d.id, d]));
    if (!hInit) {
      hInit = true;
      sel.addEventListener("change", loadHistory);
      $$("#h-range button").forEach((b) => b.addEventListener("click", () => {
        $$("#h-range button").forEach((x) => x.classList.toggle("on", x === b));
        hRange = b.dataset.r;
        $("#h-custom").classList.toggle("hidden", hRange !== "custom");
        if (hRange !== "custom") loadHistory();
      }));
      $("#h-go").addEventListener("click", loadHistory);
      $("#h-scrub").addEventListener("input", scrub);
      const now = new Date(), from = new Date(now.getTime() - 86400_000);
      const local = (d) => new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
      $("#h-from").value = local(from); $("#h-to").value = local(now);
    }
    loadHistory();
  }

  function rangeMs() {
    const now = new Date(), sod = new Date(now); sod.setHours(0, 0, 0, 0);
    if (hRange === "today") return [sod.getTime(), now.getTime()];
    if (hRange === "yesterday") return [sod.getTime() - 86400_000, sod.getTime() - 1];
    if (hRange === "7d") return [now.getTime() - 7 * 86400_000, now.getTime()];
    return [new Date($("#h-from").value).getTime(), new Date($("#h-to").value).getTime()];
  }

  function colorFor(sel, pt) {
    const d = window._devices[pt ? pt.device_id : ""];
    const person = d ? d.person : sel.startsWith("p:") ? sel.slice(2) : null;
    return (window._people[person] || {}).color || "#0a84ff";
  }

  async function loadHistory() {
    const sel = $("#h-who").value; if (!sel) return;
    const [start, end] = rangeMs();
    const targets = sel === "all"
      ? [...$("#h-who").options].filter((o) => o.value.startsWith("p:")).map((o) => o.value)
      : [sel];
    hLayers.forEach((l) => hmap.removeLayer(l)); hLayers = [];
    if (hScrubMarker) { hmap.removeLayer(hScrubMarker); hScrubMarker = null; }
    const all = [];
    let summary = [];
    for (const t of targets) {
      const q = t.startsWith("p:") ? "person=" + encodeURIComponent(t.slice(2)) : "device_id=" + encodeURIComponent(t.slice(2));
      const { points } = await api(`history?${q}&start=${start}&end=${end}`);
      if (!points.length) continue;
      const color = colorFor(t, points[0]);
      const line = L.polyline(points.map((p) => [p.lat, p.lon]), { color, weight: 4, opacity: 0.85 }).addTo(hmap);
      hLayers.push(line);
      const first = points[0], last = points[points.length - 1];
      hLayers.push(L.circleMarker([first.lat, first.lon], { radius: 6, color: "#fff", weight: 2, fillColor: color, fillOpacity: 1 }).addTo(hmap).bindPopup("Start " + fmtDT(first.ts)));
      hLayers.push(L.marker([last.lat, last.lon], { icon: L.divIcon({ className: "", iconSize: [14, 14], html: `<div class="dot" style="background:${color}"></div>` }) }).addTo(hmap).bindPopup("Last " + fmtDT(last.ts)));
      let dist = 0; for (let i = 1; i < points.length; i++) dist += haversine(points[i - 1], points[i]);
      const label = t.startsWith("p:") ? t.slice(2) : (window._devices[t.slice(2)] || {}).name;
      summary.push(`<b>${esc(label)}</b>: ${points.length} points · ~${fmtDist(dist)} travelled`);
      points.forEach((p) => { p._color = color; p._label = label; });
      all.push(...points);
    }
    all.sort((a, b) => a.ts - b.ts);
    hPoints = all;
    $("#h-summary").innerHTML = summary.join("<br>") || "No locations recorded in this period.";
    const sc = $("#h-scrub"); sc.max = Math.max(0, all.length - 1); sc.value = sc.max;
    $("#h-scrub-label").textContent = all.length ? "Drag to replay" : "—";
    if (hLayers.length) hmap.fitBounds(L.featureGroup(hLayers).getBounds().pad(0.1), { maxZoom: 16, paddingBottomRight: [0, sheetPad("#hsheet")] });

    // Stops: places where someone stayed ≥ 10 minutes within 150 m.
    const stops = [];
    const groups = {};
    all.forEach((p) => (groups[p._label] = groups[p._label] || []).push(p));
    for (const [label, pts] of Object.entries(groups)) {
      let i = 0;
      while (i < pts.length) {
        let j = i;
        while (j + 1 < pts.length && haversine(pts[i], pts[j + 1]) < 150) j++;
        if (pts[j].ts - pts[i].ts >= 600_000) stops.push({ label, a: pts[i], b: pts[j], color: pts[i]._color });
        i = j + 1;
      }
    }
    stops.sort((x, y) => y.a.ts - x.a.ts);
    $("#h-stops").innerHTML = stops.slice(0, 60).map((s, k) =>
      `<div class="stop" data-k="${k}"><div class="t">${fmtTime(s.a.ts)}–${fmtTime(s.b.ts)}<br>${new Date(s.a.ts).toLocaleDateString([], { day: "numeric", month: "short" })}</div>
        <div><span style="color:${s.color}">●</span> ${esc(s.label)} stayed ${fmtDur(s.b.ts - s.a.ts)}<br><span class="muted">${s.a.lat.toFixed(4)}, ${s.a.lon.toFixed(4)}</span></div></div>`).join("");
    $$(".stop").forEach((el) => el.addEventListener("click", () => { const s = stops[+el.dataset.k]; hmap.setView([s.a.lat, s.a.lon], 17); }));

    // Export links (first target only for "Everyone": export per person).
    const t0 = targets[0] || sel;
    const q0 = t0.startsWith("p:") ? "person=" + encodeURIComponent(t0.slice(2)) : "device_id=" + encodeURIComponent(t0.slice(2));
    $("#h-csv").href = `api/export?${q0}&start=${start}&end=${end}&fmt=csv`;
    $("#h-gpx").href = `api/export?${q0}&start=${start}&end=${end}&fmt=gpx`;
  }

  function scrub() {
    const p = hPoints[+$("#h-scrub").value]; if (!p) return;
    const icon = L.divIcon({ className: "", iconSize: [40, 40], iconAnchor: [20, 20], html: `<div class="marker" style="background:${p._color}">${esc(initials(p._label))}</div>` });
    if (!hScrubMarker) hScrubMarker = L.marker([p.lat, p.lon], { icon, zIndexOffset: 2000 }).addTo(hmap);
    else hScrubMarker.setLatLng([p.lat, p.lon]).setIcon(icon);
    hmap.panTo([p.lat, p.lon], { animate: false });
    $("#h-scrub-label").textContent = `${p._label} · ${fmtDT(p.ts)}`;
  }

  // ---------------------------------------------------------------- SETTINGS view
  async function loadSettings() {
    const [st, dv] = await Promise.all([api("status"), api("devices")]);
    renderAccounts(st.accounts, st.demo);
    renderPeople(dv.people, dv.devices);
    renderDevices(dv.devices, dv.people);
    const s = st.settings;
    $("#s-poll").value = String(s.poll_minutes); if (!$("#s-poll").value) $("#s-poll").value = "5";
    $("#s-fresh").checked = !!s.request_fresh_location;
    $("#s-ret").value = String(s.retention_days); if (!$("#s-ret").value) $("#s-ret").value = "730";
    $("#s-move").value = String(s.min_move_meters || 0);
    $("#s-geo").checked = !!s.reverse_geocode;
    const k = st.stats;
    $("#stats").innerHTML = `<div class="item"><div class="grow">Stored locations</div><b>${(k.points || 0).toLocaleString()}</b></div>
      <div class="item"><div class="grow">Oldest point</div><span>${k.first ? fmtDT(k.first) : "—"}</span></div>
      <div class="item"><div class="grow">Database size</div><span>${(k.db_bytes / 1048576).toFixed(1)} MB</span></div>
      <div class="item"><div class="grow">Last check</div><span>${st.last_poll ? ago(st.last_poll) : "—"} · ${esc(st.last_result)}</span></div>`;
    $("#version").textContent = `Find My Tracker v${st.version}${st.demo ? " (demo mode)" : ""}`;
  }

  function renderAccounts(accounts, demo) {
    const el = $("#accounts");
    if (!accounts.length) { el.innerHTML = `<div class="item muted">No Apple IDs added yet.</div>`; return; }
    el.innerHTML = accounts.map((a) => {
      const badge = a.state === "ok" ? `<span class="badge ok">Connected</span>`
        : a.state === "needs_2fa" ? `<span class="badge warn">Needs code</span>` : `<span class="badge err">${a.state === "error" ? "Error" : "Signed out"}</span>`;
      const codeBox = a.state === "needs_2fa" ? `<form class="row wrap code-form" data-id="${esc(a.apple_id)}" style="width:100%">
          <input class="code" inputmode="numeric" autocomplete="one-time-code" maxlength="6" placeholder="123456" required>
          <button class="btn small" type="submit">Verify</button>
          <span class="muted" style="width:100%">${a.delivery === "sms" ? "Enter the code sent by SMS." : "Approve the sign-in on one of your Apple devices, then enter the 6-digit code it shows."}</span></form>` : "";
      return `<div class="item"><div class="grow"><b>${esc(a.apple_id)}</b><br><span class="muted">${a.last_ok ? "Last OK " + ago(a.last_ok) : ""}${a.remembered ? " · password saved" : ""}</span></div>${badge}
        ${demo ? "" : `<button class="btn small ghost relogin" data-id="${esc(a.apple_id)}" data-rem="${a.remembered ? 1 : 0}">Sign in again</button>
        <button class="btn small danger remove" data-id="${esc(a.apple_id)}">Remove</button>`}
        ${a.error && a.state !== "ok" ? `<div class="msg err" style="width:100%">${esc(a.error)}</div>` : ""}${codeBox}</div>`;
    }).join("");
    $$(".code-form", el).forEach((f) => f.addEventListener("submit", async (e) => {
      e.preventDefault();
      try { await api(`accounts/${encodeURIComponent(f.dataset.id)}/2fa`, { method: "POST", body: { code: $("input", f).value } }); }
      catch (err) { alert(err.message); }
      loadSettings();
    }));
    $$(".relogin", el).forEach((b) => b.addEventListener("click", async () => {
      let body = {};
      if (b.dataset.rem !== "1") { const pw = prompt("Apple ID password"); if (!pw) return; body.password = pw; }
      b.disabled = true; b.textContent = "Signing in…";
      try { await api(`accounts/${encodeURIComponent(b.dataset.id)}/relogin`, { method: "POST", body }); }
      catch (err) { alert(err.message); }
      loadSettings();
    }));
    $$(".remove", el).forEach((b) => b.addEventListener("click", async () => {
      if (!confirm(`Remove ${b.dataset.id}? Stored history is kept.`)) return;
      await api(`accounts/${encodeURIComponent(b.dataset.id)}`, { method: "DELETE" }); loadSettings();
    }));
  }

  function renderPeople(people, devices) {
    $("#people-settings").innerHTML = people.length ? people.map((p) => {
      const mine = devices.filter((d) => d.person === p.name);
      return `<div class="item" data-p="${esc(p.name)}"><input type="color" class="p-color" value="${esc(p.color)}">
        <input class="grow p-name" value="${esc(p.name)}" aria-label="Name">
        <label style="width:100%">Show on map using
          <select class="p-primary"><option value="">Most recent iPhone (auto)</option>
          ${mine.map((d) => `<option value="${esc(d.id)}" ${d.id === p.primary_device ? "selected" : ""}>${esc(d.name)}</option>`).join("")}</select></label></div>`;
    }).join("") : `<div class="item muted">People appear automatically once devices are found.</div>`;
    $$("#people-settings .item[data-p]").forEach((it) => {
      const name = it.dataset.p;
      $(".p-color", it).addEventListener("change", (e) => api(`people/${encodeURIComponent(name)}`, { method: "PATCH", body: { color: e.target.value } }));
      $(".p-primary", it).addEventListener("change", (e) => api(`people/${encodeURIComponent(name)}`, { method: "PATCH", body: { primary_device: e.target.value } }));
      $(".p-name", it).addEventListener("change", async (e) => { await api(`people/${encodeURIComponent(name)}`, { method: "PATCH", body: { rename: e.target.value } }); loadSettings(); });
    });
  }

  function renderDevices(devices, people) {
    const names = people.map((p) => p.name);
    $("#devices").innerHTML = (devices.length ? devices.map((d) => `<div class="item" data-id="${esc(d.id)}">
        <div class="grow"><b>${esc(d.name)}</b><br><span class="muted">${esc(d.display_name || d.device_class || "")} · ${esc(d.account || "")}${d.last_seen ? " · seen " + ago(d.last_seen) : ""}</span></div>
        <input class="d-person" list="people-list" value="${esc(d.person)}" style="width:130px" aria-label="Person">
        <label class="check"><input type="checkbox" class="d-hidden" ${d.hidden ? "checked" : ""}> Hide</label></div>`).join("")
      : `<div class="item muted">No devices yet. Add an Apple ID above.</div>`) +
      `<datalist id="people-list">${names.map((n) => `<option value="${esc(n)}">`).join("")}</datalist>`;
    $$("#devices .item[data-id]").forEach((it) => {
      const id = it.dataset.id;
      $(".d-person", it).addEventListener("change", async (e) => { await api(`devices/${encodeURIComponent(id)}`, { method: "PATCH", body: { person: e.target.value } }); loadSettings(); });
      $(".d-hidden", it).addEventListener("change", (e) => api(`devices/${encodeURIComponent(id)}`, { method: "PATCH", body: { hidden: e.target.checked } }));
    });
  }

  $("#add-account").addEventListener("submit", async (e) => {
    e.preventDefault();
    const msg = $("#a-msg"), btn = $("#add-account button");
    msg.className = "msg"; msg.textContent = "Signing in to iCloud…"; btn.disabled = true;
    try {
      const r = await api("accounts", { method: "POST", body: { apple_id: $("#a-id").value, password: $("#a-pw").value, remember: $("#a-remember").checked } });
      if (r.state === "ok") { msg.className = "msg ok"; msg.textContent = "Connected. Finding devices…"; }
      else if (r.state === "needs_2fa") { msg.className = "msg ok"; msg.textContent = "Enter the verification code in the account list above."; }
      else { msg.className = "msg err"; msg.textContent = r.error || "Sign-in failed"; }
      $("#a-pw").value = "";
    } catch (err) { msg.className = "msg err"; msg.textContent = err.message; }
    btn.disabled = false;
    loadSettings();
  });

  $("#settings-form").addEventListener("submit", async (e) => {
    e.preventDefault();
    try {
      await api("settings", { method: "PUT", body: {
        poll_minutes: +$("#s-poll").value, request_fresh_location: $("#s-fresh").checked,
        retention_days: +$("#s-ret").value, min_move_meters: +$("#s-move").value, reverse_geocode: $("#s-geo").checked } });
      $("#s-msg").className = "msg ok"; $("#s-msg").textContent = "Saved";
    } catch (err) { $("#s-msg").className = "msg err"; $("#s-msg").textContent = err.message; }
    setTimeout(() => ($("#s-msg").textContent = ""), 2500);
  });

  // ---------------------------------------------------------------- direct-access login
  function showLogin() { $("#login").classList.remove("hidden"); }
  $("#login-form").addEventListener("submit", async (e) => {
    e.preventDefault();
    const r = await fetch("api/auth", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ password: $("#login-pw").value }) });
    const d = await r.json().catch(() => ({}));
    if (r.ok) { $("#login").classList.add("hidden"); loadCurrent(); }
    else { $("#login-msg").className = "msg err"; $("#login-msg").textContent = d.detail || "Failed"; }
  });

  // ---------------------------------------------------------------- boot
  async function boot() {
    map = makeMap("map");
    const a = await fetch("api/auth").then((r) => r.json()).catch(() => ({ ok: true }));
    if (!a.ok) {
      showLogin();
      if (!a.password_configured) $("#login-hint").textContent = "Direct access is locked. Open Find My from the Home Assistant sidebar, or set app_password in the add-on Configuration tab.";
      return;
    }
    await loadCurrent();
    setInterval(() => { if (currentView === "map" && !document.hidden) loadCurrent(); }, 30000);
    document.addEventListener("visibilitychange", () => { if (!document.hidden && currentView === "map") loadCurrent(); });
  }
  boot();
})();
