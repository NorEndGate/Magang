from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app.config import settings
from app.routers import auth, health, holidays, projects, spk, tickets, users


# [INTEGRATION NOTE - FRONTEND]
# Base URL lokal default: http://127.0.0.1:8080
# Prefix seluruh endpoint: /api/v1 (lihat OpenAPI interaktif di /docs).
#
# [INTEGRATION NOTE - AI]
# Modul AI TIDAK dipanggil langsung dari Frontend.
# Di Hari 4, router/service integrasi AI akan dipasang melalui adapter terisolasi
# di backend (membaca konteks 1 project dari `projects.build_project_ai_context`
# dan menyimpan hasil ke tabel `ai_analyses` dengan fallback penuh bila AI gagal).
app = FastAPI(
    title=settings.app_name,
    version="0.2.0",
    description="Backend REST API & SPK TOPSIS untuk Sistem Ticketing Multi-Project Axioma.",
)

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
app.include_router(holidays.router, prefix=api_prefix)
