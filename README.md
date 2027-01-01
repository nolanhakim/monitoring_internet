# NetMon Web

Sistem monitoring jaringan berbasis web (lihat `prd_netmon_web.md`): backend FastAPI + worker ICMP + SQLite + WebSocket, frontend Next.js 16 (App Router, Tailwind 4).

## Fitur

- **Dashboard (`/`)** — kartu KPI (total, online, offline, rata-rata latency) yang bisa diklik untuk memfilter status, filter grup dengan jumlah perangkat, daftar perangkat live lewat WebSocket, tambah/ubah/jeda/hapus perangkat.
- **Perangkat (`/devices`)** — tab **Perangkat | Grup | Topologi**:
  - Perangkat: kartu ringkasan (total, aktif, dijeda, DOWN), pencarian, filter status & grup (termasuk "Tanpa Grup"), menu aksi per baris.
  - Grup: ringkasan per grup, klik kartu grup untuk memfilter daftar perangkat.
  - Topologi: diagram bintang perangkat dengan legenda status.
- **Detail perangkat (`/devices/[id]`)** — grafik latency Chart.js dengan rentang 1h/24h/7d, riwayat online/offline (segmen durasi), riwayat insiden.
- **Insiden & Alert (`/incidents`)** — ringkasan total/berjalan/selesai, filter tab, pencarian perangkat/host, durasi insiden berjalan real-time, tampilan tabel di desktop dan kartu di mobile.
- **Notifikasi (`/notifications`)** — pengaturan bot Telegram (token & chat ID disimpan di tabel `settings` SQLite dan menimpa env; token tidak pernah dikirim balik ke client) plus tombol kirim pesan tes.
- **User (`/users`)** — kelola akun, penanda "Anda" dan "Admin", larangan hapus akun sendiri.
- **Feedback global** — toast sukses/gagal dan dialog konfirmasi (hapus, jeda/aktifkan, logout) dari `app/components/feedback.tsx`.
- Halaman error & 404 kustom (`app/error.tsx`, `app/not-found.tsx`).

## Cara kerja pengecekan

Backend menjalankan `ping` (subprocess) ke setiap perangkat aktif dari **mesin tempat backend berjalan**. Status berubah menjadi `DOWN` setelah gagal `fail_threshold` kali berturut-turut, dan menjadi `UP` lagi saat ping berhasil; transisi DOWN/UP membuka/menutup insiden dan mengirim notifikasi Telegram bila dikonfigurasi.

Artinya hanya host/AP yang **bisa dijangkau dari mesin backend** yang bisa dipantau. Karena itu respons perangkat menyertakan field `reachable` (`true` bila perangkat pernah tercatat ping `UP` di `ping_logs`), ditampilkan sebagai badge **Terjangkau** / **Tak terjangkau** di halaman Dashboard dan Perangkat.

## Menjalankan

### Backend

```powershell
cd backend
python -m pip install -r requirements.txt
Copy-Item .env.example .env   # isi ADMIN_PASSWORD, SESSION_SECRET, Telegram bila perlu
python -m uvicorn app.main:app --port 8000
```

Admin dibuat otomatis dari env saat start pertama (atau jalankan `python -m app.seed`).
Konfigurasi env dibaca dari `backend/.env` lalu `.env` di root proyek.

Variabel env yang didukung: `DB_PATH`, `SESSION_SECRET`, `ADMIN_USER`, `ADMIN_PASSWORD`, `FRONTEND_ORIGIN`, `TELEGRAM_BOT_TOKEN`, `TELEGRAM_CHAT_ID`, `POLL_CONCURRENCY`, `PING_TIMEOUT`, `RETENTION_DAYS`, `RETENTION_INTERVAL`, `COOKIE_SECURE`.

### Frontend

```powershell
npm install
npm run dev
```

Buka http://localhost:3000, login dengan `ADMIN_USER`/`ADMIN_PASSWORD`.
Backend default di `http://localhost:8000`; ubah lewat `NEXT_PUBLIC_BACKEND_URL` bila berbeda.

## Tes & build

```powershell
cd backend
python -m pytest

cd ..
npm run build
npx eslint app lib
```

## Struktur

- `backend/app/` — `main.py` (API), `poller.py` (worker ICMP), `db.py` (skema SQLite), `notifier.py` (Telegram), `config.py`, `seed.py`.
- `app/` — halaman Next.js per fitur di atas; komponen bersama di `app/components/` (`app-shell.tsx`, `feedback.tsx`, `reach-badge.tsx`).
- `lib/api.ts` — fetch wrapper, tipe data, helper waktu/WebSocket.
