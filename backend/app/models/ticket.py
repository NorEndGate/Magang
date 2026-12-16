from datetime import date, datetime
from enum import StrEnum
from typing import TYPE_CHECKING

from sqlalchemy import (
    Boolean,
    CheckConstraint,
    Date,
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
    from app.models.user import User


class TicketStatus(StrEnum):
    """Alur status tiket (Konsep §4, D06, D11, D12)."""

    OPEN = "open"
    IN_PROGRESS = "in_progress"
    PENDING = "pending"
    RESOLVED = "resolved"
    CLOSED = "closed"
    CANCELLED = "cancelled"


class PriorityLabel(StrEnum):
    """Label prioritas final sesuai D26."""

    LOW = "low"
    MEDIUM = "medium"
    HIGH = "high"


class CancellationRequestStatus(StrEnum):
    """Status permintaan pembatalan tiket saat In Progress (D06, D12)."""

    PENDING = "pending"
    APPROVED = "approved"
    REJECTED = "rejected"


class Ticket(TimestampMixin, Base):
    """Entitas utama tiket gangguan teknis multi-project.

    [INTEGRATION NOTE - AI]
    Di Hari 4, modul AI membaca field teks terizinkan (`title`, `description`,
    `impacted_people`, `impacted_component_text`, `steps_tried`) bersama konteks
    1 project (`projects.build_project_ai_context`). Lampiran gambar di tabel
    `ticket_attachments` TIDAK dikirim ke AI (D16).
    """

    __tablename__ = "tickets"
    __table_args__ = (
        CheckConstraint(
            "verified_urgency IS NULL OR (verified_urgency >= 1 AND verified_urgency <= 4)",
            name="ck_ticket_urgency_range",
        ),
        CheckConstraint(
            "estimated_days_min IS NULL OR estimated_days_min > 0",
            name="ck_ticket_est_min_pos",
        ),
        CheckConstraint(
            "estimated_days_max IS NULL OR estimated_days_max > 0",
            name="ck_ticket_est_max_pos",
        ),
        CheckConstraint(
            "estimated_days_min IS NULL OR estimated_days_max IS NULL OR estimated_days_min <= estimated_days_max",
            name="ck_ticket_est_range_valid",
        ),
    )

    id: Mapped[int] = mapped_column(primary_key=True, autoincrement=True)
    ticket_code: Mapped[str] = mapped_column(
        String(32), unique=True, index=True, nullable=False
    )
    project_id: Mapped[int] = mapped_column(
        ForeignKey("projects.id", ondelete="CASCADE"),
        index=True,
        nullable=False,
    )
    requester_id: Mapped[int] = mapped_column(
        ForeignKey("users.id", ondelete="RESTRICT"),
        index=True,
        nullable=False,
    )
    assigned_resolver_id: Mapped[int | None] = mapped_column(
        ForeignKey("users.id", ondelete="SET NULL"),
        index=True,
        nullable=True,
    )

    # Field form pelaporan Requester (D04, D05, D17)
    title: Mapped[str] = mapped_column(String(200), nullable=False)
    description: Mapped[str] = mapped_column(Text, nullable=False)
    impacted_people: Mapped[str] = mapped_column(String(255), nullable=False)
    impacted_component_text: Mapped[str] = mapped_column(String(255), nullable=False)
    steps_tried: Mapped[str] = mapped_column(Text, default="", nullable=False)
    proposed_deadline: Mapped[date | None] = mapped_column(Date, nullable=True)

    # Klasifikasi & parameter SPK terverifikasi (D13, D19, D20, D24-D29, D44)
    category_id: Mapped[int | None] = mapped_column(
        ForeignKey("problem_categories.id", ondelete="SET NULL"),
        index=True,
        nullable=True,
    )
    component_id: Mapped[int | None] = mapped_column(
        ForeignKey("project_components.id", ondelete="SET NULL"),
        index=True,
        nullable=True,
    )
    verified_urgency: Mapped[int | None] = mapped_column(Integer, nullable=True)
    estimated_days_min: Mapped[float | None] = mapped_column(Float, nullable=True)
    estimated_days_max: Mapped[float | None] = mapped_column(Float, nullable=True)
    final_deadline: Mapped[date | None] = mapped_column(Date, nullable=True)
    final_priority: Mapped[str | None] = mapped_column(String(20), nullable=True)
    is_locked: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)

    # Status, pembatalan, overdue, dan timestamp siklus hidup
    status: Mapped[str] = mapped_column(
        String(20), default=TicketStatus.OPEN.value, index=True, nullable=False
    )
    has_pending_cancellation: Mapped[bool] = mapped_column(
        Boolean, default=False, nullable=False
    )
    is_overdue: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)
    resolution_note: Mapped[str] = mapped_column(Text, default="", nullable=False)
    started_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True), nullable=True
    )
    resolved_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True), nullable=True
    )
    closed_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True), nullable=True
    )
    cancelled_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True), nullable=True
    )

    project: Mapped["Project"] = relationship()
    requester: Mapped["User"] = relationship(foreign_keys=[requester_id])
    assigned_resolver: Mapped["User | None"] = relationship(
        foreign_keys=[assigned_resolver_id]
    )
    category: Mapped["ProblemCategory | None"] = relationship()
    component: Mapped["ProjectComponent | None"] = relationship()

    assignments: Mapped[list["TicketAssignment"]] = relationship(
        back_populates="ticket",
        cascade="all, delete-orphan",
        order_by="TicketAssignment.id",
    )
    comments: Mapped[list["TicketComment"]] = relationship(
        back_populates="ticket",
        cascade="all, delete-orphan",
        order_by="TicketComment.id",
    )
    attachments: Mapped[list["TicketAttachment"]] = relationship(
        back_populates="ticket",
        cascade="all, delete-orphan",
        order_by="TicketAttachment.id",
    )
    status_histories: Mapped[list["TicketStatusHistory"]] = relationship(
        back_populates="ticket",
        cascade="all, delete-orphan",
        order_by="TicketStatusHistory.id",
    )
    cancellation_requests: Mapped[list["CancellationRequest"]] = relationship(
        back_populates="ticket",
        cascade="all, delete-orphan",
        order_by="CancellationRequest.id",
    )


class TicketAssignment(TimestampMixin, Base):
    """Riwayat penugasan 1 Resolver utama aktif per tiket (D02, D10)."""

    __tablename__ = "ticket_assignments"

    id: Mapped[int] = mapped_column(primary_key=True, autoincrement=True)
    ticket_id: Mapped[int] = mapped_column(
        ForeignKey("tickets.id", ondelete="CASCADE"),
        index=True,
        nullable=False,
    )
    resolver_id: Mapped[int] = mapped_column(
        ForeignKey("users.id", ondelete="RESTRICT"),
        nullable=False,
    )
    assigned_by_id: Mapped[int] = mapped_column(
        ForeignKey("users.id", ondelete="RESTRICT"),
        nullable=False,
    )
    note: Mapped[str] = mapped_column(Text, default="", nullable=False)
    is_active: Mapped[bool] = mapped_column(Boolean, default=True, nullable=False)

    ticket: Mapped["Ticket"] = relationship(back_populates="assignments")
    resolver: Mapped["User"] = relationship(foreign_keys=[resolver_id])
    assigned_by: Mapped["User"] = relationship(foreign_keys=[assigned_by_id])


class TicketComment(TimestampMixin, Base):
    """Komentar kolaborasi dan catatan penanganan tiket (D08, D10)."""

    __tablename__ = "ticket_comments"

    id: Mapped[int] = mapped_column(primary_key=True, autoincrement=True)
    ticket_id: Mapped[int] = mapped_column(
        ForeignKey("tickets.id", ondelete="CASCADE"),
        index=True,
        nullable=False,
    )
    author_id: Mapped[int] = mapped_column(
        ForeignKey("users.id", ondelete="RESTRICT"),
        nullable=False,
    )
    body: Mapped[str] = mapped_column(Text, nullable=False)

    ticket: Mapped["Ticket"] = relationship(back_populates="comments")
    author: Mapped["User"] = relationship()


class TicketAttachment(TimestampMixin, Base):
    """Metadata lampiran gambar tiket (D16 - hanya bukti visual, tidak dikirim ke AI)."""

    __tablename__ = "ticket_attachments"

    id: Mapped[int] = mapped_column(primary_key=True, autoincrement=True)
    ticket_id: Mapped[int] = mapped_column(
        ForeignKey("tickets.id", ondelete="CASCADE"),
        index=True,
        nullable=False,
    )
    uploaded_by_id: Mapped[int] = mapped_column(
        ForeignKey("users.id", ondelete="RESTRICT"),
        nullable=False,
    )
    original_filename: Mapped[str] = mapped_column(String(255), nullable=False)
    stored_filename: Mapped[str] = mapped_column(
        String(255), unique=True, nullable=False
    )
    content_type: Mapped[str] = mapped_column(String(100), nullable=False)
    file_size: Mapped[int] = mapped_column(Integer, nullable=False)

    ticket: Mapped["Ticket"] = relationship(back_populates="attachments")
    uploaded_by: Mapped["User"] = relationship()


class TicketStatusHistory(TimestampMixin, Base):
    """Jejak audit otomatis setiap perubahan status tiket."""

    __tablename__ = "ticket_status_histories"

    id: Mapped[int] = mapped_column(primary_key=True, autoincrement=True)
    ticket_id: Mapped[int] = mapped_column(
        ForeignKey("tickets.id", ondelete="CASCADE"),
        index=True,
        nullable=False,
    )
    from_status: Mapped[str | None] = mapped_column(String(20), nullable=True)
    to_status: Mapped[str] = mapped_column(String(20), nullable=False)
    changed_by_id: Mapped[int] = mapped_column(
        ForeignKey("users.id", ondelete="RESTRICT"),
        nullable=False,
    )
    note: Mapped[str] = mapped_column(Text, default="", nullable=False)

    ticket: Mapped["Ticket"] = relationship(back_populates="status_histories")
    changed_by: Mapped["User"] = relationship()


class CancellationRequest(TimestampMixin, Base):
    """Permintaan pembatalan tiket saat sudah ditangani (D06, D12)."""

    __tablename__ = "cancellation_requests"

    id: Mapped[int] = mapped_column(primary_key=True, autoincrement=True)
    ticket_id: Mapped[int] = mapped_column(
        ForeignKey("tickets.id", ondelete="CASCADE"),
        index=True,
        nullable=False,
    )
    requested_by_id: Mapped[int] = mapped_column(
        ForeignKey("users.id", ondelete="RESTRICT"),
        nullable=False,
    )
    reason: Mapped[str] = mapped_column(Text, nullable=False)
    status: Mapped[str] = mapped_column(
        String(20),
        default=CancellationRequestStatus.PENDING.value,
        nullable=False,
    )
    reviewed_by_id: Mapped[int | None] = mapped_column(
        ForeignKey("users.id", ondelete="SET NULL"),
        nullable=True,
    )
    review_note: Mapped[str] = mapped_column(Text, default="", nullable=False)
    reviewed_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True), nullable=True
    )

    ticket: Mapped["Ticket"] = relationship(back_populates="cancellation_requests")
    requested_by: Mapped["User"] = relationship(foreign_keys=[requested_by_id])
    reviewed_by: Mapped["User | None"] = relationship(foreign_keys=[reviewed_by_id])
