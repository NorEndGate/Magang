# Axioma Ticketing API (Backend + SPK TOPSIS)

Backend REST API & Sistem Pendukung Keputusan (SPK) metode **TOPSIS** berbasis **FastAPI**, **SQLAlchemy 2.0**, **Alembic**, dan **PostgreSQL** untuk sistem ticketing multi-project PT Axioma Technology Indonesia.

## 1. Menyiapkan Environment

Jalankan dari folder `backend`:

```powershell
py -m venv .venv
.\.venv\Scripts\Activate.ps1
Copy-Item .env.example .env
python -m pip install -e ".[dev]"
```

Sesuaikan `DATABASE_URL` di `backend/.env` dengan PostgreSQL lokalmu (atau jalankan container PostgreSQL dengan `docker compose up -d db`).

## 2. Migrasi Database & Seed Data

```powershell
# Terapkan seluruh migrasi (0001 s.d. 0004)
python -m alembic upgrade head

# Opsi A: Buat akun PM pertama saja
python -m app.scripts.seed_pm

# Opsi B: Isi data demo lengkap (3 project, 6 akun lintas-role, hari libur, tiket, SPK, AI fixture)
python -m app.scripts.seed_demo
```

### Akun Default Demo (`seed_demo`)
| Role | Email | Password |
|---|---|---|
| PM / Service Desk Coordinator | `pm@axioma.local` | `AxiomaPM123!` |
| Lead Resolver (`IOT-MON`), Resolver (`CCTV-AI`) | `lead.iot@axioma.local` | `AxiomaDemo123!` |
| Resolver (`IOT-MON`), Lead Resolver (`ERP-WH`) | `resolver.a@axioma.local` | `AxiomaDemo123!` |
| Resolver (`IOT-MON`), Lead Resolver (`CCTV-AI`) | `resolver.b@axioma.local` | `AxiomaDemo123!` |
| Requester (`IOT-MON`, `CCTV-AI`) | `requester.a@axioma.local` | `AxiomaDemo123!` |
| Requester (`IOT-MON`, `ERP-WH`) | `requester.b@axioma.local` | `AxiomaDemo123!` |

## 3. Menjalankan Server (Port 8080)

```powershell
python -m uvicorn app.main:app --host 127.0.0.1 --port 8080 --reload
```

- **Base URL**: `http://127.0.0.1:8080/api/v1`
- **Swagger / OpenAPI interaktif**: `http://127.0.0.1:8080/docs`

## 4. Menjalankan Automated Test Suite

```powershell
python -m pytest -v
```

## 5. Panduan Integrasi Frontend & AI

Lihat [INTEGRATION_NOTES.md](INTEGRATION_NOTES.md) untuk kontrak lengkap:
- Header autentikasi Bearer JWT, CORS, dan format standar error API (`error_code`, `detail`, `errors`).
- Daftar lengkap seluruh endpoint Backend (Auth, Users, Projects, Ticketing, Attachments, Workflow, SPK TOPSIS, AI Analysis, Overdue/Notifications, Dashboard, Holidays).
- Titik sambung modul AI (`app/services/ai_adapter.py`) — mendukung HTTP Service maupun Python Local Provider dengan fallback otomatis dan validasi JSON ketat.

## 6. Ringkasan SPK TOPSIS

TOPSIS meranking tiket dalam antrean menggunakan normalisasi vektor pada 3 kriteria:
1. `urgency` (**benefit**, skala 1–4)
2. `workdays_to_deadline` (**cost**, sisa hari kerja Senin–Jumat dikurangi tabel `holidays`)
3. `max_estimated_days` (**benefit**, nilai maksimum rentang estimasi durasi)

Bobot kriteria dan ambang label `low / medium / high` dikonfigurasi oleh PM per project (`PUT /api/v1/projects/{project_id}/spk-config`). Untuk pembuktian manual / Excel, gunakan endpoint `POST /api/v1/projects/{project_id}/spk/simulate` atau `GET /api/v1/projects/{project_id}/spk/ranking` yang mengembalikan seluruh angka antara ($D_j, R_{ij}, Y_{ij}, A^+, A^-, D^+, D^-, V_i$).
