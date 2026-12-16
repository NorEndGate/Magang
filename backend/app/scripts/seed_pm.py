"""Bootstrap akun PM pertama sesuai keputusan D48 & O01.

Jalankan dari folder `backend`:
    python -m app.scripts.seed_pm
"""

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.config import settings
from app.core.security import hash_password
from app.database import SessionLocal
from app.models.user import User


def ensure_initial_pm(
    db: Session,
    *,
    email: str | None = None,
    full_name: str | None = None,
    password: str | None = None,
) -> tuple[User, bool]:
    """Pastikan akun PM pertama tersedia di database. Mengembalikan (user, created)."""
    target_email = (email or settings.initial_pm_email).strip().lower()
    target_name = (full_name or settings.initial_pm_name).strip()
    target_password = password or settings.initial_pm_password

    existing = db.scalar(select(User).where(User.email == target_email))
    if existing is not None:
        if not existing.is_pm_admin:
            existing.is_pm_admin = True
            db.commit()
            db.refresh(existing)
        return existing, False

    pm_user = User(
        email=target_email,
        full_name=target_name,
        password_hash=hash_password(target_password),
        is_pm_admin=True,
        is_active=True,
        must_change_password=False,
    )
    db.add(pm_user)
    db.commit()
    db.refresh(pm_user)
    return pm_user, True


def main() -> None:
    with SessionLocal() as db:
        user, created = ensure_initial_pm(db)
        status_label = "BERHASIL DIBUAT" if created else "SUDAH ADA"
        print(f"[seed_pm] Akun PM pertama ({status_label}): {user.email} (id={user.id})")


if __name__ == "__main__":
    main()
