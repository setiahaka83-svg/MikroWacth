(() => {
  "use strict";

  const root = document.getElementById("app");
  const storageKey = "mikrowatch.static.v1";
  const modeKey = "mikrowatch.mode";
  const apiUrlKey = "mikrowatch.api-url";
  let page = "dashboard";
  let mode = localStorage.getItem(modeKey) === "monitoring" ? "monitoring" : "static";
  let apiBase = localStorage.getItem(apiUrlKey) || "";
  let token = sessionStorage.getItem("mikrowatch.api-token") || "";
  let user = readStoredUser();
  let db;

  function createEmptyDatabase() {
    return { routers: [], interfaces: [], incidents: [], metrics: [] };
  }

  function loadDatabase() {
    const saved = localStorage.getItem(storageKey);
    if (!saved) {
      const initial = createEmptyDatabase();
      localStorage.setItem(storageKey, JSON.stringify(initial));
      return initial;
    }

    const parsed = JSON.parse(saved);
    if (
      !parsed || !Array.isArray(parsed.routers) ||
      !Array.isArray(parsed.interfaces) || !Array.isArray(parsed.incidents) ||
      !Array.isArray(parsed.metrics)
    ) {
      throw new Error("Data lokal tidak valid. Hapus data browser untuk memulai ulang.");
    }
    return parsed;
  }

  function saveDatabase() {
    localStorage.setItem(storageKey, JSON.stringify(db));
  }

  function readStoredUser() {
    try {
      return JSON.parse(sessionStorage.getItem("mikrowatch.api-user") || "null");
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

  function modePicker() {
    return `<label class="mode-picker">Mode
      <select id="mode-selector" aria-label="Pilih mode">
        <option value="static" ${mode === "static" ? "selected" : ""}>Statis</option>
        <option value="monitoring" ${mode === "monitoring" ? "selected" : ""}>Monitoring</option>
      </select>
    </label>`;
  }

  function clearMonitorAuth() {
    token = "";
    user = null;
    sessionStorage.removeItem("mikrowatch.api-token");
    sessionStorage.removeItem("mikrowatch.api-user");
  }

  function showMonitoringLogin(message = "") {
    root.innerHTML = `
      <main class="login-wrap">
        <section class="login-card">
          <div class="brand"><div class="brand-mark">📡</div><div class="brand-copy"><strong>MikroWatch</strong><small>Mode Monitoring</small></div></div>
          <div class="login-mode">${modePicker()}</div>
          <h1>Hubungkan ke backend</h1>
          <p>Masukkan URL backend Flask dan akun yang terdaftar di database.</p>
          ${message ? `<div class="alert error">${esc(message)}</div>` : ""}
          <form id="monitor-login-form">
            <div class="field"><label for="api-url">URL backend</label><input id="api-url" name="api_url" type="url" placeholder="https://aplikasi.up.railway.app" value="${esc(apiBase)}" required></div>
            <div class="field"><label for="username">Username</label><input id="username" name="username" autocomplete="username" required></div>
            <div class="field"><label for="password">Password</label><input id="password" name="password" type="password" autocomplete="current-password" required></div>
            <button class="btn" type="submit">Masuk ke Monitoring</button>
          </form>
          <div class="config-note">Mode Monitoring memerlukan backend aktif dan koneksi ke MySQL/RouterOS. Kredensial login hanya dikirim ke backend, tidak disimpan di browser.</div>
        </section>
      </main>`;
  }

  async function remoteApi(path, options = {}) {
    if (!apiBase) throw new Error("Masukkan URL backend untuk mode Monitoring.");
    const headers = new Headers(options.headers || {});
    if (options.body && !headers.has("Content-Type")) headers.set("Content-Type", "application/json");
    if (token && path !== "/auth/login") headers.set("Authorization", `Bearer ${token}`);

    let response;
    try {
      response = await fetch(`${apiBase.replace(/\/+$/, "")}/api/v1${path}`, {
        ...options,
        headers,
        mode: "cors"
      });
    } catch {
      throw new Error("Backend tidak dapat dihubungi. Periksa URL dan konfigurasi CORS.");
    }

    const result = await response.json().catch(() => ({}));
    if (response.status === 401 && token) {
      clearMonitorAuth();
      showMonitoringLogin("Sesi berakhir. Silakan login kembali.");
    }
    if (!response.ok) throw new Error(result.error || `Permintaan gagal (${response.status}).`);
    return result;
  }

  async function staticApi(path, options = {}) {
    const method = options.method || "GET";
    const [pathname, query = ""] = path.split("?", 2);
    const params = new URLSearchParams(query);
    const body = options.body ? JSON.parse(options.body) : {};

    if (pathname === "/dashboard" && method === "GET") {
      return getDashboard(params.get("router_id") || "");
    }
    if (pathname === "/routers" && method === "GET") {
      return { routers: [...db.routers].sort((a, b) => a.name.localeCompare(b.name)) };
    }
    if (pathname === "/routers" && method === "POST") {
      return { router: addRouter(body) };
    }
    const routerRoute = pathname.match(/^\/routers\/([^/]+)$/);
    if (routerRoute && method === "DELETE") {
      removeRouter(routerRoute[1]);
      return { message: "Entri lokal dihapus." };
    }
    if (/^\/routers\/[^/]+\/test$/.test(pathname)) {
      throw new Error("Tes koneksi router hanya tersedia di mode Monitoring.");
    }
    if (pathname === "/interfaces" && method === "GET") {
      const routers = [...db.routers].sort((a, b) => a.name.localeCompare(b.name));
      const id = params.get("router_id") || (routers[0] && routers[0].id) || "";
      return {
        routers,
        selected_router_id: id,
        interfaces: db.interfaces.filter((row) => String(row.router_id) === String(id))
      };
    }
    if (pathname === "/incidents" && method === "GET") {
      return { incidents: [...db.incidents] };
    }
    const incidentRoute = pathname.match(/^\/incidents\/([^/]+)\/resolve$/);
    if (incidentRoute && method === "POST") {
      const incident = db.incidents.find((item) => String(item.id) === incidentRoute[1]);
      if (!incident) throw new Error("Catatan gangguan tidak ditemukan.");
      incident.status = "resolved";
      incident.resolved_at = new Date().toISOString();
      saveDatabase();
      return { message: "Catatan lokal ditandai selesai." };
    }
    if (pathname === "/whatsapp/test") {
      throw new Error("Pengiriman WhatsApp memerlukan mode Monitoring.");
    }
    throw new Error("Fitur ini tidak tersedia pada mode statis.");
  }

  async function api(path, options = {}) {
    return mode === "monitoring"
      ? remoteApi(path, options)
      : staticApi(path, options);
  }

  function showNotice(message, type = "info") {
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
          <div class="brand"><div class="brand-mark">📡</div><div class="brand-copy"><strong>MikroWatch</strong><small>${mode === "static" ? "Mode Statis" : "Network Monitoring"}</small></div></div>
          <div class="nav-label">Menu</div>
          <nav>${links.map(([id, icon, label]) => `<button class="nav-link ${page === id ? "active" : ""}" data-page="${id}" aria-label="${label}"><span class="nav-icon" aria-hidden="true">${icon}</span><span class="nav-text">${label}</span></button>`).join("")}</nav>
          <div class="sidebar-bottom">${mode === "static"
            ? `<strong>Data tersimpan lokal</strong>Hanya ada di browser dan perangkat ini.<br><br><button class="btn danger small" data-action="clear-data">Hapus semua data</button>`
            : `<strong>Mode Monitoring</strong>Data ditampilkan dari backend SQL.`}</div>
        </aside>
        <main class="main">
          <header class="topbar"><div><h1>${esc(title)}</h1><p>MikroWatch · ${mode === "static" ? "penyimpanan browser" : "backend monitoring"}</p></div>
            <div class="top-actions">${modePicker()}${mode === "monitoring" && user
              ? `<span class="user-label">${esc(user.full_name || user.username)}</span><button class="btn secondary small" data-action="logout">Logout</button>`
              : ""}</div>
          </header>
          <section class="content">
            ${mode === "static"
              ? `<div class="alert info static-warning"><strong>Mode statis:</strong> data disimpan di browser ini saja. Tidak ada login, koneksi database SQL, akses router nyata, atau pengiriman WhatsApp.</div>`
              : `<div class="alert success static-warning"><strong>Mode Monitoring:</strong> data diambil dari backend. Status dan perubahan berasal dari database server.</div>`}
            ${content}
          </section>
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
    if (!values.length) return empty("Belum ada data metrik.");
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

  function getDashboard(routerId = "") {
    const routers = [...db.routers].sort((a, b) => a.name.localeCompare(b.name));
    const selected = routerId || (routers[0] && routers[0].id) || "";
    const metrics = db.metrics
      .filter((item) => String(item.router_id) === String(selected))
      .slice(-30);
    return {
      routers,
      selected_router_id: selected,
      metrics,
      stats: {
        total: routers.length,
        online: routers.filter((item) => item.status === "online").length,
        offline: routers.filter((item) => item.status === "offline").length,
        incidents: db.incidents.filter((item) => item.status === "open").length
      }
    };
  }

  function addRouter(values) {
    const name = String(values.name || "").trim();
    const host = String(values.host || "").trim();
    const port = Number(values.port);
    if (!name || !host || !Number.isInteger(port) || port < 1 || port > 65535) {
      throw new Error("Isi nama, host, dan port yang valid.");
    }
    if (db.routers.some((router) => router.host === host && router.port === port)) {
      throw new Error("Host dan port tersebut sudah ada di data lokal.");
    }
    const router = {
      id: `${Date.now()}-${Math.random().toString(16).slice(2)}`,
      name, host, port, status: "unknown", last_seen: null, last_error: null
    };
    db.routers.push(router);
    saveDatabase();
    return router;
  }

  function removeRouter(id) {
    db.routers = db.routers.filter((router) => String(router.id) !== String(id));
    db.interfaces = db.interfaces.filter((row) => String(row.router_id) !== String(id));
    db.metrics = db.metrics.filter((row) => String(row.router_id) !== String(id));
    db.incidents = db.incidents.filter((row) => String(row.router_id) !== String(id));
    saveDatabase();
  }

  async function renderDashboard(routerId = "") {
    const query = routerId ? `?router_id=${encodeURIComponent(routerId)}` : "";
    const data = await api(`/dashboard${query}`);
    const routerOptions = data.routers.map((router) =>
      `<option value="${esc(router.id)}" ${String(router.id) === String(data.selected_router_id) ? "selected" : ""}>${esc(router.name)}</option>`
    ).join("");
    shell("Dashboard", `
      ${pageIntro(mode === "static" ? "Ringkasan Data Lokal" : "Ringkasan Monitoring", mode === "static" ? "Ringkasan yang tersimpan di browser ini." : "Data terkini dari backend monitoring.",
        `<select id="dashboard-router" aria-label="Pilih router">${routerOptions || '<option value="">Belum ada router</option>'}</select><button class="btn secondary" data-action="refresh">↻ Perbarui</button>`)}
      <div class="cards">
        ${statCard("Total Router", data.stats.total)}
        ${statCard(mode === "static" ? "Online (lokal)" : "Online", data.stats.online, "green")}
        ${statCard(mode === "static" ? "Offline (lokal)" : "Offline", data.stats.offline, "red")}
        ${statCard(mode === "static" ? "Catatan aktif" : "Gangguan Aktif", data.stats.incidents, "orange")}
      </div>
      <div class="two-col">
        <section class="panel"><div class="panel-head"><div><h3>${mode === "static" ? "Beban CPU lokal" : "Beban CPU"}</h3><span class="muted">${mode === "static" ? "Nilai disimpan lokal, bukan pengukuran router" : "Metrik yang tercatat di backend"}</span></div></div>${chart(data.metrics)}</section>
        <section class="panel"><div class="panel-head"><div><h3>Notifikasi WhatsApp</h3><span class="muted">${mode === "static" ? "Perlu mode Monitoring" : "Kirim ringkasan gangguan aktif"}</span></div></div><p class="muted">${mode === "static" ? "Mode statis tidak terhubung ke layanan pesan." : "Pesan dikirim melalui konfigurasi Fonnte backend."}</p>${mode === "monitoring" ? '<button class="btn success" data-action="whatsapp">Kirim ringkasan</button>' : ""}</section>
      </div>
      <section class="panel"><div class="panel-head"><div><h3>${mode === "static" ? "Entri lokal" : "Status Router"}</h3><span class="muted">${mode === "static" ? "Data hanya tersimpan di browser ini." : "Status router dari backend monitoring."}</span></div></div>
        ${data.routers.length ? `<div class="table-wrap"><table><thead><tr><th>Nama</th><th>Host</th><th>Status</th></tr></thead><tbody>${data.routers.map((router) => `<tr><td>${esc(router.name)}</td><td>${esc(router.host)}:${esc(router.port)}</td><td>${statusBadge(router.status)}</td></tr>`).join("")}</tbody></table></div>` : empty(mode === "static" ? "Belum ada entri. Tambahkan pada menu Router." : "Belum ada router di database.")}
      </section>`);
  }

  async function renderRouters() {
    const data = await api("/routers");
    const routers = data.routers;
    shell("Router", `
      ${pageIntro(mode === "static" ? "Daftar Router Lokal" : "Kelola Router", mode === "static" ? "Entri hanya tersimpan di browser dan tidak menghubungi perangkat." : "Daftarkan router pada database backend untuk monitoring.")}
      <div class="two-col">
        <section class="panel"><h3>${mode === "static" ? "Tambah entri lokal" : "Tambah Router"}</h3><p class="muted">${mode === "static" ? "Jangan masukkan password atau kredensial router." : "Kredensial router dikirim ke backend dan disimpan terenkripsi jika FERNET_KEY diatur."}</p>
          <form id="router-form" class="form-grid">
            <div class="field full"><label>Nama</label><input name="name" required></div>
            <div class="field"><label>${mode === "static" ? "Host (catatan saja)" : "IP / Host"}</label><input name="host" placeholder="192.168.1.1" required></div>
            <div class="field"><label>Port</label><input name="port" type="number" min="1" max="65535" value="443" required></div>
            ${mode === "monitoring" ? `
              <div class="field full"><label>Username MikroTik</label><input name="username" required></div>
              <div class="field full"><label>Password MikroTik</label><input name="password" type="password" required></div>` : ""}
            <div class="field full"><button class="btn" type="submit">${mode === "static" ? "Simpan di browser" : "Simpan ke database"}</button></div>
          </form>
        </section>
        <section class="panel"><div class="panel-head"><div><h3>${mode === "static" ? "Entri tersimpan lokal" : "Router terdaftar"}</h3><span class="muted">${routers.length} perangkat</span></div></div>
          ${routers.length ? `<div class="table-wrap"><table><thead><tr><th>Nama / Host</th><th>${mode === "static" ? "Status lokal" : "Status"}</th><th>Aksi</th></tr></thead><tbody>${routers.map((router) => `
            <tr><td><strong>${esc(router.name)}</strong><br><span class="muted">${esc(router.host)}:${esc(router.port)}</span></td>
              <td>${statusBadge(router.status)}</td>
              <td><div class="actions">${mode === "monitoring" ? `<button class="btn secondary small" data-action="test-router" data-id="${esc(router.id)}">Tes koneksi</button>` : ""}<button class="btn danger small" data-action="delete-router" data-id="${esc(router.id)}">Hapus</button></div></td></tr>`).join("")}</tbody></table></div>` : empty(mode === "static" ? "Belum ada entri router lokal." : "Belum ada router di database.")}
        </section>
      </div>`);
  }

  async function renderInterfaces(routerId = "") {
    const query = routerId ? `?router_id=${encodeURIComponent(routerId)}` : "";
    const data = await api(`/interfaces${query}`);
    const routers = data.routers;
    const chosen = data.selected_router_id || "";
    const options = routers.map((router) => `<option value="${esc(router.id)}" ${String(router.id) === String(chosen) ? "selected" : ""}>${esc(router.name)}</option>`).join("");
    const rows = data.interfaces;
    shell("Interfaces", `
      ${pageIntro("Interfaces", mode === "static" ? "Catatan interface di browser; tidak disinkronkan dengan RouterOS." : "Status port, trafik, dan alamat MAC dari router terpilih.",
        `<select id="interface-router" aria-label="Pilih router">${options || '<option value="">Belum ada router</option>'}</select>`)}
      ${mode === "static" && routers.length ? `<section class="panel"><h3>Tambah catatan interface</h3><form id="interface-form" class="form-grid" data-router-id="${esc(chosen)}">
        <div class="field"><label>Nama interface</label><input name="interface_name" placeholder="ether1" required></div>
        <div class="field"><label>Status lokal</label><select name="running"><option value="true">Running</option><option value="false">Down</option></select></div>
        <div class="field"><label>RX (byte)</label><input name="rx_bytes" type="number" min="0" value="0"></div>
        <div class="field"><label>TX (byte)</label><input name="tx_bytes" type="number" min="0" value="0"></div>
        <div class="field full"><button class="btn" type="submit">Simpan catatan</button></div>
      </form></section>` : ""}
      <div class="cards">
        ${statCard("Total Interface", rows.length)}
        ${statCard(mode === "static" ? "Running lokal" : "Running", rows.filter((row) => row.running).length, "green")}
        ${statCard(mode === "static" ? "Down lokal" : "Down", rows.filter((row) => !row.running).length, "red")}
        ${statCard(mode === "static" ? "Tersimpan di browser" : "Data tersimpan", rows.length)}
      </div>
      <section class="panel"><div class="panel-head"><div><h3>Data Interface</h3><span class="muted">${mode === "static" ? "Catatan manual, bukan data live." : "Data dari RouterOS."}</span></div></div>
        ${rows.length ? `<div class="table-wrap"><table><thead><tr><th>Interface</th><th>Status lokal</th><th>RX</th><th>TX</th><th>Diperbarui</th></tr></thead><tbody>${rows.map((row) => `<tr><td>${esc(row.interface_name)}</td><td>${statusBadge(row.running ? "online" : "offline")}</td><td>${esc(row.rx_bytes ?? 0)} B</td><td>${esc(row.tx_bytes ?? 0)} B</td><td>${dateText(row.updated_at)}</td></tr>`).join("")}</tbody></table></div>` : empty(routers.length ? "Belum ada catatan interface untuk router ini." : "Tambahkan entri router terlebih dahulu.")}
      </section>`);
  }

  async function renderIncidents() {
    const data = await api("/incidents");
    const incidents = [...data.incidents].sort((a, b) => String(b.started_at).localeCompare(String(a.started_at)));
    const open = incidents.filter((item) => item.status === "open").length;
    shell("Gangguan", `
      ${pageIntro("Riwayat Gangguan", mode === "static" ? "Catatan yang Anda simpan di browser ini." : "Gangguan yang tercatat oleh backend monitoring.")}
      <div class="cards">${statCard(mode === "static" ? "Total Catatan" : "Total Gangguan", incidents.length)}${statCard(mode === "static" ? "Aktif lokal" : "Aktif", open, "red")}${statCard(mode === "static" ? "Selesai lokal" : "Selesai", incidents.length - open, "green")}${statCard(mode === "static" ? "Kritis lokal" : "Kritis", incidents.filter((item) => item.severity === "critical" && item.status === "open").length, "orange")}</div>
      <section class="panel"><div class="panel-head"><div><h3>Daftar Catatan</h3></div></div>
        ${incidents.length ? `<div class="table-wrap"><table><thead><tr><th>Gangguan</th><th>Router</th><th>Tingkat</th><th>Status</th><th>Mulai</th><th>Aksi</th></tr></thead><tbody>${incidents.map((item) => `<tr><td><strong>${esc(item.message)}</strong><br><span class="muted">${esc(item.type)}</span></td><td>${esc(item.router_name)}</td><td><span class="badge ${esc(item.severity)}">${esc(item.severity)}</span></td><td><span class="badge ${esc(item.status)}">${esc(item.status === "open" ? "aktif" : "selesai")}</span></td><td>${dateText(item.started_at)}</td><td>${item.status === "open" ? `<button class="btn small" data-action="resolve-incident" data-id="${esc(item.id)}">Tandai selesai</button>` : dateText(item.resolved_at)}</td></tr>`).join("")}</tbody></table></div>` : empty("Belum ada catatan gangguan.")}
      </section>`);
  }

  async function renderSimulation() {
    if (mode === "static") {
      shell("Simulasi", `
        ${pageIntro("Simulasi Monitoring", "Simulasi dinonaktifkan pada mode statis agar status dan gangguan tidak tampak seperti data nyata.")}
        <section class="panel"><p class="muted">Pindah ke mode Monitoring untuk menggunakan alat simulasi backend. Simulasi akan mengubah data SQL dan bukan hasil pemantauan langsung.</p><button class="btn" data-action="switch-monitoring">Buka mode Monitoring</button></section>`);
      return;
    }
    const data = await api("/routers");
    const routers = data.routers;
    const options = routers.map((router) => `<option value="${esc(router.id)}">${esc(router.name)}</option>`).join("");
    const simulations = [
      ["normal", "🟢", "Kondisi Normal", "Ubah status router dan interface di database."],
      ["router-offline", "🔴", "Router Offline", "Buat catatan gangguan untuk pengujian."],
      ["router-online", "🟢", "Router Online", "Ubah status router kembali online."],
      ["interface-down", "🟠", "Interface Down", "Buat catatan ether1 untuk pengujian."],
      ["cpu-high", "🔴", "CPU Tinggi", "Tambahkan metrik CPU 95% untuk pengujian."]
    ];
    shell("Simulasi monitoring", `
      ${pageIntro("Simulasi Monitoring", "Aksi ini mengubah database untuk pengujian; bukan hasil pemantauan langsung.",
        `<select id="simulation-router" aria-label="Pilih router simulasi">${options || '<option value="">Belum ada router</option>'}</select>`)}
      ${routers.length ? `<div class="cards">${simulations.map(([action, icon, title, description]) => `<section class="panel"><div style="font-size:25px">${icon}</div><h3>${esc(title)}</h3><p class="muted">${esc(description)}</p><button class="btn ${action.includes("offline") || action === "cpu-high" ? "danger" : ""}" data-action="simulate" data-kind="${esc(action)}">Jalankan simulasi</button></section>`).join("")}</div>` : empty("Tambahkan router di menu Router sebelum menjalankan simulasi.")}`);
  }

  async function render(nextPage = page, argument = "") {
    page = nextPage;
    if (mode === "monitoring" && (!token || !user)) {
      showMonitoringLogin();
      return;
    }
    try {
      if (page === "dashboard") return await renderDashboard(argument);
      if (page === "routers") return await renderRouters();
      if (page === "interfaces") return await renderInterfaces(argument);
      if (page === "incidents") return await renderIncidents();
      if (page === "simulation") return await renderSimulation();
    } catch (error) {
      if (mode === "monitoring" && !token) {
        showMonitoringLogin(error.message);
        return;
      }
      shell("MikroWatch", `<div class="alert error">${esc(error.message || "Tidak dapat membaca data lokal.")}</div><button class="btn secondary" data-action="refresh">Coba lagi</button>`);
    }
  }

  root.addEventListener("submit", async (event) => {
    event.preventDefault();
    const form = event.target;
    const submit = form.querySelector("button[type=submit]");
    if (submit) submit.disabled = true;
    try {
      if (form.id === "monitor-login-form") {
        const values = Object.fromEntries(new FormData(form));
        apiBase = String(values.api_url || "").trim().replace(/\/+$/, "");
        localStorage.setItem(apiUrlKey, apiBase);
        const result = await remoteApi("/auth/login", {
          method: "POST",
          body: JSON.stringify({ username: values.username, password: values.password })
        });
        token = result.access_token;
        user = result.user;
        sessionStorage.setItem("mikrowatch.api-token", token);
        sessionStorage.setItem("mikrowatch.api-user", JSON.stringify(user));
        await render("dashboard");
      } else if (form.id === "router-form") {
        const values = Object.fromEntries(new FormData(form));
        values.port = Number(values.port);
        await api("/routers", { method: "POST", body: JSON.stringify(values) });
        showNotice(mode === "static" ? "Entri disimpan di browser ini." : "Router disimpan ke database.", "success");
        render("routers");
      } else if (form.id === "interface-form") {
        const values = Object.fromEntries(new FormData(form));
        const name = String(values.interface_name || "").trim();
        if (!name) throw new Error("Nama interface wajib diisi.");
        const routerId = form.dataset.routerId;
        const existing = db.interfaces.find((row) =>
          String(row.router_id) === String(routerId) && row.interface_name === name
        );
        const row = existing || {
          router_id: routerId,
          interface_name: name,
          mac_address: null
        };
        row.running = values.running === "true";
        row.disabled = false;
        row.rx_bytes = Math.max(0, Number(values.rx_bytes) || 0);
        row.tx_bytes = Math.max(0, Number(values.tx_bytes) || 0);
        row.updated_at = new Date().toISOString();
        if (!existing) db.interfaces.push(row);
        saveDatabase();
        showNotice("Catatan interface disimpan di browser ini.", "success");
        render("interfaces", routerId);
      }
    } catch (error) {
      if (form.id === "monitor-login-form") showMonitoringLogin(error.message);
      else showNotice(error.message);
    } finally {
      if (submit?.isConnected) submit.disabled = false;
    }
  });

  root.addEventListener("change", (event) => {
    if (event.target.id === "mode-selector") {
      mode = event.target.value === "monitoring" ? "monitoring" : "static";
      localStorage.setItem(modeKey, mode);
      if (mode === "static") {
        try {
          db = loadDatabase();
          render("dashboard");
        } catch (error) {
          showNotice(error.message);
        }
      } else if (token && user) {
        render("dashboard");
      } else {
        showMonitoringLogin();
      }
      return;
    }
    if (event.target.id === "dashboard-router") render("dashboard", event.target.value);
    if (event.target.id === "interface-router") render("interfaces", event.target.value);
  });

  root.addEventListener("click", (event) => {
    const button = event.target.closest("[data-page], [data-action]");
    if (!button) return;
    if (button.dataset.page) return render(button.dataset.page);

    const action = button.dataset.action;
    if (action === "switch-monitoring") {
      mode = "monitoring";
      localStorage.setItem(modeKey, mode);
      if (token && user) render("dashboard");
      else showMonitoringLogin();
      return;
    }
    if (action === "logout") {
      clearMonitorAuth();
      showMonitoringLogin();
      return;
    }
    if (action === "refresh") return render(page);
    if (action === "clear-data" && mode === "static") {
      if (!window.confirm("Hapus semua data lokal MikroWatch dari browser ini?")) return;
      db = createEmptyDatabase();
      saveDatabase();
      showNotice("Semua data lokal telah dihapus.", "success");
      return render("dashboard");
    }
    if (action === "delete-router" && !window.confirm("Hapus router ini beserta data terkait?")) return;
    if (action === "simulate" && !window.confirm("Jalankan simulasi di backend?")) return;

    (async () => {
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
          showNotice(result.message, result.notification && !result.notification.sent ? "info" : "success");
        }
        await render(page);
      } catch (error) {
        showNotice(error.message);
      } finally {
        if (button.isConnected) button.disabled = false;
      }
    })();
  });

  try {
    if (mode === "static") {
      db = loadDatabase();
      render();
    } else if (token && user) {
      render();
    } else {
      showMonitoringLogin();
    }
  } catch (error) {
    root.innerHTML = `<main class="login-wrap"><section class="login-card"><h1>Data lokal tidak tersedia</h1><p>${esc(error.message || "Penyimpanan browser tidak dapat digunakan.")}</p><p>Periksa pengaturan penyimpanan browser, lalu muat ulang halaman.</p></section></main>`;
  }
})();
