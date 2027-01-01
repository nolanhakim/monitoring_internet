# Product Requirements Document (PRD): NetMon Web

| Atribut | Detail |
| :--- | :--- |
| **Nama Produk** | NetMon Web (Sistem Monitoring Jaringan Berbasis Web) |
| **Versi Dokumen** | 1.0 (MVP) |
| **Target Pengguna** | Admin jaringan, teknisi NOC/IT support, pengelola RT/RW Net, atau lab kampus |
| **Status** | Draft |
| **Tanggal** | 1 Januari 2027 |

---

## 1. Latar Belakang & Tujuan

### Masalah
* Gangguan perangkat jaringan (router mati, *link* putus, *latency* melonjak) sering baru diketahui setelah pengguna melapor.
* Pengecekan manual satu per satu lewat *ping*/terminal tidak efisien saat jumlah perangkat bertambah.
* Data historis *uptime* dan *latency* tidak tercatat untuk kebutuhan evaluasi kualitas jaringan.

### Tujuan Produk
* Memberikan visibilitas status jaringan secara **real-time** melalui browser.
* Mengurangi waktu deteksi gangguan (*Mean Time to Detect* / MTTD) dengan notifikasi otomatis.
* Menyediakan riwayat metrik (*latency* & *uptime*) untuk analisis gangguan berulang.

---

## 2. Ruang Lingkup (Scope)

### Termasuk dalam MVP (In-Scope)
* Manajemen daftar perangkat (CRUD: tambah, lihat, ubah, hapus target).
* *Background polling* asinkron menggunakan **ICMP Ping** (dengan *threshold* gagal berturut-turut untuk mencegah *false positive*).
* Dashboard web *real-time* menggunakan WebSocket.
* Penyimpanan log historis *ping* dan grafik *latency* per perangkat.
* Notifikasi perubahan status (`UP` → `DOWN` dan `DOWN` → `UP`) ke **Telegram**.
* Autentikasi login admin sederhana.

### Di Luar MVP (Out-of-Scope / Fase Berikutnya)
* *Polling* SNMP (trafik *interface*, CPU/RAM router) dan integrasi RouterOS API.
* Multi-tenant / manajemen peran berlapis (RBAC kompleks).
* Aplikasi mobile native (Android/iOS).
* *Auto-discovery* perangkat jaringan secara otomatis.

---

## 3. Kebutuhan Fungsional (Functional Requirements)

| ID | Fitur | Deskripsi | Prioritas |
| :--- | :--- | :--- | :--- |
| **FR-01** | Autentikasi Admin | Pengguna wajib login dengan username/password sebelum mengakses dashboard atau API. | Tinggi |
| **FR-02** | Manajemen Target | Admin dapat menambah, mengedit, menonaktifkan, atau menghapus perangkat (nama, IP/domain, interval cek, kategori). | Tinggi |
| **FR-03** | Worker Polling | Sistem menjalankan pengecekan ICMP secara paralel sesuai interval (default 5–30 detik) tanpa memblokir API. | Tinggi |
| **FR-04** | Anti False Positive | Status berubah menjadi `DOWN` hanya setelah gagal berturut-turut sesuai *threshold* (default 2–3 kali). | Tinggi |
| **FR-05** | Real-Time Dashboard | Menampilkan daftar perangkat, status (`UP`/`DOWN`/`UNKNOWN`), *latency* terakhir, dan waktu cek terakhir yang ter-update otomatis via WebSocket. | Tinggi |
| **FR-06** | Ringkasan Statistik | Menampilkan total perangkat, jumlah `UP`, jumlah `DOWN`, dan rata-rata *latency*. | Sedang |
| **FR-07** | Grafik & Riwayat Log | Halaman detail perangkat menampilkan grafik *latency* (1 jam, 24 jam, 7 hari) dan tabel riwayat insiden. | Sedang |
| **FR-08** | Notifikasi Telegram | Mengirim pesan otomatis ke Telegram Bot saat status berubah, lengkap dengan nama perangkat, IP, waktu kejadian, dan durasi *downtime* saat pulih. | Tinggi |
| **FR-09** | Retensi Data | Tugas pembersihan otomatis menghapus log mentah yang lebih tua dari masa retensi (default 30 hari). | Rendah |

---

## 4. Kebutuhan Non-Fungsional (Non-Functional Requirements)

* **Performa:** Mampu memantau minimal **100 host** dengan interval 10 detik pada server spesifikasi rendah (1 vCPU, 1 GB RAM).
* **Keandalan:** Worker *polling* harus tetap berjalan dan pulih otomatis jika salah satu target mengalami *timeout* atau error DNS.
* **Keamanan:**
  * Password disimpan dalam bentuk *hash* (bcrypt/Argon2).
  * Validasi input IP/hostname (regex) dan pemanggilan perintah *ping* melalui argumen *list* tanpa *shell* untuk mencegah *command injection*.
  * Sesi login disimpan pada cookie `HttpOnly` + `SameSite=Lax`; endpoint API dan WebSocket (`/ws`) wajib terautentikasi.
  * Token Telegram Bot, secret sesi, dan kredensial admin awal disimpan melalui *environment variable* (`.env`).
* **Kompatibilitas:** Dashboard responsif dan dapat dibuka di browser desktop maupun mobile (Chrome, Firefox, Safari, Edge).

---

## 5. Arsitektur & Model Data Ringkas

### Komponen Sistem
* **Backend, Worker & WebSocket:** Python (FastAPI + `asyncio` + `aiosqlite`/PostgreSQL). Worker *polling* berjalan sebagai background task di proses FastAPI yang sama, sehingga *broadcast* WebSocket cukup lewat antrean *in-memory*.
* **Polling ICMP:** subprocess `ping` sistem operasi dengan argumen *list* tanpa *shell* (tidak butuh hak *raw socket*); flag Windows/Linux ditangani terpisah. Konkurensi dibatasi `Semaphore` (default 20).
* **Komunikasi Real-Time:** WebSocket (`/ws`), autentikasi memakai cookie sesi.
* **Frontend:** Next.js 16 (React 19 + Tailwind CSS 4) terpisah di folder `app/`, grafik memakai Chart.js. Mengakses REST & WebSocket backend lewat env `NEXT_PUBLIC_BACKEND_URL`; CORS backend dibatasi ke origin frontend.
* **Notifikasi:** Telegram Bot API via HTTP POST (`httpx` async, retry terbatas, tidak memblokir worker).
* **Auth:** cookie sesi `HttpOnly` bertanda tangan `SESSION_SECRET`; user admin pertama di-*seed* dari env (`ADMIN_USER`, `ADMIN_PASSWORD`).
* **Deploy:** produksi sebaiknya di belakang *reverse proxy* satu domain agar cookie sesi tidak bermasalah lintas origin.

### Entitas Database Utama
* `users`: `id`, `username`, `password_hash`, `created_at`
* `devices`: `id`, `name`, `host` (unik), `group_name`, `poll_interval`, `fail_threshold`, `is_active`, `status`, `latency_ms`, `last_checked`, `created_at`
* `ping_logs`: `id`, `device_id`, `status`, `latency_ms`, `checked_at` — index `(device_id, checked_at)` dan `(checked_at)`
* `incidents`: `id`, `device_id`, `started_at`, `resolved_at`, `duration_sec` (durasi dihitung dari selisih waktu)

Catatan perilaku:
* Saat aplikasi *restart*, insiden dengan `resolved_at IS NULL` dibaca ulang sebagai status `DOWN` agar durasi *downtime* tetap benar.
* Grafik 1 jam / 24 jam / 7 hari di-*bucket* di query SQL (bukan menarik semua baris mentah).
* Retensi (FR-09) berjalan harian dan menghapus per batch agar tidak mengunci SQLite; waktu disimpan dalam UTC.

---

## 6. Metrik Keberhasilan (Success Metrics)

* **Akurasi Deteksi:** Tidak lebih dari 2% *false positive alert* dalam penggunaan normal 7 hari.
* **Kecepatan Notifikasi:** *Alert* Telegram diterima kurang dari 10 detik setelah *threshold* kegagalan terpenuhi.
* **Stabilitas Dashboard:** Pembaruan status tampil di layar tanpa perlu *refresh* manual.

---

## 7. Roadmap Implementasi

1. **Fase 1 (MVP Inti):** Auth, CRUD perangkat, *polling* ICMP paralel, dashboard WebSocket.
2. **Fase 2 (Observabilitas & Alert):** Tabel `incidents`, grafik *latency* Chart.js, notifikasi Telegram.
3. **Fase 3 (Ekspansi Jaringan):** Cek TCP/HTTP port, *polling* SNMP (CPU/RAM/trafik *interface*), dan ekspor laporan PDF/CSV.