(() => {
  "use strict";

  const root = document.getElementById("app");
  const apiBase = String(window.MIKROWATCH_CONFIG?.apiBaseUrl || "").replace(/\/+$/, "");
  const tokenKey = "mikrowatch.api-token";
  const userKey = "mikrowatch.api-user";
  let token = sessionStorage.getItem(tokenKey) || "";
  let user = readStoredUser();
  let currentPage = "dashboard";

  function readStoredUser() {
    try {
      return JSON.parse(sessionStorage.getItem(userKey) || "null");
    } catch {
      return null;
    }
  }

  function esc(value) {
    return String(value ?? "").replace(/[&<>"']/g, (char) => ({
      "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
    })[char]);
  }

  function dateText(value) {
    if (!value) return "-";
    const date = new Date(value);
    return Number.isNaN(date.getTime()) ? esc(value) : esc(date.toLocaleString("id-ID"));
  }

  async function api(path, options = {}) {
    if (!apiBase) throw new Error("Alamat API belum dikonfigurasi. Isi apiBaseUrl di docs/config.js.");
    const headers = new Headers(options.headers || {});
    if (options.body && !headers.has("Content-Type")) headers.set("Content-Type", "application/json");
    if (token) headers.set("Authorization", `Bearer ${token}`);

    let response;
    try {
      response = await fetch(`${apiBase}/api/v1${path}`, {
        ...options,
        headers,
        mode: "cors"
      });
    } catch {
      throw new Error("API tidak dapat dihubungi. Periksa alamat API, CORS, dan status backend.");
    }

    const result = await response.json().catch(() => ({}));
    if (response.status === 401 && token) {
      clearAuth();
      showLogin("Sesi berakhir. Silakan login kembali.");
    }
    if (!response.ok) throw new Error(result.error || `Permintaan gagal (${response.status}).`);
    return result;
  }

  function clearAuth() {
    token = "";
    user = null;
    sessionStorage.removeItem(tokenKey);
    sessionStorage.removeItem(userKey);
  }

  function showNotice(message, type = "error") {
    let holder = document.querySelector(".toast");
    if (!holder) {
      holder = document.createElement("div");
      holder.className = "toast";
      document.body.appendChild(holder);
    }
    holder.innerHTML = `<div class="alert ${type}">${esc(message)}</div>`;
    window.clearTimeout(showNotice.timer);
    showNotice.timer = window.setTimeout(() => holder.remove(), 5000);
  }

  function configNote() {
    return apiBase
      ? ""
      : `<div class="config-note">Belum tersambung ke backend. Isi <code>apiBaseUrl</code> di <code>docs/config.js</code> dengan URL layanan Flask.</div>`;
  }

  function showLogin(message = "") {
    root.innerHTML = `
      <main class="login-wrap">
        <section class="login-card">
          <div class="brand"><div class="brand-mark">📡</div><div class="brand-copy"><strong>MikroWatch</strong><small>Network Monitoring</small></div></div>
          <h1>Masuk ke MikroWatch</h1>
          <p>Gunakan akun yang terdaftar pada backend.</p>
          ${message ? `<div class="alert error">${esc(message)}</div>` : ""}
          <form id="login-form">
            <div class="field"><label for="username">Username</label><input id="username" name="username" autocomplete="username" required></div>
            <div class="field"><label for="password">Password</label><input id="password" name="password" type="password" autocomplete="current-password" required></div>
            <button class="btn" type="submit">Login</button>
          </form>
          ${configNote()}
        </section>
      </main>`;
  }

  function shell(title, content) {
    const links = [
      ["dashboard", "📊", "Dashboard"],
      ["routers", "📡", "Router"],
      ["interfaces", "🔌", "Interfaces"],
      ["incidents", "🚨", "Gangguan"],
      ["simulation", "🧪", "Simulasi"]
    ];
    root.innerHTML = `
      <div class="app-shell">
        <aside class="sidebar">
          <div class="brand"><div class="brand-mark">📡</div><div class="brand-copy"><strong>MikroWatch</strong><small>Network Monitoring</small></div></div>
          <div class="nav-label">Menu utama</div>
          <nav>${links.map(([id, icon, label]) => `<button class="nav-link ${currentPage === id ? "active" : ""}" data-page="${id}"><span>${icon} &nbsp; ${label}</span></button>`).join("")}</nav>
          <div class="sidebar-bottom"><strong>API terhubung via Railway</strong>Monitoring aktual memerlukan koneksi jaringan dari backend ke router.</div>
        </aside>
        <main class="main">
          <header class="topbar"><div><h1>${esc(title)}</h1><p>Sistem Monitoring Gangguan Jaringan MikroTik</p></div>
            <div class="top-actions"><span class="user-label">${esc(user?.full_name || user?.username || "")} · ${esc(user?.role || "")}</span><button class="btn secondary small" data-action="logout">Logout</button></div>
          </header>
          <section class="content">${content}</section>
        </main>
      </div>`;
  }

  function pageIntro(title, description, actions = "") {
    return `<div class="page-intro"><div><h2>${esc(title)}</h2><p>${esc(description)}</p></div><div class="toolbar">${actions}</div></div>`;
  }

  function statCard(label, value, tone = "") {
    return `<div class="card"><span class="card-label">${esc(label)}</span><strong class="card-value ${tone}">${esc(value)}</strong></div>`;
  }

  function statusBadge(status) {
    const normalized = String(status || "unknown").toLowerCase();
    return `<span class="badge ${esc(normalized)}">${esc(normalized === "unknown" ? "belum dicek" : normalized)}</span>`;
  }

  function empty(message) {
    return `<div class="empty">${esc(message)}</div>`;
  }

  function chart(metrics) {
    const values = metrics.map((item) => Number(item.cpu_load) || 0);
    if (!values.length) return empty("Belum ada data metrik untuk router ini.");
    const width = 720;
    const height = 220;
    const left = 35;
    const right = 12;
    const top = 14;
    const bottom = 25;
    const plotWidth = width - left - right;
    const plotHeight = height - top - bottom;
    const max = Math.max(100, ...values);
    const points = values.map((value, index) => {
      const x = left + (values.length === 1 ? plotWidth / 2 : index * plotWidth / (values.length - 1));
      const y = top + plotHeight - value / max * plotHeight;
      return [x, y];
    });
    const line = points.map(([x, y], index) => `${index ? "L" : "M"}${x.toFixed(1)},${y.toFixed(1)}`).join(" ");
    const grid = [0, 50, 100].map((value) => {
      const y = top + plotHeight - value / max * plotHeight;
      return `<line class="grid" x1="${left}" y1="${y}" x2="${width - right}" y2="${y}"/><text x="3" y="${y + 3}">${value}%</text>`;
    }).join("");
    return `<svg class="chart" viewBox="0 0 ${width} ${height}" role="img" aria-label="Grafik beban CPU">${grid}<path class="line" d="${line}"/>${points.map(([x, y]) => `<circle class="dot" cx="${x}" cy="${y}" r="3"/>`).join("")}</svg>`;
  }

  async function renderDashboard(routerId = "") {
    const query = routerId ? `?router_id=${encodeURIComponent(routerId)}` : "";
    const data = await api(`/dashboard${query}`);
    const routerOptions = data.routers.map((router) =>
      `<option value="${esc(router.id)}" ${String(router.id) === String(data.selected_router_id) ? "selected" : ""}>${esc(router.name)}</option>`
    ).join("");
    shell("Dashboard", `
      ${pageIntro("Ringkasan Monitoring", "Status router dan gangguan jaringan saat ini.",
        `<select id="dashboard-router" aria-label="Pilih router">${routerOptions || '<option value="">Belum ada router</option>'}</select><button class="btn secondary" data-action="refresh">↻ Perbarui</button>`)}
      <div class="cards">
        ${statCard("Total Router", data.stats.total)}
        ${statCard("Online", data.stats.online, "green")}
        ${statCard("Offline", data.stats.offline, "red")}
        ${statCard("Gangguan Aktif", data.stats.incidents, "orange")}
      </div>
      <div class="two-col">
        <section class="panel"><div class="panel-head"><div><h3>Beban CPU</h3><span class="muted">Data metrik tersimpan untuk router pilihan</span></div></div>${chart(data.metrics)}</section>
        <section class="panel"><div class="panel-head"><div><h3>Notifikasi WhatsApp</h3><span class="muted">Kirim ringkasan gangguan aktif</span></div></div><p class="muted">Pesan dikirim melalui konfigurasi Fonnte backend.</p><button class="btn success" data-action="whatsapp">Kirim ringkasan</button></section>
      </div>
      <section class="panel"><div class="panel-head"><div><h3>Status Router</h3><span class="muted">Perangkat yang terdaftar pada sistem</span></div></div>
        ${data.routers.length ? `<div class="table-wrap"><table><thead><tr><th>Nama</th><th>Status</th></tr></thead><tbody>${data.routers.map((router) => `<tr><td>${esc(router.name)}</td><td>${statusBadge(router.status)}</td></tr>`).join("")}</tbody></table></div>` : empty("Belum ada router terdaftar. Tambahkan melalui menu Router.")}
      </section>`);
  }

  async function renderRouters() {
    const data = await api("/routers");
    shell("Router MikroTik", `
      ${pageIntro("Kelola Router", "Tambahkan perangkat MikroTik yang akan dimonitor.")}
      <div class="two-col">
        <section class="panel"><h3>Tambah Router</h3><p class="muted">Kredensial disimpan terenkripsi jika FERNET_KEY diatur.</p>
          <form id="router-form" class="form-grid">
            <div class="field full"><label>Nama Router</label><input name="name" required></div>
            <div class="field"><label>IP / Host</label><input name="host" placeholder="192.168.1.1" required></div>
            <div class="field"><label>Port</label><input name="port" type="number" min="1" max="65535" value="443" required></div>
            <div class="field full"><label>Username MikroTik</label><input name="username" required></div>
            <div class="field full"><label>Password MikroTik</label><input name="password" type="password" required></div>
            <div class="field full"><button class="btn" type="submit">Simpan Router</button></div>
          </form>
        </section>
        <section class="panel"><div class="panel-head"><div><h3>Router Terdaftar</h3><span class="muted">${data.routers.length} perangkat</span></div></div>
          ${data.routers.length ? `<div class="table-wrap"><table><thead><tr><th>Nama / Host</th><th>Status</th><th>Terakhir dicek</th><th>Aksi</th></tr></thead><tbody>${data.routers.map((router) => `
            <tr><td><strong>${esc(router.name)}</strong><br><span class="muted">${esc(router.host)}:${esc(router.port)}</span>${router.last_error ? `<br><span class="muted">${esc(router.last_error)}</span>` : ""}</td>
              <td>${statusBadge(router.status)}</td><td>${dateText(router.last_seen)}</td>
              <td><div class="actions"><button class="btn secondary small" data-action="test-router" data-id="${esc(router.id)}">Test</button><button class="btn danger small" data-action="delete-router" data-id="${esc(router.id)}">Hapus</button></div></td></tr>`).join("")}</tbody></table></div>` : empty("Belum ada router terdaftar.")}
        </section>
      </div>`);
  }

  async function renderInterfaces(routerId = "") {
    const query = routerId ? `?router_id=${encodeURIComponent(routerId)}` : "";
    const data = await api(`/interfaces${query}`);
    const options = data.routers.map((router) => `<option value="${esc(router.id)}" ${String(router.id) === String(data.selected_router_id) ? "selected" : ""}>${esc(router.name)}</option>`).join("");
    const rows = data.interfaces;
    shell("Interfaces", `
      ${pageIntro("Monitoring Interfaces", "Status port, trafik, dan alamat MAC dari router yang dipilih.",
        `<select id="interface-router" aria-label="Pilih router">${options || '<option value="">Belum ada router</option>'}</select><button class="btn secondary" data-action="refresh">↻ Sinkronkan</button>`)}
      <div class="cards">
        ${statCard("Total Interface", rows.length)}
        ${statCard("Running", rows.filter((row) => row.running).length, "green")}
        ${statCard("Down", rows.filter((row) => !row.running).length, "red")}
        ${statCard("Disabled", rows.filter((row) => row.disabled).length, "orange")}
      </div>
      <section class="panel"><div class="panel-head"><div><h3>Daftar Interface</h3><span class="muted">Data disegarkan dari RouterOS saat halaman dimuat.</span></div></div>
        ${rows.length ? `<div class="table-wrap"><table><thead><tr><th>Interface</th><th>Status</th><th>RX</th><th>TX</th><th>MAC</th><th>Diperbarui</th></tr></thead><tbody>${rows.map((row) => `<tr><td><strong>${esc(row.interface_name)}</strong></td><td>${statusBadge(row.disabled ? "disabled" : row.running ? "online" : "offline")}</td><td>${esc(row.rx_bytes ?? 0)} B</td><td>${esc(row.tx_bytes ?? 0)} B</td><td><code>${esc(row.mac_address || "-")}</code></td><td>${dateText(row.updated_at)}</td></tr>`).join("")}</tbody></table></div>` : empty(data.routers.length ? "Tidak ada data interface. Periksa koneksi router." : "Tambahkan router terlebih dahulu.")}
      </section>`);
  }

  async function renderIncidents() {
    const data = await api("/incidents");
    const incidents = data.incidents;
    const open = incidents.filter((item) => item.status === "open").length;
    shell("Gangguan Jaringan", `
      ${pageIntro("Riwayat Gangguan", "Gangguan aktif dan yang telah terselesaikan.")}
      <div class="cards">${statCard("Total Gangguan", incidents.length)}${statCard("Aktif", open, "red")}${statCard("Selesai", incidents.length - open, "green")}${statCard("Kritis", incidents.filter((item) => item.severity === "critical" && item.status === "open").length, "orange")}</div>
      <section class="panel"><div class="panel-head"><div><h3>Daftar Gangguan</h3><span class="muted">Informasi berasal dari database monitoring.</span></div></div>
        ${incidents.length ? `<div class="table-wrap"><table><thead><tr><th>Gangguan</th><th>Router</th><th>Tingkat</th><th>Status</th><th>Mulai</th><th>Aksi</th></tr></thead><tbody>${incidents.map((item) => `<tr><td><strong>${esc(item.message)}</strong><br><span class="muted">${esc(item.type)}</span></td><td>${esc(item.router_name)}</td><td><span class="badge ${esc(item.severity)}">${esc(item.severity)}</span></td><td><span class="badge ${esc(item.status)}">${esc(item.status === "open" ? "aktif" : "selesai")}</span></td><td>${dateText(item.started_at)}</td><td>${item.status === "open" ? `<button class="btn small" data-action="resolve-incident" data-id="${esc(item.id)}">Tandai selesai</button>` : dateText(item.resolved_at)}</td></tr>`).join("")}</tbody></table></div>` : empty("Belum ada catatan gangguan.")}
      </section>`);
  }

  async function renderSimulation() {
    const data = await api("/routers");
    const options = data.routers.map((router) => `<option value="${esc(router.id)}">${esc(router.name)}</option>`).join("");
    const simulations = [
      ["normal", "🟢", "Kondisi Normal", "Pulihkan router dan interface ke status normal."],
      ["router-offline", "🔴", "Router Offline", "Catat kondisi router tidak dapat dihubungi."],
      ["router-online", "🟢", "Router Online", "Catat router kembali online."],
      ["interface-down", "🟠", "Interface Down", "Simulasikan interface ether1 mengalami gangguan."],
      ["cpu-high", "🔴", "CPU Tinggi", "Simpan metrik CPU 95% dan catat gangguan."]
    ];
    shell("Simulasi", `
      ${pageIntro("Simulasi Monitoring", "Simulasi mengubah data router terpilih di database; gunakan untuk pengujian saja.",
        `<select id="simulation-router" aria-label="Router simulasi">${options || '<option value="">Belum ada router</option>'}</select>`)}
      <div class="cards">${simulations.map(([action, icon, title, description]) => `<section class="panel"><div style="font-size:25px">${icon}</div><h3>${esc(title)}</h3><p class="muted">${esc(description)}</p><button class="btn ${action.includes("offline") || action === "cpu-high" ? "danger" : ""}" data-action="simulate" data-kind="${esc(action)}" ${data.routers.length ? "" : "disabled"}>Jalankan</button></section>`).join("")}</div>`);
  }

  async function render(page = currentPage, argument = "") {
    currentPage = page;
    try {
      if (page === "dashboard") return await renderDashboard(argument);
      if (page === "routers") return await renderRouters();
      if (page === "interfaces") return await renderInterfaces(argument);
      if (page === "incidents") return await renderIncidents();
      if (page === "simulation") return await renderSimulation();
    } catch (error) {
      if (!token) return showLogin(error.message);
      shell("MikroWatch", `<div class="alert error">${esc(error.message)}</div><button class="btn secondary" data-action="refresh">Coba lagi</button>`);
    }
  }

  root.addEventListener("submit", async (event) => {
    event.preventDefault();
    const form = event.target;
    const button = form.querySelector("button[type=submit]");
    if (button) button.disabled = true;
    try {
      if (form.id === "login-form") {
        const values = Object.fromEntries(new FormData(form));
        const result = await api("/auth/login", { method: "POST", body: JSON.stringify(values) });
        token = result.access_token;
        user = result.user;
        sessionStorage.setItem(tokenKey, token);
        sessionStorage.setItem(userKey, JSON.stringify(user));
        await render("dashboard");
      } else if (form.id === "router-form") {
        const values = Object.fromEntries(new FormData(form));
        values.port = Number(values.port);
        await api("/routers", { method: "POST", body: JSON.stringify(values) });
        showNotice("Router berhasil ditambahkan.", "success");
        await render("routers");
      }
    } catch (error) {
      if (form.id === "login-form") showLogin(error.message);
      else showNotice(error.message);
    } finally {
      if (button?.isConnected) button.disabled = false;
    }
  });

  root.addEventListener("change", (event) => {
    if (event.target.id === "dashboard-router") render("dashboard", event.target.value);
    if (event.target.id === "interface-router") render("interfaces", event.target.value);
  });

  root.addEventListener("click", async (event) => {
    const button = event.target.closest("[data-page], [data-action]");
    if (!button) return;
    if (button.dataset.page) return render(button.dataset.page);

    const action = button.dataset.action;
    if (action === "logout") {
      clearAuth();
      showLogin();
      return;
    }
    if (action === "refresh") return render(currentPage);
    if (action === "delete-router" && !window.confirm("Hapus router ini beserta data terkait?")) return;
    if (action === "simulate" && !window.confirm("Jalankan simulasi pada router terpilih?")) return;

    button.disabled = true;
    try {
      if (action === "test-router") {
        const result = await api(`/routers/${button.dataset.id}/test`, { method: "POST" });
        showNotice(result.message, "success");
      } else if (action === "delete-router") {
        const result = await api(`/routers/${button.dataset.id}`, { method: "DELETE" });
        showNotice(result.message, "success");
      } else if (action === "resolve-incident") {
        const result = await api(`/incidents/${button.dataset.id}/resolve`, { method: "POST" });
        showNotice(result.message, "success");
      } else if (action === "whatsapp") {
        const result = await api("/whatsapp/test", { method: "POST" });
        showNotice(result.message, "success");
      } else if (action === "simulate") {
        const routerId = document.getElementById("simulation-router")?.value;
        if (!routerId) throw new Error("Pilih router terlebih dahulu.");
        const result = await api(`/simulation/${button.dataset.kind}`, {
          method: "POST",
          body: JSON.stringify({ router_id: Number(routerId) })
        });
        showNotice(result.notification && !result.notification.sent
          ? `${result.message} Notifikasi gagal: ${result.notification.message}`
          : result.message, result.notification && !result.notification.sent ? "info" : "success");
      }
      await render(currentPage);
    } catch (error) {
      showNotice(error.message);
    } finally {
      if (button.isConnected) button.disabled = false;
    }
  });

  if (!token || !user) {
    clearAuth();
    showLogin();
  } else {
    render(currentPage);
  }
})();
