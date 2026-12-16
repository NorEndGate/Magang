from datetime import date
import json

from fastapi import HTTPException, status
from sqlalchemy import select
from sqlalchemy.orm import Session, selectinload

from app.models.project import ProblemCategory, ProjectComponent
from app.models.spk import Holiday, SpkConfiguration, SpkDecision
from app.models.ticket import Ticket, TicketStatus
from app.models.user import User
from app.schemas.spk import (
    SpkDecisionResponse,
    SpkFinalizeRequest,
    SpkQueueRankingResponse,
    SpkSimulateRequest,
    SpkTopsisRowResponse,
)
from app.spk.topsis import TicketCriteria, rank_tickets_detailed
from app.spk.workdays import count_workdays_to_deadline, validate_deadline_date


ACTIVE_QUEUE_STATUSES = (
    TicketStatus.OPEN.value,
    TicketStatus.IN_PROGRESS.value,
    TicketStatus.PENDING.value,
)


def get_holiday_dates(db: Session) -> set[date]:
    return set(db.scalars(select(Holiday.holiday_date)).all())


def get_or_create_spk_config(db: Session, project_id: int) -> SpkConfiguration:
    config = db.scalar(
        select(SpkConfiguration).where(SpkConfiguration.project_id == project_id)
    )
    if config is None:
        config = SpkConfiguration(project_id=project_id)
        db.add(config)
        db.flush()
    return config


def decision_to_response(decision: SpkDecision) -> SpkDecisionResponse:
    try:
        breakdown = json.loads(decision.calculation_breakdown_json or "{}")
    except json.JSONDecodeError:
        breakdown = {}

    return SpkDecisionResponse(
        id=decision.id,
        project_id=decision.project_id,
        ticket_id=decision.ticket_id,
        ticket_code=decision.ticket.ticket_code,
        decided_by_id=decision.decided_by_id,
        decided_by_name=decision.decided_by.full_name,
        reference_date=decision.reference_date,
        urgency=decision.urgency,
        final_deadline=decision.final_deadline,
        workdays_to_deadline=decision.workdays_to_deadline,
        max_estimated_days=decision.max_estimated_days,
        weight_urgency=decision.weight_urgency,
        weight_workdays_to_deadline=decision.weight_workdays_to_deadline,
        weight_max_estimated_days=decision.weight_max_estimated_days,
        threshold_medium=decision.threshold_medium,
        threshold_high=decision.threshold_high,
        queue_size=decision.queue_size,
        distance_best=decision.distance_best,
        distance_worst=decision.distance_worst,
        topsis_score=decision.topsis_score,
        topsis_rank=decision.topsis_rank,
        recommended_priority=decision.recommended_priority,
        final_priority=decision.final_priority,
        override_reason=decision.override_reason,
        calculation_breakdown=breakdown,
        created_at=decision.created_at,
    )


def compute_project_queue_ranking(
    db: Session,
    *,
    project_id: int,
    reference_date: date,
    statuses: tuple[str, ...] = ACTIVE_QUEUE_STATUSES,
) -> SpkQueueRankingResponse:
    """Hitung ranking TOPSIS live untuk antrean tiket aktif pada 1 project."""
    config = get_or_create_spk_config(db, project_id)
    holidays = get_holiday_dates(db)

    tickets = db.scalars(
        select(Ticket)
        .where(
            Ticket.project_id == project_id,
            Ticket.status.in_(statuses),
        )
        .order_by(Ticket.id)
    ).all()

    criteria_map: dict[str, TicketCriteria] = {}
    ticket_by_code: dict[str, Ticket] = {}
    skipped: list[str] = []

    for ticket in tickets:
        if (
            ticket.verified_urgency is None
            or ticket.final_deadline is None
            or ticket.estimated_days_max is None
        ):
            skipped.append(ticket.ticket_code)
            continue

        workdays = count_workdays_to_deadline(
            reference_date, ticket.final_deadline, holidays
        )
        criteria_map[ticket.ticket_code] = TicketCriteria(
            urgency=float(ticket.verified_urgency),
            workdays_to_deadline=float(workdays),
            max_estimated_days=float(ticket.estimated_days_max),
        )
        ticket_by_code[ticket.ticket_code] = ticket

    result = rank_tickets_detailed(
        criteria_map,
        config.weights_dict(),
        threshold_medium=config.threshold_medium,
        threshold_high=config.threshold_high,
    )

    rows: list[SpkTopsisRowResponse] = []
    for item in result.items:
        t = ticket_by_code[item.ticket_id]
        rows.append(
            SpkTopsisRowResponse(
                ticket_code=item.ticket_id,
                ticket_id=t.id,
                title=t.title,
                status=t.status,
                final_deadline=t.final_deadline,
                final_priority=t.final_priority,
                raw_criteria=item.raw_criteria,
                normalized_values=item.normalized_values,
                weighted_values=item.weighted_values,
                distance_best=item.distance_best,
                distance_worst=item.distance_worst,
                score=item.score,
                rank=item.rank,
                recommended_priority=item.recommended_priority,
            )
        )

    return SpkQueueRankingResponse(
        project_id=project_id,
        reference_date=reference_date,
        criteria_directions=result.criteria_directions,
        raw_weights=result.raw_weights,
        normalized_weights=result.normalized_weights,
        denominators=result.denominators,
        ideal_best=result.ideal_best,
        ideal_worst=result.ideal_worst,
        threshold_medium=result.threshold_medium,
        threshold_high=result.threshold_high,
        ranked_count=len(rows),
        skipped_incomplete_ticket_codes=skipped,
        items=rows,
    )


def finalize_ticket_with_spk(
    db: Session,
    *,
    project_id: int,
    ticket: Ticket,
    actor: User,
    payload: SpkFinalizeRequest,
) -> SpkDecision:
    """Finalisasi review tiket, hitung SPK TOPSIS sekali, simpan snapshot, & kunci (D21, D24, D29)."""
    if ticket.status in (TicketStatus.CLOSED.value, TicketStatus.CANCELLED.value):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Tiket yang sudah Closed atau Cancelled tidak dapat difinalisasi SPK",
        )

    existing_decision = db.scalar(
        select(SpkDecision).where(SpkDecision.ticket_id == ticket.id)
    )
    if ticket.is_locked or existing_decision is not None:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Prioritas SPK tiket ini sudah difinalisasi dan terkunci (D24, D29)",
        )

    if payload.category_id is not None:
        cat = db.scalar(
            select(ProblemCategory).where(
                ProblemCategory.id == payload.category_id,
                ProblemCategory.project_id == project_id,
                ProblemCategory.is_active.is_(True),
            )
        )
        if cat is None:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Kategori tidak valid atau tidak aktif pada project ini",
            )
        ticket.category_id = payload.category_id

    if payload.component_id is not None:
        comp = db.scalar(
            select(ProjectComponent).where(
                ProjectComponent.id == payload.component_id,
                ProjectComponent.project_id == project_id,
                ProjectComponent.is_active.is_(True),
            )
        )
        if comp is None:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Komponen tidak valid atau tidak aktif pada project ini",
            )
        ticket.component_id = payload.component_id

    holidays = get_holiday_dates(db)
    is_valid_day, err_msg = validate_deadline_date(payload.final_deadline, holidays)
    if not is_valid_day:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
            detail=f"{err_msg} (D43)",
        )

    reference_date = payload.reference_date or date.today()
    config = get_or_create_spk_config(db, project_id)

    # Susun antrean aktif project + tiket target yang sedang difinalisasi
    active_tickets = db.scalars(
        select(Ticket)
        .where(
            Ticket.project_id == project_id,
            Ticket.status.in_(ACTIVE_QUEUE_STATUSES),
            Ticket.id != ticket.id,
        )
        .order_by(Ticket.id)
    ).all()

    criteria_map: dict[str, TicketCriteria] = {}
    for other in active_tickets:
        if (
            other.verified_urgency is None
            or other.final_deadline is None
            or other.estimated_days_max is None
        ):
            continue
        other_workdays = count_workdays_to_deadline(
            reference_date, other.final_deadline, holidays
        )
        criteria_map[other.ticket_code] = TicketCriteria(
            urgency=float(other.verified_urgency),
            workdays_to_deadline=float(other_workdays),
            max_estimated_days=float(other.estimated_days_max),
        )

    target_workdays = count_workdays_to_deadline(
        reference_date, payload.final_deadline, holidays
    )
    criteria_map[ticket.ticket_code] = TicketCriteria(
        urgency=float(payload.verified_urgency),
        workdays_to_deadline=float(target_workdays),
        max_estimated_days=float(payload.estimated_days_max),
    )

    result = rank_tickets_detailed(
        criteria_map,
        config.weights_dict(),
        threshold_medium=config.threshold_medium,
        threshold_high=config.threshold_high,
    )

    target_detail = next(
        item for item in result.items if item.ticket_id == ticket.ticket_code
    )
    final_priority = (
        payload.final_priority_override.value
        if payload.final_priority_override is not None
        else target_detail.recommended_priority
    )

    # Update tiket & kunci urgensi + deadline final (D29)
    ticket.verified_urgency = payload.verified_urgency
    ticket.final_deadline = payload.final_deadline
    ticket.estimated_days_min = payload.estimated_days_min
    ticket.estimated_days_max = payload.estimated_days_max
    ticket.final_priority = final_priority
    ticket.is_locked = True

    breakdown_payload = {
        "method": "TOPSIS (Vector Normalization)",
        "criteria_directions": result.criteria_directions,
        "normalized_weights": result.normalized_weights,
        "denominators": result.denominators,
        "ideal_best": result.ideal_best,
        "ideal_worst": result.ideal_worst,
        "raw_criteria": target_detail.raw_criteria,
        "normalized_values": target_detail.normalized_values,
        "weighted_values": target_detail.weighted_values,
        "queue_ticket_codes": [item.ticket_id for item in result.items],
    }

    decision = SpkDecision(
        project_id=project_id,
        ticket_id=ticket.id,
        decided_by_id=actor.id,
        reference_date=reference_date,
        urgency=payload.verified_urgency,
        final_deadline=payload.final_deadline,
        workdays_to_deadline=target_workdays,
        max_estimated_days=payload.estimated_days_max,
        weight_urgency=config.weight_urgency,
        weight_workdays_to_deadline=config.weight_workdays_to_deadline,
        weight_max_estimated_days=config.weight_max_estimated_days,
        threshold_medium=config.threshold_medium,
        threshold_high=config.threshold_high,
        queue_size=len(result.items),
        distance_best=target_detail.distance_best,
        distance_worst=target_detail.distance_worst,
        topsis_score=target_detail.score,
        topsis_rank=target_detail.rank,
        recommended_priority=target_detail.recommended_priority,
        final_priority=final_priority,
        override_reason=payload.override_reason.strip(),
        calculation_breakdown_json=json.dumps(breakdown_payload),
    )
    db.add(decision)
    db.commit()

    loaded = db.scalar(
        select(SpkDecision)
        .options(
            selectinload(SpkDecision.ticket),
            selectinload(SpkDecision.decided_by),
        )
        .where(SpkDecision.id == decision.id)
    )
    assert loaded is not None
    return loaded


def simulate_topsis_queue(
    db: Session,
    *,
    project_id: int,
    payload: SpkSimulateRequest,
) -> SpkQueueRankingResponse:
    """Jalankan simulasi TOPSIS tanpa menulis ke DB untuk verifikasi manual (D39, D72)."""
    reference_date = payload.reference_date or date.today()
    config = get_or_create_spk_config(db, project_id)
    holidays = get_holiday_dates(db) | set(payload.extra_holidays)

    if payload.weights is not None:
        weights = {
            "urgency": payload.weights.weight_urgency,
            "workdays_to_deadline": payload.weights.weight_workdays_to_deadline,
            "max_estimated_days": payload.weights.weight_max_estimated_days,
        }
        threshold_medium = payload.weights.threshold_medium
        threshold_high = payload.weights.threshold_high
    else:
        weights = config.weights_dict()
        threshold_medium = config.threshold_medium
        threshold_high = config.threshold_high

    criteria_map: dict[str, TicketCriteria] = {}
    deadlines_by_code: dict[str, date | None] = {}

    for item in payload.tickets:
        if item.ticket_code in criteria_map:
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
                detail=f"ticket_code duplikat dalam simulasi: {item.ticket_code}",
            )

        if item.final_deadline is not None:
            is_valid_day, err_msg = validate_deadline_date(item.final_deadline, holidays)
            if not is_valid_day:
                raise HTTPException(
                    status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
                    detail=f"Tiket {item.ticket_code}: {err_msg} (D43)",
                )
            workdays = float(
                count_workdays_to_deadline(
                    reference_date, item.final_deadline, holidays
                )
            )
        else:
            assert item.workdays_to_deadline is not None
            workdays = float(item.workdays_to_deadline)

        criteria_map[item.ticket_code] = TicketCriteria(
            urgency=float(item.urgency),
            workdays_to_deadline=workdays,
            max_estimated_days=float(item.max_estimated_days),
        )
        deadlines_by_code[item.ticket_code] = item.final_deadline

    result = rank_tickets_detailed(
        criteria_map,
        weights,
        threshold_medium=threshold_medium,
        threshold_high=threshold_high,
    )

    return SpkQueueRankingResponse(
        project_id=project_id,
        reference_date=reference_date,
        criteria_directions=result.criteria_directions,
        raw_weights=result.raw_weights,
        normalized_weights=result.normalized_weights,
        denominators=result.denominators,
        ideal_best=result.ideal_best,
        ideal_worst=result.ideal_worst,
        threshold_medium=result.threshold_medium,
        threshold_high=result.threshold_high,
        ranked_count=len(result.items),
        skipped_incomplete_ticket_codes=[],
        items=[
            SpkTopsisRowResponse(
                ticket_code=item.ticket_id,
                final_deadline=deadlines_by_code.get(item.ticket_id),
                raw_criteria=item.raw_criteria,
                normalized_values=item.normalized_values,
                weighted_values=item.weighted_values,
                distance_best=item.distance_best,
                distance_worst=item.distance_worst,
                score=item.score,
                rank=item.rank,
                recommended_priority=item.recommended_priority,
            )
            for item in result.items
        ],
    )
