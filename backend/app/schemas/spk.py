from datetime import date, datetime
from math import isfinite

from pydantic import BaseModel, ConfigDict, Field, field_validator, model_validator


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
