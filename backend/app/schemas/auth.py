import re

from pydantic import BaseModel, ConfigDict, Field, field_validator


EMAIL_REGEX = re.compile(r"^[^@\s]+@[^@\s]+\.[^@\s]+$")


def validate_email_format(value: str) -> str:
    cleaned = value.strip().lower()
    if not EMAIL_REGEX.match(cleaned):
        raise ValueError("Format email tidak valid")
    return cleaned


class LoginRequest(BaseModel):
    email: str = Field(..., examples=["pm@axioma.local"])
    password: str = Field(..., min_length=1, examples=["AxiomaPM123!"])

    @field_validator("email")
    @classmethod
    def _normalize_email(cls, value: str) -> str:
        return validate_email_format(value)


class ProjectMembershipBrief(BaseModel):
    project_id: int
    project_code: str
    project_name: str
    role: str
    is_lead_resolver: bool


class UserMeResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    email: str
    full_name: str
    is_pm_admin: bool
    is_active: bool
    must_change_password: bool
    projects: list[ProjectMembershipBrief] = Field(default_factory=list)


class TokenResponse(BaseModel):
    """[INTEGRATION NOTE - FRONTEND]
    Simpan `access_token` dan kirim di header `Authorization: Bearer <access_token>`.
    Gunakan `user.projects` untuk menampilkan daftar project & role user di UI.
    """

    access_token: str
    token_type: str = "bearer"
    expires_in_minutes: int
    user: UserMeResponse


class ChangePasswordRequest(BaseModel):
    current_password: str = Field(..., min_length=1)
    new_password: str = Field(..., min_length=8, max_length=128)
