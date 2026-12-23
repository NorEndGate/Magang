from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException, Path, status
from sqlalchemy import select
from sqlalchemy.orm import selectinload

from app.core.permissions import (
    DbSession,
    MemberProjectAccess,
    ProjectAccess,
    require_project_resolver_or_pm,
)
from app.models.ai_notification import AiAnalysis, AiAnalysisStatus
from app.models.mixins import utcnow
from app.models.ticket import Ticket
from app.schemas.ai_dashboard import (
    AiAnalysisResponse,
    AiIngestRequest,
    AiReviewRequest,
    AiTicketAnalysisListResponse,
)
from app.services.ai_adapter import (
    analysis_to_response,
    ingest_ticket_ai_output,
    run_ticket_ai_analysis,
)
from app.services.ticket_service import ensure_ticket_visible


# [INTEGRATION NOTE - FRONTEND]
# Panel rekomendasi AI di halaman Detail Tiket terhubung ke:
# - GET  /api/v1/projects/{project_id}/tickets/{ticket_id}/ai-analysis
#        -> tampilkan hasil terbaru (`latest`) + status `ai_available`.
#           Jika `latest.status` adalah `"unavailable"` atau `"failed"`, tampilkan pesan
#           bahwa analisis AI belum tersedia & sediakan tombol "Coba Lagi".
# - POST /api/v1/projects/{project_id}/tickets/{ticket_id}/ai-analysis/run
#        -> tombol "Analisis Ulang / Coba Lagi" tanpa membuat tiket ganda.
# - POST /api/v1/projects/{project_id}/tickets/{ticket_id}/ai-analysis/{analysis_id}/review
#        -> tandai hasil rekomendasi AI sudah diverifikasi oleh PM/Resolver.
#
# [INTEGRATION NOTE - AI]
# - Endpoint `/ai-analysis/run` memanggil provider aktif di `app/services/ai_adapter.py`.
# - Endpoint `/ai-analysis/ingest` dapat dipakai tim AI untuk menguji langsung output JSON
#   model AI terhadap validator ketat backend (kategori, tipe data, panjang teks, fallback 'Lainnya').
router = APIRouter(
    prefix="/projects/{project_id}/tickets/{ticket_id}/ai-analysis",
    tags=["ai-analysis"],
)

ResolverOrPmAccess = Annotated[ProjectAccess, Depends(require_project_resolver_or_pm)]


def _get_ticket_or_404(db: DbSession, project_id: int, ticket_id: int) -> Ticket:
    ticket = db.scalar(
        select(Ticket).where(Ticket.id == ticket_id, Ticket.project_id == project_id)
    )
    if ticket is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Tiket tidak ditemukan pada project ini",
        )
    return ticket


@router.get("", response_model=AiTicketAnalysisListResponse)
def get_ticket_ai_analyses(
    ticket_id: Annotated[int, Path(gt=0)],
    access: MemberProjectAccess,
    db: DbSession,
) -> AiTicketAnalysisListResponse:
    ticket = _get_ticket_or_404(db, access.project.id, ticket_id)
    ensure_ticket_visible(ticket, access)

    records = list(
        db.scalars(
            select(AiAnalysis)
            .options(selectinload(AiAnalysis.reviewed_by))
            .where(AiAnalysis.ticket_id == ticket.id)
            .order_by(AiAnalysis.attempt_number.desc(), AiAnalysis.id.desc())
        ).all()
    )
    responses = [analysis_to_response(r) for r in records]
    latest = responses[0] if responses else None
    return AiTicketAnalysisListResponse(
        ticket_id=ticket.id,
        ticket_code=ticket.ticket_code,
        ai_available=bool(latest and latest.status == AiAnalysisStatus.SUCCESS.value),
        latest=latest,
        history=responses,
    )


@router.post(
    "/run",
    response_model=AiAnalysisResponse,
    status_code=status.HTTP_201_CREATED,
)
def trigger_or_retry_ai_analysis(
    ticket_id: Annotated[int, Path(gt=0)],
    access: MemberProjectAccess,
    db: DbSession,
) -> AiAnalysisResponse:
    """Jalankan atau retry analisis AI untuk 1 tiket tanpa menggandakan tiket (Konsep §5)."""
    ticket = _get_ticket_or_404(db, access.project.id, ticket_id)
    ensure_ticket_visible(ticket, access)
    record = run_ticket_ai_analysis(
        db,
        ticket=ticket,
        requested_by=access.user,
    )
    return analysis_to_response(record)


@router.post(
    "/ingest",
    response_model=AiAnalysisResponse,
    status_code=status.HTTP_201_CREATED,
)
def ingest_ai_analysis_output(
    ticket_id: Annotated[int, Path(gt=0)],
    payload: AiIngestRequest,
    access: ResolverOrPmAccess,
    db: DbSession,
) -> AiAnalysisResponse:
    """Validasi & simpan output JSON terstruktur AI untuk integrasi / QA tim AI."""
    ticket = _get_ticket_or_404(db, access.project.id, ticket_id)
    record = ingest_ticket_ai_output(
        db,
        ticket=ticket,
        provider_name=payload.provider_name,
        raw_output=payload.output,
        requested_by=access.user,
    )
    return analysis_to_response(record)


@router.post(
    "/{analysis_id}/review",
    response_model=AiAnalysisResponse,
)
def mark_ai_analysis_reviewed(
    ticket_id: Annotated[int, Path(gt=0)],
    analysis_id: Annotated[int, Path(gt=0)],
    payload: AiReviewRequest,
    access: ResolverOrPmAccess,
    db: DbSession,
) -> AiAnalysisResponse:
    ticket = _get_ticket_or_404(db, access.project.id, ticket_id)
    record = db.scalar(
        select(AiAnalysis)
        .options(selectinload(AiAnalysis.reviewed_by))
        .where(
            AiAnalysis.id == analysis_id,
            AiAnalysis.ticket_id == ticket.id,
        )
    )
    if record is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Riwayat analisis AI tidak ditemukan pada tiket ini",
        )
    if record.status != AiAnalysisStatus.SUCCESS.value:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Hanya analisis AI yang berstatus success yang dapat ditandai terverifikasi",
        )

    record.is_reviewed = True
    record.reviewed_by_id = access.user.id
    record.reviewed_at = utcnow()
    record.review_note = payload.review_note.strip()
    db.commit()

    loaded = db.scalar(
        select(AiAnalysis)
        .options(selectinload(AiAnalysis.reviewed_by))
        .where(AiAnalysis.id == record.id)
        .execution_options(populate_existing=True)
    )
    assert loaded is not None
    return analysis_to_response(loaded)
