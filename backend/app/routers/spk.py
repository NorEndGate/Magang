from datetime import date
from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException, Path, Query, status
from sqlalchemy import select
from sqlalchemy.orm import selectinload

from app.core.permissions import (
    DbSession,
    MemberProjectAccess,
    ProjectAccess,
    require_project_resolver_or_pm,
)
from app.models.spk import SpkDecision
from app.models.ticket import Ticket, TicketStatus
from app.schemas.spk import (
    SpkDecisionResponse,
    SpkFinalizeRequest,
    SpkQueueRankingResponse,
    SpkSimulateRequest,
)
from app.services.spk_service import (
    ACTIVE_QUEUE_STATUSES,
    compute_project_queue_ranking,
    decision_to_response,
    finalize_ticket_with_spk,
    simulate_topsis_queue,
)
from app.services.ticket_service import ensure_ticket_visible


# [INTEGRATION NOTE - FRONTEND]
# Modul SPK TOPSIS terhubung ke endpoint berikut di bawah `/api/v1/projects/{project_id}/spk`:
# 1. POST /spk/tickets/{ticket_id}/finalize -> Finalisasi review tiket (urgensi, deadline final,
#    estimasi durasi maksimum) -> hitung TOPSIS sekali, simpan snapshot `spk_decisions`,
#    tetapkan `final_priority`, dan kunci urgensi+deadline (D21, D24, D29).
# 2. GET  /spk/tickets/{ticket_id}/decision -> Lihat snapshot skor, rank, bobot, & rincian matriks TOPSIS tiket.
# 3. GET  /spk/ranking?as_of_date=YYYY-MM-DD -> Tabel ranking TOPSIS antrean tiket aktif project
#    beserta angka antara (D_j, R_ij, Y_ij, A+, A-, D+, D-, V_i) untuk audit & transparansi.
# 4. POST /spk/simulate -> Simulator TOPSIS tanpa menyimpan ke DB untuk pengujian perbandingan manual (D39, D72).
#
# [INTEGRATION NOTE - AI]
# Modul AI (Hari 4) HANYA memberikan rekomendasi awal (`urgency`, rentang estimasi durasi)
# yang diverifikasi manusia di form Frontend sebelum dikirim ke `/spk/tickets/{ticket_id}/finalize`.
# Modul AI tidak boleh langsung memanggil finalisasi atau mengunci prioritas tiket secara otomatis (D21).
router = APIRouter(
    prefix="/projects/{project_id}/spk",
    tags=["spk"],
)

ResolverOrPmAccess = Annotated[ProjectAccess, Depends(require_project_resolver_or_pm)]


@router.post(
    "/tickets/{ticket_id}/finalize",
    response_model=SpkDecisionResponse,
    status_code=status.HTTP_201_CREATED,
)
def finalize_ticket_spk(
    ticket_id: Annotated[int, Path(gt=0)],
    payload: SpkFinalizeRequest,
    access: ResolverOrPmAccess,
    db: DbSession,
) -> SpkDecisionResponse:
    ticket = db.scalar(
        select(Ticket).where(
            Ticket.id == ticket_id,
            Ticket.project_id == access.project.id,
        )
    )
    if ticket is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Tiket tidak ditemukan pada project ini",
        )

    # D08: Resolver biasa (non-PM, non-Lead) tidak boleh memfinalisasi tiket tugas Resolver lain
    if (
        not access.is_pm
        and not access.is_lead_resolver
        and ticket.assigned_resolver_id is not None
        and ticket.assigned_resolver_id != access.user.id
    ):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Resolver hanya dapat memfinalisasi tiket tugasnya sendiri (D08)",
        )

    decision = finalize_ticket_with_spk(
        db,
        project_id=access.project.id,
        ticket=ticket,
        actor=access.user,
        payload=payload,
    )
    return decision_to_response(decision)


@router.get(
    "/tickets/{ticket_id}/decision",
    response_model=SpkDecisionResponse,
)
def get_ticket_spk_decision(
    ticket_id: Annotated[int, Path(gt=0)],
    access: MemberProjectAccess,
    db: DbSession,
) -> SpkDecisionResponse:
    ticket = db.scalar(
        select(Ticket).where(
            Ticket.id == ticket_id,
            Ticket.project_id == access.project.id,
        )
    )
    if ticket is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Tiket tidak ditemukan pada project ini",
        )
    ensure_ticket_visible(ticket, access)

    decision = db.scalar(
        select(SpkDecision)
        .options(
            selectinload(SpkDecision.ticket),
            selectinload(SpkDecision.decided_by),
        )
        .where(SpkDecision.ticket_id == ticket.id)
    )
    if decision is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Keputusan SPK belum difinalisasi untuk tiket ini",
        )
    return decision_to_response(decision)


@router.get("/ranking", response_model=SpkQueueRankingResponse)
def get_project_spk_ranking(
    access: ResolverOrPmAccess,
    db: DbSession,
    as_of_date: date | None = Query(
        default=None,
        description="Tanggal acuan hitung sisa hari kerja (YYYY-MM-DD, default hari ini).",
    ),
    include_statuses: list[TicketStatus] | None = Query(default=None),
) -> SpkQueueRankingResponse:
    statuses = (
        tuple(s.value for s in include_statuses)
        if include_statuses
        else ACTIVE_QUEUE_STATUSES
    )
    return compute_project_queue_ranking(
        db,
        project_id=access.project.id,
        reference_date=as_of_date or date.today(),
        statuses=statuses,
    )


@router.post("/simulate", response_model=SpkQueueRankingResponse)
def simulate_spk(
    payload: SpkSimulateRequest,
    access: ResolverOrPmAccess,
    db: DbSession,
) -> SpkQueueRankingResponse:
    return simulate_topsis_queue(
        db,
        project_id=access.project.id,
        payload=payload,
    )
