from datetime import date
from typing import Annotated

from fastapi import APIRouter, HTTPException, Path, Query, status
from sqlalchemy import select
from sqlalchemy.orm import selectinload

from app.core.permissions import CurrentUser, DbSession, PmProjectAccess
from app.models.ai_notification import Notification
from app.models.mixins import utcnow
from app.schemas.ai_dashboard import (
    MarkAllReadResponse,
    NotificationResponse,
    OverdueEvaluationResponse,
)
from app.services.overdue_service import evaluate_project_overdue


# [INTEGRATION NOTE - FRONTEND]
# Notifikasi Overdue untuk PM (D31, D32, O14) terhubung ke:
# - POST /api/v1/projects/{project_id}/overdue/evaluate -> evaluasi manual/on-demand tiket lewat 23:59
# - GET  /api/v1/notifications?unread_only=true         -> daftar notifikasi milik user login (badge lonceng PM)
# - POST /api/v1/notifications/{notification_id}/read   -> tandai 1 notifikasi sudah dibaca (audit read_at)
# - POST /api/v1/notifications/read-all                 -> tandai semua notifikasi sudah dibaca
router = APIRouter(tags=["notifications"])


def _notification_to_response(notif: Notification) -> NotificationResponse:
    return NotificationResponse(
        id=notif.id,
        project_id=notif.project_id,
        project_code=notif.project.code,
        ticket_id=notif.ticket_id,
        ticket_code=notif.ticket.ticket_code,
        notification_type=notif.notification_type,
        title=notif.title,
        message=notif.message,
        is_read=notif.is_read,
        read_at=notif.read_at,
        created_at=notif.created_at,
    )


@router.post(
    "/projects/{project_id}/overdue/evaluate",
    response_model=OverdueEvaluationResponse,
)
def evaluate_overdue_for_project(
    access: PmProjectAccess,
    db: DbSession,
    as_of_date: date | None = Query(
        default=None,
        description="Tanggal acuan evaluasi overdue (YYYY-MM-DD, default hari ini lokal).",
    ),
) -> OverdueEvaluationResponse:
    """Evaluasi tiket overdue (> 23:59 final_deadline) & buat notifikasi PM tanpa mengubah prioritas (D32)."""
    ref_date, newly_marked, total_overdue, created_notifs = evaluate_project_overdue(
        db,
        project_id=access.project.id,
        as_of_date=as_of_date,
    )
    return OverdueEvaluationResponse(
        project_id=access.project.id,
        reference_date=ref_date,
        newly_marked_overdue_ticket_codes=newly_marked,
        total_active_overdue_tickets=total_overdue,
        notifications_created=created_notifs,
    )


@router.get("/notifications", response_model=list[NotificationResponse])
def list_my_notifications(
    current_user: CurrentUser,
    db: DbSession,
    unread_only: bool = Query(default=False),
    project_id: int | None = Query(default=None, gt=0),
) -> list[NotificationResponse]:
    stmt = (
        select(Notification)
        .options(
            selectinload(Notification.project),
            selectinload(Notification.ticket),
        )
        .where(Notification.recipient_user_id == current_user.id)
    )
    if unread_only:
        stmt = stmt.where(Notification.is_read.is_(False))
    if project_id is not None:
        stmt = stmt.where(Notification.project_id == project_id)
    stmt = stmt.order_by(Notification.is_read.asc(), Notification.created_at.desc(), Notification.id.desc())

    notifs = db.scalars(stmt).all()
    return [_notification_to_response(n) for n in notifs]


@router.post(
    "/notifications/{notification_id}/read",
    response_model=NotificationResponse,
)
def mark_notification_read(
    notification_id: Annotated[int, Path(gt=0)],
    current_user: CurrentUser,
    db: DbSession,
) -> NotificationResponse:
    notif = db.scalar(
        select(Notification)
        .options(
            selectinload(Notification.project),
            selectinload(Notification.ticket),
        )
        .where(
            Notification.id == notification_id,
            Notification.recipient_user_id == current_user.id,
        )
    )
    if notif is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Notifikasi tidak ditemukan",
        )

    if not notif.is_read:
        notif.is_read = True
        notif.read_at = utcnow()
        db.commit()
        db.refresh(notif)

    return _notification_to_response(notif)


@router.post("/notifications/read-all", response_model=MarkAllReadResponse)
def mark_all_notifications_read(
    current_user: CurrentUser,
    db: DbSession,
) -> MarkAllReadResponse:
    unread = list(
        db.scalars(
            select(Notification).where(
                Notification.recipient_user_id == current_user.id,
                Notification.is_read.is_(False),
            )
        ).all()
    )
    now = utcnow()
    for notif in unread:
        notif.is_read = True
        notif.read_at = now
    if unread:
        db.commit()
    return MarkAllReadResponse(marked_count=len(unread))
