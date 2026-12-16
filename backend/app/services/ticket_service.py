from datetime import date

from fastapi import HTTPException, status
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.permissions import ProjectAccess
from app.models.project import Project
from app.models.spk import Holiday
from app.models.ticket import Ticket


def generate_ticket_code(db: Session, project: Project) -> str:
    """Generate kode tiket unik per project, mis. `IOT-0001`."""
    prefix = f"{project.code}-"
    existing_codes = db.scalars(
        select(Ticket.ticket_code).where(Ticket.project_id == project.id)
    ).all()
    max_seq = 0
    for code in existing_codes:
        if code.startswith(prefix):
            tail = code[len(prefix) :]
            if tail.isdigit():
                max_seq = max(max_seq, int(tail))
    return f"{prefix}{max_seq + 1:04d}"


def validate_business_day(
    db: Session,
    target_date: date,
    *,
    field_name: str = "final_deadline",
) -> None:
    """Tolak tanggal akhir pekan atau hari libur nasional (D28, D43)."""
    if target_date.weekday() >= 5:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
            detail=f"{field_name} tidak boleh jatuh pada akhir pekan (Sabtu/Minggu) (D43)",
        )
    holiday = db.scalar(select(Holiday).where(Holiday.holiday_date == target_date))
    if holiday is not None:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
            detail=f"{field_name} jatuh pada hari libur nasional: {holiday.name} (D43)",
        )


def ensure_ticket_visible(ticket: Ticket, access: ProjectAccess) -> None:
    """Tegakkan visibilitas tiket per role (D08, D09).

    - PM & Resolver: boleh melihat seluruh tiket dalam project yang diikuti.
    - Requester: hanya boleh melihat tiket yang dibuat sendiri.
    """
    if access.is_pm or access.is_resolver:
        return
    if ticket.requester_id != access.user.id:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Requester hanya dapat melihat tiket yang dibuat sendiri (D09)",
        )
