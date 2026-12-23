from typing import Annotated

from fastapi import (
    APIRouter,
    Depends,
    File,
    HTTPException,
    Path,
    Query,
    UploadFile,
    status,
)
from fastapi.responses import FileResponse
from sqlalchemy import or_, select
from sqlalchemy.orm import selectinload

from app.config import settings
from app.core.permissions import (
    DbSession,
    MemberProjectAccess,
    PmProjectAccess,
    ProjectAccess,
    require_project_lead_or_pm,
    require_project_resolver_or_pm,
)
from app.models.mixins import utcnow
from app.models.project import (
    ProblemCategory,
    ProjectComponent,
    ProjectMembership,
    ProjectRole,
)
from app.models.ticket import (
    CancellationRequest,
    CancellationRequestStatus,
    PriorityLabel,
    Ticket,
    TicketAssignment,
    TicketAttachment,
    TicketComment,
    TicketStatus,
    TicketStatusHistory,
)
from app.schemas.ticket import (
    CancellationRequestResponse,
    CancellationReviewRequest,
    TicketAssignRequest,
    TicketAssignmentResponse,
    TicketAttachmentResponse,
    TicketCancelRequest,
    TicketCancelResponse,
    TicketCommentCreate,
    TicketCommentResponse,
    TicketCreate,
    TicketDetailResponse,
    TicketStatusHistoryResponse,
    TicketStatusTransitionRequest,
    TicketSummaryResponse,
    TicketUpdateReview,
    UserBrief,
)
from app.services.attachment_storage import (
    resolve_attachment_path,
    validate_and_save_image,
)
from app.services.ticket_service import (
    ensure_ticket_visible,
    generate_ticket_code,
    validate_business_day,
)


# [INTEGRATION NOTE - FRONTEND]
# Seluruh alur Core Ticketing terhubung ke router ini di bawah `/api/v1/projects/{project_id}/tickets`:
# - POST   /tickets                                  -> buat tiket baru (form pelaporan)
# - GET    /tickets?search=&status=&priority=&...    -> daftar & filter tiket sesuai role
# - GET    /tickets/{ticket_id}                      -> detail lengkap tiket + histori + komentar + lampiran
# - PATCH  /tickets/{ticket_id}                      -> update klasifikasi/estimasi/deadline oleh PM/Resolver
# - POST   /tickets/{ticket_id}/assign               -> penugasan 1 Resolver utama oleh Lead Resolver / PM
# - POST   /tickets/{ticket_id}/status               -> transisi status (Open->In Progress<->Pending->Resolved->Closed)
# - GET/POST /tickets/{ticket_id}/comments           -> komentar kolaborasi
# - GET/POST /tickets/{ticket_id}/attachments        -> unggah bukti gambar (multipart/form-data field `file`)
# - GET    /tickets/{ticket_id}/attachments/{id}/download -> unduh lampiran gambar (memerlukan Bearer JWT)
# - POST   /tickets/{ticket_id}/cancel               -> batal langsung (Open) atau ajukan pembatalan (In Progress)
# - POST   /tickets/{ticket_id}/cancellation-requests/{req_id}/review -> PM approve/reject pembatalan
#
# [INTEGRATION NOTE - AI]
# - Lampiran di `/attachments` HANYA untuk bukti visual Resolver dan TIDAK dikirim ke AI (D16).
# - Di Hari 4, analisis AI akan otomatis/terpisah membaca teks tiket + `build_project_ai_context`
#   serta menyimpan rekomendasi di tabel `ai_analyses` tanpa menghalangi pembuatan tiket di sini.
router = APIRouter(
    prefix="/projects/{project_id}/tickets",
    tags=["tickets"],
)

LeadOrPmAccess = Annotated[ProjectAccess, Depends(require_project_lead_or_pm)]
ResolverOrPmAccess = Annotated[ProjectAccess, Depends(require_project_resolver_or_pm)]

TERMINAL_STATUSES = frozenset({TicketStatus.CLOSED.value, TicketStatus.CANCELLED.value})


def _load_ticket_detail_query(project_id: int, ticket_id: int):
    return (
        select(Ticket)
        .options(
            selectinload(Ticket.requester),
            selectinload(Ticket.assigned_resolver),
            selectinload(Ticket.category),
            selectinload(Ticket.component),
            selectinload(Ticket.assignments).selectinload(TicketAssignment.resolver),
            selectinload(Ticket.assignments).selectinload(TicketAssignment.assigned_by),
            selectinload(Ticket.comments).selectinload(TicketComment.author),
            selectinload(Ticket.attachments).selectinload(TicketAttachment.uploaded_by),
            selectinload(Ticket.status_histories).selectinload(
                TicketStatusHistory.changed_by
            ),
            selectinload(Ticket.cancellation_requests).selectinload(
                CancellationRequest.requested_by
            ),
            selectinload(Ticket.cancellation_requests).selectinload(
                CancellationRequest.reviewed_by
            ),
        )
        .where(Ticket.id == ticket_id, Ticket.project_id == project_id)
        .execution_options(populate_existing=True)
    )


def _get_ticket_or_404(db: DbSession, project_id: int, ticket_id: int) -> Ticket:
    ticket = db.scalar(_load_ticket_detail_query(project_id, ticket_id))
    if ticket is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Tiket tidak ditemukan pada project ini",
        )
    return ticket


def _attachment_to_response(
    project_id: int, att: TicketAttachment
) -> TicketAttachmentResponse:
    return TicketAttachmentResponse(
        id=att.id,
        ticket_id=att.ticket_id,
        uploaded_by=UserBrief.model_validate(att.uploaded_by),
        original_filename=att.original_filename,
        content_type=att.content_type,
        file_size=att.file_size,
        download_url=(
            f"{settings.api_v1_prefix}/projects/{project_id}"
            f"/tickets/{att.ticket_id}/attachments/{att.id}/download"
        ),
        created_at=att.created_at,
    )


def _cancellation_to_response(
    req: CancellationRequest,
) -> CancellationRequestResponse:
    return CancellationRequestResponse(
        id=req.id,
        ticket_id=req.ticket_id,
        requested_by=UserBrief.model_validate(req.requested_by),
        reason=req.reason,
        status=req.status,
        reviewed_by=(
            UserBrief.model_validate(req.reviewed_by) if req.reviewed_by else None
        ),
        review_note=req.review_note,
        reviewed_at=req.reviewed_at,
        created_at=req.created_at,
    )


def _ticket_to_summary(ticket: Ticket) -> TicketSummaryResponse:
    return TicketSummaryResponse(
        id=ticket.id,
        ticket_code=ticket.ticket_code,
        project_id=ticket.project_id,
        title=ticket.title,
        status=ticket.status,
        requester=UserBrief.model_validate(ticket.requester),
        assigned_resolver=(
            UserBrief.model_validate(ticket.assigned_resolver)
            if ticket.assigned_resolver
            else None
        ),
        category_id=ticket.category_id,
        category_name=ticket.category.name if ticket.category else None,
        component_id=ticket.component_id,
        component_name=ticket.component.name if ticket.component else None,
        verified_urgency=ticket.verified_urgency,
        estimated_days_min=ticket.estimated_days_min,
        estimated_days_max=ticket.estimated_days_max,
        proposed_deadline=ticket.proposed_deadline,
        final_deadline=ticket.final_deadline,
        final_priority=ticket.final_priority,
        is_locked=ticket.is_locked,
        has_pending_cancellation=ticket.has_pending_cancellation,
        is_overdue=ticket.is_overdue,
        created_at=ticket.created_at,
        updated_at=ticket.updated_at,
    )


def _ticket_to_detail(ticket: Ticket) -> TicketDetailResponse:
    summary = _ticket_to_summary(ticket)
    return TicketDetailResponse(
        **summary.model_dump(),
        description=ticket.description,
        impacted_people=ticket.impacted_people,
        impacted_component_text=ticket.impacted_component_text,
        steps_tried=ticket.steps_tried,
        resolution_note=ticket.resolution_note,
        started_at=ticket.started_at,
        resolved_at=ticket.resolved_at,
        closed_at=ticket.closed_at,
        cancelled_at=ticket.cancelled_at,
        assignments=[
            TicketAssignmentResponse(
                id=a.id,
                ticket_id=a.ticket_id,
                resolver=UserBrief.model_validate(a.resolver),
                assigned_by=UserBrief.model_validate(a.assigned_by),
                note=a.note,
                is_active=a.is_active,
                created_at=a.created_at,
            )
            for a in ticket.assignments
        ],
        comments=[
            TicketCommentResponse(
                id=c.id,
                ticket_id=c.ticket_id,
                author=UserBrief.model_validate(c.author),
                body=c.body,
                created_at=c.created_at,
                updated_at=c.updated_at,
            )
            for c in ticket.comments
        ],
        attachments=[
            _attachment_to_response(ticket.project_id, att)
            for att in ticket.attachments
        ],
        status_histories=[
            TicketStatusHistoryResponse(
                id=h.id,
                ticket_id=h.ticket_id,
                from_status=h.from_status,
                to_status=h.to_status,
                changed_by=UserBrief.model_validate(h.changed_by),
                note=h.note,
                created_at=h.created_at,
            )
            for h in ticket.status_histories
        ],
        cancellation_requests=[
            _cancellation_to_response(req) for req in ticket.cancellation_requests
        ],
    )


def _validate_category_and_component(
    db: DbSession,
    project_id: int,
    category_id: int | None,
    component_id: int | None,
) -> None:
    if category_id is not None:
        category = db.scalar(
            select(ProblemCategory).where(
                ProblemCategory.id == category_id,
                ProblemCategory.project_id == project_id,
                ProblemCategory.is_active.is_(True),
            )
        )
        if category is None:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Kategori tidak valid atau tidak aktif pada project ini",
            )
    if component_id is not None:
        component = db.scalar(
            select(ProjectComponent).where(
                ProjectComponent.id == component_id,
                ProjectComponent.project_id == project_id,
                ProjectComponent.is_active.is_(True),
            )
        )
        if component is None:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Komponen tidak valid atau tidak aktif pada project ini",
            )


@router.post(
    "",
    response_model=TicketDetailResponse,
    status_code=status.HTTP_201_CREATED,
)
def create_ticket(
    payload: TicketCreate,
    access: MemberProjectAccess,
    db: DbSession,
) -> TicketDetailResponse:
    if not access.project.is_active:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Project sedang tidak aktif",
        )

    _validate_category_and_component(
        db, access.project.id, payload.category_id, payload.component_id
    )

    ticket = Ticket(
        ticket_code=generate_ticket_code(db, access.project),
        project_id=access.project.id,
        requester_id=access.user.id,
        title=payload.title,
        description=payload.description,
        impacted_people=payload.impacted_people,
        impacted_component_text=payload.impacted_component_text,
        steps_tried=payload.steps_tried.strip(),
        proposed_deadline=payload.proposed_deadline,
        category_id=payload.category_id,
        component_id=payload.component_id,
        status=TicketStatus.OPEN.value,
    )
    db.add(ticket)
    db.flush()

    db.add(
        TicketStatusHistory(
            ticket_id=ticket.id,
            from_status=None,
            to_status=TicketStatus.OPEN.value,
            changed_by_id=access.user.id,
            note="Tiket dibuat",
        )
    )
    db.commit()

    # [INTEGRATION NOTE - AI]
    # Hook otomatis non-blocking saat AI diaktifkan (`AI_ENABLED=true`):
    # Tiket sudah di-commit terlebih dahulu sehingga kegagalan AI TIDAK PERNAH
    # membatalkan atau menggandakan pembuatan tiket (Konsep §1 & §5).
    if settings.ai_enabled:
        from app.services.ai_adapter import run_ticket_ai_analysis

        try:
            run_ticket_ai_analysis(db, ticket=ticket, requested_by=access.user)
        except Exception:
            pass

    loaded = _get_ticket_or_404(db, access.project.id, ticket.id)
    return _ticket_to_detail(loaded)


@router.get("", response_model=list[TicketSummaryResponse])
def list_tickets(
    access: MemberProjectAccess,
    db: DbSession,
    search: str | None = Query(default=None, min_length=1, max_length=100),
    ticket_status: TicketStatus | None = Query(default=None, alias="status"),
    category_id: int | None = Query(default=None, gt=0),
    priority: PriorityLabel | None = Query(default=None),
    assigned_resolver_id: int | None = Query(default=None, gt=0),
    is_overdue: bool | None = Query(default=None),
    has_pending_cancellation: bool | None = Query(default=None),
) -> list[TicketSummaryResponse]:
    stmt = (
        select(Ticket)
        .options(
            selectinload(Ticket.requester),
            selectinload(Ticket.assigned_resolver),
            selectinload(Ticket.category),
            selectinload(Ticket.component),
        )
        .where(Ticket.project_id == access.project.id)
    )

    # D09: Requester hanya melihat tiket yang dibuat sendiri
    if not (access.is_pm or access.is_resolver):
        stmt = stmt.where(Ticket.requester_id == access.user.id)

    if search:
        pattern = f"%{search.strip()}%"
        stmt = stmt.where(
            or_(
                Ticket.ticket_code.ilike(pattern),
                Ticket.title.ilike(pattern),
                Ticket.description.ilike(pattern),
            )
        )
    if ticket_status is not None:
        stmt = stmt.where(Ticket.status == ticket_status.value)
    if category_id is not None:
        stmt = stmt.where(Ticket.category_id == category_id)
    if priority is not None:
        stmt = stmt.where(Ticket.final_priority == priority.value)
    if assigned_resolver_id is not None:
        stmt = stmt.where(Ticket.assigned_resolver_id == assigned_resolver_id)
    if is_overdue is not None:
        stmt = stmt.where(Ticket.is_overdue == is_overdue)
    if has_pending_cancellation is not None:
        stmt = stmt.where(Ticket.has_pending_cancellation == has_pending_cancellation)

    stmt = stmt.order_by(Ticket.created_at.desc(), Ticket.id.desc())
    tickets = db.scalars(stmt).all()
    return [_ticket_to_summary(t) for t in tickets]


@router.get("/{ticket_id}", response_model=TicketDetailResponse)
def get_ticket_detail(
    ticket_id: Annotated[int, Path(gt=0)],
    access: MemberProjectAccess,
    db: DbSession,
) -> TicketDetailResponse:
    ticket = _get_ticket_or_404(db, access.project.id, ticket_id)
    ensure_ticket_visible(ticket, access)
    return _ticket_to_detail(ticket)


@router.patch("/{ticket_id}", response_model=TicketDetailResponse)
def update_ticket_review(
    ticket_id: Annotated[int, Path(gt=0)],
    payload: TicketUpdateReview,
    access: ResolverOrPmAccess,
    db: DbSession,
) -> TicketDetailResponse:
    ticket = _get_ticket_or_404(db, access.project.id, ticket_id)
    if ticket.status in TERMINAL_STATUSES:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Tiket yang sudah Closed atau Cancelled tidak dapat diubah",
        )

    # D08: Resolver non-PM hanya dapat mengubah tiket tugasnya atau tiket Open yang belum di-assign
    if (
        not access.is_pm
        and ticket.assigned_resolver_id is not None
        and ticket.assigned_resolver_id != access.user.id
        and not access.is_lead_resolver
    ):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Resolver hanya dapat mengubah tiket yang ditugaskan kepadanya (D08)",
        )

    # D29: Urgensi & deadline final terkunci setelah finalisasi SPK
    if ticket.is_locked:
        if (
            payload.verified_urgency is not None
            and payload.verified_urgency != ticket.verified_urgency
        ):
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail="Urgensi terverifikasi sudah terkunci dan tidak dapat diubah (D29)",
            )
        if (
            payload.final_deadline is not None
            and payload.final_deadline != ticket.final_deadline
        ):
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail="Deadline final sudah terkunci dan tidak dapat diubah (D29)",
            )

    _validate_category_and_component(
        db, access.project.id, payload.category_id, payload.component_id
    )

    if payload.final_deadline is not None:
        validate_business_day(db, payload.final_deadline, field_name="final_deadline")

    new_min = (
        payload.estimated_days_min
        if payload.estimated_days_min is not None
        else ticket.estimated_days_min
    )
    new_max = (
        payload.estimated_days_max
        if payload.estimated_days_max is not None
        else ticket.estimated_days_max
    )
    if new_min is not None and new_max is not None and new_min > new_max:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
            detail="estimated_days_min tidak boleh lebih besar dari estimated_days_max",
        )

    if payload.category_id is not None:
        ticket.category_id = payload.category_id
    if payload.component_id is not None:
        ticket.component_id = payload.component_id
    if payload.verified_urgency is not None:
        ticket.verified_urgency = payload.verified_urgency
    if payload.estimated_days_min is not None:
        ticket.estimated_days_min = payload.estimated_days_min
    if payload.estimated_days_max is not None:
        ticket.estimated_days_max = payload.estimated_days_max
    if payload.final_deadline is not None:
        ticket.final_deadline = payload.final_deadline
    if payload.final_priority is not None:
        ticket.final_priority = payload.final_priority.value

    db.commit()
    loaded = _get_ticket_or_404(db, access.project.id, ticket.id)
    return _ticket_to_detail(loaded)


@router.post("/{ticket_id}/assign", response_model=TicketDetailResponse)
def assign_ticket(
    ticket_id: Annotated[int, Path(gt=0)],
    payload: TicketAssignRequest,
    access: LeadOrPmAccess,
    db: DbSession,
) -> TicketDetailResponse:
    """Penugasan 1 Resolver utama aktif oleh Lead Resolver atau PM (D02, D07, D10)."""
    ticket = _get_ticket_or_404(db, access.project.id, ticket_id)
    if ticket.status in TERMINAL_STATUSES:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Tiket yang sudah Closed atau Cancelled tidak dapat ditugaskan",
        )

    resolver_membership = db.scalar(
        select(ProjectMembership)
        .options(selectinload(ProjectMembership.user))
        .where(
            ProjectMembership.project_id == access.project.id,
            ProjectMembership.user_id == payload.resolver_id,
            ProjectMembership.role == ProjectRole.RESOLVER.value,
        )
    )
    if resolver_membership is None or not resolver_membership.user.is_active:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Target penugasan harus merupakan Resolver aktif pada project ini",
        )

    for prev in ticket.assignments:
        if prev.is_active:
            prev.is_active = False

    ticket.assigned_resolver_id = payload.resolver_id
    db.add(
        TicketAssignment(
            ticket_id=ticket.id,
            resolver_id=payload.resolver_id,
            assigned_by_id=access.user.id,
            note=payload.note.strip(),
            is_active=True,
        )
    )
    db.commit()

    loaded = _get_ticket_or_404(db, access.project.id, ticket.id)
    return _ticket_to_detail(loaded)


@router.post("/{ticket_id}/status", response_model=TicketDetailResponse)
def transition_ticket_status(
    ticket_id: Annotated[int, Path(gt=0)],
    payload: TicketStatusTransitionRequest,
    access: ResolverOrPmAccess,
    db: DbSession,
) -> TicketDetailResponse:
    """Jalankan transisi status tiket sesuai state machine & aturan izin (D08, D11, D20)."""
    ticket = _get_ticket_or_404(db, access.project.id, ticket_id)
    current = ticket.status
    target = payload.to_status.value

    if target == TicketStatus.CANCELLED.value:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Gunakan endpoint /cancel untuk membatalkan tiket (D06, D12)",
        )
    if current == target:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Tiket sudah berstatus '{current}'",
        )

    allowed_transitions: dict[str, set[str]] = {
        TicketStatus.OPEN.value: {TicketStatus.IN_PROGRESS.value},
        TicketStatus.IN_PROGRESS.value: {
            TicketStatus.PENDING.value,
            TicketStatus.RESOLVED.value,
        },
        TicketStatus.PENDING.value: {TicketStatus.IN_PROGRESS.value},
        TicketStatus.RESOLVED.value: {
            TicketStatus.CLOSED.value,
            TicketStatus.IN_PROGRESS.value,  # Reopen oleh PM
        },
        TicketStatus.CLOSED.value: set(),
        TicketStatus.CANCELLED.value: set(),
    }
    if target not in allowed_transitions.get(current, set()):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Transisi status dari '{current}' ke '{target}' tidak diizinkan",
        )

    # Aturan izin per transisi
    if current == TicketStatus.RESOLVED.value:
        # D11: Hanya PM yang memverifikasi/menutup atau membuka kembali tiket Resolved
        if not access.is_pm:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Hanya PM yang dapat memverifikasi, menutup, atau membuka kembali tiket Resolved (D11)",
            )
    else:
        # D08: Resolver hanya boleh mengubah status tiket yang ditugaskan kepadanya
        if not access.is_pm and ticket.assigned_resolver_id != access.user.id:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Hanya Resolver yang ditugaskan atau PM yang dapat mengubah status tiket ini (D08)",
            )

    note = payload.note.strip()
    now = utcnow()

    if current == TicketStatus.OPEN.value and target == TicketStatus.IN_PROGRESS.value:
        if ticket.assigned_resolver_id is None:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Tiket harus ditugaskan ke seorang Resolver sebelum masuk In Progress (D10)",
            )
        if ticket.final_deadline is None:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Deadline final wajib ditetapkan sebelum tiket mulai ditangani (D20)",
            )
        if ticket.started_at is None:
            ticket.started_at = now

    elif target == TicketStatus.PENDING.value:
        if not note:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Catatan alasan tertunda (note) wajib diisi saat mengubah ke Pending",
            )

    elif target == TicketStatus.RESOLVED.value:
        resolution_text = (payload.resolution_note or "").strip()
        if not resolution_text:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Catatan solusi (resolution_note) wajib diisi saat mengubah ke Resolved",
            )
        ticket.resolution_note = resolution_text
        ticket.resolved_at = now
        if not note:
            note = resolution_text

    elif target == TicketStatus.CLOSED.value:
        ticket.closed_at = now

    elif (
        current == TicketStatus.RESOLVED.value
        and target == TicketStatus.IN_PROGRESS.value
    ):
        if not note:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Catatan alasan penolakan/reopen (note) wajib diisi oleh PM",
            )
        ticket.resolved_at = None

    ticket.status = target
    db.add(
        TicketStatusHistory(
            ticket_id=ticket.id,
            from_status=current,
            to_status=target,
            changed_by_id=access.user.id,
            note=note,
        )
    )
    db.commit()

    loaded = _get_ticket_or_404(db, access.project.id, ticket.id)
    return _ticket_to_detail(loaded)


# --- Comments (D08, D09, D10) ---


@router.get("/{ticket_id}/comments", response_model=list[TicketCommentResponse])
def list_ticket_comments(
    ticket_id: Annotated[int, Path(gt=0)],
    access: MemberProjectAccess,
    db: DbSession,
) -> list[TicketCommentResponse]:
    ticket = _get_ticket_or_404(db, access.project.id, ticket_id)
    ensure_ticket_visible(ticket, access)
    return [
        TicketCommentResponse(
            id=c.id,
            ticket_id=c.ticket_id,
            author=UserBrief.model_validate(c.author),
            body=c.body,
            created_at=c.created_at,
            updated_at=c.updated_at,
        )
        for c in ticket.comments
    ]


@router.post(
    "/{ticket_id}/comments",
    response_model=TicketCommentResponse,
    status_code=status.HTTP_201_CREATED,
)
def add_ticket_comment(
    ticket_id: Annotated[int, Path(gt=0)],
    payload: TicketCommentCreate,
    access: MemberProjectAccess,
    db: DbSession,
) -> TicketCommentResponse:
    ticket = _get_ticket_or_404(db, access.project.id, ticket_id)
    ensure_ticket_visible(ticket, access)
    if ticket.status in TERMINAL_STATUSES:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Tidak dapat menambahkan komentar pada tiket yang sudah Closed atau Cancelled",
        )

    comment = TicketComment(
        ticket_id=ticket.id,
        author_id=access.user.id,
        body=payload.body,
    )
    db.add(comment)
    db.commit()
    loaded = db.scalar(
        select(TicketComment)
        .options(selectinload(TicketComment.author))
        .where(TicketComment.id == comment.id)
    )
    assert loaded is not None
    return TicketCommentResponse(
        id=loaded.id,
        ticket_id=loaded.ticket_id,
        author=UserBrief.model_validate(loaded.author),
        body=loaded.body,
        created_at=loaded.created_at,
        updated_at=loaded.updated_at,
    )


# --- Attachments (D16: bukti gambar untuk Resolver, tidak dikirim ke AI) ---


@router.get("/{ticket_id}/attachments", response_model=list[TicketAttachmentResponse])
def list_ticket_attachments(
    ticket_id: Annotated[int, Path(gt=0)],
    access: MemberProjectAccess,
    db: DbSession,
) -> list[TicketAttachmentResponse]:
    ticket = _get_ticket_or_404(db, access.project.id, ticket_id)
    ensure_ticket_visible(ticket, access)
    return [_attachment_to_response(access.project.id, att) for att in ticket.attachments]


@router.post(
    "/{ticket_id}/attachments",
    response_model=TicketAttachmentResponse,
    status_code=status.HTTP_201_CREATED,
)
def upload_ticket_attachment(
    ticket_id: Annotated[int, Path(gt=0)],
    access: MemberProjectAccess,
    db: DbSession,
    file: UploadFile = File(...),
) -> TicketAttachmentResponse:
    ticket = _get_ticket_or_404(db, access.project.id, ticket_id)
    ensure_ticket_visible(ticket, access)
    if ticket.status in TERMINAL_STATUSES:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Tidak dapat mengunggah lampiran pada tiket yang sudah Closed atau Cancelled",
        )

    original_name, stored_name, content_type, file_size = validate_and_save_image(
        ticket_id=ticket.id,
        upload=file,
    )
    attachment = TicketAttachment(
        ticket_id=ticket.id,
        uploaded_by_id=access.user.id,
        original_filename=original_name,
        stored_filename=stored_name,
        content_type=content_type,
        file_size=file_size,
    )
    db.add(attachment)
    db.commit()
    loaded = db.scalar(
        select(TicketAttachment)
        .options(selectinload(TicketAttachment.uploaded_by))
        .where(TicketAttachment.id == attachment.id)
    )
    assert loaded is not None
    return _attachment_to_response(access.project.id, loaded)


@router.get("/{ticket_id}/attachments/{attachment_id}/download")
def download_ticket_attachment(
    ticket_id: Annotated[int, Path(gt=0)],
    attachment_id: Annotated[int, Path(gt=0)],
    access: MemberProjectAccess,
    db: DbSession,
) -> FileResponse:
    ticket = _get_ticket_or_404(db, access.project.id, ticket_id)
    ensure_ticket_visible(ticket, access)

    attachment = db.scalar(
        select(TicketAttachment).where(
            TicketAttachment.id == attachment_id,
            TicketAttachment.ticket_id == ticket.id,
        )
    )
    if attachment is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Lampiran tidak ditemukan pada tiket ini",
        )

    file_path = resolve_attachment_path(attachment.stored_filename)
    return FileResponse(
        path=file_path,
        media_type=attachment.content_type,
        filename=attachment.original_filename,
    )


# --- Cancellation Workflow (D06, D12) ---


@router.post("/{ticket_id}/cancel", response_model=TicketCancelResponse)
def cancel_or_request_cancellation(
    ticket_id: Annotated[int, Path(gt=0)],
    payload: TicketCancelRequest,
    access: MemberProjectAccess,
    db: DbSession,
) -> TicketCancelResponse:
    ticket = _get_ticket_or_404(db, access.project.id, ticket_id)
    ensure_ticket_visible(ticket, access)

    # Hanya Requester pemilik tiket atau PM yang boleh membatalkan / mengajukan pembatalan
    if not access.is_pm and ticket.requester_id != access.user.id:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Hanya Requester pemilik tiket atau PM yang dapat membatalkan tiket (D06)",
        )

    if ticket.status in (
        TicketStatus.RESOLVED.value,
        TicketStatus.CLOSED.value,
        TicketStatus.CANCELLED.value,
    ):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Tiket berstatus '{ticket.status}' tidak dapat dibatalkan",
        )

    # Sebelum ditangani (Open) -> langsung dibatalkan (D06)
    if ticket.status == TicketStatus.OPEN.value:
        previous_status = ticket.status
        ticket.status = TicketStatus.CANCELLED.value
        ticket.cancelled_at = utcnow()
        ticket.has_pending_cancellation = False
        db.add(
            TicketStatusHistory(
                ticket_id=ticket.id,
                from_status=previous_status,
                to_status=TicketStatus.CANCELLED.value,
                changed_by_id=access.user.id,
                note=f"Dibatalkan langsung: {payload.reason}",
            )
        )
        db.commit()
        return TicketCancelResponse(
            action="cancelled_immediately",
            ticket_status=ticket.status,
            has_pending_cancellation=False,
            cancellation_request=None,
        )

    # Saat In Progress / Pending -> flag permintaan pembatalan aktif tanpa mengubah status (D12)
    if ticket.has_pending_cancellation:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Sudah ada permintaan pembatalan yang menunggu persetujuan PM",
        )

    cancel_req = CancellationRequest(
        ticket_id=ticket.id,
        requested_by_id=access.user.id,
        reason=payload.reason,
        status=CancellationRequestStatus.PENDING.value,
    )
    ticket.has_pending_cancellation = True
    db.add(cancel_req)
    db.commit()

    loaded_req = db.scalar(
        select(CancellationRequest)
        .options(
            selectinload(CancellationRequest.requested_by),
            selectinload(CancellationRequest.reviewed_by),
        )
        .where(CancellationRequest.id == cancel_req.id)
    )
    assert loaded_req is not None
    return TicketCancelResponse(
        action="cancellation_requested",
        ticket_status=ticket.status,
        has_pending_cancellation=True,
        cancellation_request=_cancellation_to_response(loaded_req),
    )


@router.post(
    "/{ticket_id}/cancellation-requests/{request_id}/review",
    response_model=TicketDetailResponse,
)
def review_cancellation_request(
    ticket_id: Annotated[int, Path(gt=0)],
    request_id: Annotated[int, Path(gt=0)],
    payload: CancellationReviewRequest,
    access: PmProjectAccess,
    db: DbSession,
) -> TicketDetailResponse:
    """Persetujuan atau penolakan permintaan pembatalan tiket oleh PM (D06, D12)."""
    ticket = _get_ticket_or_404(db, access.project.id, ticket_id)
    cancel_req = db.scalar(
        select(CancellationRequest).where(
            CancellationRequest.id == request_id,
            CancellationRequest.ticket_id == ticket.id,
        )
    )
    if cancel_req is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Permintaan pembatalan tidak ditemukan",
        )
    if cancel_req.status != CancellationRequestStatus.PENDING.value:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Permintaan pembatalan ini sudah diproses",
        )

    now = utcnow()
    cancel_req.status = payload.decision.value
    cancel_req.reviewed_by_id = access.user.id
    cancel_req.review_note = payload.review_note.strip()
    cancel_req.reviewed_at = now
    ticket.has_pending_cancellation = False

    if payload.decision == CancellationRequestStatus.APPROVED:
        previous_status = ticket.status
        ticket.status = TicketStatus.CANCELLED.value
        ticket.cancelled_at = now
        db.add(
            TicketStatusHistory(
                ticket_id=ticket.id,
                from_status=previous_status,
                to_status=TicketStatus.CANCELLED.value,
                changed_by_id=access.user.id,
                note=(
                    f"Pembatalan disetujui PM: {cancel_req.review_note}"
                    if cancel_req.review_note
                    else "Pembatalan disetujui PM"
                ),
            )
        )

    db.commit()
    loaded = _get_ticket_or_404(db, access.project.id, ticket.id)
    return _ticket_to_detail(loaded)
