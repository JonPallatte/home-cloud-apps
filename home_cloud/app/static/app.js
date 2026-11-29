(() => {
  "use strict";
  const $ = (s, el = document) => el.querySelector(s);
  const $$ = (s, el = document) => [...el.querySelectorAll(s)];
  const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const api = async (p, o = {}) => {
    const r = await fetch("api/" + p, { headers: o.body ? { "Content-Type": "application/json" } : {}, ...o, body: o.body ? JSON.stringify(o.body) : undefined });
    if (!r.ok) throw new Error((await r.json().catch(() => ({}))).detail || r.statusText);
    return r.json();
  };

  // ------------------------------------------------------------ formatting
  const fmtBytes = (b) => { if (b == null) return "—"; const u = ["B", "KB", "MB", "GB", "TB"]; let i = 0; while (b >= 1000 && i < 4) { b /= 1000; i++; } return `${b.toFixed(b < 10 && i > 2 ? 1 : 0)} ${u[i]}`; };
  const fmtMem = (b) => b == null ? "—" : `${(b / 1024 ** 3).toFixed(1)} GB`;
  const fmtGB = (g) => g >= 1000 ? `${(g / 1000).toFixed(g >= 10000 ? 0 : 2)} TB` : `${Math.round(g)} GB`;
  const ago = (ts) => { if (!ts) return "never"; const s = Date.now() / 1000 - ts; if (s < 90) return "just now"; if (s < 3600) return `${Math.round(s / 60)} min ago`; if (s < 86400 * 2) return `${Math.round(s / 3600)} h ago`; return `${Math.round(s / 86400)} days ago`; };
  const hours = (h) => h < 1 ? `${Math.round(h * 60)} min` : h < 48 ? `${h.toFixed(h < 10 ? 1 : 0)} h` : `${(h / 24).toFixed(1)} days`;
  const money = (v, c) => `${v < 0 ? "−" : ""}${c}${Math.abs(Number(v)).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  const pct = (a, b) => b ? Math.round(100 * a / b) : 0;

  const ICON = {
    good: '<svg viewBox="0 0 16 16"><path fill="none" stroke="currentColor" stroke-width="2" d="M3 8.5l3 3 7-7"/></svg>',
    warning: '<svg viewBox="0 0 16 16"><path fill="currentColor" d="M8 1l7.5 13h-15zM7.2 6v4h1.6V6zm0 5.2v1.6h1.6v-1.6z"/></svg>',
    critical: '<svg viewBox="0 0 16 16"><circle cx="8" cy="8" r="7" fill="currentColor"/><path stroke="#fff" stroke-width="2" d="M5.2 5.2l5.6 5.6M10.8 5.2l-5.6 5.6"/></svg>',
    info: '<svg viewBox="0 0 16 16"><circle cx="8" cy="8" r="7" fill="currentColor"/><path stroke="#fff" stroke-width="1.8" d="M8 7v4.5M8 4.2v1.4"/></svg>',
    neutral: '<svg viewBox="0 0 16 16"><circle cx="8" cy="8" r="3" fill="currentColor"/></svg>',
  };
  const badge = (level, text) => `<span class="badge ${level}">${ICON[level] || ""}${esc(text)}</span>`;
  const css = (v) => getComputedStyle(document.body).getPropertyValue(v).trim();

  // ------------------------------------------------------------ tooltip
  const tip = $("#tip");
  const showTip = (html, x, y) => { tip.innerHTML = html; tip.classList.add("on"); const r = tip.getBoundingClientRect(); tip.style.left = Math.min(innerWidth - r.width - 8, x + 14) + "px"; tip.style.top = Math.max(8, y - r.height - 10) + "px"; };
  const hideTip = () => tip.classList.remove("on");

  // ------------------------------------------------------------ line chart (single y-axis, crosshair hover)
  function lineChart(el, series, opt) {
    const W = el.clientWidth || 600, H = el.clientHeight || 180, m = { l: 40, r: 14, t: 8, b: 22 };
    const all = series.flatMap((s) => s.points);
    if (!all.length) { el.innerHTML = '<p class="muted small">Collecting data… check back in a few minutes.</p>'; return; }
    const x0 = Math.min(...all.map((p) => p[0])), x1 = Math.max(...all.map((p) => p[0])) || x0 + 1;
    const yMax = opt.yMax ?? (Math.max(...all.map((p) => p[1])) * 1.15 || 1);
    const X = (t) => m.l + (t - x0) / (x1 - x0 || 1) * (W - m.l - m.r);
    const Y = (v) => H - m.b - (v / yMax) * (H - m.t - m.b);
    const ticks = [0, 0.25, 0.5, 0.75, 1].map((f) => f * yMax);
    let svg = `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(opt.label)}">`;
    ticks.forEach((v) => { svg += `<line x1="${m.l}" x2="${W - m.r}" y1="${Y(v)}" y2="${Y(v)}" stroke="${css("--grid")}"/><text x="${m.l - 6}" y="${Y(v) + 4}" text-anchor="end">${esc(opt.yFmt(v))}</text>`; });
    const xt = W < 500 ? 3 : 5;
    for (let i = 0; i < xt; i++) { const t = x0 + (x1 - x0) * i / (xt - 1); svg += `<text x="${X(t)}" y="${H - 6}" text-anchor="${i === 0 ? "start" : i === xt - 1 ? "end" : "middle"}">${esc(opt.xFmt(t))}</text>`; }
    const labels = [];
    series.forEach((s) => {
      const d = s.points.map((p, i) => `${i ? "L" : "M"}${X(p[0]).toFixed(1)},${Y(p[1]).toFixed(1)}`).join("");
      svg += `<path d="${d}" fill="none" stroke="${css(s.color)}" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"/>`;
      if (series.length > 1 && series.length <= 4) { const lp = s.points[s.points.length - 1]; labels.push({ x: X(lp[0]) - 4, y: Y(lp[1]) - 8, name: s.name }); }
    });
    // Direct labels: push apart vertically so they never overlap.
    labels.sort((a, b) => a.y - b.y);
    for (let i = 1; i < labels.length; i++) if (labels[i].y - labels[i - 1].y < 14) labels[i].y = labels[i - 1].y + 14;
    labels.forEach((l) => { svg += `<text x="${l.x}" y="${l.y}" text-anchor="end" style="fill:${css("--text-primary")}">${esc(l.name)}</text>`; });
    svg += `<line class="xh" y1="${m.t}" y2="${H - m.b}" stroke="${css("--text-secondary")}" stroke-width="1" opacity="0"/>`;
    series.forEach((s, i) => { svg += `<circle class="dot${i}" r="4" fill="${css(s.color)}" stroke="${css("--surface-1")}" stroke-width="2" opacity="0"/>`; });
    svg += `<rect x="${m.l}" y="0" width="${W - m.l - m.r}" height="${H}" fill="transparent"/></svg>`;
    el.innerHTML = svg;
    const root = $("svg", el), xh = $(".xh", root);
    root.addEventListener("pointermove", (e) => {
      const r = root.getBoundingClientRect(), px = (e.clientX - r.left) * W / r.width;
      const t = x0 + (px - m.l) / (W - m.l - m.r) * (x1 - x0);
      let rows = [], cx = null;
      series.forEach((s, i) => {
        const p = s.points.reduce((a, b) => Math.abs(b[0] - t) < Math.abs(a[0] - t) ? b : a);
        cx = X(p[0]); const c = $(".dot" + i, root); c.setAttribute("cx", cx); c.setAttribute("cy", Y(p[1])); c.setAttribute("opacity", 1);
        rows.push(`<div>${series.length > 1 ? `<i style="display:inline-block;width:10px;height:3px;background:${css(s.color)};margin-right:6px;vertical-align:middle"></i>${esc(s.name)}: ` : ""}<b>${esc(opt.yFmt(p[1], true))}</b></div>`);
        t && (rows.time = p[0]);
      });
      xh.setAttribute("x1", cx); xh.setAttribute("x2", cx); xh.setAttribute("opacity", 0.5);
      showTip(`<div class="muted">${esc(opt.tipX(rows.time))}</div>${rows.join("")}`, e.clientX, e.clientY);
    });
    root.addEventListener("pointerleave", () => { hideTip(); xh.setAttribute("opacity", 0); $$("circle", root).forEach((c) => c.setAttribute("opacity", 0)); });
  }

  // stacked bar (segments with 2px gaps via flex gap) + hover per segment
  function stackBar(segs, total, big) {
    const html = segs.filter((s) => s.v > 0).map((s) => `<i data-tip="${esc(s.name)}: ${esc(s.label)}" style="width:${Math.max(0.5, 100 * s.v / total)}%;background:${s.color}"></i>`).join("");
    return `<div class="bar${big ? " big" : ""}">${html}</div>`;
  }
  document.addEventListener("pointermove", (e) => { const t = e.target.closest && e.target.closest("[data-tip]"); if (t) showTip(esc(t.dataset.tip), e.clientX, e.clientY); else if (!e.target.closest("svg")) hideTip(); });

  // ------------------------------------------------------------ tabs
  let current = "overview";
  $$(".tabs button").forEach((b) => b.addEventListener("click", () => { current = b.dataset.tab; $$(".tabs button").forEach((x) => x.classList.toggle("on", x === b)); $$(".tab").forEach((t) => t.classList.toggle("on", t.id === "tab-" + current)); render(); }));

  let O = null, H = null, P = null;
  async function load() {
    [O, H] = await Promise.all([api("overview"), api("history?hours=24&days=90")]);
    $("#foot").textContent = `Home Cloud v${O.version}${O.mock ? " · demo data" : ""} · updated ${new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}`;
    render();
  }

  function render() {
    if (!O || !O.snapshot.ready) { $("#status").innerHTML = '<p class="muted">Collecting first readings…</p>'; return; }
    if (current === "overview") renderOverview();
    if (current === "apps") renderApps();
    if (current === "storage") renderStorage();
    if (current === "plan") loadPlan();
    if (current === "bank") loadBank();
    if (current === "migrate") loadMig();
    if (current === "settings") renderSettings();
  }

  function openLink(a) {
    if (!a) return "";
    if (a.ingress) return `<a class="btn small" href="/hassio/ingress/${encodeURIComponent(a.slug)}" target="_top">Open</a>`;
    if (a.webui) {
      const url = a.webui.replace("[HOST]", location.hostname).replace(/\[PORT:(\d+)\]/, (_, p) => (a.network[p + "/tcp"] ?? p));
      return `<a class="btn small" href="${esc(url)}" target="_blank" rel="noopener">Open</a>`;
    }
    return "";
  }

  // ------------------------------------------------------------ overview
  function renderOverview() {
    const s = O.snapshot, st = O.settings, h = s.host;
    const crit = s.alerts.filter((a) => a.level === "critical").length, warn = s.alerts.filter((a) => a.level === "warning").length;
    const level = crit ? "critical" : warn ? "warning" : "ok";
    const title = crit ? `${crit} problem${crit > 1 ? "s need" : " needs"} attention` : warn ? `${warn} thing${warn > 1 ? "s" : ""} to check` : "Everything is healthy";
    $("#status").className = "status " + level;
    $("#status").innerHTML = `<span class="icon" style="color:var(--${level === "ok" ? "good" : level})">${ICON[level === "ok" ? "good" : level]}</span>
      <div><b>${title}</b>${s.alerts.length ? `<ul>${s.alerts.map((a) => `<li>${badge(a.level, a.level === "info" ? "Info" : a.level === "warning" ? "Check" : "Fix")} ${esc(a.text)}</li>`).join("")}</ul>` : ""}</div>`;

    const saved = st.subscriptions.filter((x) => x.cancelled).reduce((a, x) => a + x.monthly, 0);
    const power = st.power_watts * 730 / 1000 * st.power_rate;
    const tiles = [
      `<div class="tile"><div class="label">CPU</div><div class="value">${h.cpu ?? "—"}%</div><div class="sub">Load ${h.load1 ?? "—"}${h.temp ? ` · ${Math.round(h.temp)} °C` : ""} · ${s.cpu_info.cores} cores</div>${stackBar([{ v: h.cpu || 0, color: css("--series-1"), name: "CPU", label: `${h.cpu}%` }], 100)}</div>`,
      `<div class="tile"><div class="label">Memory</div><div class="value">${fmtMem(h.mem_used)}</div><div class="sub">of ${fmtMem(h.mem_total)} (${pct(h.mem_used, h.mem_total)}%)</div>${stackBar([{ v: h.mem_used, color: css("--series-1"), name: "Used", label: fmtMem(h.mem_used) }], h.mem_total)}</div>`,
      ...(s.bank && s.bank.drives ? [`<div class="tile"><div class="label">Storage bank</div><div class="value">${fmtBytes(s.bank.free)}</div><div class="sub">free · ${s.bank.online} of ${s.bank.drives} drive${s.bank.drives > 1 ? "s" : ""} · ${s.bank.devices} device folders</div>${stackBar([{ v: s.bank.used, color: css("--series-1"), name: "Used", label: fmtBytes(s.bank.used) }], s.bank.total || 1)}</div>`] : []),
      ...s.volumes.filter((v) => v.kind !== "bank").map((v) => `<div class="tile"><div class="label">${esc(v.name)}</div><div class="value">${fmtBytes(v.total - v.used)}</div><div class="sub">free of ${fmtBytes(v.total)}${v.forecast && v.forecast.days_until_full ? ` · full in ~${v.forecast.days_until_full > 730 ? Math.round(v.forecast.days_until_full / 365) + " yrs" : v.forecast.days_until_full + " days"}` : ""}</div>${stackBar([{ v: v.used, color: css("--series-1"), name: "Used", label: `${fmtBytes(v.used)} (${pct(v.used, v.total)}%)` }], v.total)}</div>`),
      `<div class="tile"><div class="label">Last backup</div><div class="value">${ago(s.backups.latest)}</div><div class="sub">Off this machine: ${ago(s.backups.latest_offsite)}</div></div>`,
      `<div class="tile"><div class="label">Saving per month</div><div class="value">${money(saved - power, st.currency)}</div><div class="sub">${power ? `${money(saved, st.currency)} cancelled − ${money(power, st.currency)} power` : `from cancelled plans · power covered by solar${st.solar_url ? ` · <a href="${esc(st.solar_url)}" target="_top">ROI</a>` : ""}`}</div></div>`,
    ];
    if (s.iphone_backups && s.iphone_backups.devices.length) {
      const ib = s.iphone_backups, n = ib.devices.length;
      tiles.push(`<div class="tile"><div class="label">iPhone backups</div><div class="value">${ib.ok} of ${n}</div><div class="sub">${ib.running ? esc(ib.running.label) + "…" : `up to date · latest ${ago(ib.latest)}`}</div>${stackBar([{ v: ib.ok, color: css("--series-1"), name: "Up to date", label: `${ib.ok} of ${n}` }], n)}</div>`);
    }
    if (s.immich && !s.immich.error) tiles.push(`<div class="tile"><div class="label">Photo library</div><div class="value">${(s.immich.photos || 0).toLocaleString()}</div><div class="sub">photos · ${(s.immich.videos || 0).toLocaleString()} videos · ${fmtBytes(s.immich.usage)}</div></div>`);
    $("#tiles").innerHTML = tiles.join("");

    $("#coverage").innerHTML = s.coverage.map((c) => {
      const app = s.apps.find((a) => a.category === c.key && a.state === "started") || s.apps.find((a) => a.category === c.key);
      const b = c.status === "replaced" ? badge("good", "Replaced") : c.status === "problem" ? badge("critical", "Not working") : badge("neutral", "Not set up");
      return `<div class="card"><div class="head"><span class="feat">${esc(c.icloud)}</span>${b}</div>
        <div class="muted small">${c.apps.length ? esc(c.apps.join(", ")) : `Suggested: ${esc(c.suggest)}${c.repo ? ` · ${esc(c.repo)}` : ""}`}</div>
        <div class="btns">${openLink(app)}</div></div>`;
    }).join("");

    const cpu = H.samples.filter((r) => r.cpu != null).map((r) => [r.t * 1000, r.cpu]);
    const mem = H.samples.filter((r) => r.mem_used).map((r) => [r.t * 1000, r.mem_used]);
    const tf = (t) => new Date(t).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
    const tipT = (t) => new Date(t).toLocaleString([], { weekday: "short", hour: "2-digit", minute: "2-digit" });
    lineChart($("#chart-cpu"), [{ name: "CPU", color: "--series-1", points: cpu }], { yMax: 100, yFmt: (v) => Math.round(v) + "%", xFmt: tf, tipX: tipT, label: "CPU percent over 24 hours" });
    const memTotal = (H.samples.find((r) => r.mem_total) || {}).mem_total || h.mem_total;
    lineChart($("#chart-mem"), [{ name: "Memory", color: "--series-1", points: mem }], { yMax: memTotal, yFmt: (v) => fmtMem(v), xFmt: tf, tipX: tipT, label: "Memory used over 24 hours" });
  }

  // ------------------------------------------------------------ apps
  function renderApps() {
    const s = O.snapshot;
    const order = (a) => (a.category ? 0 : 1);
    $("#apps-table tbody").innerHTML = [...s.apps].sort((a, b) => order(a) - order(b) || a.name.localeCompare(b.name)).map((a) => {
      const st = a.state !== "started" ? badge("critical", "Stopped") : a.up ? badge("good", "Running") : badge("critical", "Not responding");
      const up = H.uptime[a.slug];
      const lb = a.last_backup ? `${ago(a.last_backup.ts)} <span class="muted small">(${esc(a.last_backup.location)})</span>` : '<span class="muted">never</span>';
      return `<tr><td><b>${esc(a.name)}</b>${a.update_available ? " " + badge("info", "Update") : ""}<div class="muted small">${esc(a.slug)} · v${esc(a.version || "?")}</div></td>
        <td>${st}</td><td class="num">${a.cpu != null ? a.cpu.toFixed(1) + "%" : "—"}</td><td class="num">${a.mem ? fmtBytes(a.mem) : "—"}</td>
        <td class="num">${a.latency_ms != null ? a.latency_ms + " ms" : "—"}</td><td class="num">${up ? up.pct.toFixed(1) + "%" : "—"}</td>
        <td>${lb}</td><td>${openLink(a)}</td></tr>`;
    }).join("");
  }

  // ------------------------------------------------------------ storage
  function renderStorage() {
    const s = O.snapshot;
    $("#volumes").innerHTML = s.volumes.map((v) => {
      const f = v.forecast;
      return `<div class="panel"><h3>${esc(v.name)}</h3><div class="split"><span><b>${fmtBytes(v.used)}</b> used</span><span>${fmtBytes(v.total - v.used)} free of ${fmtBytes(v.total)}</span></div>
        ${stackBar([{ v: v.used, color: css("--series-1"), name: "Used", label: `${pct(v.used, v.total)}%` }], v.total, true)}
        <p class="muted small">${f ? `Growing about ${fmtBytes(Math.max(0, f.bytes_per_day))} a day${f.days_until_full ? `, so full in about ${f.days_until_full > 730 ? (f.days_until_full / 365).toFixed(1) + " years" : f.days_until_full + " days"}` : ""}.` : "Growth forecast appears after a day of readings."}</p></div>`;
    }).join("");
    const colors = ["--series-1", "--series-2", "--series-3", "--series-4"];
    const byVol = {};
    H.storage.forEach((r) => (byVol[r.volume] = byVol[r.volume] || []).push([r.t * 1000, 100 * r.used / r.total]));
    const series = Object.entries(byVol).map(([id, pts], i) => ({ name: (s.volumes.find((v) => v.id === id) || { name: id }).name, color: colors[i % 4], points: pts }));
    lineChart($("#chart-storage"), series, { yMax: 100, yFmt: (v) => Math.round(v) + "%", xFmt: (t) => new Date(t).toLocaleDateString([], { day: "numeric", month: "short" }), tipX: (t) => new Date(t).toLocaleDateString([], { weekday: "short", day: "numeric", month: "short" }), label: "Percent of each drive used over 90 days" });
    $("#storage-legend").innerHTML = series.length > 1 ? series.map((x) => `<span><i style="background:${css(x.color)}"></i>${esc(x.name)}</span>`).join("") : "";

    const b = s.backups;
    $("#backup-panel").innerHTML = `<h3>Backups</h3>
      <div class="check-row"><div class="grow">Latest backup</div><b>${ago(b.latest)}</b></div>
      <div class="check-row"><div class="grow">Latest copy off this machine</div>${b.latest_offsite ? `<b>${ago(b.latest_offsite)}</b>` : badge("warning", "None")}</div>
      <div class="check-row"><div class="grow">Backups stored</div><b>${b.count} (${b.total_gb} GB)</b></div>
      ${s.iphone_backups ? `<h3 style="margin-top:16px">iPhone & iPad backups</h3>${s.iphone_backups.devices.map((d) => `<div class="check-row"><div class="grow"><b>${esc(d.name || d.udid)}</b><div class="muted small">${esc(d.folder || "no folder")} · ${d.encrypted ? "encrypted" : "not encrypted"} · ${d.versions} dated cop${d.versions === 1 ? "y" : "ies"}${d.size ? " · " + fmtBytes(d.size) : ""}</div></div>${d.last_error ? badge("critical", "Failed") : d.stale ? badge("warning", d.last_success ? ago(d.last_success) : "Never") : badge("good", ago(d.last_success))}</div>`).join("")}` : ""}
      <p class="muted small">A backup on the same drive won't survive that drive failing. Add a backup location in <b>Settings → System → Backups</b> that points to the 2 TB drive's share or another machine, and turn on automatic backups that include your add-ons.</p>`;
    $("#mounts-panel").innerHTML = `<h3>Network storage</h3>${s.mounts.length ? s.mounts.map((m) => `<div class="check-row"><div class="grow"><b>${esc(m.name)}</b><div class="muted small">${esc(m.type)}://${esc(m.server)}/${esc(m.share || m.path || "")} · used for ${esc(m.usage)}</div></div>${m.state === "active" ? badge("good", "Connected") : badge("critical", m.state || "Down")}</div>`).join("") : '<p class="muted">No network storage connected.</p>'}
      <p class="muted small">Disk wear used: ${s.host.disk_life_used != null ? s.host.disk_life_used + "%" : "not reported"} · Data disk ${esc(s.host.data_disk || "—")}</p>`;
  }

  // ------------------------------------------------------------ plan
  let planTimer = null;
  async function loadPlan() { P = await api("plan"); fillPlanForm(); renderPlan(); }
  function fillPlanForm() {
    const f = $("#plan-form");
    if (f.dataset.filled) return;
    Object.entries(P.inputs).forEach(([k, v]) => { const i = f.elements[k]; if (!i) return; if (i.type === "checkbox") i.checked = !!v; else i.value = v; });
    f.dataset.filled = 1;
    f.addEventListener("input", () => { clearTimeout(planTimer); planTimer = setTimeout(savePlan, 400); });
  }
  async function savePlan() {
    const f = $("#plan-form"), body = {};
    $$("input", f).forEach((i) => (body[i.name] = i.type === "checkbox" ? i.checked : Number(i.value)));
    await api("settings", { method: "PUT", body: { planner: body } });
    P = await api("plan"); renderPlan();
  }

  function renderPlan() {
    const hw = P.hardware, t = P.time, s = P.storage, r = P.ram, m = P.money, c = m.currency;
    $("#hw").innerHTML = `<p><b>${esc(hw.model)}</b> · ${hw.cores} cores · ${hw.ram_gb} GB RAM · about <b>${hw.slowdown_vs_reference}×</b> slower than a typical 4-core desktop for photo processing.</p>
      ${hw.checks.map((k) => `<div class="check-row">${badge(k.result === "pass" ? "good" : k.result === "warn" ? "warning" : "critical", k.result === "pass" ? "Pass" : k.result === "warn" ? "OK, slow" : "Fail")}<div class="grow">${esc(k.name)}<div class="muted small">${esc(k.detail)}</div></div></div>`).join("")}`;

    const ramColor = (n) => n.startsWith("Home Assistant") ? css("--series-1") : n.startsWith("Immich") ? css("--series-2") : css("--series-3");
    const ramGroups = [
      { name: "Home Assistant", v: r.rows.filter((x) => x.name.startsWith("Home Assistant")).reduce((a, x) => a + x.mb, 0) },
      { name: "Immich", v: r.rows.filter((x) => x.name.startsWith("Immich")).reduce((a, x) => a + x.mb, 0) },
      { name: "Other apps", v: r.rows.filter((x) => !x.name.startsWith("Immich") && !x.name.startsWith("Home Assistant")).reduce((a, x) => a + x.mb, 0) },
    ];
    const verdict = (ok, warn) => ok ? badge("good", "Fits") : warn ? badge("warning", "Tight") : badge("critical", "Won't fit");

    $("#plan-out").innerHTML = `
      <div class="kpis">
        <div class="kpi"><div class="l">First full import</div><div class="v">${hours(t.initial_hours)}</div><div class="l">running non-stop</div></div>
        <div class="kpi"><div class="l">Each day after that</div><div class="v">${t.daily_minutes} min</div><div class="l">of processing</div></div>
        <div class="kpi"><div class="l">Data drive used</div><div class="v">${s.data_percent}%</div><div class="l">${fmtGB(s.data_needed_gb)} of ${fmtGB(s.data_drive_gb)}</div></div>
        <div class="kpi"><div class="l">Data drive full in</div><div class="v">${s.years_until_data_full != null ? (s.years_until_data_full < 0 ? "Already" : s.years_until_data_full + " yrs") : "—"}</div><div class="l">at ${s.growth_gb_per_year} GB a year</div></div>
        <div class="kpi"><div class="l">Peak RAM</div><div class="v">${r.percent}%</div><div class="l">${(r.peak_mb / 1024).toFixed(1)} of ${(r.total_mb / 1024).toFixed(1)} GB</div></div>
        <div class="kpi"><div class="l">How close to iCloud</div><div class="v">${P.parity.score}%</div><div class="l">weighted feature match</div></div>
        <div class="kpi"><div class="l">Net saving</div><div class="v">${money(m.net_monthly, c)}</div><div class="l">a month · ${money(m.net_yearly, c)} a year</div></div>
      </div>

      <div class="panel"><h3>Processing time ${t.initial_hours > 72 ? badge("warning", "Slow first import") : badge("good", "Manageable")}</h3>
        <div class="check-row"><div class="grow">Photos: thumbnails${P.inputs.ml_enabled ? ", smart search and faces" : ""}</div><b>${hours(t.photos_hours)}</b></div>
        <div class="check-row"><div class="grow">Videos${t.transcode_hours ? ", including converting to H.264" : ""}</div><b>${hours(t.video_hours)}</b></div>
        <div class="check-row"><div class="grow">Per photo on this CPU</div><b>${t.seconds_per_photo} s</b></div>
        ${t.transcode_saved_hours ? `<p class="muted small">Leaving HEVC videos as-is saves about <b>${hours(t.transcode_saved_hours)}</b> of conversion now, and CPU on every new video.</p>` : `<p class="muted small">Converting videos is the biggest cost on this CPU. Untick it to see the difference.</p>`}
        <p class="muted small">Upload everything over a weekend with Immich job concurrency at 1, and let it work through the queue. New photos taken after that are processed within minutes.</p></div>

      <div class="panel" style="margin-top:14px"><h3>Storage ${verdict(s.data_percent < 75, s.data_percent < 95)}</h3>
        <div class="split"><span>${P.bank_drives ? `Storage bank (${P.bank_drives} drive${P.bank_drives > 1 ? "s" : ""}, ${fmtGB(s.data_drive_gb)})` : `Data drive (${fmtGB(s.data_drive_gb)})`}</span><span>${fmtGB(s.data_needed_gb)} needed</span></div>
        ${stackBar([{ v: s.library_gb, color: css("--series-1"), name: "Photos & videos", label: fmtGB(s.library_gb) }, { v: s.phone_backups_gb, color: css("--series-2"), name: "iPhone backups", label: fmtGB(s.phone_backups_gb) }, { v: s.files_gb, color: css("--series-3"), name: "Files", label: fmtGB(s.files_gb) }], Math.max(s.data_drive_gb, s.data_needed_gb), true)}
        <div class="legend"><span><i style="background:${css("--series-1")}"></i>Photos &amp; videos ${fmtGB(s.library_gb)}</span><span><i style="background:${css("--series-2")}"></i>iPhone backups ${fmtGB(s.phone_backups_gb)}</span><span><i style="background:${css("--series-3")}"></i>Files ${fmtGB(s.files_gb)}</span></div>
        <div class="split" style="margin-top:14px"><span>System SSD (${fmtGB(s.system_drive_gb)})</span><span>${fmtGB(s.system_needed_gb)} needed</span></div>
        ${stackBar([{ v: s.system_needed_gb - s.thumbs_gb - s.transcoded_gb, color: css("--series-1"), name: "HA OS, apps, databases", label: fmtGB(s.system_needed_gb - s.thumbs_gb - s.transcoded_gb) }, { v: s.thumbs_gb + s.transcoded_gb, color: css("--series-2"), name: "Thumbnails & converted video", label: fmtGB(s.thumbs_gb + s.transcoded_gb) }], s.system_drive_gb, true)}
        <div class="legend"><span><i style="background:${css("--series-1")}"></i>HA OS, apps, databases</span><span><i style="background:${css("--series-2")}"></i>Thumbnails${s.transcoded_gb ? " &amp; converted video" : ""} ${fmtGB(s.thumbs_gb + s.transcoded_gb)}</span></div>
        <p class="muted small" style="margin-top:12px">${badge("warning", "One copy")} The storage bank spreads folders across drives but keeps one copy of each file, so your photos exist in one place. A second copy of your photos and files needs at least <b>${fmtGB(s.second_copy_gb)}</b>: another drive, or a NAS at family. iPhone backups can be recreated, so they don't need a second copy.</p></div>

      <div class="panel" style="margin-top:14px"><h3>Memory ${verdict(r.percent < 60, r.percent < 85)}</h3>
        ${stackBar(ramGroups.map((g) => ({ v: g.v, color: ramColor(g.name), name: g.name, label: `${(g.v / 1024).toFixed(1)} GB` })), r.total_mb, true)}
        <div class="legend">${ramGroups.map((g) => `<span><i style="background:${ramColor(g.name)}"></i>${esc(g.name)} ${(g.v / 1024).toFixed(1)} GB</span>`).join("")}<span><i style="background:${css("--track")}"></i>Free ${((r.total_mb - r.peak_mb) / 1024).toFixed(1)} GB</span></div>
        <details style="margin-top:10px"><summary>Per app</summary><table class="table">${r.rows.map((x) => `<tr><td>${esc(x.name)}</td><td class="num">${x.mb} MB</td><td class="muted small">${x.measured_mb ? `measured ${x.measured_mb} MB` : x.installed ? "" : "not installed yet"}</td></tr>`).join("")}</table></details></div>

      <div class="panel" style="margin-top:14px"><h3>Money</h3>
        <div class="check-row"><div class="grow">Subscriptions to replace</div><b>${money(m.planned_monthly, c)} / month</b></div>
        <div class="check-row"><div class="grow">Power for this box (${m.power_kwh_month} kWh a month)</div>${m.solar ? `<span>${badge("good", "Covered by solar")}${m.solar_url ? ` <a href="${esc(m.solar_url)}" target="_top" class="small">Solar ROI →</a>` : ""}</span>` : `<b>− ${money(m.power_monthly, c)}</b>`}</div>
        <div class="check-row"><div class="grow">Net</div><b>${money(m.net_monthly, c)} / month</b></div>
        <p class="muted small">Storing ${fmtGB(m.total_data_gb)} on iCloud would need the ${fmtGB(m.icloud_tier_gb)} plan at ${money(m.icloud_tier_price, c)} a month (Apple South Africa pricing).</p></div>

      <div class="panel" style="margin-top:14px"><h3>How closely this matches iCloud: ${P.parity.score}%</h3>
        <table class="table"><thead><tr><th>Feature</th><th class="num">Weight</th><th class="num">Match</th><th>Notes</th></tr></thead>
        ${P.parity.rows.map((x) => `<tr><td>${esc(x.feature)}</td><td class="num">${x.weight}%</td><td class="num">${badge(x.score >= 80 ? "good" : x.score >= 50 ? "warning" : "critical", x.score + "%")}</td><td style="white-space:normal">${esc(x.note)}</td></tr>`).join("")}</table>
        <p class="muted small">Weights reflect what matters most for a family moving off iCloud and are a judgement call. Email and Messages score 0 because they stay on the free iCloud tier.</p></div>

      <details class="panel" style="margin-top:14px"><summary>Assumptions behind these numbers</summary><pre>${esc(JSON.stringify(P.assumptions, null, 2))}</pre>
      <p class="muted small">Costs are CPU-core-seconds on a modern 3.5 GHz desktop core, scaled by your clock speed and a ×1.8 penalty for low-power embedded chips. Expect real results within about ±50%. Once Immich is running, its job timings tell you the actual speed.</p></details>`;
  }


  // ------------------------------------------------------------ storage bank
  let B = null, bankTimer = null;
  const DRIVE_COLORS = ["--series-1", "--series-2", "--series-3", "--series-4", "--series-5"];
  async function loadBank() {
    B = await api("bank");
    renderBank();
    clearTimeout(bankTimer);
    if (current === "bank") bankTimer = setTimeout(loadBank, B.jobs.some((j) => j.state === "running" || j.state === "queued") ? 3000 : 30000);
  }
  async function bankAct(path, opts, msgEl) {
    try { await api(path, opts); } catch (e) { alert(e.message); }
    await loadBank();
  }
  function renderBank() {
    const total = B.total || 0;
    const color = (i) => css(DRIVE_COLORS[i % DRIVE_COLORS.length]);
    const online = B.drives.filter((d) => d.online);
    $("#bank-summary").innerHTML = B.drives.length ? `<div class="kpis">
        <div class="kpi"><div class="l">Bank capacity</div><div class="v">${fmtBytes(total)}</div><div class="l">${online.length} of ${B.drives.length} drive${B.drives.length > 1 ? "s" : ""} connected</div></div>
        <div class="kpi"><div class="l">Free</div><div class="v">${fmtBytes(B.free)}</div><div class="l">${pct(B.used, total)}% used</div></div>
        <div class="kpi"><div class="l">Device folders</div><div class="v">${B.devices.length}</div><div class="l">${new Set(B.devices.map((d) => d.user)).size} ${new Set(B.devices.map((d) => d.user)).size === 1 ? "person" : "people"}</div></div>
      </div>
      <div class="panel"><h3>Space across drives</h3>${stackBar(B.drives.map((d, i) => ({ v: d.online ? d.used : 0, color: color(i), name: d.label, label: `${fmtBytes(d.used)} used of ${fmtBytes(d.total)}` })), total || 1, true)}
        <div class="legend">${B.drives.map((d, i) => `<span><i style="background:${color(i)}"></i>${esc(d.label)} · ${d.online ? fmtBytes(d.free) + " free" : "not connected"}</span>`).join("")}<span><i style="background:${css("--track")}"></i>Free</span></div></div>` : "";

    $("#bank-setup").innerHTML = !B.drives.length && !B.candidates.length ? `<div class="panel"><h3>Set up your storage bank</h3>
      <ol class="steps">
        <li>Format a USB hard drive as <b>ext4</b> with a label starting with <b>BANK</b>, for example <code>BANK1</code>.</li>
        <li>Install the USB mount rule once. It's in the add-on's <code>usb-setup</code> folder: copy <code>CONFIG</code> to a USB stick, then <b>Settings → System → Hardware → ⋮ → Import from USB</b>, and reboot.</li>
        <li>Plug in the BANK drive. It will appear here, ready to add.</li>
      </ol>
      <p class="muted small">To grow the bank later, plug in another BANK drive and add it. There's no reformatting, and your existing folders stay where they are until you choose to move them.</p></div>` : "";

    $("#bank-candidates").innerHTML = B.candidates.length ? `<div class="panel" style="margin-top:14px"><h3>New drives found</h3>${B.candidates.map((c) => {
      const bad = ["vfat", "msdos"].includes(c.fstype) ? "FAT32 can't hold files over 4 GB" : !c.writable ? "Read-only" : "";
      return `<div class="check-row"><div class="grow"><b>${esc(c.label)}</b> <span class="muted small">${fmtBytes(c.total)} · ${fmtBytes(c.free)} free · ${esc(c.fstype || "?")}</span>${c.marker ? `<div class="muted small">Was in a bank before. Adding it again keeps its folders.</div>` : ""}</div>
        ${bad ? badge("critical", bad) : `<button class="btn small join" data-l="${esc(c.label)}">Add to bank</button>`}</div>`;
    }).join("")}<p class="muted small">Adding a drive writes a small marker file to it and creates the device folders. Nothing on it is deleted.</p></div>` : "";
    $$(".join").forEach((b) => b.onclick = () => { b.disabled = true; b.textContent = "Adding…"; bankAct("bank/join", { method: "POST", body: { label: b.dataset.l } }); });

    $("#bank-drives").innerHTML = B.drives.map((d, i) => {
      const n = B.devices.filter((x) => x.drive_id === d.id).length;
      const st = !d.online ? badge("critical", "Not connected") : d.retiring ? badge("warning", "Emptying") : badge("good", "Connected");
      return `<div class="card"><div class="head"><span class="feat"><i style="display:inline-block;width:10px;height:10px;border-radius:3px;background:${color(i)};margin-right:6px"></i>${esc(d.label)}</span>${st}</div>
        <div class="split"><span>${d.online ? `${fmtBytes(d.used)} used` : `last seen ${ago(d.last_seen)}`}</span><span>${fmtBytes(d.total)}</span></div>
        ${stackBar([{ v: d.used || 0, color: color(i), name: d.label, label: `${pct(d.used, d.total)}% used` }], d.total || 1)}
        <div class="muted small">${n} device folder${n === 1 ? "" : "s"} · ${esc(d.fstype || "")}</div>
        <div class="btns">${n && d.online && !d.retiring ? `<button class="btn ghost small empty" data-id="${d.id}" data-l="${esc(d.label)}">Move everything off</button>` : ""}${!n ? `<button class="btn ghost small forget" data-id="${d.id}">Remove from bank</button>` : ""}</div></div>`;
    }).join("") || '<p class="muted">No drives in the bank yet.</p>';
    $$(".empty").forEach((b) => b.onclick = () => confirm(`Move every device folder off ${b.dataset.l} onto the other drives? Files are copied and checked before anything is removed.`) && bankAct(`bank/drives/${b.dataset.id}/empty`, { method: "POST" }));
    $$(".forget").forEach((b) => b.onclick = () => confirm("Remove this drive from the bank? Files on it are not deleted.") && bankAct(`bank/drives/${b.dataset.id}`, { method: "DELETE" }));

    const jobs = B.jobs.filter((j) => j.state !== "done" || Date.now() / 1000 - (j.finished || 0) < 600);
    $("#bank-jobs").innerHTML = jobs.length ? `<div class="panel" style="margin-top:14px"><h3>Moves</h3>${jobs.map((j) => `<div class="check-row"><div class="grow"><b>${esc(j.name)}</b>${j.to_label ? ` → ${esc(j.to_label)}` : ""}
        ${j.state === "running" ? stackBar([{ v: j.done, color: css("--series-1"), name: "Copied", label: `${fmtBytes(j.done)} of ${fmtBytes(j.total)}` }], j.total || 1) : ""}
        ${j.error ? `<div class="small" style="color:var(--critical)">${esc(j.error)}</div>` : ""}</div>
        ${j.state === "done" ? badge("good", "Done") : j.state === "failed" ? badge("critical", "Failed") : j.state === "running" ? badge("info", `${pct(j.done, j.total)}%`) : badge("neutral", "Queued")}</div>`).join("")}
        <p class="muted small">Each folder is copied, checked file by file, switched over, then removed from the old drive. Anything written during the copy is caught up after the switch.</p></div>` : "";

    const opts = (d) => `<option value="">Choose drive…</option>` + B.drives.filter((x) => x.online && x.id !== d.drive_id && !x.retiring).map((x) => `<option value="${x.id}">${esc(x.label)} (${fmtBytes(x.free)} free)</option>`).join("");
    const users = [...new Set(B.devices.map((d) => d.user))];
    $("#bank-devices tbody").innerHTML = users.map((u) => `<tr><td colspan="6" style="background:var(--bg)"><b>${esc(u)}</b></td></tr>` + B.devices.filter((d) => d.user === u).map((d) => `<tr>
        <td>${esc(d.device)} <span class="muted small">${esc(d.kind || "")}${d.source === "findmy" ? " · from Find My" : ""}</span></td>
        <td>${d.drive_label ? esc(d.drive_label) : '<span class="muted">waiting for space</span>'} ${d.drive_id && !d.online ? badge("critical", "Offline") : ""}</td>
        <td class="num">${d.size != null ? fmtBytes(d.size) : "—"}</td>
        <td><code class="small">${esc(d.view_path)}</code></td>
        <td>${d.online ? `<select class="mv" data-id="${d.id}" style="font:inherit;font-size:13px;color:var(--text-primary);background:var(--bg);border:1px solid var(--line);border-radius:6px;padding:4px">${opts(d)}</select>` : ""}</td>
        <td><button class="btn ghost small rmdev" data-id="${d.id}" data-n="${esc(u + " / " + d.device)}">Forget</button></td></tr>`).join("")).join("") || '<tr><td colspan="6" class="muted">No device folders yet. They appear when you add a drive.</td></tr>';
    $$(".mv").forEach((s) => s.onchange = () => s.value && confirm(`Move this folder to ${s.options[s.selectedIndex].text}?`) ? bankAct(`bank/devices/${s.dataset.id}/move`, { method: "POST", body: { to: s.value } }) : (s.value = ""));
    $$(".rmdev").forEach((b) => b.onclick = () => confirm(`Stop managing ${b.dataset.n}? Its files stay on the drive.`) && bankAct(`bank/devices/${b.dataset.id}`, { method: "DELETE" }));
    $("#bank-users").innerHTML = users.map((u) => `<option value="${esc(u)}">`).join("");

    const a = $("#bank-auto");
    a.elements.auto.checked = !!B.auto_create;
    ["iphone", "ipad", "mac"].forEach((k) => (a.elements["k_" + k].checked = B.kinds.includes(k)));
    $("#bank-findmy-note").innerHTML = B.findmy_available ? "Find My Tracker's device list was found. New iPhones, iPads and Macs get a folder automatically, filed under their owner."
      : `${badge("warning", "Not found")} Update Find My Tracker to v1.1.0 so it shares its device list. Until then, add folders by hand.`;
    $("#bank-paths").innerHTML = `Apps find each device's folder at <code>${esc(B.view)}/&lt;Person&gt;/&lt;Device&gt;</code>, and in <code>${esc(B.manifest)}</code>. On the network (Samba add-on), browse <code>media\\&lt;DRIVE&gt;\\StorageBank</code>.`;
  }
  $("#bank-add").addEventListener("submit", async (e) => {
    e.preventDefault(); const f = e.target;
    try { await api("bank/devices", { method: "POST", body: { user: f.elements.user.value, device: f.elements.device.value, kind: f.elements.kind.value } }); f.elements.device.value = ""; $("#bank-add-msg").textContent = "Created"; }
    catch (err) { $("#bank-add-msg").textContent = err.message; }
    setTimeout(() => ($("#bank-add-msg").textContent = ""), 2500); loadBank();
  });
  $("#bank-auto").addEventListener("submit", async (e) => {
    e.preventDefault(); const f = e.target;
    await api("settings", { method: "PUT", body: { bank_auto_create: f.elements.auto.checked, bank_device_kinds: ["iphone", "ipad", "mac"].filter((k) => f.elements["k_" + k].checked) } });
    $("#bank-auto-msg").textContent = "Saved"; setTimeout(() => ($("#bank-auto-msg").textContent = ""), 2000); loadBank();
  });
  $("#bank-import").addEventListener("click", async () => { const r = await api("bank/import", { method: "POST" }); $("#bank-auto-msg").textContent = `${r.added} new folder${r.added === 1 ? "" : "s"}`; loadBank(); });

  // ------------------------------------------------------------ settings

  // ------------------------------------------------------------ migrate & copy
  let M = null, migTimer = null, migSel = null;
  const STEP = { waiting: "Waiting", checking: "Checking the drive", copying: "Copying", "pausing app": "Pausing the app", "catching up": "Copying last changes", verifying: "Checking the copy", "verifying checksums": "Checking every file", switching: "Switching the app over", starting: "Starting the app", done: "Done" };
  const MODE = { migrate: "Migrate", copy: "Copy", mirror: "Mirror" };
  async function loadMig() {
    try { M = await api("migrate"); } catch (e) { $("#mig-intro").innerHTML = `<div class="panel">${badge("critical", e.message)}</div>`; return; }
    renderMig();
    clearTimeout(migTimer);
    if (current === "migrate") migTimer = setTimeout(loadMig, M.jobs.some((j) => j.state === "running" || j.state === "queued") ? 3000 : 20000);
  }
  function renderMig() {
    const i = M.internal || {};
    $("#mig-intro").innerHTML = !M.drives.length ? `<div class="panel"><h3>Waiting for a bank drive</h3>
      <p>Everything is on the internal disk for now${i.total ? ` (${fmtBytes(i.free)} free of ${fmtBytes(i.total)})` : ""}. When a working drive is in the storage bank, come back here to move your photos onto it, or keep a nightly copy there.</p>
      <ol class="steps"><li>Plug in the drive and add it under <b>Storage bank</b>.</li><li>Choose <b>Migrate</b> for Photos. Immich keeps running during the big copy and is paused only for the last few minutes.</li><li>After a week on the new drive, click <b>Free up</b> to delete the internal copy.</li></ol></div>`
      : `<div class="kpis"><div class="kpi"><div class="v">${fmtBytes(i.free)}</div><div class="l">free on the internal disk</div></div>${M.drives.map((d) => `<div class="kpi"><div class="v">${fmtBytes(d.free)}</div><div class="l">free on ${esc(d.label)}</div></div>`).join("")}</div>`;
    $("#mig-targets tbody").innerHTML = M.targets.map((t) => `<tr><td><b>${esc(t.name)}</b><div class="muted small">${esc(t.src)}</div></td>
      <td>${t.on_bank ? badge("good", "Storage bank") : t.exists ? badge("neutral", "Internal disk") : badge("neutral", "Not created yet")}</td>
      <td class="num">${t.exists ? (t.size == null ? '<span class="muted">measuring…</span>' : fmtBytes(t.size)) : "—"}</td>
      <td>${t.busy ? badge("info", "Job running") : t.exists && !t.on_bank && M.drives.length ? `<button class="btn small pick" data-k="${esc(t.key)}">Move or copy…</button>` : ""}</td></tr>`).join("") || '<tr><td colspan="4" class="muted">Nothing found yet.</td></tr>';
    $$(".pick").forEach((b) => b.onclick = () => openMig(b.dataset.k));
    const jobs = M.jobs;
    $("#mig-jobs").innerHTML = jobs.length ? jobs.map((j) => {
      const running = j.state === "running" || j.state === "queued";
      const lvl = { done: "good", failed: "critical", cancelled: "neutral", rolled_back: "warning", stopped: "neutral" }[j.state] || "info";
      const label = running ? (STEP[j.step] || j.step) : j.state === "done" && j.mode === "mirror" ? "Mirroring nightly" : j.state.replace("_", " ");
      return `<div class="check-row"><div class="grow"><b>${esc(MODE[j.mode])} · ${esc(j.name)}</b> ${badge(lvl, label)}
        <div class="muted small">${esc(j.dest)}${j.finished ? ` · ${ago(j.finished)}` : ""}${j.mode === "mirror" && j.last_mirror ? ` · last top-up ${ago(j.last_mirror)}` : ""}</div>
        ${running && j.size ? `<div class="bar"><i style="width:${Math.min(100, pct(j.done, j.size))}%;background:var(--series-1)"></i></div><div class="muted small">${fmtBytes(j.done)} of ${fmtBytes(j.size)}</div>` : ""}
        ${j.error ? `<div class="small" style="color:var(--critical)">${esc(j.error)}</div>` : ""}
        ${j.state === "done" && j.mode === "migrate" && j.original_kept && j.original_exists ? `<div class="muted small">The original is still on the internal disk at <code>${esc(j.src)}</code>.</div>` : ""}</div>
        <div class="btns" style="display:flex;gap:6px">
        ${running || (j.mode === "mirror" && j.state === "done") ? `<button class="btn ghost small mcancel" data-id="${j.id}">${running ? "Cancel" : "Stop mirroring"}</button>` : ""}
        ${j.can_rollback ? `<button class="btn ghost small mroll" data-id="${j.id}">Switch back</button>` : ""}
        ${j.can_free ? `<button class="btn small danger mfree" data-id="${j.id}" data-n="${esc(j.name)}" data-s="${esc(j.src)}">Free up</button>` : ""}</div></div>`;
    }).join("") : '<p class="muted" style="margin:0">No jobs yet.</p>';
    $$(".mcancel").forEach((b) => b.onclick = () => migAct(`migrate/jobs/${b.dataset.id}/cancel`, {}));
    $$(".mroll").forEach((b) => b.onclick = () => confirm("Point the app back at its original folder on the internal disk? Anything added since the switch stays on the drive.") && migAct(`migrate/jobs/${b.dataset.id}/rollback`, {}));
    $$(".mfree").forEach((b) => b.onclick = () => { const c = prompt(`Delete the original of ${b.dataset.n} from the internal disk?\n${b.dataset.s}\n\nThe copy on the bank drive stays. This can't be undone. Type DELETE to confirm.`); if (c) migAct(`migrate/jobs/${b.dataset.id}/free`, { confirm: c }); });
  }
  async function migAct(path, body) {
    try { await api(path, { method: "POST", body }); } catch (e) { alert(e.message); }
    loadMig();
  }
  function openMig(key) {
    const t = M.targets.find((x) => x.key === key); migSel = t;
    const f = $("#mig-form"); f.style.display = "";
    $("#mig-form-title").textContent = t.name;
    const mode = f.elements.mode;
    [...mode.options].forEach((o) => { o.disabled = o.value === "migrate" && !t.can_migrate; });
    mode.value = t.can_migrate ? "migrate" : "copy";
    f.elements.drive_id.innerHTML = M.drives.map((d) => `<option value="${d.id}">${esc(d.label)} · ${fmtBytes(d.free)} free</option>`).join("");
    const isDev = t.key.startsWith("iphone:");
    $("#mig-dev-wrap").style.display = isDev ? "" : "none";
    f.elements.device_id.innerHTML = isDev ? M.devices.map((d) => `<option value="${d.id}" data-drive="${d.drive_id}">${esc(d.user)} / ${esc(d.device)}</option>`).join("") : "";
    if (isDev) { const guess = M.devices.find((d) => t.key.toLowerCase().includes(d.user.toLowerCase().split(" ")[0]) && /iphone/i.test(d.device)); if (guess) f.elements.device_id.value = guess.id; syncDrive(); }
    $("#mig-msg").textContent = "";
    f.scrollIntoView({ behavior: "smooth", block: "start" });
    migPreview();
  }
  function syncDrive() { const f = $("#mig-form"); const o = f.elements.device_id.selectedOptions[0]; if (o && o.dataset.drive) f.elements.drive_id.value = o.dataset.drive; }
  async function migPreview() {
    const f = $("#mig-form"); if (!migSel) return;
    $("#mig-confirm-wrap").style.display = f.elements.mode.value === "migrate" ? "" : "none";
    const body = { target: migSel.key, drive_id: f.elements.drive_id.value, mode: f.elements.mode.value, device_id: f.elements.device_id.value || null };
    $("#mig-preview").textContent = "Measuring…"; $("#mig-go").disabled = true;
    try {
      const p = await api("migrate/preview", { method: "POST", body });
      $("#mig-preview").innerHTML = `${badge(p.fits ? "good" : "critical", p.fits ? "Fits" : "Not enough space")} ${fmtBytes(p.size)} to <code>${esc(p.dest)}</code> · needs ${fmtBytes(p.need)}, ${esc(p.drive.label)} has ${fmtBytes(p.drive.free)} · about ${hours(Math.max(0.05, p.hours * (f.elements.verify.value === "full" ? 2 : 1.2)))}<br>${esc(p.target.note)}`;
      $("#mig-go").disabled = !p.fits;
    } catch (e) { $("#mig-preview").innerHTML = badge("critical", e.message); }
  }
  ["mode", "drive_id", "verify"].forEach((n) => $("#mig-form").elements[n].addEventListener("change", migPreview));
  $("#mig-form").elements.device_id.addEventListener("change", () => { syncDrive(); migPreview(); });
  $("#mig-close").addEventListener("click", () => { $("#mig-form").style.display = "none"; migSel = null; });
  $("#mig-form").addEventListener("submit", async (e) => {
    e.preventDefault(); const f = e.target;
    try {
      await api("migrate/start", { method: "POST", body: { target: migSel.key, drive_id: f.elements.drive_id.value, mode: f.elements.mode.value, verify: f.elements.verify.value, device_id: f.elements.device_id.value || null, confirm: f.elements.confirm.value.trim() } });
      f.style.display = "none"; f.elements.confirm.value = ""; migSel = null;
    } catch (err) { $("#mig-msg").style.color = "var(--critical)"; $("#mig-msg").textContent = err.message; return; }
    loadMig();
  });

  function renderSettings() {
    const st = O.settings, f = $("#subs-form");
    const row = (x = { name: "", monthly: 0, replaced_by: "", cancelled: false }) => `<div class="sub-row"><input placeholder="Service" value="${esc(x.name)}" data-k="name"><input type="number" step="0.01" min="0" value="${x.monthly}" data-k="monthly" aria-label="Monthly cost"><input placeholder="Replaced by" value="${esc(x.replaced_by)}" data-k="replaced_by"><label class="check" style="margin:0"><input type="checkbox" data-k="cancelled" ${x.cancelled ? "checked" : ""}> Cancelled</label><button type="button" class="btn ghost small rm" aria-label="Remove">✕</button></div>`;
    $("#subs").innerHTML = st.subscriptions.map(row).join("");
    f.elements.currency.value = st.currency; f.elements.power_watts.value = st.power_watts; f.elements.power_rate.value = st.power_rate; f.elements.solar_url.value = st.solar_url || "";
    $("#add-sub").onclick = () => $("#subs").insertAdjacentHTML("beforeend", row());
    $("#subs").onclick = (e) => { if (e.target.classList.contains("rm")) e.target.closest(".sub-row").remove(); };
    f.onsubmit = async (e) => {
      e.preventDefault();
      const subs = $$(".sub-row", f).map((r) => Object.fromEntries($$("[data-k]", r).map((i) => [i.dataset.k, i.type === "checkbox" ? i.checked : i.type === "number" ? Number(i.value) : i.value])));
      O.settings = await api("settings", { method: "PUT", body: { subscriptions: subs, currency: f.elements.currency.value, power_watts: Number(f.elements.power_watts.value), power_rate: Number(f.elements.power_rate.value), solar_url: f.elements.solar_url.value } });
      $("#subs-msg").textContent = "Saved"; setTimeout(() => ($("#subs-msg").textContent = ""), 2000);
    };
    const a = $("#alert-form");
    a.elements.backup_max_age_days.value = st.backup_max_age_days; a.elements.disk_warn_percent.value = st.disk_warn_percent;
    a.elements.immich_url.value = st.immich_url; a.elements.immich_api_key.value = st.immich_api_key;
    a.onsubmit = async (e) => {
      e.preventDefault();
      O.settings = await api("settings", { method: "PUT", body: { backup_max_age_days: Number(a.elements.backup_max_age_days.value), disk_warn_percent: Number(a.elements.disk_warn_percent.value), immich_url: a.elements.immich_url.value, immich_api_key: a.elements.immich_api_key.value } });
      $("#alert-msg").textContent = "Saved"; setTimeout(() => ($("#alert-msg").textContent = ""), 2000);
    };
  }

  load();
  setInterval(() => { if (!document.hidden && current !== "settings" && current !== "plan") load(); }, 60000);
  addEventListener("resize", () => { clearTimeout(window._rz); window._rz = setTimeout(render, 200); });
})();
