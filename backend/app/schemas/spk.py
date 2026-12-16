from datetime import date, datetime
from math import isfinite
from typing import Any

from pydantic import BaseModel, ConfigDict, Field, field_validator, model_validator

from app.models.ticket import PriorityLabel


class SpkConfigUpdate(BaseModel):
    """Konfigurasi bobot 3 kriteria TOPSIS & ambang Low/Medium/High per project (D26, D27, D30)."""

    weight_urgency: float = Field(..., ge=0.0)
    weight_workdays_to_deadline: float = Field(..., ge=0.0)
    weight_max_estimated_days: float = Field(..., ge=0.0)
    threshold_medium: float = Field(..., gt=0.0, lt=1.0)
    threshold_high: float = Field(..., gt=0.0, lt=1.0)

    @model_validator(mode="after")
    def _validate_spk_rules(self) -> "SpkConfigUpdate":
        weights = (
            self.weight_urgency,
            self.weight_workdays_to_deadline,
            self.weight_max_estimated_days,
        )
        if any(not isfinite(w) for w in weights):
            raise ValueError("Bobot SPK harus berupa angka finit")
        if sum(weights) <= 0:
            raise ValueError("Minimal satu bobot kriteria SPK harus lebih dari 0")
        if self.threshold_medium >= self.threshold_high:
            raise ValueError(
                "threshold_medium harus lebih kecil dari threshold_high (0 < medium < high < 1)"
            )
        return self


class SpkConfigResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    project_id: int
    weight_urgency: float
    weight_workdays_to_deadline: float
    weight_max_estimated_days: float
    threshold_medium: float
    threshold_high: float
    created_at: datetime
    updated_at: datetime


class HolidayCreate(BaseModel):
    holiday_date: date
    name: str = Field(..., min_length=2, max_length=150)
    description: str = Field(default="", max_length=1000)

    @field_validator("name")
    @classmethod
    def _clean_name(cls, value: str) -> str:
        cleaned = value.strip()
        if len(cleaned) < 2:
            raise ValueError("Nama hari libur minimal 2 karakter")
        return cleaned


class HolidayResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    holiday_date: date
    name: str
    description: str
    created_at: datetime
    updated_at: datetime


# --- Day 3: SPK Finalization, Ranking, & Manual-Verification Simulator ---


class SpkFinalizeRequest(BaseModel):
    """Input finalisasi review tiket untuk menghitung SPK TOPSIS sekali & mengunci (D21, D24, D29, D44).

    [INTEGRATION NOTE - FRONTEND]
    Kirim dari layar Review/Finalisasi Tiket oleh PM atau Resolver:
    - `verified_urgency`: 1 (Low), 2 (Medium), 3 (High), 4 (Critical)
    - `final_deadline`: tanggal YYYY-MM-DD (bukan akhir pekan/libur nasional)
    - `estimated_days_max`: nilai maksimum rentang estimasi durasi (dipakai TOPSIS, D44)
    - `final_priority_override` (opsional): bila manusia ingin menetapkan prioritas berbeda
      dari rekomendasi TOPSIS (D21), wajib isi `override_reason`.
    """

    verified_urgency: int = Field(..., ge=1, le=4)
    final_deadline: date
    estimated_days_min: float | None = Field(default=None, gt=0, le=365)
    estimated_days_max: float = Field(..., gt=0, le=365)
    category_id: int | None = Field(default=None, gt=0)
    component_id: int | None = Field(default=None, gt=0)
    reference_date: date | None = Field(
        default=None,
        description="Tanggal acuan hitung sisa hari kerja (default: hari ini).",
    )
    final_priority_override: PriorityLabel | None = None
    override_reason: str = Field(default="", max_length=1000)

    @model_validator(mode="after")
    def _validate_finalize(self) -> "SpkFinalizeRequest":
        if (
            self.estimated_days_min is not None
            and self.estimated_days_min > self.estimated_days_max
        ):
            raise ValueError(
                "estimated_days_min tidak boleh lebih besar dari estimated_days_max"
            )
        if self.final_priority_override is not None and not self.override_reason.strip():
            raise ValueError(
                "override_reason wajib diisi apabila final_priority_override digunakan (D21)"
            )
        return self


class SpkDecisionResponse(BaseModel):
    id: int
    project_id: int
    ticket_id: int
    ticket_code: str
    decided_by_id: int
    decided_by_name: str
    reference_date: date
    urgency: int
    final_deadline: date
    workdays_to_deadline: int
    max_estimated_days: float
    weight_urgency: float
    weight_workdays_to_deadline: float
    weight_max_estimated_days: float
    threshold_medium: float
    threshold_high: float
    queue_size: int
    distance_best: float
    distance_worst: float
    topsis_score: float
    topsis_rank: int
    recommended_priority: str
    final_priority: str
    override_reason: str
    calculation_breakdown: dict[str, Any]
    created_at: datetime


class SpkTopsisRowResponse(BaseModel):
    """Satu baris detail TOPSIS per tiket untuk transparansi & pencocokan hitungan manual."""

    ticket_code: str
    ticket_id: int | None = None
    title: str | None = None
    status: str | None = None
    final_deadline: date | None = None
    final_priority: str | None = None
    raw_criteria: dict[str, float]
    normalized_values: dict[str, float]
    weighted_values: dict[str, float]
    distance_best: float
    distance_worst: float
    score: float
    rank: int
    recommended_priority: str


class SpkQueueRankingResponse(BaseModel):
    """Hasil ranking TOPSIS lengkap satu project beserta seluruh angka antara (D39, D72)."""

    project_id: int
    reference_date: date
    criteria_directions: dict[str, str]
    raw_weights: dict[str, float]
    normalized_weights: dict[str, float]
    denominators: dict[str, float]
    ideal_best: dict[str, float]
    ideal_worst: dict[str, float]
    threshold_medium: float
    threshold_high: float
    ranked_count: int
    skipped_incomplete_ticket_codes: list[str] = Field(default_factory=list)
    items: list[SpkTopsisRowResponse]


class SpkSimulationTicketInput(BaseModel):
    """Satu tiket uji untuk simulator TOPSIS (D39, D72).

    Isi salah satu: `final_deadline` (sisa hari kerja dihitung otomatis terhadap kalender
    libur nasional + akhir pekan) ATAU `workdays_to_deadline` langsung.
    """

    ticket_code: str = Field(..., min_length=1, max_length=50)
    urgency: float = Field(..., ge=1, le=4)
    final_deadline: date | None = None
    workdays_to_deadline: float | None = Field(default=None, ge=0)
    max_estimated_days: float = Field(..., gt=0, le=365)

    @model_validator(mode="after")
    def _validate_deadline_source(self) -> "SpkSimulationTicketInput":
        if self.final_deadline is None and self.workdays_to_deadline is None:
            raise ValueError(
                "Isi salah satu: final_deadline atau workdays_to_deadline"
            )
        return self


class SpkSimulateRequest(BaseModel):
    """Simulator TOPSIS tanpa menyimpan ke DB untuk pembuktian hitungan manual (D39, D72)."""

    reference_date: date | None = None
    weights: SpkConfigUpdate | None = None
    extra_holidays: list[date] = Field(default_factory=list)
    tickets: list[SpkSimulationTicketInput] = Field(..., min_length=1)
