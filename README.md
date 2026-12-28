# MikroWatch Pro
Aplikasi pengelolaan dan monitoring MikroTik. Frontend GitHub Pages mendukung mode Statis dan mode Monitoring melalui backend Flask/MySQL terpisah.

## Mode GitHub Pages
Folder `docs/` adalah frontend HTML/CSS/JavaScript statis.

- **Statis:** data yang dimasukkan manual disimpan di `localStorage` browser tersebut. Tidak ada data contoh yang diisi. Data tidak dibagikan antarperangkat dan tidak ada koneksi ke SQL, RouterOS, atau WhatsApp.
- **Monitoring:** pilih mode ini, masukkan URL backend Flask, lalu login dengan akun database. Data ditangani API Flask/MySQL; halaman Interfaces dan tombol Tes koneksi menghubungi RouterOS melalui backend.
- Kedua mode tidak menyinkronkan data satu sama lain. Jangan masukkan kredensial router dalam mode Statis.
- Pemantauan periodik di latar belakang tidak disediakan; mode Monitoring menampilkan data yang tersimpan dan menyediakan aksi refresh/tes/sinkronisasi.

Untuk menerbitkan frontend, buka **Settings → Pages** pada repository GitHub, pilih **Deploy from a branch**, branch `main`, folder `/docs`, lalu simpan. Data statis tetap hanya tersedia di browser/perangkat tempat data dimasukkan.

## Backend Flask/MySQL lokal
1. Pastikan MySQL aktif dan jalankan `sql/schema.sql`.
2. Salin `.env.example` menjadi `.env`; isi `FLASK_SECRET_KEY`, `FERNET_KEY`, dan variabel MySQL.
3. Buat akun administrator dengan `flask --app run:app create-admin`.
4. Instal dependensi: `pip install -r requirements.txt`, lalu jalankan `python run.py`.
5. RouterOS 7 diperlukan untuk REST API. Jangan expose REST API MikroTik ke internet tanpa VPN/firewall.

## Deploy backend ke Railway (opsional, untuk mode Monitoring)
1. Buat project Railway dari repository ini dan tambahkan layanan MySQL.
2. Atur `FLASK_SECRET_KEY`, `FERNET_KEY`, `MYSQL_HOST`, `MYSQL_PORT`, `MYSQL_USER`, `MYSQL_PASSWORD`, dan `MYSQL_DATABASE` sebagai Railway Variables. Gunakan variable reference dari layanan MySQL.
3. Jika `ALLOWED_ORIGINS` tidak diatur, backend mengizinkan origin Pages proyek ini: `https://setiahaka83-svg.github.io`. Untuk domain Pages khusus, atur `ALLOWED_ORIGINS` ke origin tersebut.
4. Jalankan `sql/schema.sql` pada database Railway. Jika nama database berbeda dari `mikrowatch`, sesuaikan perintah `CREATE DATABASE`/`USE`.
5. Dari terminal yang terhubung ke project Railway, buat admin dengan `railway run flask --app run:app create-admin`.
6. URL backend dimasukkan di layar login mode Monitoring. Jangan simpan kunci atau password pada file statis.

Railway umumnya tidak dapat menjangkau router di LAN lokal. Monitoring router dari Railway memerlukan konektivitas jaringan privat/VPN yang aman.
