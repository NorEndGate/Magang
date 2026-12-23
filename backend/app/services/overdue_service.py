from datetime import date, datetime
from zoneinfo import ZoneInfo, ZoneInfoNotFoundError

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.config import settings
from app.models.ai_notification import Notification, NotificationType
from app.models.project import ProjectMembership, ProjectRole
from app.models.ticket import Ticket, TicketStatus
from app.models.user import User


ACTIVE_OVERDUE_STATUSES = (
    TicketStatus.OPEN.value,
    TicketStatus.IN_PROGRESS.value,
    TicketStatus.PENDING.value,
)


def get_local_today() -> date:
    """Ambil tanggal lokal sistem untuk evaluasi batas deadline 23:59 (D31)."""
    try:
        tz = ZoneInfo(settings.app_timezone)
        return datetime.now(tz).date()
    except ZoneInfoNotFoundError:
        return date.today()


def _get_project_pm_user_ids(db: Session, project_id: int) -> set[int]:
    """Kumpulkan seluruh PM aktif yang bertanggung jawab atas project ini."""
    project_pms = set(
        db.scalars(
            select(ProjectMembership.user_id)
            .join(User, User.id == ProjectMembership.user_id)
            .where(
                ProjectMembership.project_id == project_id,
                ProjectMembership.role == ProjectRole.PM.value,
                User.is_active.is_(True),
            )
        ).all()
    )
    global_pms = set(
        db.scalars(
            select(User.id).where(
                User.is_pm_admin.is_(True),
                User.is_active.is_(True),
            )
        ).all()
    )
    return project_pms | global_pms


def evaluate_project_overdue(
    db: Session,
    *,
    project_id: int,
    as_of_date: date | None = None,
) -> tuple[date, list[str], int, int]:
    """Deteksi tiket overdue (melewati 23:59 tanggal deadline) & buat notifikasi PM (D31, D32).

    Aturan D32:
    - Menandai `ticket.is_overdue = True` dan membuat notifikasi untuk PM.
    - TIDAK mengubah `ticket.final_priority` secara otomatis.
    - Notifikasi dibuat idempotent agar tidak duplikat bila evaluasi dijalankan berulang.

    Mengembalikan: (reference_date, newly_marked_codes, total_active_overdue, notifications_created).
    """
    reference_date = as_of_date or get_local_today()

    # Karena deadline berakhir 23:59:59 pada `final_deadline`, tiket menjadi overdue
    # begitu tanggal lokal sudah melewati `final_deadline` (reference_date > final_deadline).
    overdue_tickets = db.scalars(
        select(Ticket)
        .where(
            Ticket.project_id == project_id,
            Ticket.status.in_(ACTIVE_OVERDUE_STATUSES),
            Ticket.final_deadline.is_not(None),
            Ticket.final_deadline < reference_date,
        )
        .order_by(Ticket.id)
    ).all()

    pm_user_ids = _get_project_pm_user_ids(db, project_id)
    newly_marked_codes: list[str] = []
    notifications_created = 0

    for ticket in overdue_tickets:
        if not ticket.is_overdue:
            ticket.is_overdue = True
            newly_marked_codes.append(ticket.ticket_code)

        for pm_id in pm_user_ids:
            existing_notif = db.scalar(
                select(Notification.id).where(
                    Notification.ticket_id == ticket.id,
                    Notification.recipient_user_id == pm_id,
                    Notification.notification_type
                    == NotificationType.TICKET_OVERDUE.value,
                )
            )
            if existing_notif is None:
                db.add(
                    Notification(
                        project_id=project_id,
                        ticket_id=ticket.id,
                        recipient_user_id=pm_id,
                        notification_type=NotificationType.TICKET_OVERDUE.value,
                        title=f"Tiket Overdue: {ticket.ticket_code}",
                        message=(
                            f"Tiket '{ticket.title}' ({ticket.ticket_code}) telah melewati "
                            f"batas deadline {ticket.final_deadline.isoformat()} pukul 23:59 "
                            f"(prioritas final tetap: {ticket.final_priority or 'belum ditetapkan'})."
                        ),
                    )
                )
                notifications_created += 1

    if newly_marked_codes or notifications_created > 0:
        db.commit()

    return reference_date, newly_marked_codes, len(overdue_tickets), notifications_created
