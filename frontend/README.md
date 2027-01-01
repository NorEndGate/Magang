# Axioma Ticketing Frontend (React + TypeScript + Vite)

Antarmuka web MVP untuk **Sistem Ticketing Multi-Project Berbantuan AI & SPK TOPSIS** — **PT Axioma Technology Indonesia**.

Frontend ini terhubung penuh ke kontrak REST API di [backend/INTEGRATION_NOTES.md](../backend/INTEGRATION_NOTES.md) tanpa mengubah kode backend apa pun.

## 1. Tech Stack
- **React 19 + TypeScript + Vite**
- **Tailwind CSS v4**
- **React Router v7**
- **TanStack Query v5**
- **Lucide React**

## 2. Menjalankan di Lokal

Pastikan **Backend FastAPI** sudah berjalan di `http://127.0.0.1:8080` (lihat panduan di [backend/README.md](../backend/README.md)).

```bash
cd frontend
cp .env.example .env
npm install
npm run dev
```

Aplikasi akan aktif di **`http://127.0.0.1:5173`** (CORS backend sudah mengizinkan `localhost:5173` dan `127.0.0.1:5173`).

### Script Tersedia
| Perintah | Fungsi |
|---|---|
| `npm run dev` | Jalankan dev server lokal di port `5173` |
| `npm run typecheck` | Verifikasi tipe TypeScript (`tsconfig.app.json` & `tsconfig.node.json`) |
| `npm run build` | Build produksi ke folder `dist/` |
| `npm run preview` | Pratinjau hasil build produksi secara lokal |

## 3. Cakupan Fitur Sesuai Perencanaan (D01–D76)

1. **Autentikasi & RBAC Multi-Project (`D01, D02, D07, D48`)**
   - Login Bearer JWT tanpa halaman registrasi mandiri (`D48`), sinkronisasi sesi `/auth/me`, ganti password (`/auth/change-password`) dengan banner `must_change_password`, dan **Project Switcher** adaptif per role.
2. **Administrasi PM & Pengaturan Project (`D03, D13, D14, D15, D18, D28, D30, D43`)**
   - Manajemen akun pengguna, kalender hari libur nasional, daftar project, anggota & penunjukan **Lead Resolver**, kategori masalah (proteksi fallback `Lainnya`), komponen project, pratinjau konteks AI terisolasi, dan konfigurasi bobot/ambang SPK TOPSIS.
3. **Core Ticketing & Workflow (`D04–D12, D16, D17, D20`)**
   - Form buat tiket + unggah lampiran bukti gambar (PNG/JPEG/WEBP ≤ 5 MB, tidak dikirim ke AI), pencarian & filter tiket lengkap, pratinjau/unduh lampiran aman dengan header `Authorization: Bearer`, komentar kolaborasi, penugasan 1 Resolver utama, transisi status (`Open → In Progress ↔ Pending → Resolved → Closed` / Reopen), serta pembatalan langsung (`Open`) dan ajuan pembatalan + review PM (`In Progress/Pending`).
4. **Panel AI Kontekstual & SPK TOPSIS (`D15, D19, D21–D29, D39, D43, D44, D72`)**
   - Panel rekomendasi AI tahan gagal (fallback pesan + tombol **Coba Analisis Lagi** tanpa menggandakan tiket + tombol verifikasi manusia + pre-fill ke form SPK).
   - Finalisasi & penguncian SPK (`verified_urgency` + `final_deadline` hari kerja) dengan snapshot keputusan dan opsi override manusia wajib alasan.
   - Halaman **Ranking Antrean Live** (matriks $X, R, Y, A^+, A^-, D^+, D^-, V_i$) dan **Simulator TOPSIS Uji Manual** (tanpa menyimpan ke DB).
5. **Dashboard & Notifikasi Overdue PM (`D31–D34`)**
   - Dashboard lintas project & per project berbasis agregasi database (KPI, distribusi status, donut prioritas, distribusi kategori, rata-rata waktu penyelesaian).
   - Pusat notifikasi PM (filter unread, tandai baca satuan/semua) dan tombol **Evaluasi Overdue Project**.

## 4. Akun Demo Lokal (`seed_demo`)

Jika database backend diisi menggunakan `python -m app.scripts.seed_demo`:

| Peran | Email | Password |
|---|---|---|
| PM Admin | `pm@axioma.local` | `AxiomaPM123!` |
| Lead Resolver (`IOT-MON`) | `lead.iot@axioma.local` | `AxiomaDemo123!` |
| Resolver A | `resolver.a@axioma.local` | `AxiomaDemo123!` |
| Requester A | `requester.a@axioma.local` | `AxiomaDemo123!` |
