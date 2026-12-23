from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app.config import settings
from app.core.errors import register_exception_handlers
from app.routers import (
    ai_analyses,
    auth,
    dashboard,
    health,
    holidays,
    notifications,
    projects,
    spk,
    tickets,
    users,
)


OPENAPI_TAGS = [
    {"name": "health", "description": "Cek status API dan koneksi PostgreSQL."},
    {"name": "auth", "description": "Login Bearer JWT, profil akun, dan ganti password (tanpa self-register)."},
    {"name": "users", "description": "Manajemen akun pengguna khusus PM / Service Desk Coordinator (D48)."},
    {"name": "projects", "description": "Project, anggota, Lead Resolver, kategori, komponen, konfigurasi SPK, dan konteks AI."},
    {"name": "tickets", "description": "Core ticketing: buat, cari/filter, assign, workflow status, komentar, lampiran, pembatalan."},
    {"name": "spk", "description": "SPK TOPSIS 3 kriteria: finalisasi + snapshot + locking, ranking antrean, dan simulator manual."},
    {"name": "ai-analysis", "description": "Kontrak integrasi AI terisolasi (fallback-ready), ingest JSON, retry, dan verifikasi manusia."},
    {"name": "notifications", "description": "Evaluasi Overdue (>23:59) dan notifikasi PM."},
    {"name": "dashboard", "description": "Agregasi metrik langsung dari database sesuai scope role."},
    {"name": "holidays", "description": "Kalender hari libur nasional untuk perhitungan hari kerja SPK (D28, D43)."},
]

# [INTEGRATION NOTE - FRONTEND]
# Base URL lokal default: http://127.0.0.1:8080
# Prefix seluruh endpoint: /api/v1 (lihat OpenAPI interaktif di /docs).
#
# [INTEGRATION NOTE - AI]
# Modul AI TIDAK dipanggil langsung dari Frontend.
# Semua integrasi AI masuk lewat `app/services/ai_adapter.py` dengan fallback penuh
# bila layanan AI belum aktif, timeout, atau mengembalikan JSON invalid.
app = FastAPI(
    title=settings.app_name,
    version="1.0.0",
    description=(
        "Backend REST API & SPK TOPSIS untuk Sistem Ticketing Multi-Project "
        "PT Axioma Technology Indonesia."
    ),
    openapi_tags=OPENAPI_TAGS,
)

register_exception_handlers(app)

app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origin_list,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

api_prefix = settings.api_v1_prefix
app.include_router(health.router, prefix=api_prefix)
app.include_router(auth.router, prefix=api_prefix)
app.include_router(users.router, prefix=api_prefix)
app.include_router(projects.router, prefix=api_prefix)
app.include_router(tickets.router, prefix=api_prefix)
app.include_router(spk.router, prefix=api_prefix)
app.include_router(ai_analyses.router, prefix=api_prefix)
app.include_router(notifications.router, prefix=api_prefix)
app.include_router(dashboard.router, prefix=api_prefix)
app.include_router(holidays.router, prefix=api_prefix)
