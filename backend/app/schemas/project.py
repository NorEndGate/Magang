from datetime import datetime
import re

from pydantic import BaseModel, ConfigDict, Field, field_validator, model_validator

from app.models.project import ProjectRole
from app.schemas.spk import SpkConfigResponse


PROJECT_CODE_REGEX = re.compile(r"^[A-Z0-9][A-Z0-9_-]{1,19}$")


class ProjectCreate(BaseModel):
    code: str = Field(..., min_length=2, max_length=20, examples=["IOT-MON"])
    name: str = Field(..., min_length=2, max_length=150, examples=["IoT Monitoring"])
    description: str = Field(default="", max_length=4000)
    ai_context: str = Field(
        default="",
        max_length=8000,
        description="Konteks teknis khusus project ini yang akan dikirim ke AI (D18).",
    )

    @field_validator("code")
    @classmethod
    def _normalize_code(cls, value: str) -> str:
        cleaned = value.strip().upper()
        if not PROJECT_CODE_REGEX.match(cleaned):
            raise ValueError(
                "Kode project harus 2-20 karakter huruf besar, angka, '-' atau '_'"
            )
        return cleaned

    @field_validator("name")
    @classmethod
    def _clean_name(cls, value: str) -> str:
        cleaned = value.strip()
        if len(cleaned) < 2:
            raise ValueError("Nama project minimal 2 karakter")
        return cleaned


class ProjectUpdate(BaseModel):
    name: str | None = Field(default=None, min_length=2, max_length=150)
    description: str | None = Field(default=None, max_length=4000)
    ai_context: str | None = Field(default=None, max_length=8000)
    is_active: bool | None = None

    @field_validator("name")
    @classmethod
    def _clean_name(cls, value: str | None) -> str | None:
        if value is None:
            return None
        cleaned = value.strip()
        if len(cleaned) < 2:
            raise ValueError("Nama project minimal 2 karakter")
        return cleaned


class ProblemCategoryCreate(BaseModel):
    name: str = Field(..., min_length=2, max_length=100)
    description: str = Field(default="", max_length=1000)
    default_estimated_days: float | None = Field(default=None, gt=0, le=365)

    @field_validator("name")
    @classmethod
    def _clean_name(cls, value: str) -> str:
        cleaned = value.strip()
        if len(cleaned) < 2:
            raise ValueError("Nama kategori minimal 2 karakter")
        return cleaned


class ProblemCategoryUpdate(BaseModel):
    name: str | None = Field(default=None, min_length=2, max_length=100)
    description: str | None = Field(default=None, max_length=1000)
    default_estimated_days: float | None = Field(default=None, gt=0, le=365)
    is_active: bool | None = None

    @field_validator("name")
    @classmethod
    def _clean_name(cls, value: str | None) -> str | None:
        if value is None:
            return None
        cleaned = value.strip()
        if len(cleaned) < 2:
            raise ValueError("Nama kategori minimal 2 karakter")
        return cleaned


class ProblemCategoryResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    project_id: int
    name: str
    description: str
    default_estimated_days: float | None
    is_fallback: bool
    is_active: bool
    created_at: datetime
    updated_at: datetime


class ProjectComponentCreate(BaseModel):
    name: str = Field(..., min_length=2, max_length=100, examples=["Sensor GPS"])
    description: str = Field(default="", max_length=1000)

    @field_validator("name")
    @classmethod
    def _clean_name(cls, value: str) -> str:
        cleaned = value.strip()
        if len(cleaned) < 2:
            raise ValueError("Nama komponen minimal 2 karakter")
        return cleaned


class ProjectComponentUpdate(BaseModel):
    name: str | None = Field(default=None, min_length=2, max_length=100)
    description: str | None = Field(default=None, max_length=1000)
    is_active: bool | None = None

    @field_validator("name")
    @classmethod
    def _clean_name(cls, value: str | None) -> str | None:
        if value is None:
            return None
        cleaned = value.strip()
        if len(cleaned) < 2:
            raise ValueError("Nama komponen minimal 2 karakter")
        return cleaned


class ProjectComponentResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    project_id: int
    name: str
    description: str
    is_active: bool
    created_at: datetime
    updated_at: datetime


class MembershipCreate(BaseModel):
    user_id: int = Field(..., gt=0)
    role: ProjectRole
    is_lead_resolver: bool = False

    @model_validator(mode="after")
    def _validate_lead_resolver(self) -> "MembershipCreate":
        if self.is_lead_resolver and self.role != ProjectRole.RESOLVER:
            raise ValueError(
                "Hanya anggota dengan role 'resolver' yang dapat ditunjuk sebagai Lead Resolver (D02, D07)"
            )
        return self


class MembershipUpdate(BaseModel):
    role: ProjectRole | None = None
    is_lead_resolver: bool | None = None


class MembershipResponse(BaseModel):
    id: int
    project_id: int
    user_id: int
    user_email: str
    user_full_name: str
    role: str
    is_lead_resolver: bool
    created_at: datetime
    updated_at: datetime


class ProjectSummaryResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    code: str
    name: str
    description: str
    ai_context: str
    is_active: bool
    my_role: str | None = None
    my_is_lead_resolver: bool = False
    created_at: datetime
    updated_at: datetime


class ProjectDetailResponse(ProjectSummaryResponse):
    categories: list[ProblemCategoryResponse] = Field(default_factory=list)
    components: list[ProjectComponentResponse] = Field(default_factory=list)
    spk_configuration: SpkConfigResponse | None = None


class AiCategoryContext(BaseModel):
    name: str
    description: str
    default_estimated_days: float | None
    is_fallback: bool


class AiComponentContext(BaseModel):
    name: str
    description: str


class ProjectAiContextResponse(BaseModel):
    """[INTEGRATION NOTE - AI]
    Kontrak konteks project yang disiapkan backend untuk modul AI (D13, D14, D15, D18, D22).
    Data hanya berasal dari 1 project terkait — tidak boleh mencampur data project lain.
    """

    project_id: int
    project_code: str
    project_name: str
    description: str
    ai_context: str
    categories: list[AiCategoryContext]
    components: list[AiComponentContext]
