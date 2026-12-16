from fastapi import APIRouter, HTTPException, Query, status
from sqlalchemy import func, or_, select

from app.core.permissions import DbSession, PmAdminUser
from app.core.security import hash_password
from app.models.user import User
from app.schemas.user import UserCreate, UserResponse, UserUpdate


# [INTEGRATION NOTE - FRONTEND]
# Halaman manajemen akun (khusus PM / Service Desk Coordinator, D48) terhubung ke:
# - POST  /api/v1/users           -> buat akun user baru
# - GET   /api/v1/users           -> daftar user (opsional ?search=...&is_active=true)
# - GET   /api/v1/users/{user_id} -> detail user
# - PATCH /api/v1/users/{user_id} -> update nama/status aktif/hak PM/reset password
router = APIRouter(prefix="/users", tags=["users"])


@router.post("", response_model=UserResponse, status_code=status.HTTP_201_CREATED)
def create_user(
    payload: UserCreate,
    _pm: PmAdminUser,
    db: DbSession,
) -> User:
    existing = db.scalar(select(User).where(User.email == payload.email))
    if existing is not None:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Email sudah terdaftar",
        )

    user = User(
        email=payload.email,
        full_name=payload.full_name,
        password_hash=hash_password(payload.password),
        is_pm_admin=payload.is_pm_admin,
        is_active=True,
        must_change_password=True,
    )
    db.add(user)
    db.commit()
    db.refresh(user)
    return user


@router.get("", response_model=list[UserResponse])
def list_users(
    _pm: PmAdminUser,
    db: DbSession,
    search: str | None = Query(default=None, min_length=1, max_length=100),
    is_active: bool | None = Query(default=None),
) -> list[User]:
    stmt = select(User)
    if search:
        pattern = f"%{search.strip()}%"
        stmt = stmt.where(
            or_(User.email.ilike(pattern), User.full_name.ilike(pattern))
        )
    if is_active is not None:
        stmt = stmt.where(User.is_active == is_active)
    stmt = stmt.order_by(User.id)
    return list(db.scalars(stmt).all())


@router.get("/{user_id}", response_model=UserResponse)
def get_user(user_id: int, _pm: PmAdminUser, db: DbSession) -> User:
    user = db.get(User, user_id)
    if user is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="User tidak ditemukan",
        )
    return user


@router.patch("/{user_id}", response_model=UserResponse)
def update_user(
    user_id: int,
    payload: UserUpdate,
    pm_user: PmAdminUser,
    db: DbSession,
) -> User:
    user = db.get(User, user_id)
    if user is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="User tidak ditemukan",
        )

    if user.id == pm_user.id and payload.is_active is False:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="PM tidak dapat menonaktifkan akunnya sendiri",
        )

    demoting_pm = (
        user.is_pm_admin
        and (payload.is_pm_admin is False or payload.is_active is False)
    )
    if demoting_pm:
        active_pm_count = db.scalar(
            select(func.count(User.id)).where(
                User.is_pm_admin.is_(True),
                User.is_active.is_(True),
            )
        )
        if active_pm_count is not None and active_pm_count <= 1:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Sistem harus memiliki minimal satu akun PM aktif",
            )

    if payload.full_name is not None:
        user.full_name = payload.full_name
    if payload.is_pm_admin is not None:
        user.is_pm_admin = payload.is_pm_admin
    if payload.is_active is not None:
        user.is_active = payload.is_active
    if payload.reset_password is not None:
        user.password_hash = hash_password(payload.reset_password)
        user.must_change_password = True

    db.commit()
    db.refresh(user)
    return user
