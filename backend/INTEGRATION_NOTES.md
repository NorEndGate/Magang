# Catatan Integrasi Backend — Untuk Tim Frontend & Tim AI

Dokumen ini mencatat titik sambung (integration points) antara **Backend + SPK** dengan **Frontend** dan **Modul AI**. Diperbarui setiap hari pengembangan.

---

## 1. Titik Sambung untuk Tim Frontend

- **Base URL lokal**: `http://127.0.0.1:8080`
- **Prefix API**: `/api/v1`
- **Swagger / OpenAPI interaktif**: `http://127.0.0.1:8080/docs`
- **CORS**: sudah diizinkan untuk `http://localhost:5173`, `http://127.0.0.1:5173`, `http://localhost:3000`, `http://127.0.0.1:3000` (bisa ditambah lewat `CORS_ORIGINS` di `backend/.env`).
- **Format Standar Error API** (`backend/app/core/errors.py`):
  ```json
  {
    "error_code": "FORBIDDEN",
    "detail": "Pesan error yang siap ditampilkan ke UI",
    "errors": [
      { "field": "body.title", "message": "...", "type": "..." }
    ]
  }
  ```
  *(Key `errors` hanya muncul pada status `422 VALIDATION_ERROR`.)*
- **Data Demo Cepat untuk Uji UI**: jalankan `python -m app.scripts.seed_demo` dari folder `backend` untuk membuat 3 project (`IOT-MON`, `CCTV-AI`, `ERP-WH`) beserta 6 akun lintas-role (lihat tabel akun di `backend/README.md`).

### Autentikasi & Sesi (Hari 1)
- **Tidak ada halaman Register** (`D48`): akun dibuat oleh PM lewat `/api/v1/users`.
- `POST /api/v1/auth/login` → kirim `{ "email", "password" }`, terima:
  - `access_token` (JWT Bearer) → wajib dikirim di semua endpoint lain melalui header:
    ```http
    Authorization: Bearer <access_token>
    ```
  - `user` → memuat `is_pm_admin`, `must_change_password`, dan `projects[]` berisi `{ project_id, project_code, project_name, role, is_lead_resolver }`.
- `GET /api/v1/auth/me` → panggil saat app reload untuk menyinkronkan profil & daftar project user.
- `POST /api/v1/auth/change-password` → ganti password & reset flag `must_change_password`.

### Manajemen User, Project, SPK & Libur (Hari 1)
| Fitur UI | Endpoint | Siapa Boleh Akses |
|---|---|---|
| Kelola Akun User | `GET / POST /api/v1/users`, `GET / PATCH /api/v1/users/{id}` | PM Admin (`is_pm_admin`) |
| Daftar Project Saya | `GET /api/v1/projects` | Semua user login (otomatis terfilter sesuai membership) |
| Buat & Edit Project | `POST /api/v1/projects`, `PATCH /api/v1/projects/{id}` | PM Admin / Project PM |
| Detail Project (Kategori + Komponen + SPK) | `GET /api/v1/projects/{id}` | Anggota project tersebut |
| Kelola Anggota & Tunjuk Lead Resolver | `GET / POST /api/v1/projects/{id}/members`, `PATCH / DELETE /api/v1/projects/{id}/members/{user_id}` | Baca: anggota project; Ubah: Project PM |
| Kelola Kategori Masalah | `GET / POST /api/v1/projects/{id}/categories`, `PATCH /api/v1/projects/{id}/categories/{cat_id}` | Baca: anggota project; Ubah: Project PM |
| Kelola Komponen | `GET / POST /api/v1/projects/{id}/components`, `PATCH /api/v1/projects/{id}/components/{comp_id}` | Baca: anggota project; Ubah: Project PM |
| Konfigurasi Bobot & Ambang SPK | `GET / PUT /api/v1/projects/{id}/spk-config` | Baca: anggota project; Ubah: Project PM |
| Kalender Hari Libur Nasional | `GET /api/v1/holidays?year=2026`, `POST / DELETE /api/v1/holidays` | Baca: semua user login (untuk disable tanggal di datepicker); Ubah: PM Admin |

> **Catatan RBAC**: Frontend boleh menyembunyikan tombol berdasarkan `user.is_pm_admin`, `my_role`, dan `my_is_lead_resolver`, tetapi otorisasi final **selalu ditegakkan oleh Backend** (`403 Forbidden` jika tidak berhak).

### Core Ticketing, Lampiran & Workflow (Hari 2)
Semua endpoint berada di bawah `/api/v1/projects/{project_id}/tickets`:

| Fitur UI | Endpoint | Catatan / Siapa Boleh Akses |
|---|---|---|
| Form Buat Tiket | `POST /tickets` | Semua anggota project; field wajib: `title`, `description`, `impacted_people`, `impacted_component_text`; opsional: `steps_tried`, `proposed_deadline` (`YYYY-MM-DD`), `category_id`, `component_id` |
| Daftar, Cari & Filter Tiket | `GET /tickets?search=&status=&category_id=&priority=&assigned_resolver_id=&is_overdue=&has_pending_cancellation=` | Otomatis terfilter: Requester hanya tiket sendiri (`D09`); Resolver & PM semua tiket project (`D08`) |
| Detail Tiket Lengkap | `GET /tickets/{ticket_id}` | Mengembalikan isi tiket + `assignments`, `comments`, `attachments`, `status_histories`, `cancellation_requests` |
| Triage / Review Atribut Tiket | `PATCH /tickets/{ticket_id}` | Resolver/PM; set `category_id`, `component_id`, `verified_urgency` (1–4), `estimated_days_min/max`, `final_deadline` (menolak weekend/libur `D43`), `final_priority` |
| Tugaskan 1 Resolver Utama | `POST /tickets/{ticket_id}/assign` | Hanya **Lead Resolver** atau **PM** (`D02, D07, D10`); target wajib member ber-role `resolver` |
| Ubah Status Tiket | `POST /tickets/{ticket_id}/status` | `open -> in_progress` (wajib ada Resolver & `final_deadline` `D20`), `in_progress <-> pending` (wajib `note`), `in_progress -> resolved` (wajib `resolution_note`), `resolved -> closed` / reopen `resolved -> in_progress` (hanya PM `D11`) |
| Komentar Kolaborasi | `GET / POST /tickets/{ticket_id}/comments` | PM & seluruh Resolver di project + Requester pemilik tiket (`D10`) |
| Lampiran Bukti Gambar | `GET / POST /tickets/{ticket_id}/attachments`, `GET .../attachments/{att_id}/download` | Kirim `multipart/form-data` dengan field `file` (PNG/JPEG/WEBP, maks 5 MB); download mewajibkan header `Authorization: Bearer` |
| Pembatalan Tiket | `POST /tickets/{ticket_id}/cancel` | Jika `open` → langsung `cancelled`; jika `in_progress`/`pending` → flag `has_pending_cancellation=true` tanpa mengubah status (`D06, D12`) |
| Review Pembatalan (PM) | `POST /tickets/{ticket_id}/cancellation-requests/{req_id}/review` | Khusus PM: `{ "decision": "approved" \| "rejected", "review_note": "..." }` |

### SPK TOPSIS Prioritas & Verifikasi Manual (Hari 3)
Semua endpoint berada di bawah `/api/v1/projects/{project_id}/spk`:

| Fitur UI | Endpoint | Catatan / Siapa Boleh Akses |
|---|---|---|
| Finalisasi Review & Hitung SPK | `POST /spk/tickets/{ticket_id}/finalize` | Resolver/PM; set `verified_urgency` (1–4), `final_deadline` (hari kerja `D43`), `estimated_days_max` (`D44`), opsional `final_priority_override` + `override_reason` (`D21`). Menghitung TOPSIS sekali, menyimpan snapshot di `spk_decisions`, dan mengunci urgensi + deadline (`D24, D29`) |
| Detail Snapshot SPK Tiket | `GET /spk/tickets/{ticket_id}/decision` | Anggota project (sesuai visibilitas tiket `D08/D09`); menampilkan bobot, ambang, skor, rank, prioritas final, dan breakdown langkah TOPSIS |
| Tabel Ranking Antrean TOPSIS | `GET /spk/ranking?as_of_date=YYYY-MM-DD` | Resolver/PM; mengembalikan ranking live seluruh tiket aktif project beserta matriks $X, R, Y, A^+, A^-, D^+, D^-, V$ |
| Simulator TOPSIS (Uji Manual) | `POST /spk/simulate` | Resolver/PM; hitung TOPSIS tanpa menyimpan ke DB untuk membandingkan langsung dengan Excel/hitungan manual (`D39, D72`) |

> **3 Kriteria TOPSIS & Arah Penilaian**:
> 1. `urgency` (**benefit**, skala 1–4): makin tinggi = makin prioritas
> 2. `workdays_to_deadline` (**cost**, jumlah hari kerja Senin–Jumat minus libur nasional pada `(reference_date, final_deadline]`): makin sedikit = makin prioritas
> 3. `max_estimated_days` (**benefit**, nilai maksimum rentang estimasi durasi `D44`): makin lama = makin prioritas
>
> **Pemetaan Label Prioritas**: `score < threshold_medium` → `low`, `threshold_medium <= score < threshold_high` → `medium`, `score >= threshold_high` → `high` (default: `0.40` dan `0.70`, dapat dikonfigurasi PM per project).

### Panel AI, Notifikasi Overdue, & Dashboard (Hari 4)
| Fitur UI | Endpoint | Catatan / Siapa Boleh Akses |
|---|---|---|
| Lihat Rekomendasi AI Tiket | `GET /api/v1/projects/{project_id}/tickets/{ticket_id}/ai-analysis` | Anggota project (sesuai visibilitas tiket); cek `ai_available` dan `latest.status` (`success` / `unavailable` / `failed`) |
| Jalankan / Retry Analisis AI | `POST /api/v1/projects/{project_id}/tickets/{ticket_id}/ai-analysis/run` | Tombol "Coba Lagi" bila AI sebelumnya gagal/belum tersedia; tidak menggandakan tiket |
| Tandai Hasil AI Diverifikasi | `POST /api/v1/projects/{project_id}/tickets/{ticket_id}/ai-analysis/{analysis_id}/review` | Resolver/PM; mencatat `reviewed_by`, `reviewed_at`, `review_note` |
| Evaluasi Overdue Project | `POST /api/v1/projects/{project_id}/overdue/evaluate?as_of_date=YYYY-MM-DD` | PM; menandai `is_overdue=true` untuk tiket lewat `23:59` tanggal deadline tanpa mengubah prioritas (`D31, D32`) |
| Daftar & Baca Notifikasi PM | `GET /api/v1/notifications?unread_only=true`, `POST /api/v1/notifications/{id}/read`, `POST /api/v1/notifications/read-all` | User login (PM menerima notifikasi `ticket_overdue`) |
| Dashboard Lintas Project | `GET /api/v1/dashboard/summary` | Semua user login; agregasi langsung dari DB sesuai scope role (`D33, D34`) |
| Dashboard 1 Project | `GET /api/v1/projects/{project_id}/dashboard` | Anggota project (Requester otomatis hanya melihat statistik tiketnya sendiri) |

---

## 2. Titik Sambung untuk Tim AI

- **Prinsip keamanan (`D40, D46`)**: Modul AI **tidak pernah dipanggil dari Frontend**. Semua pemanggilan AI dilakukan lewat Backend agar API key & penyaringan data tetap terkendali.
- **Konfigurasi environment**: Variabel `AI_ENABLED` dan `AI_TIMEOUT_SECONDS` sudah disiapkan di `backend/app/config.py` dan `backend/.env.example`.
- **Konteks Project Terisolasi (Hari 1 — siap dilihat sekarang)**:
  - Fungsi: `build_project_ai_context(project)` di `backend/app/routers/projects.py`
  - Endpoint preview: `GET /api/v1/projects/{project_id}/ai-context`
  - Schema response (`ProjectAiContextResponse` di `backend/app/schemas/project.py`):
    ```json
    {
      "project_id": 1,
      "project_code": "IOT-MON",
      "project_name": "IoT Monitoring",
      "description": "...",
      "ai_context": "Konteks teknis khusus project ini saja...",
      "categories": [
        {
          "name": "Hardware",
          "description": "...",
          "default_estimated_days": 3.0,
          "is_fallback": false
        },
        {
          "name": "Lainnya",
          "description": "...",
          "default_estimated_days": null,
          "is_fallback": true
        }
      ],
      "components": [
        { "name": "Sensor GPS", "description": "..." }
      ]
    }
    ```
- **Sambungan Adapter & Validator AI (Hari 4 — SUDAH SIAP PAKAI)**:
  - File titik sambung tunggal: `backend/app/services/ai_adapter.py`.
  - **Opsi A — HTTP Service terpisah**: set di `backend/.env`:
    ```env
    AI_ENABLED=true
    AI_SERVICE_URL=http://127.0.0.1:9000/analyze
    AI_API_KEY=<opsional>
    AI_TIMEOUT_SECONDS=15.0
    ```
    Backend akan mengirim `POST` berisi payload dari `build_minimized_ai_payload()` (hanya teks 1 project yang sudah disamarkan kredensialnya; tanpa lampiran gambar `D16, D18, D40`).
  - **Opsi B — Modul Python lokal**: buat subclass `BaseAiProvider` dengan 1 method `analyze(self, payload: dict) -> dict` dan daftarkan lewat `register_ai_provider(...)`.
  - **Endpoint uji validator JSON**: `POST /api/v1/projects/{project_id}/tickets/{ticket_id}/ai-analysis/ingest` dapat dipakai tim AI untuk mengetes langsung output JSON model AI terhadap aturan validasi backend.
  - **Format JSON Output AI yang wajib dikembalikan** (`AiStructuredOutputInput` di `backend/app/schemas/ai_dashboard.py`):
    ```json
    {
      "suggested_category_name": "Integrasi Hardware-Software",
      "suggested_new_category": null,
      "suggested_component_name": "Sensor GPS",
      "summary": "Data sensor terbaca di perangkat tetapi belum tampil di dashboard.",
      "clarification_questions": [
        "Apakah gateway masih terhubung ke broker MQTT?"
      ],
      "suggested_urgency": 3,
      "estimated_days_min": 1.0,
      "estimated_days_max": 3.0,
      "estimation_rationale": "Berdasarkan referensi durasi kategori Integrasi Hardware-Software.",
      "estimation_uncertainty": "Belum ada log error dari server backend."
    }
    ```
  - **Aturan Fallback & Kategori (`D15`)**:
    - Bila `suggested_category_name` tidak ada di kategori aktif project, backend otomatis memetakannya ke kategori fallback **`Lainnya`** dan menyimpan usulan baru di `suggested_new_category` **tanpa membuat kategori baru otomatis**.
    - Bila AI timeout, error, atau mengembalikan JSON tidak valid, backend menyimpan status `failed`/`unavailable` di `ai_analyses` dan tiket tetap berjalan normal.
