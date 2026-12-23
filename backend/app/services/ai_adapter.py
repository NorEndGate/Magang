"""Adapter, penyaring data, & validator ketat untuk integrasi modul AI (D15, D16, D18, D40).

[INTEGRATION NOTE - AI]
File ini adalah SATU-SATUNYA titik sambung antara Backend Ticketing dan modul AI timmu.
Teman bagian AI TIDAK perlu mengubah router tiket, database, atau SPK.
Ada 2 cara menyambungkan modul AI ke backend:

1. Lewat HTTP Service terpisah (direkomendasikan jika AI dijalankan di service/repo sendiri):
   - Set di `backend/.env`:
       AI_ENABLED=true
       AI_SERVICE_URL=http://127.0.0.1:9000/analyze
       AI_API_KEY=<opsional>
   - Backend akan mengirim `POST` berisi payload `build_minimized_ai_payload()` dan
     mengharapkan response JSON sesuai `AiStructuredOutputInput` (lihat `app/schemas/ai_dashboard.py`).

2. Lewat Modul Python Lokal:
   - Buat subclass `BaseAiProvider` dengan method `analyze(self, payload: dict[str, Any]) -> dict[str, Any]`
   - Daftarkan lewat `register_ai_provider(MyAiProvider())` saat startup.

Prinsip ketahanan (Konsep §1 & §5):
- Jika AI belum dipasang, timeout, error HTTP, atau output JSON tidak valid,
  backend mencatat `AiAnalysis(status="unavailable" | "failed")` tanpa pernah
  menghapus, menggandakan, atau memblokir tiket.
"""

from abc import ABC, abstractmethod
import json
import re
from typing import Any

import httpx
from pydantic import ValidationError
from sqlalchemy import func, select
from sqlalchemy.orm import Session, selectinload

from app.config import settings
from app.models.ai_notification import AiAnalysis, AiAnalysisStatus
from app.models.project import ProblemCategory, Project, ProjectComponent
from app.models.ticket import Ticket
from app.models.user import User
from app.routers.projects import build_project_ai_context
from app.schemas.ai_dashboard import AiAnalysisResponse, AiStructuredOutputInput


# Pola sederhana untuk menyamarkan kredensial/rahasia sebelum dikirim ke AI (D40)
_SENSITIVE_PATTERNS: tuple[tuple[re.Pattern[str], str], ...] = (
    (
        re.compile(r"(?i)(bearer\s+)[A-Za-z0-9\-._~+/]+=*"),
        r"\1[REDACTED_TOKEN]",
    ),
    (
        re.compile(
            r"(?i)\b(password|passwd|pwd|secret|api[_-]?key|token)\s*[:=]\s*([^\s,;]+)"
        ),
        r"\1=[REDACTED]",
    ),
)


class AiServiceUnavailableError(RuntimeError):
    """Raised when AI integration is not enabled or not configured yet."""


class AiProviderCallError(RuntimeError):
    """Raised when the external AI provider times out or returns an error."""


def redact_sensitive_text(text: str) -> str:
    """Samarkan kredensial/token umum agar tidak terkirim ke API AI eksternal (D40)."""
    sanitized = text
    for pattern, replacement in _SENSITIVE_PATTERNS:
        sanitized = pattern.sub(replacement, sanitized)
    return sanitized


def build_minimized_ai_payload(project: Project, ticket: Ticket) -> dict[str, Any]:
    """Bangun payload input AI terisolasi 1 project tanpa lampiran gambar (D16, D18, D40)."""
    project_ctx = build_project_ai_context(project)
    return {
        "project_context": project_ctx.model_dump(),
        "ticket": {
            "ticket_code": ticket.ticket_code,
            "title": redact_sensitive_text(ticket.title),
            "description": redact_sensitive_text(ticket.description),
            "impacted_people": redact_sensitive_text(ticket.impacted_people),
            "impacted_component_text": redact_sensitive_text(
                ticket.impacted_component_text
            ),
            "steps_tried": redact_sensitive_text(ticket.steps_tried),
        },
        "constraints": {
            "attachments_included": False,
            "allowed_urgency_scale": "1=Low, 2=Medium, 3=High, 4=Critical",
            "auto_create_category_allowed": False,
        },
    }


class BaseAiProvider(ABC):
    """Interface abstrak untuk modul AI (HTTP maupun Python lokal)."""

    @property
    @abstractmethod
    def name(self) -> str:
        """Nama provider yang dicatat pada tabel `ai_analyses`."""

    @abstractmethod
    def analyze(self, payload: dict[str, Any]) -> dict[str, Any]:
        """Analisis payload tiket + konteks 1 project dan kembalikan dict JSON terstruktur."""


class UnconfiguredAiProvider(BaseAiProvider):
    """Fallback default ketika modul AI belum diaktifkan/disambungkan."""

    @property
    def name(self) -> str:
        return "unconfigured_stub"

    def analyze(self, payload: dict[str, Any]) -> dict[str, Any]:
        raise AiServiceUnavailableError(
            "Layanan AI belum diaktifkan (AI_ENABLED=false atau AI_SERVICE_URL kosong). "
            "Tiket tetap tersimpan dan dapat dikelola secara manual."
        )


class HttpAiProvider(BaseAiProvider):
    """Adapter HTTP siap pakai menuju service AI eksternal/lokal (D46)."""

    def __init__(self, url: str, *, api_key: str = "", timeout_seconds: float = 15.0):
        self._url = url
        self._api_key = api_key
        self._timeout = timeout_seconds

    @property
    def name(self) -> str:
        return "http_ai_service"

    def analyze(self, payload: dict[str, Any]) -> dict[str, Any]:
        headers = {"Content-Type": "application/json"}
        if self._api_key:
            headers["X-API-Key"] = self._api_key
        try:
            response = httpx.post(
                self._url,
                json=payload,
                headers=headers,
                timeout=self._timeout,
            )
            response.raise_for_status()
            data = response.json()
        except httpx.TimeoutException as error:
            raise AiProviderCallError(
                f"Permintaan ke layanan AI timeout setelah {self._timeout}s"
            ) from error
        except httpx.HTTPError as error:
            raise AiProviderCallError(
                f"Layanan AI mengembalikan error HTTP: {error}"
            ) from error
        except ValueError as error:
            raise AiProviderCallError(
                "Respons layanan AI bukan JSON yang valid"
            ) from error

        if not isinstance(data, dict):
            raise AiProviderCallError("Respons layanan AI harus berupa JSON object")
        return data


_custom_provider: BaseAiProvider | None = None


def register_ai_provider(provider: BaseAiProvider | None) -> None:
    """Hook bagi modul AI Python lokal (atau test) untuk mendaftarkan provider kustom."""
    global _custom_provider
    _custom_provider = provider


def get_active_ai_provider() -> BaseAiProvider:
    if _custom_provider is not None:
        return _custom_provider
    if settings.ai_enabled and settings.ai_service_url.strip():
        return HttpAiProvider(
            settings.ai_service_url.strip(),
            api_key=settings.ai_api_key.strip(),
            timeout_seconds=settings.ai_timeout_seconds,
        )
    return UnconfiguredAiProvider()


def _next_attempt_number(db: Session, ticket_id: int) -> int:
    current_max = db.scalar(
        select(func.max(AiAnalysis.attempt_number)).where(
            AiAnalysis.ticket_id == ticket_id
        )
    )
    return (current_max or 0) + 1


def _resolve_category_and_component(
    project: Project,
    parsed: AiStructuredOutputInput,
) -> tuple[ProblemCategory | None, str, str | None, ProjectComponent | None, str | None]:
    """Cocokkan kategori & komponen dengan daftar aktif project (D15: fallback 'Lainnya')."""
    active_categories = [c for c in project.categories if c.is_active]
    cat_by_lower = {c.name.strip().lower(): c for c in active_categories}
    fallback_cat = next((c for c in active_categories if c.is_fallback), None)

    requested_cat_lower = parsed.suggested_category_name.strip().lower()
    matched_cat = cat_by_lower.get(requested_cat_lower)
    suggested_new_category = (
        parsed.suggested_new_category.strip()
        if parsed.suggested_new_category and parsed.suggested_new_category.strip()
        else None
    )

    if matched_cat is not None:
        final_cat = matched_cat
        final_cat_name = matched_cat.name
    else:
        # D15: jika kategori tidak tersedia di project -> fallback ke 'Lainnya'
        # dan catat usulan kategori baru TANPA membuatnya otomatis di database.
        final_cat = fallback_cat
        final_cat_name = fallback_cat.name if fallback_cat is not None else "Lainnya"
        if suggested_new_category is None and requested_cat_lower != "lainnya":
            suggested_new_category = parsed.suggested_category_name.strip()

    active_components = [c for c in project.components if c.is_active]
    comp_by_lower = {c.name.strip().lower(): c for c in active_components}
    matched_comp: ProjectComponent | None = None
    final_comp_name: str | None = None
    if parsed.suggested_component_name and parsed.suggested_component_name.strip():
        raw_comp = parsed.suggested_component_name.strip()
        matched_comp = comp_by_lower.get(raw_comp.lower())
        final_comp_name = matched_comp.name if matched_comp is not None else raw_comp

    return (
        final_cat,
        final_cat_name,
        suggested_new_category,
        matched_comp,
        final_comp_name,
    )


def _persist_validated_output(
    db: Session,
    *,
    project: Project,
    ticket: Ticket,
    provider_name: str,
    input_payload: dict[str, Any],
    raw_output: dict[str, Any],
    requested_by: User | None,
) -> AiAnalysis:
    attempt = _next_attempt_number(db, ticket.id)
    input_json = json.dumps(input_payload, ensure_ascii=False)
    raw_json = json.dumps(raw_output, ensure_ascii=False)

    try:
        parsed = AiStructuredOutputInput.model_validate(raw_output)
    except ValidationError as error:
        failed = AiAnalysis(
            project_id=project.id,
            ticket_id=ticket.id,
            attempt_number=attempt,
            status=AiAnalysisStatus.FAILED.value,
            provider_name=provider_name,
            input_payload_json=input_json,
            raw_output_json=raw_json,
            error_message=f"Format keluaran AI tidak valid: {error.errors()[0]['msg']}",
            requested_by_id=requested_by.id if requested_by else None,
        )
        db.add(failed)
        db.commit()
        return _reload_analysis(db, failed.id)

    (
        matched_cat,
        final_cat_name,
        suggested_new_cat,
        matched_comp,
        final_comp_name,
    ) = _resolve_category_and_component(project, parsed)

    analysis = AiAnalysis(
        project_id=project.id,
        ticket_id=ticket.id,
        attempt_number=attempt,
        status=AiAnalysisStatus.SUCCESS.value,
        provider_name=provider_name,
        input_payload_json=input_json,
        raw_output_json=raw_json,
        suggested_category_id=matched_cat.id if matched_cat else None,
        suggested_category_name=final_cat_name,
        suggested_new_category=suggested_new_cat,
        suggested_component_id=matched_comp.id if matched_comp else None,
        suggested_component_name=final_comp_name,
        summary=parsed.summary,
        clarification_questions_json=json.dumps(
            parsed.clarification_questions, ensure_ascii=False
        ),
        suggested_urgency=parsed.suggested_urgency,
        estimated_days_min=parsed.estimated_days_min,
        estimated_days_max=parsed.estimated_days_max,
        estimation_rationale=parsed.estimation_rationale,
        estimation_uncertainty=parsed.estimation_uncertainty,
        error_message="",
        requested_by_id=requested_by.id if requested_by else None,
    )
    db.add(analysis)
    db.commit()
    return _reload_analysis(db, analysis.id)


def _reload_analysis(db: Session, analysis_id: int) -> AiAnalysis:
    loaded = db.scalar(
        select(AiAnalysis)
        .options(selectinload(AiAnalysis.reviewed_by))
        .where(AiAnalysis.id == analysis_id)
        .execution_options(populate_existing=True)
    )
    assert loaded is not None
    return loaded


def _load_project_with_context(db: Session, project_id: int) -> Project:
    project = db.scalar(
        select(Project)
        .options(
            selectinload(Project.categories),
            selectinload(Project.components),
        )
        .where(Project.id == project_id)
    )
    assert project is not None
    return project


def run_ticket_ai_analysis(
    db: Session,
    *,
    ticket: Ticket,
    requested_by: User | None,
    provider: BaseAiProvider | None = None,
) -> AiAnalysis:
    """Jalankan atau retry analisis AI untuk 1 tiket dengan fallback penuh (Konsep §5)."""
    project = _load_project_with_context(db, ticket.project_id)
    input_payload = build_minimized_ai_payload(project, ticket)
    active_provider = provider or get_active_ai_provider()

    try:
        raw_output = active_provider.analyze(input_payload)
    except AiServiceUnavailableError as error:
        record = AiAnalysis(
            project_id=project.id,
            ticket_id=ticket.id,
            attempt_number=_next_attempt_number(db, ticket.id),
            status=AiAnalysisStatus.UNAVAILABLE.value,
            provider_name=active_provider.name,
            input_payload_json=json.dumps(input_payload, ensure_ascii=False),
            raw_output_json=None,
            error_message=str(error),
            requested_by_id=requested_by.id if requested_by else None,
        )
        db.add(record)
        db.commit()
        return _reload_analysis(db, record.id)
    except Exception as error:
        record = AiAnalysis(
            project_id=project.id,
            ticket_id=ticket.id,
            attempt_number=_next_attempt_number(db, ticket.id),
            status=AiAnalysisStatus.FAILED.value,
            provider_name=active_provider.name,
            input_payload_json=json.dumps(input_payload, ensure_ascii=False),
            raw_output_json=None,
            error_message=str(error),
            requested_by_id=requested_by.id if requested_by else None,
        )
        db.add(record)
        db.commit()
        return _reload_analysis(db, record.id)

    return _persist_validated_output(
        db,
        project=project,
        ticket=ticket,
        provider_name=active_provider.name,
        input_payload=input_payload,
        raw_output=raw_output,
        requested_by=requested_by,
    )


def ingest_ticket_ai_output(
    db: Session,
    *,
    ticket: Ticket,
    provider_name: str,
    raw_output: dict[str, Any],
    requested_by: User | None,
) -> AiAnalysis:
    """Validasi & simpan output JSON terstruktur dari layanan AI eksternal/pengujian."""
    project = _load_project_with_context(db, ticket.project_id)
    input_payload = build_minimized_ai_payload(project, ticket)
    return _persist_validated_output(
        db,
        project=project,
        ticket=ticket,
        provider_name=provider_name,
        input_payload=input_payload,
        raw_output=raw_output,
        requested_by=requested_by,
    )


def analysis_to_response(record: AiAnalysis) -> AiAnalysisResponse:
    try:
        questions = json.loads(record.clarification_questions_json or "[]")
        if not isinstance(questions, list):
            questions = []
    except json.JSONDecodeError:
        questions = []

    return AiAnalysisResponse(
        id=record.id,
        project_id=record.project_id,
        ticket_id=record.ticket_id,
        attempt_number=record.attempt_number,
        status=record.status,
        provider_name=record.provider_name,
        suggested_category_id=record.suggested_category_id,
        suggested_category_name=record.suggested_category_name,
        suggested_new_category=record.suggested_new_category,
        suggested_component_id=record.suggested_component_id,
        suggested_component_name=record.suggested_component_name,
        summary=record.summary,
        clarification_questions=[str(q) for q in questions],
        suggested_urgency=record.suggested_urgency,
        estimated_days_min=record.estimated_days_min,
        estimated_days_max=record.estimated_days_max,
        estimation_rationale=record.estimation_rationale,
        estimation_uncertainty=record.estimation_uncertainty,
        error_message=record.error_message,
        is_reviewed=record.is_reviewed,
        reviewed_by_id=record.reviewed_by_id,
        reviewed_by_name=record.reviewed_by.full_name if record.reviewed_by else None,
        reviewed_at=record.reviewed_at,
        review_note=record.review_note,
        created_at=record.created_at,
    )
