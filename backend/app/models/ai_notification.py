from datetime import datetime
from enum import StrEnum
from typing import TYPE_CHECKING

from sqlalchemy import (
    Boolean,
    CheckConstraint,
    DateTime,
    Float,
    ForeignKey,
    Integer,
    String,
    Text,
)
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.database import Base
from app.models.mixins import TimestampMixin

if TYPE_CHECKING:
    from app.models.project import ProblemCategory, Project, ProjectComponent
    from app.models.ticket import Ticket
    from app.models.user import User


class AiAnalysisStatus(StrEnum):
    """Status hasil pemanggilan layanan AI."""

    SUCCESS = "success"
    FAILED = "failed"
    UNAVAILABLE = "unavailable"


class NotificationType(StrEnum):
    """Jenis notifikasi sistem (D32, O14)."""

    TICKET_OVERDUE = "ticket_overdue"


class AiAnalysis(TimestampMixin, Base):
    """Penyimpanan terstruktur hasil analisis AI per tiket & percobaan (D15, D18, D19, D23, D40).

    [INTEGRATION NOTE - AI]
    Hasil AI disimpan terpisah dari keputusan final manusia pada tabel `tickets`.
    Bila AI gagal/timeout/belum disambungkan, status dicatat sebagai `failed` atau
    `unavailable` tanpa mengganggu tiket (prinsip fallback).
    """

    __tablename__ = "ai_analyses"
    __table_args__ = (
        CheckConstraint(
            "suggested_urgency IS NULL OR (suggested_urgency >= 1 AND suggested_urgency <= 4)",
            name="ck_ai_urgency_range",
        ),
        CheckConstraint(
            "estimated_days_min IS NULL OR estimated_days_min > 0",
            name="ck_ai_est_min_pos",
        ),
        CheckConstraint(
            "estimated_days_max IS NULL OR estimated_days_max > 0",
            name="ck_ai_est_max_pos",
        ),
        CheckConstraint(
            "estimated_days_min IS NULL OR estimated_days_max IS NULL OR estimated_days_min <= estimated_days_max",
            name="ck_ai_est_range_valid",
        ),
    )

    id: Mapped[int] = mapped_column(primary_key=True, autoincrement=True)
    project_id: Mapped[int] = mapped_column(
        ForeignKey("projects.id", ondelete="CASCADE"),
        index=True,
        nullable=False,
    )
    ticket_id: Mapped[int] = mapped_column(
        ForeignKey("tickets.id", ondelete="CASCADE"),
        index=True,
        nullable=False,
    )
    attempt_number: Mapped[int] = mapped_column(Integer, default=1, nullable=False)
    status: Mapped[str] = mapped_column(String(20), nullable=False)
    provider_name: Mapped[str] = mapped_column(String(100), nullable=False)

    # Snapshot input yang sudah diminimalkan & disaring (D16, D18, D40)
    input_payload_json: Mapped[str] = mapped_column(Text, default="{}", nullable=False)
    raw_output_json: Mapped[str | None] = mapped_column(Text, nullable=True)

    # 1. Klasifikasi (D13, D15)
    suggested_category_id: Mapped[int | None] = mapped_column(
        ForeignKey("problem_categories.id", ondelete="SET NULL"),
        nullable=True,
    )
    suggested_category_name: Mapped[str | None] = mapped_column(
        String(100), nullable=True
    )
    suggested_new_category: Mapped[str | None] = mapped_column(
        String(100), nullable=True
    )
    suggested_component_id: Mapped[int | None] = mapped_column(
        ForeignKey("project_components.id", ondelete="SET NULL"),
        nullable=True,
    )
    suggested_component_name: Mapped[str | None] = mapped_column(
        String(100), nullable=True
    )

    # 2. Ringkasan & pertanyaan klarifikasi
    summary: Mapped[str | None] = mapped_column(Text, nullable=True)
    clarification_questions_json: Mapped[str] = mapped_column(
        Text, default="[]", nullable=False
    )

    # 3. Analisis urgensi & estimasi durasi (D19, D22, D23)
    suggested_urgency: Mapped[int | None] = mapped_column(Integer, nullable=True)
    estimated_days_min: Mapped[float | None] = mapped_column(Float, nullable=True)
    estimated_days_max: Mapped[float | None] = mapped_column(Float, nullable=True)
    estimation_rationale: Mapped[str | None] = mapped_column(Text, nullable=True)
    estimation_uncertainty: Mapped[str | None] = mapped_column(Text, nullable=True)

    error_message: Mapped[str] = mapped_column(Text, default="", nullable=False)

    # Audit pemanggilan & verifikasi manusia
    requested_by_id: Mapped[int | None] = mapped_column(
        ForeignKey("users.id", ondelete="SET NULL"),
        nullable=True,
    )
    is_reviewed: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)
    reviewed_by_id: Mapped[int | None] = mapped_column(
        ForeignKey("users.id", ondelete="SET NULL"),
        nullable=True,
    )
    reviewed_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True), nullable=True
    )
    review_note: Mapped[str] = mapped_column(Text, default="", nullable=False)

    project: Mapped["Project"] = relationship()
    ticket: Mapped["Ticket"] = relationship()
    suggested_category: Mapped["ProblemCategory | None"] = relationship()
    suggested_component: Mapped["ProjectComponent | None"] = relationship()
    requested_by: Mapped["User | None"] = relationship(foreign_keys=[requested_by_id])
    reviewed_by: Mapped["User | None"] = relationship(foreign_keys=[reviewed_by_id])


class Notification(TimestampMixin, Base):
    """Notifikasi sistem untuk PM, terutama saat tiket melewati deadline 23:59 (D31, D32)."""

    __tablename__ = "notifications"

    id: Mapped[int] = mapped_column(primary_key=True, autoincrement=True)
    project_id: Mapped[int] = mapped_column(
        ForeignKey("projects.id", ondelete="CASCADE"),
        index=True,
        nullable=False,
    )
    ticket_id: Mapped[int] = mapped_column(
        ForeignKey("tickets.id", ondelete="CASCADE"),
        index=True,
        nullable=False,
    )
    recipient_user_id: Mapped[int] = mapped_column(
        ForeignKey("users.id", ondelete="CASCADE"),
        index=True,
        nullable=False,
    )
    notification_type: Mapped[str] = mapped_column(
        String(40), default=NotificationType.TICKET_OVERDUE.value, nullable=False
    )
    title: Mapped[str] = mapped_column(String(200), nullable=False)
    message: Mapped[str] = mapped_column(Text, nullable=False)
    is_read: Mapped[bool] = mapped_column(
        Boolean, default=False, index=True, nullable=False
    )
    read_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True), nullable=True
    )

    project: Mapped["Project"] = relationship()
    ticket: Mapped["Ticket"] = relationship()
    recipient: Mapped["User"] = relationship()
