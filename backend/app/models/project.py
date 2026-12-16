from enum import StrEnum
from typing import TYPE_CHECKING

from sqlalchemy import (
    Boolean,
    CheckConstraint,
    Float,
    ForeignKey,
    String,
    Text,
    UniqueConstraint,
)
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.database import Base
from app.models.mixins import TimestampMixin

if TYPE_CHECKING:
    from app.models.spk import SpkConfiguration
    from app.models.user import User


class ProjectRole(StrEnum):
    """Role pengguna pada sebuah project (D01).

    Lead Resolver bukan role ke-4 (D02, D07), melainkan `role = resolver`
    dengan `is_lead_resolver = True`.
    """

    PM = "pm"
    RESOLVER = "resolver"
    REQUESTER = "requester"


class Project(TimestampMixin, Base):
    """Entitas project beserta konteks untuk AI (D14, D18)."""

    __tablename__ = "projects"

    id: Mapped[int] = mapped_column(primary_key=True, autoincrement=True)
    code: Mapped[str] = mapped_column(String(20), unique=True, index=True, nullable=False)
    name: Mapped[str] = mapped_column(String(150), nullable=False)
    description: Mapped[str] = mapped_column(Text, default="", nullable=False)
    # [INTEGRATION NOTE - AI]
    # Kolom `ai_context` berisi ringkasan teknis domain/arsitektur project ini saja
    # yang dikirim bersama daftar kategori & komponen ke layanan AI (D18).
    ai_context: Mapped[str] = mapped_column(Text, default="", nullable=False)
    is_active: Mapped[bool] = mapped_column(Boolean, default=True, nullable=False)
    created_by_id: Mapped[int | None] = mapped_column(
        ForeignKey("users.id", ondelete="SET NULL"),
        nullable=True,
    )

    memberships: Mapped[list["ProjectMembership"]] = relationship(
        back_populates="project",
        cascade="all, delete-orphan",
    )
    categories: Mapped[list["ProblemCategory"]] = relationship(
        back_populates="project",
        cascade="all, delete-orphan",
        order_by="ProblemCategory.id",
    )
    components: Mapped[list["ProjectComponent"]] = relationship(
        back_populates="project",
        cascade="all, delete-orphan",
        order_by="ProjectComponent.id",
    )
    spk_configuration: Mapped["SpkConfiguration | None"] = relationship(
        back_populates="project",
        cascade="all, delete-orphan",
        uselist=False,
    )


class ProjectMembership(TimestampMixin, Base):
    """Keanggotaan dan hak akses spesifik project (D01, D02, D07)."""

    __tablename__ = "project_memberships"
    __table_args__ = (
        UniqueConstraint("project_id", "user_id", name="uq_project_member"),
        CheckConstraint(
            "NOT is_lead_resolver OR role = 'resolver'",
            name="ck_lead_resolver_must_be_resolver",
        ),
    )

    id: Mapped[int] = mapped_column(primary_key=True, autoincrement=True)
    project_id: Mapped[int] = mapped_column(
        ForeignKey("projects.id", ondelete="CASCADE"),
        index=True,
        nullable=False,
    )
    user_id: Mapped[int] = mapped_column(
        ForeignKey("users.id", ondelete="CASCADE"),
        index=True,
        nullable=False,
    )
    role: Mapped[str] = mapped_column(String(20), nullable=False)
    is_lead_resolver: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)

    project: Mapped["Project"] = relationship(back_populates="memberships")
    user: Mapped["User"] = relationship(back_populates="memberships")


class ProblemCategory(TimestampMixin, Base):
    """Kategori jenis masalah per project (D03, D13, D14, D15, D22).

    `default_estimated_days` bersifat opsional sebagai referensi durasi bagi AI/SPK (D22).
    `is_fallback` menandai kategori 'Lainnya' agar tidak terhapus (D15).
    """

    __tablename__ = "problem_categories"
    __table_args__ = (
        UniqueConstraint("project_id", "name", name="uq_project_category_name"),
    )

    id: Mapped[int] = mapped_column(primary_key=True, autoincrement=True)
    project_id: Mapped[int] = mapped_column(
        ForeignKey("projects.id", ondelete="CASCADE"),
        index=True,
        nullable=False,
    )
    name: Mapped[str] = mapped_column(String(100), nullable=False)
    description: Mapped[str] = mapped_column(Text, default="", nullable=False)
    default_estimated_days: Mapped[float | None] = mapped_column(Float, nullable=True)
    is_fallback: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)
    is_active: Mapped[bool] = mapped_column(Boolean, default=True, nullable=False)

    project: Mapped["Project"] = relationship(back_populates="categories")


class ProjectComponent(TimestampMixin, Base):
    """Daftar komponen/perangkat per project (D04, D13, D14)."""

    __tablename__ = "project_components"
    __table_args__ = (
        UniqueConstraint("project_id", "name", name="uq_project_component_name"),
    )

    id: Mapped[int] = mapped_column(primary_key=True, autoincrement=True)
    project_id: Mapped[int] = mapped_column(
        ForeignKey("projects.id", ondelete="CASCADE"),
        index=True,
        nullable=False,
    )
    name: Mapped[str] = mapped_column(String(100), nullable=False)
    description: Mapped[str] = mapped_column(Text, default="", nullable=False)
    is_active: Mapped[bool] = mapped_column(Boolean, default=True, nullable=False)

    project: Mapped["Project"] = relationship(back_populates="components")
