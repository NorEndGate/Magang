from datetime import date

from fastapi import APIRouter, HTTPException, Query, status
from sqlalchemy import select

from app.core.permissions import CurrentUser, DbSession, PmAdminUser
from app.models.spk import Holiday
from app.schemas.spk import HolidayCreate, HolidayResponse


# [INTEGRATION NOTE - FRONTEND]
# Kalender hari libur nasional (D28, D43):
# - GET /api/v1/holidays?year=2026 -> dipakai Frontend untuk menonaktifkan tanggal libur
#   pada datepicker deadline tiket (selain Sabtu/Minggu).
# - POST / DELETE /api/v1/holidays -> dikelola oleh PM.
router = APIRouter(prefix="/holidays", tags=["holidays"])


@router.get("", response_model=list[HolidayResponse])
def list_holidays(
    _user: CurrentUser,
    db: DbSession,
    year: int | None = Query(default=None, ge=2020, le=2100),
) -> list[Holiday]:
    stmt = select(Holiday)
    if year is not None:
        stmt = stmt.where(
            Holiday.holiday_date >= date(year, 1, 1),
            Holiday.holiday_date <= date(year, 12, 31),
        )
    stmt = stmt.order_by(Holiday.holiday_date)
    return list(db.scalars(stmt).all())


@router.post("", response_model=HolidayResponse, status_code=status.HTTP_201_CREATED)
def create_holiday(
    payload: HolidayCreate,
    _pm: PmAdminUser,
    db: DbSession,
) -> Holiday:
    existing = db.scalar(
        select(Holiday).where(Holiday.holiday_date == payload.holiday_date)
    )
    if existing is not None:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Tanggal hari libur sudah terdaftar",
        )

    holiday = Holiday(
        holiday_date=payload.holiday_date,
        name=payload.name,
        description=payload.description,
    )
    db.add(holiday)
    db.commit()
    db.refresh(holiday)
    return holiday


@router.delete("/{holiday_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_holiday(
    holiday_id: int,
    _pm: PmAdminUser,
    db: DbSession,
) -> None:
    holiday = db.get(Holiday, holiday_id)
    if holiday is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Hari libur tidak ditemukan",
        )
    db.delete(holiday)
    db.commit()
