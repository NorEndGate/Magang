from datetime import date

from fastapi import APIRouter, Query

from app.core.permissions import CurrentUser, DbSession, MemberProjectAccess
from app.schemas.ai_dashboard import DashboardSummaryResponse
from app.services.dashboard_service import get_global_dashboard, get_project_dashboard


# [INTEGRATION NOTE - FRONTEND]
# Halaman Dashboard terhubung ke:
# - GET /api/v1/dashboard/summary              -> ringkasan seluruh project yang diikuti user
# - GET /api/v1/projects/{project_id}/dashboard -> ringkasan khusus 1 project
# Seluruh angka dihitung langsung dari PostgreSQL dan otomatis mengikuti scope role (D33, D34):
# - PM: seluruh tiket pada project kelolaannya
# - Resolver: seluruh tiket pada project yang diikuti
# - Requester: hanya tiket buatannya sendiri
router = APIRouter(tags=["dashboard"])


@router.get("/dashboard/summary", response_model=DashboardSummaryResponse)
def dashboard_summary(
    current_user: CurrentUser,
    db: DbSession,
    as_of_date: date | None = Query(
        default=None,
        description="Tanggal acuan evaluasi overdue (opsional, default hari ini lokal).",
    ),
) -> DashboardSummaryResponse:
    return get_global_dashboard(
        db,
        current_user=current_user,
        as_of_date=as_of_date,
    )


@router.get("/projects/{project_id}/dashboard", response_model=DashboardSummaryResponse)
def project_dashboard_summary(
    access: MemberProjectAccess,
    db: DbSession,
    as_of_date: date | None = Query(
        default=None,
        description="Tanggal acuan evaluasi overdue (opsional, default hari ini lokal).",
    ),
) -> DashboardSummaryResponse:
    return get_project_dashboard(
        db,
        access=access,
        as_of_date=as_of_date,
    )
