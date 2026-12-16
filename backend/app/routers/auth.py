from fastapi import APIRouter, HTTPException, status
from sqlalchemy import select
from sqlalchemy.orm import selectinload

from app.config import settings
from app.core.permissions import CurrentUser, DbSession
from app.core.security import create_access_token, hash_password, verify_password
from app.models.project import ProjectMembership
from app.models.user import User
from app.schemas.auth import (
    ChangePasswordRequest,
    LoginRequest,
    ProjectMembershipBrief,
    TokenResponse,
    UserMeResponse,
)


# [INTEGRATION NOTE - FRONTEND]
# Alur login & sesi Frontend terhubung ke router ini:
# 1. POST /api/v1/auth/login -> terima `access_token` + `user` (termasuk daftar `projects` & role).
# 2. Simpan `access_token` dan kirim di semua request lain lewat header:
#      Authorization: Bearer <access_token>
# 3. GET /api/v1/auth/me -> panggil saat refresh halaman untuk memuat profil & daftar project.
# 4. TIDAK ADA endpoint /register karena akun hanya dibuat oleh PM (D48).
router = APIRouter(prefix="/auth", tags=["auth"])


def _build_user_me(db: DbSession, user: User) -> UserMeResponse:
    memberships = db.scalars(
        select(ProjectMembership)
        .options(selectinload(ProjectMembership.project))
        .where(ProjectMembership.user_id == user.id)
        .order_by(ProjectMembership.project_id)
    ).all()
    project_briefs = [
        ProjectMembershipBrief(
            project_id=m.project_id,
            project_code=m.project.code,
            project_name=m.project.name,
            role=m.role,
            is_lead_resolver=m.is_lead_resolver,
        )
        for m in memberships
        if m.project is not None
    ]
    return UserMeResponse(
        id=user.id,
        email=user.email,
        full_name=user.full_name,
        is_pm_admin=user.is_pm_admin,
        is_active=user.is_active,
        must_change_password=user.must_change_password,
        projects=project_briefs,
    )


@router.post("/login", response_model=TokenResponse)
def login(payload: LoginRequest, db: DbSession) -> TokenResponse:
    user = db.scalar(select(User).where(User.email == payload.email))
    if user is None or not verify_password(payload.password, user.password_hash):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Email atau password salah",
        )
    if not user.is_active:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Akun dinonaktifkan. Hubungi PM.",
        )

    token = create_access_token(
        user_id=user.id,
        email=user.email,
        is_pm_admin=user.is_pm_admin,
    )
    return TokenResponse(
        access_token=token,
        expires_in_minutes=settings.jwt_access_token_expire_minutes,
        user=_build_user_me(db, user),
    )


@router.get("/me", response_model=UserMeResponse)
def get_me(current_user: CurrentUser, db: DbSession) -> UserMeResponse:
    return _build_user_me(db, current_user)


@router.post("/change-password", response_model=UserMeResponse)
def change_password(
    payload: ChangePasswordRequest,
    current_user: CurrentUser,
    db: DbSession,
) -> UserMeResponse:
    if not verify_password(payload.current_password, current_user.password_hash):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Password saat ini tidak sesuai",
        )
    if payload.current_password == payload.new_password:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Password baru tidak boleh sama dengan password lama",
        )

    current_user.password_hash = hash_password(payload.new_password)
    current_user.must_change_password = False
    db.commit()
    db.refresh(current_user)
    return _build_user_me(db, current_user)
