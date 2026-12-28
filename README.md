# MikroWatch Pro
Aplikasi monitoring gangguan MikroTik dengan Flask + MySQL + RouterOS REST API.

## Instalasi Windows
1. Pastikan XAMPP MySQL aktif.
2. Import `sql/schema.sql` ke phpMyAdmin.
3. Salin `.env.example` menjadi `.env`.
4. Isi `FLASK_SECRET_KEY` dan `FERNET_KEY`.
5. `python -m venv .venv`
6. `.venv\Scripts\activate`
7. `pip install -r requirements.txt`
8. `python run.py`
9. Buka `http://127.0.0.1:5000`.
10. Dari perangkat satu LAN: `http://IP-PC-SERVER:5000`.

RouterOS 7 diperlukan untuk REST API. Buat user monitoring khusus dan pastikan policy REST API sesuai kebutuhan. Jangan expose REST API MikroTik ke internet tanpa VPN/firewall.

## Deploy ke Railway
1. Push proyek ke repository GitHub, lalu buat project Railway dari repository tersebut. Railway akan menginstal dependensi dari `requirements.txt` dan menjalankan perintah pada `Procfile`.
2. Tambahkan layanan MySQL di Railway. Atur variabel pada layanan aplikasi: `FLASK_SECRET_KEY`, `FERNET_KEY`, `MYSQL_HOST`, `MYSQL_PORT`, `MYSQL_USER`, `MYSQL_PASSWORD`, dan `MYSQL_DATABASE`. Untuk variabel MySQL, gunakan nilai atau variable reference dari layanan MySQL Railway. Tambahkan `ALLOWED_ORIGINS=https://setiahaka83-svg.github.io` supaya frontend GitHub Pages dapat mengakses API.
3. Isi `FLASK_SECRET_KEY` dengan nilai acak yang kuat dan `FERNET_KEY` dengan kunci Fernet yang valid. Keduanya harus disimpan sebagai Railway Variables, bukan di repository. Pertahankan `FERNET_KEY` yang sama setelah aplikasi berjalan agar kredensial router tersimpan tetap dapat dibuka.
4. Buat tabel database dengan `sql/schema.sql` pada database Railway yang digunakan aplikasi. Pastikan nama database pada `MYSQL_DATABASE` sama dengan database target; sesuaikan perintah `CREATE DATABASE`/`USE` di file SQL bila nama database Railway berbeda. Setelah itu buat akun admin dari terminal yang sudah terhubung ke project Railway dengan `railway run flask --app run:app create-admin`.
5. Untuk notifikasi WhatsApp, atur `FONNTE_TOKEN` dan `WHATSAPP_NUMBER` sebagai variabel opsional.
6. Deploy, lalu cek log Railway jika aplikasi gagal tersambung ke database.

Railway meng-host backend Flask, bukan menjadikannya situs statis seperti GitHub Pages. Aplikasi juga harus dapat menjangkau alamat dan port RouterOS yang disimpan di database. Router dalam jaringan lokal biasanya tidak dapat dijangkau langsung dari Railway; gunakan konektivitas privat/VPN yang aman dan jangan expose REST API MikroTik ke internet.

## Deploy frontend statis ke GitHub Pages
Frontend tanpa template server ada di `docs/`. Di repository GitHub buka **Settings → Pages**, pilih **Deploy from a branch**, branch `main`, folder `/docs`, lalu simpan. Setelah Railway memberikan URL publik backend, isi `apiBaseUrl` di `docs/config.js` (contoh: `https://nama-aplikasi.up.railway.app` tanpa `/api/v1`), commit dan push perubahan itu. API menerima origin yang terdaftar persis di `ALLOWED_ORIGINS`; sesuaikan nilainya bila domain GitHub Pages berubah.

Frontend memakai API `/api/v1` dan token Bearer berjangka (default 8 jam) yang disimpan hanya di sesi tab browser. Token ditandatangani dengan `FLASK_SECRET_KEY`, jadi jangan gunakan nilai contoh atau ganti key sembarangan setelah deploy. API mencakup login, dashboard, router, interface, insiden, simulasi, dan notifikasi WhatsApp. Akun dibuat terpisah memakai perintah `create-admin`; schema tidak membuat akun/password default.
