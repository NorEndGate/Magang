# Axioma Ticketing API

Backend REST API & SPK TOPSIS berbasis FastAPI dan PostgreSQL.

## Menyiapkan environment

Jalankan dari folder `backend`:

```powershell
py -m venv .venv
.\.venv\Scripts\Activate.ps1
Copy-Item .env.example .env
python -m pip install -e ".[dev]"
```

## Menjalankan PostgreSQL

```powershell
docker compose up -d db
```

*(Atau gunakan PostgreSQL lokal yang sesuai dengan `DATABASE_URL` pada `backend/.env`.)*

## Migrasi database & akun PM pertama

```powershell
python -m alembic upgrade head
python -m app.scripts.seed_pm
```

Akun PM awal mengikuti konfigurasi `INITIAL_PM_EMAIL` dan `INITIAL_PM_PASSWORD` di `.env` (default: `pm@axioma.local` / `AxiomaPM123!`).

## Menjalankan API

```powershell
python -m uvicorn app.main:app --host 127.0.0.1 --port 8080 --reload
```

Dokumentasi OpenAPI interaktif tersedia di `http://127.0.0.1:8080/docs`.

## Menjalankan tes

```powershell
python -m pytest
```

## Catatan integrasi Frontend & AI

Lihat [INTEGRATION_NOTES.md](INTEGRATION_NOTES.md) untuk daftar lengkap titik sambung endpoint, autentikasi Bearer JWT, RBAC multi-project, dan kontrak konteks project untuk modul AI.

TOPSIS meranking tiket secara relatif dalam antrean yang diberikan: urgensi (benefit), sisa hari kerja menuju deadline (cost), dan estimasi maksimum durasi (benefit). Ranking dapat berubah saat antrean berubah. Bobot dan ambang label `Low / Medium / High` dikonfigurasi oleh PM per project.
