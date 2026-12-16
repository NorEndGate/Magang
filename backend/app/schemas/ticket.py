from datetime import date, datetime

from pydantic import BaseModel, ConfigDict, Field, field_validator, model_validator

from app.models.ticket import (
    CancellationRequestStatus,
    PriorityLabel,
    TicketStatus,
)


def _strip_required(value: str, min_len: int, field_label: str) -> str:
    cleaned = value.strip()
    if len(cleaned) < min_len:
        raise ValueError(f"{field_label} minimal {min_len} karakter")
    return cleaned


class TicketCreate(BaseModel):
    """Form pelaporan tiket oleh Requester (D04, D05, D17).

    [INTEGRATION NOTE - FRONTEND]
    Field wajib: `title`, `description`, `impacted_people`, `impacted_component_text`.
    Opsional: `steps_tried`, `proposed_deadline` (YYYY-MM-DD), `category_id`, `component_id`.
    Lampiran gambar diunggah terpisah ke POST /api/v1/projects/{project_id}/tickets/{ticket_id}/attachments.
    """

    title: str = Field(..., min_length=5, max_length=200)
    description: str = Field(..., min_length=10, max_length=10000)
    impacted_people: str = Field(
        ...,
        min_length=2,
        max_length=255,
        examples=["Tim Operasional Lapangan (5 orang)"],
    )
    impacted_component_text: str = Field(
        ...,
        min_length=2,
        max_length=255,
        examples=["Sensor GPS & Dashboard Tracking"],
    )
    steps_tried: str = Field(default="", max_length=5000)
    proposed_deadline: date | None = None
    category_id: int | None = Field(default=None, gt=0)
    component_id: int | None = Field(default=None, gt=0)

    @field_validator("title")
    @classmethod
    def _clean_title(cls, value: str) -> str:
        return _strip_required(value, 5, "Judul masalah")

    @field_validator("description")
    @classmethod
    def _clean_description(cls, value: str) -> str:
        return _strip_required(value, 10, "Deskripsi masalah")

    @field_validator("impacted_people")
    @classmethod
    def _clean_people(cls, value: str) -> str:
        return _strip_required(value, 2, "Pihak/orang terdampak")

    @field_validator("impacted_component_text")
    @classmethod
    def _clean_component_text(cls, value: str) -> str:
        return _strip_required(value, 2, "Perangkat/komponen terdampak")


class TicketUpdateReview(BaseModel):
    """Pembaruan atribut review/triage tiket oleh PM atau Resolver (D05, D13, D19, D20).

    Catatan D29: apabila `ticket.is_locked` sudah True (setelah finalisasi SPK di Hari 3),
    `verified_urgency` dan `final_deadline` tidak lagi dapat diubah.
    """

    category_id: int | None = Field(default=None, gt=0)
    component_id: int | None = Field(default=None, gt=0)
    verified_urgency: int | None = Field(
        default=None,
        ge=1,
        le=4,
        description="1=Low, 2=Medium, 3=High, 4=Critical",
    )
    estimated_days_min: float | None = Field(default=None, gt=0, le=365)
    estimated_days_max: float | None = Field(default=None, gt=0, le=365)
    final_deadline: date | None = None
    final_priority: PriorityLabel | None = None

    @model_validator(mode="after")
    def _validate_estimate_range(self) -> "TicketUpdateReview":
        if (
            self.estimated_days_min is not None
            and self.estimated_days_max is not None
            and self.estimated_days_min > self.estimated_days_max
        ):
            raise ValueError(
                "estimated_days_min tidak boleh lebih besar dari estimated_days_max"
            )
        return self


class TicketAssignRequest(BaseModel):
    """Penugasan 1 Resolver utama oleh Lead Resolver atau PM (D02, D07, D10)."""

    resolver_id: int = Field(..., gt=0)
    note: str = Field(default="", max_length=1000)


class TicketStatusTransitionRequest(BaseModel):
    """Transisi status tiket tervalidasi (Konsep §4, D08, D11, D20)."""

    to_status: TicketStatus
    note: str = Field(default="", max_length=2000)
    resolution_note: str | None = Field(default=None, max_length=5000)


class TicketCommentCreate(BaseModel):
    body: str = Field(..., min_length=1, max_length=5000)

    @field_validator("body")
    @classmethod
    def _clean_body(cls, value: str) -> str:
        return _strip_required(value, 1, "Isi komentar")


class TicketCancelRequest(BaseModel):
    """Pembatalan langsung (saat Open) atau pengajuan pembatalan (saat In Progress/Pending) (D06, D12)."""

    reason: str = Field(..., min_length=5, max_length=2000)

    @field_validator("reason")
    @classmethod
    def _clean_reason(cls, value: str) -> str:
        return _strip_required(value, 5, "Alasan pembatalan")


class CancellationReviewRequest(BaseModel):
    """Keputusan PM menyetujui atau menolak permintaan pembatalan tiket (D06, D12)."""

    decision: CancellationRequestStatus
    review_note: str = Field(default="", max_length=2000)

    @field_validator("decision")
    @classmethod
    def _validate_decision(
        cls, value: CancellationRequestStatus
    ) -> CancellationRequestStatus:
        if value not in (
            CancellationRequestStatus.APPROVED,
            CancellationRequestStatus.REJECTED,
        ):
            raise ValueError("Keputusan harus 'approved' atau 'rejected'")
        return value


class UserBrief(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    email: str
    full_name: str


class TicketAssignmentResponse(BaseModel):
    id: int
    ticket_id: int
    resolver: UserBrief
    assigned_by: UserBrief
    note: str
    is_active: bool
    created_at: datetime


class TicketCommentResponse(BaseModel):
    id: int
    ticket_id: int
    author: UserBrief
    body: str
    created_at: datetime
    updated_at: datetime


class TicketAttachmentResponse(BaseModel):
    id: int
    ticket_id: int
    uploaded_by: UserBrief
    original_filename: str
    content_type: str
    file_size: int
    download_url: str
    created_at: datetime


class TicketStatusHistoryResponse(BaseModel):
    id: int
    ticket_id: int
    from_status: str | None
    to_status: str
    changed_by: UserBrief
    note: str
    created_at: datetime


class CancellationRequestResponse(BaseModel):
    id: int
    ticket_id: int
    requested_by: UserBrief
    reason: str
    status: str
    reviewed_by: UserBrief | None
    review_note: str
    reviewed_at: datetime | None
    created_at: datetime


class TicketSummaryResponse(BaseModel):
    id: int
    ticket_code: str
    project_id: int
    title: str
    status: str
    requester: UserBrief
    assigned_resolver: UserBrief | None
    category_id: int | None
    category_name: str | None
    component_id: int | None
    component_name: str | None
    verified_urgency: int | None
    estimated_days_min: float | None
    estimated_days_max: float | None
    proposed_deadline: date | None
    final_deadline: date | None
    final_priority: str | None
    is_locked: bool
    has_pending_cancellation: bool
    is_overdue: bool
    created_at: datetime
    updated_at: datetime


class TicketDetailResponse(TicketSummaryResponse):
    description: str
    impacted_people: str
    impacted_component_text: str
    steps_tried: str
    resolution_note: str
    started_at: datetime | None
    resolved_at: datetime | None
    closed_at: datetime | None
    cancelled_at: datetime | None
    assignments: list[TicketAssignmentResponse] = Field(default_factory=list)
    comments: list[TicketCommentResponse] = Field(default_factory=list)
    attachments: list[TicketAttachmentResponse] = Field(default_factory=list)
    status_histories: list[TicketStatusHistoryResponse] = Field(default_factory=list)
    cancellation_requests: list[CancellationRequestResponse] = Field(
        default_factory=list
    )


class TicketCancelResponse(BaseModel):
    action: str  # "cancelled_immediately" | "cancellation_requested"
    ticket_status: str
    has_pending_cancellation: bool
    cancellation_request: CancellationRequestResponse | None = None
