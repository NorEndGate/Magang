from pathlib import Path

from pydantic_settings import BaseSettings, SettingsConfigDict


BACKEND_DIR = Path(__file__).resolve().parent.parent


class Settings(BaseSettings):
    app_name: str = "Axioma Ticketing API"
    api_v1_prefix: str = "/api/v1"
    server_host: str = "127.0.0.1"
    server_port: int = 8080
    database_url: str = (
        "postgresql+psycopg://axioma:axioma_local@localhost:5432/axioma_ticketing"
    )

    # [INTEGRATION NOTE - FRONTEND]
    # Daftar origin frontend lokal yang diizinkan oleh CORS (pisahkan dengan koma di .env).
    # Contoh: CORS_ORIGINS=http://localhost:5173,http://127.0.0.1:5173,http://localhost:3000
    cors_origins: str = (
        "http://localhost:5173,http://127.0.0.1:5173,"
        "http://localhost:3000,http://127.0.0.1:3000"
    )

    # [INTEGRATION NOTE - FRONTEND]
    # Autentikasi memakai Bearer JWT (HS256) pada header: Authorization: Bearer <access_token>
    jwt_secret_key: str = "axioma-dev-secret-change-in-production-min-32-bytes"
    jwt_algorithm: str = "HS256"
    jwt_access_token_expire_minutes: int = 480  # 8 jam kerja

    # Bootstrap akun PM pertama (O01 / D48-D49) via: python -m app.scripts.seed_pm
    initial_pm_email: str = "pm@axioma.local"
    initial_pm_name: str = "Service Desk PM"
    initial_pm_password: str = "AxiomaPM123!"

    # [INTEGRATION NOTE - AI]
    # Konfigurasi layanan AI di backend (D40, D46).
    # Backend TIDAK memanggil AI dari frontend; semua kunci API AI disimpan di backend/.env.
    # - Jika `ai_enabled=False`, backend memakai stub fallback aman (tiket tetap berjalan normal).
    # - Jika tim AI menyediakan HTTP service, aktifkan `AI_ENABLED=true` dan isi `AI_SERVICE_URL`.
    ai_enabled: bool = False
    ai_service_url: str = ""
    ai_api_key: str = ""
    ai_timeout_seconds: float = 15.0

    # Zona waktu lokal untuk batas overdue 23:59 (D31, D32)
    app_timezone: str = "Asia/Makassar"

    # [INTEGRATION NOTE - FRONTEND]
    # Pengaturan lampiran bukti gambar tiket (D16: hanya dilihat Resolver/PM, TIDAK dikirim ke AI).
    uploads_dir: str = str(BACKEND_DIR / "uploads")
    max_attachment_size_bytes: int = 5 * 1024 * 1024  # 5 MB

    model_config = SettingsConfigDict(
        env_file=BACKEND_DIR / ".env",
        env_file_encoding="utf-8",
        extra="ignore",
    )

    @property
    def cors_origin_list(self) -> list[str]:
        return [
            origin.strip()
            for origin in self.cors_origins.split(",")
            if origin.strip()
        ]


settings = Settings()
