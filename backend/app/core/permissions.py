from dataclasses import dataclass
from typing import Annotated

from fastapi import Depends, HTTPException, Path, status
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.security import InvalidTokenError, decode_access_token
from app.database import get_db
from app.models.project import Project, ProjectMembership, ProjectRole
from app.models.user import User


# [INTEGRATION NOTE - FRONTEND]
# Semua endpoint terproteksi mewajibkan header:
#   Authorization: Bearer <access_token>
# Frontend tidak cukup menyembunyikan tombol; setiap endpoint API mengecek
# role & keanggotaan project di backend (D01, D02, D07-D09).
bearer_scheme = HTTPBearer(auto_error=False)
DbSession = Annotated[Session, Depends(get_db)]


@dataclass(frozen=True)
class ProjectAccess:
    project: Project
    user: User
    membership: ProjectMembership | None

    @property
    def is_pm(self) -> bool:
        return self.user.is_pm_admin or (
            self.membership is not None and self.membership.role == ProjectRole.PM
        )

    @property
    def is_resolver(self) -> bool:
        return (
            self.membership is not None
            and self.membership.role == ProjectRole.RESOLVER
        )

    @property
    def is_lead_resolver(self) -> bool:
        return self.is_resolver and bool(
            self.membership and self.membership.is_lead_resolver
        )

    @property
    def is_requester(self) -> bool:
        return (
            self.membership is not None
            and self.membership.role == ProjectRole.REQUESTER
        )

    @property
    def effective_role(self) -> str:
        if self.membership is not None:
            return self.membership.role
        if self.user.is_pm_admin:
            return ProjectRole.PM
        return ""


def get_current_user(
    credentials: Annotated[HTTPAuthorizationCredentials | None, Depends(bearer_scheme)],
    db: DbSession,
) -> User:
    if credentials is None or credentials.scheme.lower() != "bearer":
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Authentication required",
            headers={"WWW-Authenticate": "Bearer"},
        )

    try:
        payload = decode_access_token(credentials.credentials)
        user_id = int(payload["sub"])
    except (InvalidTokenError, ValueError, KeyError) as error:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid or expired access token",
            headers={"WWW-Authenticate": "Bearer"},
        ) from error

    user = db.get(User, user_id)
    if user is None or not user.is_active:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="User account is inactive or does not exist",
            headers={"WWW-Authenticate": "Bearer"},
        )
    return user


CurrentUser = Annotated[User, Depends(get_current_user)]


def require_pm_admin(current_user: CurrentUser) -> User:
    if not current_user.is_pm_admin:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Only PM / Service Desk Coordinator can perform this action",
        )
    return current_user


PmAdminUser = Annotated[User, Depends(require_pm_admin)]


def get_project_access(
    project_id: Annotated[int, Path(gt=0)],
    current_user: CurrentUser,
    db: DbSession,
) -> ProjectAccess:
    project = db.get(Project, project_id)
    if project is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Project not found",
        )

    membership = db.scalar(
        select(ProjectMembership).where(
            ProjectMembership.project_id == project_id,
            ProjectMembership.user_id == current_user.id,
        )
    )
    if membership is None and not current_user.is_pm_admin:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="You do not have access to this project",
        )

    return ProjectAccess(project=project, user=current_user, membership=membership)


MemberProjectAccess = Annotated[ProjectAccess, Depends(get_project_access)]


def require_project_pm(access: MemberProjectAccess) -> ProjectAccess:
    if not access.is_pm:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Project PM permission required",
        )
    return access


PmProjectAccess = Annotated[ProjectAccess, Depends(require_project_pm)]


def require_project_lead_or_pm(access: MemberProjectAccess) -> ProjectAccess:
    """Izin penugasan tiket oleh Lead Resolver atau PM pada project terkait (D02, D07)."""
    if not (access.is_pm or access.is_lead_resolver):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Lead Resolver or PM permission required for this project",
        )
    return access


def require_project_resolver_or_pm(access: MemberProjectAccess) -> ProjectAccess:
    """Izin tinjauan teknis oleh Resolver atau PM pada project terkait."""
    if not (access.is_pm or access.is_resolver):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Resolver or PM permission required for this project",
        )
    return access
