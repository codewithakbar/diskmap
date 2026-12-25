(() => {
  "use strict";

  const loginGate = document.getElementById("loginGate");
  const adminShell = document.getElementById("adminShell");
  const loginForm = document.getElementById("loginForm");
  const passwordInput = document.getElementById("passwordInput");
  const loginError = document.getElementById("loginError");
  const loginBtn = document.getElementById("loginBtn");

  let activeRange = "30d";
  let activeChart = "devices";
  let lastData = null;
  let pollTimer = 0;

  function fmtBytes(n) {
    const units = ["B", "KB", "MB", "GB", "TB"];
    let v = Math.max(0, Number(n) || 0);
    for (const u of units) {
      if (v < 1024 || u === "TB") return u === "B" ? `${Math.round(v)} B` : `${v.toFixed(2)} ${u}`;
      v /= 1024;
    }
    return "0 B";
  }

  function fmtInt(n) {
    return Math.round(Number(n) || 0).toLocaleString("ru-RU").replace(/\u00a0/g, " ");
  }

  function timeAgo(iso) {
    if (!iso) return "—";
    const diff = Math.max(0, Math.floor((Date.now() - new Date(iso).getTime()) / 1000));
    if (diff < 60) return `${diff} son oldin`;
    if (diff < 3600) return `${Math.floor(diff / 60)} daq oldin`;
    if (diff < 86400) return `${Math.floor(diff / 3600)} soat oldin`;
    return `${Math.floor(diff / 86400)} kun oldin`;
  }

  function esc(s) {
    return String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  }

  function showLogin() {
    clearInterval(pollTimer);
    adminShell.hidden = true;
    loginGate.hidden = false;
    passwordInput?.focus();
  }

  function showDashboard() {
    loginGate.hidden = true;
    adminShell.hidden = false;
    loadStats();
    clearInterval(pollTimer);
    pollTimer = window.setInterval(loadStats, 30000);
  }

  async function checkSession() {
    try {
      const r = await fetch("/api/admin/login", { credentials: "same-origin" });
      const d = await r.json();
      if (d.authenticated) showDashboard();
      else showLogin();
    } catch {
      showLogin();
    }
  }

  loginForm?.addEventListener("submit", async (e) => {
    e.preventDefault();
    loginError.hidden = true;
    loginBtn.disabled = true;
    loginBtn.textContent = "Tekshirilmoqda…";
    try {
      const r = await fetch("/api/admin/login", {
        method: "POST",
        credentials: "same-origin",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ password: passwordInput.value }),
      });
      const d = await r.json();
      if (r.ok && d.authenticated) {
        passwordInput.value = "";
        showDashboard();
      } else {
        loginError.textContent = d.error || "Parol noto‘g‘ri";
        loginError.hidden = false;
      }
    } catch {
      loginError.textContent = "Server bilan bog‘lanib bo‘lmadi";
      loginError.hidden = false;
    } finally {
      loginBtn.disabled = false;
      loginBtn.textContent = "Kirish";
    }
  });

  document.getElementById("logoutBtn")?.addEventListener("click", async () => {
    await fetch("/api/admin/login", { method: "DELETE", credentials: "same-origin" });
    showLogin();
  });

  document.getElementById("refreshBtn")?.addEventListener("click", loadStats);

  document.querySelectorAll(".range-btn").forEach((btn) => {
    btn.addEventListener("click", () => {
      document.querySelectorAll(".range-btn").forEach((b) => b.classList.remove("is-active"));
      btn.classList.add("is-active");
      activeRange = btn.dataset.range || "30d";
      loadStats();
    });
  });

  document.querySelectorAll(".chart-tab").forEach((btn) => {
    btn.addEventListener("click", () => {
      document.querySelectorAll(".chart-tab").forEach((b) => b.classList.remove("is-active"));
      btn.classList.add("is-active");
      activeChart = btn.dataset.chart || "devices";
      if (lastData) renderTrendChart(lastData.daily_trend);
    });
  });

  function renderBarList(elId, rows, { valueKey = "count", labelKey = "label", tone = "", suffix = "" } = {}) {
    const el = document.getElementById(elId);
    if (!el) return;
    if (!rows || rows.length === 0) {
      el.innerHTML = `<span class="muted tiny">Hali ma’lumot yo‘q</span>`;
      return;
    }
    const max = Math.max(1, ...rows.map((r) => Number(r[valueKey] || 0)));
    const total = rows.reduce((s, r) => s + Number(r[valueKey] || 0), 0);
    el.innerHTML = rows
      .map((r) => {
        const val = Number(r[valueKey] || 0);
        const pct = total > 0 ? Math.round((val / total) * 100) : 0;
        const w = Math.max(3, (val / max) * 100);
        const extra = r.avg_sec ? ` · ~${r.avg_sec} son` : "";
        return `
          <div class="bar-row">
            <div class="bar-row-head">
              <span>${esc(r[labelKey])}${r.country && labelKey === "city" ? ` <span class="muted tiny">(${esc(r.country)})</span>` : ""}</span>
              <span class="num muted">${fmtInt(val)}${suffix} (${pct}%)${extra}</span>
            </div>
            <div class="bar-track"><div class="bar-fill ${tone}" style="width:${w.toFixed(1)}%"></div></div>
          </div>
        `;
      })
      .join("");
  }

  function renderTrendChart(days) {
    const box = document.getElementById("trendChart");
    const legend = document.getElementById("chartLegend");
    if (!box || !days || days.length === 0) return;

    const s1Key = activeChart === "devices" ? "active_devices" : "page_views";
    const s2Key = activeChart === "devices" ? "new_devices" : "downloads";
    const s1Label = activeChart === "devices" ? "Faol PC (DAU)" : "Sayt tashriflari";
    const s2Label = activeChart === "devices" ? "Yangi o‘rnatishlar" : "Yuklab olish bosishlari";

    const W = 720;
    const H = 220;
    const padL = 36;
    const padB = 28;
    const padT = 14;
    const padR = 10;
    const plotW = W - padL - padR;
    const plotH = H - padT - padB;
    const maxVal = Math.max(1, ...days.map((d) => Math.max(d[s1Key], d[s2Key])));
    const step = plotW / days.length;
    const barW = Math.max(3, Math.min(14, step * 0.36));

    const gridLines = [0, 0.5, 1]
      .map((f) => {
        const y = padT + plotH * (1 - f);
        const val = Math.round(maxVal * f);
        return `<line x1="${padL}" y1="${y}" x2="${W - padR}" y2="${y}" stroke="#223D5E" stroke-width="1"/>
                <text x="${padL - 6}" y="${y + 4}" text-anchor="end" fill="#8FA1B7" font-size="10">${val}</text>`;
      })
      .join("");

    const bars = days
      .map((d, i) => {
        const cx = padL + i * step + step / 2;
        const h1 = (d[s1Key] / maxVal) * plotH;
        const h2 = (d[s2Key] / maxVal) * plotH;
        const showLabel = i === 0 || i === days.length - 1 || i % Math.ceil(days.length / 6) === 0;
        const lbl = showLabel
          ? `<text x="${cx}" y="${H - 8}" text-anchor="middle" fill="#8FA1B7" font-size="10">${d.day.slice(5)}</text>`
          : "";
        return `
          <rect x="${cx - barW - 1}" y="${padT + plotH - h1}" width="${barW}" height="${Math.max(1, h1)}" fill="#2BB3B1">
            <title>${d.day} · ${s1Label}: ${d[s1Key]}</title>
          </rect>
          <rect x="${cx + 1}" y="${padT + plotH - h2}" width="${barW}" height="${Math.max(1, h2)}" fill="#D4A24C">
            <title>${d.day} · ${s2Label}: ${d[s2Key]}</title>
          </rect>
          ${lbl}
        `;
      })
      .join("");

    box.innerHTML = `<svg viewBox="0 0 ${W} ${H}" width="100%" height="100%" preserveAspectRatio="none">${gridLines}${bars}</svg>`;
    if (legend) {
      legend.innerHTML = `
        <span class="legend-item"><span class="legend-swatch" style="background:#2BB3B1"></span>${s1Label}</span>
        <span class="legend-item"><span class="legend-swatch" style="background:#D4A24C"></span>${s2Label}</span>
      `;
    }
  }

  function renderFunnel(fn) {
    const el = document.getElementById("funnelStack");
    if (!el) return;
    const base = Math.max(1, fn.unique_visitors, fn.unique_downloaders, fn.installs_in_range);
    const w1 = Math.max(4, (fn.unique_visitors / base) * 100);
    const w2 = Math.max(4, (fn.unique_downloaders / base) * 100);
    const w3 = Math.max(4, (fn.installs_in_range / base) * 100);

    el.innerHTML = `
      <div class="funnel-step">
        <div class="funnel-top">
          <span>1. Unikal sayt tashrifchilari</span>
          <strong class="funnel-val num">${fmtInt(fn.unique_visitors)}</strong>
        </div>
        <div class="funnel-bar"><div class="funnel-fill" style="width:${w1}%"></div></div>
        <span class="muted tiny num">Jami sahifa ko‘rishlari: ${fmtInt(fn.page_views)}</span>
      </div>
      <div class="funnel-arrow num">↓ ${fn.visit_to_download_pct}% yuklab olishni bosdi</div>
      <div class="funnel-step">
        <div class="funnel-top">
          <span>2. Yuklab olishni bosganlar</span>
          <strong class="funnel-val num text-gold">${fmtInt(fn.unique_downloaders)}</strong>
        </div>
        <div class="funnel-bar"><div class="funnel-fill" style="width:${w2}%;background:#D4A24C"></div></div>
        <span class="muted tiny num">Jami bosishlar: ${fmtInt(fn.download_clicks)}</span>
      </div>
      <div class="funnel-arrow num">↓ ${fn.download_to_install_pct}% kompyuterda o‘rnatib ochdi</div>
      <div class="funnel-step">
        <div class="funnel-top">
          <span>3. Haqiqiy yangi PC o‘rnatishlari</span>
          <strong class="funnel-val num text-safe">${fmtInt(fn.installs_in_range)}</strong>
        </div>
        <div class="funnel-bar"><div class="funnel-fill" style="width:${w3}%;background:#8DB360"></div></div>
      </div>
    `;
  }

  function renderDashboard(data) {
    lastData = data;
    const ov = data.overview;
    const fn = data.funnel;

    document.getElementById("lastUpdated").textContent = new Date(data.generated_at).toLocaleTimeString("uz-UZ");
    document.getElementById("kpiOnlineNow").textContent = fmtInt(ov.online_now);
    document.getElementById("kpiOnline1h").textContent = `So‘nggi 1 soatda: ${fmtInt(ov.online_1h)} ta PC`;
    document.getElementById("kpiTotalDevices").textContent = fmtInt(ov.total_devices);
    document.getElementById("kpiNewDevices").textContent = `Bugun: +${fmtInt(ov.new_today)} · Davrda: +${fmtInt(ov.new_in_range)}`;
    document.getElementById("kpiDauWauMau").textContent = `${fmtInt(ov.dau)} / ${fmtInt(ov.wau)} / ${fmtInt(ov.mau)}`;
    document.getElementById("kpiRetention").textContent =
      `Stickiness: ${ov.stickiness_pct}% · D1: ${ov.d1_retention_pct ?? "—"}% · D7: ${ov.d7_retention_pct ?? "—"}%`;
    document.getElementById("kpiFreed").textContent = fmtBytes(ov.total_freed_bytes);
    document.getElementById("kpiScansCleanups").textContent =
      `${fmtInt(ov.total_scans)} skan · ${fmtInt(ov.total_cleanups)} tozalash (o‘rt. ${fmtBytes(ov.avg_freed_bytes)})`;
    document.getElementById("kpiCtr").textContent = `${fn.visit_to_download_pct}%`;
    document.getElementById("kpiFunnelSub").textContent =
      `${fmtInt(fn.unique_visitors)} tashrif → ${fmtInt(fn.unique_downloaders)} yuklash`;

    renderTrendChart(data.daily_trend);
    renderFunnel(fn);

    // Sources table
    const srcBody = document.getElementById("sourcesBody");
    if (srcBody) {
      const srcs = data.marketing.sources || [];
      srcBody.innerHTML = srcs.length
        ? srcs
            .map(
              (s) => `<tr>
                <td><strong>${esc(s.source)}</strong></td>
                <td class="right num">${fmtInt(s.visits)}</td>
                <td class="right num text-gold">${fmtInt(s.downloads)}</td>
                <td class="right num">${s.ctr_pct}%</td>
              </tr>`,
            )
            .join("")
        : `<tr><td colspan="4" class="muted">Hali veb-tashriflar yozilmagan</td></tr>`;
    }

    // Mobile vs Desktop split
    const wd = data.marketing.web_devices || [];
    const wdBox = document.getElementById("webDevicesBox");
    if (wdBox) {
      wdBox.innerHTML = `<h3 class="sub-title">Sayt qurilmalari (Mobil vs Desktop)</h3>` +
        (wd.length
          ? wd.map((r) => `<div class="bar-row-head tiny"><span>${esc(r.label)}</span><span class="num muted">${fmtInt(r.visits)} tashrif · ${fmtInt(r.downloads)} yuklash</span></div>`).join("")
          : `<span class="muted tiny">Ma’lumot yo‘q</span>`);
    }

    renderBarList("campaignsList", data.marketing.campaigns, { labelKey: "campaign", valueKey: "downloads", tone: "gold", suffix: " yuklash" });
    renderBarList("countriesList", data.geography.countries, { labelKey: "country", valueKey: "devices" });
    renderBarList("citiesList", data.geography.cities, { labelKey: "city", valueKey: "devices", tone: "safe" });
    renderBarList("versionsList", data.product.versions);
    renderBarList("osList", data.product.os_versions, { tone: "gold" });
    renderBarList("localesList", data.product.locales, { tone: "safe" });
    renderBarList("cleanTargetsList", data.product.clean_targets, { tone: "safe" });
    renderBarList("scanMethodsList", data.product.scan_methods);
    renderBarList("themesList", data.product.themes, { tone: "gold" });

    // Recent devices table
    const devs = data.recent_devices || [];
    document.getElementById("devicesCountBadge").textContent = `${devs.length} ta qurilma`;
    const devBody = document.getElementById("recentDevicesBody");
    if (devBody) {
      devBody.innerHTML = devs.length
        ? devs
            .map(
              (d) => `<tr>
                <td class="mono">#${esc(d.short_id)}</td>
                <td><span class="status-badge ${d.online ? "online" : "offline"}">${d.online ? "Onlayn" : timeAgo(d.last_seen)}</span></td>
                <td>${esc(d.city ? `${d.city}, ${d.country}` : d.country || "—")}</td>
                <td class="num">v${esc(d.app_version || "—")}</td>
                <td>${esc(d.os_version || "Windows")} · <span class="muted">${esc(d.locale || "—")}</span></td>
                <td>${d.is_admin ? '<span class="text-gold">Admin</span>' : "Oddiy"}</td>
                <td class="right num">${fmtInt(d.total_sessions)} / ${fmtInt(d.total_scans)}</td>
                <td class="right num text-safe">${fmtBytes(d.total_freed_bytes)}</td>
                <td class="right muted tiny num">${String(d.first_seen || "").slice(0, 10)}</td>
              </tr>`,
            )
            .join("")
        : `<tr><td colspan="9" class="muted">Hali birorta qurilma ulanmagan</td></tr>`;
    }
  }

  async function loadStats() {
    try {
      const r = await fetch(`/api/admin/stats?range=${encodeURIComponent(activeRange)}`, {
        credentials: "same-origin",
      });
      if (r.status === 401) {
        showLogin();
        return;
      }
      const d = await r.json();
      if (d.ok) renderDashboard(d);
    } catch {
      // keep existing UI on transient error
    }
  }

  // UTM Builder
  const utmSource = document.getElementById("utmSource");
  const utmMedium = document.getElementById("utmMedium");
  const utmCampaign = document.getElementById("utmCampaign");
  const utmOutput = document.getElementById("utmOutput");
  const utmCopyBtn = document.getElementById("utmCopyBtn");

  function updateUtm() {
    const s = encodeURIComponent((utmSource?.value || "instagram").trim());
    const m = encodeURIComponent((utmMedium?.value || "bio").trim());
    const c = encodeURIComponent((utmCampaign?.value || "launch").trim().replace(/\s+/g, "-").toLowerCase());
    if (utmOutput) {
      utmOutput.textContent = `https://diskmap.vercel.app/?utm_source=${s}&utm_medium=${m}&utm_campaign=${c}`;
    }
  }
  utmSource?.addEventListener("change", updateUtm);
  utmMedium?.addEventListener("change", updateUtm);
  utmCampaign?.addEventListener("input", updateUtm);
  utmCopyBtn?.addEventListener("click", async () => {
    try {
      await navigator.clipboard.writeText(utmOutput.textContent);
      utmCopyBtn.textContent = "Nusxalandi ✓";
      setTimeout(() => (utmCopyBtn.textContent = "Nusxalash"), 2000);
    } catch {}
  });
  updateUtm();

  checkSession();
})();
