from datetime import date, datetime
from typing import Any

from pydantic import BaseModel, ConfigDict, Field, field_validator, model_validator


# --- AI Integration Contract Schemas (D15, D18, D19, D22, D23, D40) ---


class AiStructuredOutputInput(BaseModel):
    """[INTEGRATION NOTE - AI]
    Kontrak JSON TERSTRUKTUR yang WAJIB dikembalikan oleh modul AI (baik via HTTP service
    maupun Python adapter). Backend memvalidasi seluruh tipe data, panjang teks, rentang
    urgensi (1-4), dan rentang durasi sebelum menyimpan ke tabel `ai_analyses`.

    Aturan D15:
    - `suggested_category_name` harus cocok dengan salah satu kategori aktif project atau `Lainnya`.
    - Jika tidak cocok, backend otomatis memetakan ke kategori fallback `Lainnya` dan menyimpan
      usulan kategori baru di `suggested_new_category` TANPA membuat kategori baru otomatis.
    """

    suggested_category_name: str = Field(..., min_length=1, max_length=100)
    suggested_new_category: str | None = Field(default=None, max_length=100)
    suggested_component_name: str | None = Field(default=None, max_length=100)
    summary: str = Field(..., min_length=5, max_length=2000)
    clarification_questions: list[str] = Field(default_factory=list, max_length=10)
    suggested_urgency: int = Field(..., ge=1, le=4)
    estimated_days_min: float = Field(..., gt=0, le=365)
    estimated_days_max: float = Field(..., gt=0, le=365)
    estimation_rationale: str = Field(..., min_length=3, max_length=2000)
    estimation_uncertainty: str = Field(default="", max_length=1000)

    @field_validator("suggested_category_name", "summary", "estimation_rationale")
    @classmethod
    def _clean_required_str(cls, value: str) -> str:
        cleaned = value.strip()
        if not cleaned:
            raise ValueError("Field teks wajib tidak boleh kosong")
        return cleaned

    @field_validator("clarification_questions")
    @classmethod
    def _clean_questions(cls, items: list[str]) -> list[str]:
        cleaned: list[str] = []
        for q in items:
            s = q.strip()
            if len(s) > 300:
                raise ValueError("Setiap pertanyaan klarifikasi maksimal 300 karakter")
            if s:
                cleaned.append(s)
        return cleaned

    @model_validator(mode="after")
    def _validate_range(self) -> "AiStructuredOutputInput":
        if self.estimated_days_min > self.estimated_days_max:
            raise ValueError(
                "estimated_days_min tidak boleh lebih besar dari estimated_days_max"
            )
        return self


class AiIngestRequest(BaseModel):
    """Payload untuk memasukkan/menguji hasil JSON AI langsung melalui validator backend."""

    provider_name: str = Field(default="external_ai_ingest", min_length=2, max_length=100)
    output: dict[str, Any]


class AiReviewRequest(BaseModel):
    """Konfirmasi bahwa hasil analisis AI telah ditinjau oleh manusia (PM/Resolver)."""

    review_note: str = Field(default="", max_length=1000)


class AiAnalysisResponse(BaseModel):
    id: int
    project_id: int
    ticket_id: int
    attempt_number: int
    status: str
    provider_name: str
    suggested_category_id: int | None
    suggested_category_name: str | None
    suggested_new_category: str | None
    suggested_component_id: int | None
    suggested_component_name: str | None
    summary: str | None
    clarification_questions: list[str]
    suggested_urgency: int | None
    estimated_days_min: float | None
    estimated_days_max: float | None
    estimation_rationale: str | None
    estimation_uncertainty: str | None
    error_message: str
    is_reviewed: bool
    reviewed_by_id: int | None
    reviewed_by_name: str | None
    reviewed_at: datetime | None
    review_note: str
    created_at: datetime


class AiTicketAnalysisListResponse(BaseModel):
    ticket_id: int
    ticket_code: str
    ai_available: bool
    latest: AiAnalysisResponse | None
    history: list[AiAnalysisResponse]


# --- Overdue & Notification Schemas (D31, D32, O14) ---


class OverdueEvaluationResponse(BaseModel):
    project_id: int
    reference_date: date
    newly_marked_overdue_ticket_codes: list[str]
    total_active_overdue_tickets: int
    notifications_created: int


class NotificationResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    project_id: int
    project_code: str
    ticket_id: int
    ticket_code: str
    notification_type: str
    title: str
    message: str
    is_read: bool
    read_at: datetime | None
    created_at: datetime


class MarkAllReadResponse(BaseModel):
    marked_count: int


# --- Dashboard Schemas (D33, D34) ---


class CategoryCountItem(BaseModel):
    category_id: int | None
    category_name: str
    count: int


class ResolutionMetrics(BaseModel):
    resolved_count: int
    average_resolution_hours: float | None
    average_handling_hours: float | None


class DashboardSummaryResponse(BaseModel):
    """[INTEGRATION NOTE - FRONTEND]
    Metrik dashboard dihitung langsung dari data PostgreSQL (bukan tebakan AI),
    dan otomatis terfilter sesuai scope role user (D33, D34).
    """

    scope: str  # "all_managed_projects" | "project" | "my_tickets"
    project_id: int | None = None
    project_code: str | None = None
    total_tickets: int
    overdue_tickets: int
    pending_cancellation_tickets: int
    unread_notifications_count: int
    by_status: dict[str, int]
    by_priority: dict[str, int]
    by_category: list[CategoryCountItem]
    resolution_metrics: ResolutionMetrics
