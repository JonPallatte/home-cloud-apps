(() => {
  "use strict";
  const $ = (s, el = document) => el.querySelector(s);
  const $$ = (s, el = document) => [...el.querySelectorAll(s)];
  const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const api = async (p, o = {}) => {
    const r = await fetch("api/" + p, { headers: o.body ? { "Content-Type": "application/json" } : {}, ...o, body: o.body ? JSON.stringify(o.body) : undefined });
    const d = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(d.detail || r.statusText);
    return d;
  };
  const fmtBytes = (b) => { if (b == null) return "—"; const u = ["B", "KB", "MB", "GB", "TB"]; let i = 0; while (b >= 1000 && i < 4) { b /= 1000; i++; } return `${b.toFixed(b < 10 && i > 2 ? 1 : 0)} ${u[i]}`; };
  const ago = (ts) => { if (!ts) return "never"; const s = Date.now() / 1000 - ts; if (s < 90) return "just now"; if (s < 3600) return `${Math.round(s / 60)} min ago`; if (s < 86400 * 2) return `${Math.round(s / 3600)} h ago`; return `${Math.round(s / 86400)} days ago`; };
  const dur = (s) => s == null ? "—" : s < 90 ? `${s} s` : s < 5400 ? `${Math.round(s / 60)} min` : `${(s / 3600).toFixed(1)} h`;
  const ICON = {
    good: '<svg viewBox="0 0 16 16"><path fill="none" stroke="currentColor" stroke-width="2" d="M3 8.5l3 3 7-7"/></svg>',
    warning: '<svg viewBox="0 0 16 16"><path fill="currentColor" d="M8 1l7.5 13h-15zM7.2 6v4h1.6V6zm0 5.2v1.6h1.6v-1.6z"/></svg>',
    critical: '<svg viewBox="0 0 16 16"><circle cx="8" cy="8" r="7" fill="currentColor"/><path stroke="#fff" stroke-width="2" d="M5.2 5.2l5.6 5.6M10.8 5.2l-5.6 5.6"/></svg>',
    info: '<svg viewBox="0 0 16 16"><circle cx="8" cy="8" r="7" fill="currentColor"/><path stroke="#fff" stroke-width="1.8" d="M8 7v4.5M8 4.2v1.4"/></svg>',
    neutral: '<svg viewBox="0 0 16 16"><circle cx="8" cy="8" r="3" fill="currentColor"/></svg>',
  };
  const badge = (l, t) => `<span class="badge ${l}">${ICON[l] || ""}${esc(t)}</span>`;
  const MODEL = (p) => (p || "").replace(/^iPhone(\d+),\d+$/, (_, n) => `iPhone (gen ${n})`).replace(/^iPad.*$/, "iPad");

  $$(".tabs button").forEach((b) => b.addEventListener("click", () => {
    $$(".tabs button").forEach((x) => x.classList.toggle("on", x === b));
    $$(".tab").forEach((t) => t.classList.toggle("on", t.id === "tab-" + b.dataset.tab));
  }));

  let S = null, openRestore = null, timer = null;
  async function load() {
    try { S = await api("state"); } catch (e) { $("#banner").innerHTML = `<div class="status critical"><b>${esc(e.message)}</b></div>`; return; }
    render();
    clearTimeout(timer);
    timer = setTimeout(load, S.job && S.job.state === "running" ? 2000 : 15000);
  }

  function render() {
    const m = S.muxer;
    $("#banner").innerHTML = !m.running ? `<div class="status critical" style="margin-bottom:14px"><span class="icon" style="color:var(--critical)">${ICON.critical}</span><div><b>The device service (${esc(m.kind)}) isn't running.</b> Check the add-on log.</div></div>`
      : !S.bank_available ? `<div class="status warning" style="margin-bottom:14px"><span class="icon" style="color:var(--warning)">${ICON.warning}</span><div><b>No storage bank found.</b> Add a drive in Home Cloud → Storage bank so each iPhone gets its own backup folder.</div></div>` : "";

    const j = S.job;
    $("#job").innerHTML = j && (j.state === "running" || Date.now() / 1000 - (j.finished || 0) < 120) ? `<div class="panel" style="margin-bottom:14px">
      <div class="split" style="margin:0"><b>${esc(j.label)}</b>${j.state === "running" ? badge("info", `${Math.round(j.pct)}%`) : j.state === "done" ? badge("good", "Done") : badge("critical", "Failed")}</div>
      <div class="bar big"><i style="width:${j.state === "done" ? 100 : j.pct}%;background:var(${j.state === "failed" ? "--critical" : "--series-1"})"></i></div>
      <p class="small" style="margin:8px 0 0">${esc(j.message)}</p>
      ${j.log && j.log.length ? `<div class="logbox">${esc(j.log.slice(-6).join("\n"))}</div>` : ""}
      ${j.state === "running" ? `<button class="btn ghost small" id="cancel" style="margin-top:8px">Cancel</button>` : ""}</div>` : "";
    if ($("#cancel")) $("#cancel").onclick = () => api("cancel", { method: "POST" }).then(load);

    $("#setup").innerHTML = !S.devices.length ? `<div class="panel"><h3>Add your first iPhone</h3><ol class="steps">
      <li>Plug the iPhone into the Home Assistant machine with a USB cable and unlock it.</li>
      <li>It appears here within a minute. Press <b>Pair</b>, then tap <b>Trust</b> on the iPhone and enter its passcode.</li>
      <li>Choose its storage bank folder, turn on <b>encryption</b> (this also backs up passwords, Health and Wi-Fi settings), and turn on <b>Wi-Fi backups</b> if you want nightly backups without the cable.</li>
      <li>Press <b>Back up now</b> for the first backup. The first one takes longest; later ones only copy what changed.</li></ol></div>` : "";

    const folders = S.bank_folders;
    const withBackups = S.devices.filter((d) => d.last_success);
    $("#devices").innerHTML = S.devices.map((d) => {
      const conn = d.transport === "usb" ? badge("good", "USB") : d.transport === "wifi" ? badge("good", "Wi-Fi") : badge("neutral", "Not connected");
      const last = d.last_success ? `${ago(d.last_success)} · ${fmtBytes(d.last_size)} · took ${dur(d.last_duration)}` : "No backup yet";
      const folderSel = `<select class="folder" data-u="${esc(d.udid)}"><option value="">Choose folder…</option>${folders.map((f) => {
        const v = `${f.user}/${f.device}`; return `<option value="${esc(v)}" ${d.bank_user === f.user && d.bank_device === f.device ? "selected" : ""}>${esc(v)}${f.online ? "" : " (drive offline)"}</option>`; }).join("")}</select>`;
      const busy = S.job && S.job.state === "running";
      return `<div class="panel dev">
        <div class="split" style="margin:0"><h3>${esc(d.name || "Unknown iPhone")}</h3>${conn}</div>
        <div class="sub">${esc(MODEL(d.model))}${d.ios ? ` · iOS ${esc(d.ios)}` : ""} · <code>${esc(d.udid.slice(-8))}</code></div>
        <div class="check-row">${d.paired ? badge("good", "Paired") : badge("warning", "Not paired")}<div class="grow small">${d.paired ? "Trusted by this iPhone" : d.transport === "usb" ? "Press Pair, then tap Trust on the iPhone" : "Plug it in by USB to pair"}</div>${!d.paired && d.transport === "usb" ? `<button class="btn small act" data-a="pair" data-u="${esc(d.udid)}">Pair</button>` : ""}</div>
        <div class="check-row">${d.destination ? badge("good", "Folder") : badge("warning", "Folder")}<div class="grow small">${d.destination ? (d.destination_kind === "internal" ? "Home Assistant disk (not the bank)" : "Storage bank") : esc(d.destination_problem)}</div>${folderSel}</div>
        <div class="check-row">${d.encrypted ? badge("good", "Encrypted") : badge("warning", "Not encrypted")}<div class="grow small">${d.encrypted ? "Includes passwords, Health and Wi-Fi" : "Passwords and Health data are left out"}</div>${!d.encrypted && d.paired && d.transport ? `<button class="btn ghost small act" data-a="encrypt" data-u="${esc(d.udid)}">Turn on</button>` : ""}</div>
        <div class="check-row">${d.wifi ? badge("good", "Wi-Fi on") : badge("neutral", "Wi-Fi off")}<div class="grow small">${S.muxer.wifi ? (d.wifi ? "Backs up nightly on home Wi-Fi (experimental)" : "Back up without the cable") : "Needs the netmuxd option"}</div>${d.paired && d.transport && S.muxer.wifi ? `<button class="btn ghost small act" data-a="wifi" data-on="${d.wifi ? 0 : 1}" data-u="${esc(d.udid)}">${d.wifi ? "Turn off" : "Turn on"}</button>` : ""}</div>
        <div class="check-row">${d.last_error ? badge("critical", "Last try failed") : d.last_success ? badge("good", "Backed up") : badge("neutral", "Waiting")}<div class="grow small">${esc(last)}${d.versions.length ? ` · ${d.versions.length} dated cop${d.versions.length === 1 ? "y" : "ies"}` : ""}${d.last_error ? `<div style="color:var(--critical)">${esc(d.last_error)}</div>` : ""}</div></div>
        <div class="btns" style="display:flex;gap:8px;flex-wrap:wrap;margin-top:10px">
          <button class="btn small act" data-a="backup" data-u="${esc(d.udid)}" ${busy || !d.paired || !d.transport || !d.destination ? "disabled" : ""}>Back up now</button>
          <button class="btn ghost small act" data-a="restore-open" data-u="${esc(d.udid)}" ${busy || d.transport !== "usb" || !withBackups.length ? "disabled title='Connect by USB to restore'" : ""}>Restore…</button>
          <button class="btn ghost small act" data-a="toggle" data-on="${d.enabled ? 0 : 1}" data-u="${esc(d.udid)}">${d.enabled ? "Pause" : "Resume"}</button>
          <button class="btn ghost small act" data-a="forget" data-u="${esc(d.udid)}">Forget</button>
        </div>
        ${openRestore === d.udid ? `<form class="restore" data-u="${esc(d.udid)}">
          <p class="small"><b>Restoring replaces everything on this iPhone</b> with a backup. Turn off Find My on it first, keep it unlocked and connected by USB.</p>
          <label>Restore from<select name="source">${withBackups.map((b) => `<option value="${esc(b.udid)}" ${b.udid === d.udid ? "selected" : ""}>${esc(b.name)} — ${esc(ago(b.last_success))}</option>`).join("")}</select></label>
          <label>Backup password (if encrypted)<input type="password" name="password" autocomplete="off"></label>
          <label>Type RESTORE to confirm<input name="confirm" autocomplete="off"></label>
          <button class="btn small">Restore now</button> <button type="button" class="btn ghost small" id="restore-cancel">Cancel</button></form>` : ""}
      </div>`;
    }).join("");
    $("#scaninfo").textContent = S.last_scan ? `Device service: ${S.muxer.kind}${S.muxer.wifi ? " (USB + Wi-Fi)" : " (USB only)"} · last checked ${ago(S.last_scan)}` : "Looking for devices…";
    $("#foot").textContent = `iPhone Backup v${S.version}${S.mock ? " · demo data" : ""}`;

    $$(".folder").forEach((s) => s.onchange = () => api(`devices/${s.dataset.u}`, { method: "PATCH", body: { folder: s.value } }).then(load));
    $$(".act").forEach((b) => b.onclick = () => act(b));
    const rf = $("form.restore");
    if (rf) {
      rf.onsubmit = async (e) => { e.preventDefault(); try { await api(`devices/${rf.dataset.u}/restore`, { method: "POST", body: { source: rf.elements.source.value, password: rf.elements.password.value, confirm: rf.elements.confirm.value } }); openRestore = null; } catch (err) { alert(err.message); } load(); };
      $("#restore-cancel").onclick = () => { openRestore = null; render(); };
    }
    renderSettings(); renderHistory();
  }

  async function act(b) {
    const u = b.dataset.u, a = b.dataset.a;
    try {
      if (a === "pair") { b.disabled = true; b.textContent = "Check the iPhone…"; const r = await api(`devices/${u}/pair`, { method: "POST" }); if (!r.ok) alert(r.message); }
      if (a === "backup") await api(`devices/${u}/backup`, { method: "POST" });
      if (a === "wifi") await api(`devices/${u}/wifi`, { method: "POST", body: { on: b.dataset.on === "1" } });
      if (a === "toggle") await api(`devices/${u}`, { method: "PATCH", body: { enabled: b.dataset.on === "1" } });
      if (a === "forget" && confirm("Forget this iPhone? Its backups stay on the drive.")) await api(`devices/${u}`, { method: "DELETE" });
      if (a === "restore-open") { openRestore = u; render(); return; }
      if (a === "encrypt") {
        const pw = prompt("Choose a backup password (at least 6 characters).\n\nWrite it down: without it the backup can't be restored. The iPhone may ask for its passcode.");
        if (!pw) return;
        if (prompt("Type the password again") !== pw) { alert("The passwords didn't match."); return; }
        b.textContent = "Check the iPhone…";
        await api(`devices/${u}/encryption`, { method: "POST", body: { password: pw, on: true } });
      }
    } catch (err) { alert(err.message); }
    load();
  }

  function renderSettings() {
    const f = $("#settings"), s = S.settings;
    if (f.dataset.filled) return;
    const hours = Array.from({ length: 24 }, (_, h) => `<option value="${h}">${String(h).padStart(2, "0")}:00</option>`).join("");
    f.elements.window_start.innerHTML = hours; f.elements.window_end.innerHTML = hours;
    Object.entries(s).forEach(([k, v]) => { const i = f.elements[k]; if (!i) return; if (i.type === "checkbox") i.checked = !!v; else i.value = v; });
    f.dataset.filled = 1;
    f.onsubmit = async (e) => {
      e.preventDefault();
      const body = {}; $$("input, select", f).forEach((i) => (body[i.name] = i.type === "checkbox" ? i.checked : Number(i.value)));
      await api("settings", { method: "PUT", body }); $("#settings-msg").textContent = "Saved"; setTimeout(() => ($("#settings-msg").textContent = ""), 2000);
    };
  }

  function renderHistory() {
    $("#history tbody").innerHTML = S.history.map((h) => `<tr><td>${new Date(h.started * 1000).toLocaleString([], { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })}</td>
      <td>${esc(h.name || h.udid)}</td><td>${h.transport === "wifi" ? "Wi-Fi" : "USB"}</td><td class="num">${fmtBytes(h.size)}</td>
      <td class="num">${dur(h.finished - h.started)}</td><td>${h.ok ? badge("good", "OK") : badge("critical", h.message || "Failed")}</td></tr>`).join("") || '<tr><td colspan="6" class="muted">No backups yet.</td></tr>';
  }
  load();
})();
