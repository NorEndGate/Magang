from datetime import date, datetime, timezone

from sqlalchemy import func, or_, select
from sqlalchemy.orm import Session, selectinload

from app.core.permissions import ProjectAccess
from app.models.ai_notification import Notification
from app.models.project import Project, ProjectMembership, ProjectRole
from app.models.ticket import PriorityLabel, Ticket, TicketStatus
from app.models.user import User
from app.schemas.ai_dashboard import (
    CategoryCountItem,
    DashboardSummaryResponse,
    ResolutionMetrics,
)
from app.services.overdue_service import evaluate_project_overdue


def _ensure_utc(dt: datetime) -> datetime:
    if dt.tzinfo is None:
        return dt.replace(tzinfo=timezone.utc)
    return dt.astimezone(timezone.utc)


def _aggregate_tickets_dashboard(
    db: Session,
    *,
    tickets: list[Ticket],
    user_id: int,
    scope: str,
    project: Project | None = None,
) -> DashboardSummaryResponse:
    by_status: dict[str, int] = {status_item.value: 0 for status_item in TicketStatus}
    by_priority: dict[str, int] = {
        PriorityLabel.HIGH.value: 0,
        PriorityLabel.MEDIUM.value: 0,
        PriorityLabel.LOW.value: 0,
        "unassigned": 0,
    }
    category_counts: dict[tuple[int | None, str], int] = {}

    overdue_tickets = 0
    pending_cancel_tickets = 0
    resolution_hours: list[float] = []
    handling_hours: list[float] = []

    active_statuses = {
        TicketStatus.OPEN.value,
        TicketStatus.IN_PROGRESS.value,
        TicketStatus.PENDING.value,
    }

    for t in tickets:
        by_status[t.status] = by_status.get(t.status, 0) + 1

        if t.final_priority in by_priority:
            by_priority[t.final_priority] += 1
        else:
            by_priority["unassigned"] += 1

        cat_key = (
            t.category_id,
            t.category.name if t.category is not None else "Belum Dikategorikan",
        )
        category_counts[cat_key] = category_counts.get(cat_key, 0) + 1

        if t.is_overdue and t.status in active_statuses:
            overdue_tickets += 1
        if t.has_pending_cancellation:
            pending_cancel_tickets += 1

        if t.resolved_at is not None:
            resolved_utc = _ensure_utc(t.resolved_at)
            created_utc = _ensure_utc(t.created_at)
            delta_total = max(0.0, (resolved_utc - created_utc).total_seconds() / 3600.0)
            resolution_hours.append(delta_total)
            if t.started_at is not None:
                started_utc = _ensure_utc(t.started_at)
                delta_handle = max(
                    0.0, (resolved_utc - started_utc).total_seconds() / 3600.0
                )
                handling_hours.append(delta_handle)

    by_category = [
        CategoryCountItem(category_id=cat_id, category_name=cat_name, count=count)
        for (cat_id, cat_name), count in sorted(
            category_counts.items(), key=lambda item: (-item[1], item[0][1])
        )
    ]

    unread_stmt = select(func.count(Notification.id)).where(
        Notification.recipient_user_id == user_id,
        Notification.is_read.is_(False),
    )
    if project is not None:
        unread_stmt = unread_stmt.where(Notification.project_id == project.id)
    unread_count = int(db.scalar(unread_stmt) or 0)

    avg_res = (
        round(sum(resolution_hours) / len(resolution_hours), 2)
        if resolution_hours
        else None
    )
    avg_handle = (
        round(sum(handling_hours) / len(handling_hours), 2)
        if handling_hours
        else None
    )

    return DashboardSummaryResponse(
        scope=scope,
        project_id=project.id if project else None,
        project_code=project.code if project else None,
        total_tickets=len(tickets),
        overdue_tickets=overdue_tickets,
        pending_cancellation_tickets=pending_cancel_tickets,
        unread_notifications_count=unread_count,
        by_status=by_status,
        by_priority=by_priority,
        by_category=by_category,
        resolution_metrics=ResolutionMetrics(
            resolved_count=len(resolution_hours),
            average_resolution_hours=avg_res,
            average_handling_hours=avg_handle,
        ),
    )


def get_project_dashboard(
    db: Session,
    *,
    access: ProjectAccess,
    as_of_date: date | None = None,
) -> DashboardSummaryResponse:
    """Dashboard khusus 1 project terfilter sesuai role (D33, D34)."""
    evaluate_project_overdue(db, project_id=access.project.id, as_of_date=as_of_date)

    stmt = (
        select(Ticket)
        .options(selectinload(Ticket.category))
        .where(Ticket.project_id == access.project.id)
    )
    scope = "project"
    if not (access.is_pm or access.is_resolver):
        stmt = stmt.where(Ticket.requester_id == access.user.id)
        scope = "my_tickets"

    tickets = list(db.scalars(stmt).all())
    return _aggregate_tickets_dashboard(
        db,
        tickets=tickets,
        user_id=access.user.id,
        scope=scope,
        project=access.project,
    )


def get_global_dashboard(
    db: Session,
    *,
    current_user: User,
    as_of_date: date | None = None,
) -> DashboardSummaryResponse:
    """Dashboard lintas project sesuai hak akses user (D33, D34).

    - PM Admin: seluruh project.
    - PM/Resolver pada project tertentu: seluruh tiket project tersebut.
    - Requester: hanya tiket buatannya sendiri pada project yang diikuti.
    """
    if current_user.is_pm_admin:
        all_project_ids = list(db.scalars(select(Project.id)).all())
        for pid in all_project_ids:
            evaluate_project_overdue(db, project_id=pid, as_of_date=as_of_date)
        tickets = list(
            db.scalars(select(Ticket).options(selectinload(Ticket.category))).all()
        )
        return _aggregate_tickets_dashboard(
            db,
            tickets=tickets,
            user_id=current_user.id,
            scope="all_managed_projects",
            project=None,
        )

    memberships = list(
        db.scalars(
            select(ProjectMembership).where(
                ProjectMembership.user_id == current_user.id
            )
        ).all()
    )
    if not memberships:
        return _aggregate_tickets_dashboard(
            db,
            tickets=[],
            user_id=current_user.id,
            scope="my_tickets",
            project=None,
        )

    full_access_project_ids: list[int] = []
    requester_project_ids: list[int] = []
    for m in memberships:
        evaluate_project_overdue(db, project_id=m.project_id, as_of_date=as_of_date)
        if m.role in (ProjectRole.PM.value, ProjectRole.RESOLVER.value):
            full_access_project_ids.append(m.project_id)
        else:
            requester_project_ids.append(m.project_id)

    conditions = []
    if full_access_project_ids:
        conditions.append(Ticket.project_id.in_(full_access_project_ids))
    if requester_project_ids:
        conditions.append(
            (Ticket.project_id.in_(requester_project_ids))
            & (Ticket.requester_id == current_user.id)
        )

    stmt = (
        select(Ticket)
        .options(selectinload(Ticket.category))
        .where(or_(*conditions))
    )
    tickets = list(db.scalars(stmt).all())
    scope = "all_managed_projects" if full_access_project_ids else "my_tickets"
    return _aggregate_tickets_dashboard(
        db,
        tickets=tickets,
        user_id=current_user.id,
        scope=scope,
        project=None,
    )
