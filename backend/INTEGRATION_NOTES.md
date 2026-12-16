# Catatan Integrasi Backend — Untuk Tim Frontend & Tim AI

Dokumen ini mencatat titik sambung (integration points) antara **Backend + SPK** dengan **Frontend** dan **Modul AI**. Diperbarui setiap hari pengembangan.

---

## 1. Titik Sambung untuk Tim Frontend

- **Base URL lokal**: `http://127.0.0.1:8080`
- **Prefix API**: `/api/v1`
- **Swagger / OpenAPI interaktif**: `http://127.0.0.1:8080/docs`
- **CORS**: sudah diizinkan untuk `http://localhost:5173`, `http://127.0.0.1:5173`, `http://localhost:3000`, `http://127.0.0.1:3000` (bisa ditambah lewat `CORS_ORIGINS` di `backend/.env`).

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
- **Rencana sambungan berikutnya (Hari 4)**:
  - Backend akan menyediakan interface adapter AI (`app/services/ai_adapter.py`) + validator output JSON + tabel `ai_analyses` + endpoint retry, sehingga tim AI cukup menyambungkan fungsi/client pemanggil model AI tanpa perlu mengubah logika ticketing atau SPK.
  - Gambar lampiran tiket **tidak** akan dikirim ke modul AI (`D16`).
