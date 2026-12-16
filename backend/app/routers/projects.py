from fastapi import APIRouter, HTTPException, status
from sqlalchemy import select
from sqlalchemy.orm import selectinload

from app.core.permissions import (
    CurrentUser,
    DbSession,
    MemberProjectAccess,
    PmAdminUser,
    PmProjectAccess,
)
from app.models.project import (
    ProblemCategory,
    Project,
    ProjectComponent,
    ProjectMembership,
    ProjectRole,
)
from app.models.spk import SpkConfiguration
from app.models.user import User
from app.schemas.project import (
    AiCategoryContext,
    AiComponentContext,
    MembershipCreate,
    MembershipResponse,
    MembershipUpdate,
    ProblemCategoryCreate,
    ProblemCategoryResponse,
    ProblemCategoryUpdate,
    ProjectAiContextResponse,
    ProjectComponentCreate,
    ProjectComponentResponse,
    ProjectComponentUpdate,
    ProjectCreate,
    ProjectDetailResponse,
    ProjectSummaryResponse,
    ProjectUpdate,
)
from app.schemas.spk import SpkConfigResponse, SpkConfigUpdate
from app.services.project_defaults import seed_project_defaults


# [INTEGRATION NOTE - FRONTEND]
# Halaman Project, Anggota/Lead Resolver, Kategori, Komponen, & Pengaturan SPK terhubung ke:
# - GET/POST   /api/v1/projects
# - GET/PATCH  /api/v1/projects/{project_id}
# - GET/POST/PATCH/DELETE /api/v1/projects/{project_id}/members
# - GET/POST/PATCH        /api/v1/projects/{project_id}/categories
# - GET/POST/PATCH        /api/v1/projects/{project_id}/components
# - GET/PUT               /api/v1/projects/{project_id}/spk-config
#
# [INTEGRATION NOTE - AI]
# Endpoint GET /api/v1/projects/{project_id}/ai-context dan fungsi `build_project_ai_context()`
# di bawah menunjukkan struktur konteks 1 project yang akan dikirim backend ke modul AI di Hari 4
# (hanya deskripsi, ai_context, kategori aktif + estimasi referensi, dan komponen aktif project ini).
router = APIRouter(prefix="/projects", tags=["projects"])


def build_project_ai_context(project: Project) -> ProjectAiContextResponse:
    """Bangun payload konteks AI terisolasi khusus satu project (D18)."""
    active_categories = [
        AiCategoryContext(
            name=cat.name,
            description=cat.description,
            default_estimated_days=cat.default_estimated_days,
            is_fallback=cat.is_fallback,
        )
        for cat in project.categories
        if cat.is_active
    ]
    active_components = [
        AiComponentContext(name=comp.name, description=comp.description)
        for comp in project.components
        if comp.is_active
    ]
    return ProjectAiContextResponse(
        project_id=project.id,
        project_code=project.code,
        project_name=project.name,
        description=project.description,
        ai_context=project.ai_context,
        categories=active_categories,
        components=active_components,
    )


def _membership_to_response(membership: ProjectMembership) -> MembershipResponse:
    return MembershipResponse(
        id=membership.id,
        project_id=membership.project_id,
        user_id=membership.user_id,
        user_email=membership.user.email,
        user_full_name=membership.user.full_name,
        role=membership.role,
        is_lead_resolver=membership.is_lead_resolver,
        created_at=membership.created_at,
        updated_at=membership.updated_at,
    )


def _project_to_summary(
    project: Project,
    membership: ProjectMembership | None,
    *,
    is_pm_admin: bool,
) -> ProjectSummaryResponse:
    my_role = (
        membership.role
        if membership is not None
        else (ProjectRole.PM if is_pm_admin else None)
    )
    return ProjectSummaryResponse(
        id=project.id,
        code=project.code,
        name=project.name,
        description=project.description,
        ai_context=project.ai_context,
        is_active=project.is_active,
        my_role=my_role,
        my_is_lead_resolver=bool(membership.is_lead_resolver) if membership else False,
        created_at=project.created_at,
        updated_at=project.updated_at,
    )


@router.post(
    "",
    response_model=ProjectDetailResponse,
    status_code=status.HTTP_201_CREATED,
)
def create_project(
    payload: ProjectCreate,
    pm_user: PmAdminUser,
    db: DbSession,
) -> ProjectDetailResponse:
    existing = db.scalar(select(Project).where(Project.code == payload.code))
    if existing is not None:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Kode project sudah digunakan",
        )

    project = Project(
        code=payload.code,
        name=payload.name,
        description=payload.description,
        ai_context=payload.ai_context,
        is_active=True,
        created_by_id=pm_user.id,
    )
    db.add(project)
    db.flush()

    creator_membership = ProjectMembership(
        project_id=project.id,
        user_id=pm_user.id,
        role=ProjectRole.PM,
        is_lead_resolver=False,
    )
    db.add(creator_membership)
    seed_project_defaults(db, project)

    db.commit()
    loaded = db.scalar(
        select(Project)
        .options(
            selectinload(Project.categories),
            selectinload(Project.components),
            selectinload(Project.spk_configuration),
        )
        .where(Project.id == project.id)
    )
    assert loaded is not None
    return ProjectDetailResponse(
        id=loaded.id,
        code=loaded.code,
        name=loaded.name,
        description=loaded.description,
        ai_context=loaded.ai_context,
        is_active=loaded.is_active,
        my_role=ProjectRole.PM,
        my_is_lead_resolver=False,
        created_at=loaded.created_at,
        updated_at=loaded.updated_at,
        categories=[ProblemCategoryResponse.model_validate(c) for c in loaded.categories],
        components=[ProjectComponentResponse.model_validate(c) for c in loaded.components],
        spk_configuration=(
            SpkConfigResponse.model_validate(loaded.spk_configuration)
            if loaded.spk_configuration
            else None
        ),
    )


@router.get("", response_model=list[ProjectSummaryResponse])
def list_projects(
    current_user: CurrentUser,
    db: DbSession,
) -> list[ProjectSummaryResponse]:
    memberships = db.scalars(
        select(ProjectMembership).where(ProjectMembership.user_id == current_user.id)
    ).all()
    membership_by_project = {m.project_id: m for m in memberships}

    if current_user.is_pm_admin:
        projects = db.scalars(select(Project).order_by(Project.id)).all()
    else:
        project_ids = list(membership_by_project.keys())
        if not project_ids:
            return []
        projects = db.scalars(
            select(Project)
            .where(Project.id.in_(project_ids))
            .order_by(Project.id)
        ).all()

    return [
        _project_to_summary(
            project,
            membership_by_project.get(project.id),
            is_pm_admin=current_user.is_pm_admin,
        )
        for project in projects
    ]


@router.get("/{project_id}", response_model=ProjectDetailResponse)
def get_project_detail(
    access: MemberProjectAccess,
    db: DbSession,
) -> ProjectDetailResponse:
    project = db.scalar(
        select(Project)
        .options(
            selectinload(Project.categories),
            selectinload(Project.components),
            selectinload(Project.spk_configuration),
        )
        .where(Project.id == access.project.id)
    )
    assert project is not None
    return ProjectDetailResponse(
        id=project.id,
        code=project.code,
        name=project.name,
        description=project.description,
        ai_context=project.ai_context,
        is_active=project.is_active,
        my_role=access.effective_role,
        my_is_lead_resolver=access.is_lead_resolver,
        created_at=project.created_at,
        updated_at=project.updated_at,
        categories=[ProblemCategoryResponse.model_validate(c) for c in project.categories],
        components=[ProjectComponentResponse.model_validate(c) for c in project.components],
        spk_configuration=(
            SpkConfigResponse.model_validate(project.spk_configuration)
            if project.spk_configuration
            else None
        ),
    )


@router.patch("/{project_id}", response_model=ProjectSummaryResponse)
def update_project(
    payload: ProjectUpdate,
    access: PmProjectAccess,
    db: DbSession,
) -> ProjectSummaryResponse:
    project = access.project
    if payload.name is not None:
        project.name = payload.name
    if payload.description is not None:
        project.description = payload.description
    if payload.ai_context is not None:
        project.ai_context = payload.ai_context
    if payload.is_active is not None:
        project.is_active = payload.is_active

    db.commit()
    db.refresh(project)
    return _project_to_summary(
        project,
        access.membership,
        is_pm_admin=access.user.is_pm_admin,
    )


# --- Project Memberships & Lead Resolver (D01, D02, D07) ---


@router.get("/{project_id}/members", response_model=list[MembershipResponse])
def list_project_members(
    access: MemberProjectAccess,
    db: DbSession,
) -> list[MembershipResponse]:
    memberships = db.scalars(
        select(ProjectMembership)
        .options(selectinload(ProjectMembership.user))
        .where(ProjectMembership.project_id == access.project.id)
        .order_by(ProjectMembership.id)
    ).all()
    return [_membership_to_response(m) for m in memberships]


@router.post(
    "/{project_id}/members",
    response_model=MembershipResponse,
    status_code=status.HTTP_201_CREATED,
)
def add_project_member(
    payload: MembershipCreate,
    access: PmProjectAccess,
    db: DbSession,
) -> MembershipResponse:
    target_user = db.get(User, payload.user_id)
    if target_user is None or not target_user.is_active:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="User target tidak ditemukan atau tidak aktif",
        )

    existing = db.scalar(
        select(ProjectMembership).where(
            ProjectMembership.project_id == access.project.id,
            ProjectMembership.user_id == payload.user_id,
        )
    )
    if existing is not None:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="User sudah terdaftar sebagai anggota project ini",
        )

    membership = ProjectMembership(
        project_id=access.project.id,
        user_id=payload.user_id,
        role=payload.role.value,
        is_lead_resolver=payload.is_lead_resolver,
    )
    db.add(membership)
    db.commit()
    loaded = db.scalar(
        select(ProjectMembership)
        .options(selectinload(ProjectMembership.user))
        .where(ProjectMembership.id == membership.id)
    )
    assert loaded is not None
    return _membership_to_response(loaded)


@router.patch(
    "/{project_id}/members/{user_id}",
    response_model=MembershipResponse,
)
def update_project_member(
    user_id: int,
    payload: MembershipUpdate,
    access: PmProjectAccess,
    db: DbSession,
) -> MembershipResponse:
    membership = db.scalar(
        select(ProjectMembership)
        .options(selectinload(ProjectMembership.user))
        .where(
            ProjectMembership.project_id == access.project.id,
            ProjectMembership.user_id == user_id,
        )
    )
    if membership is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Keanggotaan project tidak ditemukan",
        )

    new_role = payload.role.value if payload.role is not None else membership.role
    if payload.is_lead_resolver is not None:
        new_is_lead = payload.is_lead_resolver
    elif payload.role is not None and new_role != ProjectRole.RESOLVER:
        new_is_lead = False
    else:
        new_is_lead = membership.is_lead_resolver

    if new_is_lead and new_role != ProjectRole.RESOLVER:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
            detail="Hanya role 'resolver' yang dapat menjadi Lead Resolver (D02, D07)",
        )

    membership.role = new_role
    membership.is_lead_resolver = new_is_lead
    db.commit()
    db.refresh(membership)
    return _membership_to_response(membership)


@router.delete(
    "/{project_id}/members/{user_id}",
    status_code=status.HTTP_204_NO_CONTENT,
)
def remove_project_member(
    user_id: int,
    access: PmProjectAccess,
    db: DbSession,
) -> None:
    membership = db.scalar(
        select(ProjectMembership).where(
            ProjectMembership.project_id == access.project.id,
            ProjectMembership.user_id == user_id,
        )
    )
    if membership is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Keanggotaan project tidak ditemukan",
        )
    db.delete(membership)
    db.commit()


# --- Problem Categories per Project (D03, D13, D14, D15, D22) ---


@router.get("/{project_id}/categories", response_model=list[ProblemCategoryResponse])
def list_project_categories(
    access: MemberProjectAccess,
    db: DbSession,
) -> list[ProblemCategory]:
    return list(
        db.scalars(
            select(ProblemCategory)
            .where(ProblemCategory.project_id == access.project.id)
            .order_by(ProblemCategory.id)
        ).all()
    )


@router.post(
    "/{project_id}/categories",
    response_model=ProblemCategoryResponse,
    status_code=status.HTTP_201_CREATED,
)
def create_project_category(
    payload: ProblemCategoryCreate,
    access: PmProjectAccess,
    db: DbSession,
) -> ProblemCategory:
    existing = db.scalar(
        select(ProblemCategory).where(
            ProblemCategory.project_id == access.project.id,
            ProblemCategory.name == payload.name,
        )
    )
    if existing is not None:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Nama kategori sudah ada pada project ini",
        )

    category = ProblemCategory(
        project_id=access.project.id,
        name=payload.name,
        description=payload.description,
        default_estimated_days=payload.default_estimated_days,
        is_fallback=False,
        is_active=True,
    )
    db.add(category)
    db.commit()
    db.refresh(category)
    return category


@router.patch(
    "/{project_id}/categories/{category_id}",
    response_model=ProblemCategoryResponse,
)
def update_project_category(
    category_id: int,
    payload: ProblemCategoryUpdate,
    access: PmProjectAccess,
    db: DbSession,
) -> ProblemCategory:
    category = db.scalar(
        select(ProblemCategory).where(
            ProblemCategory.id == category_id,
            ProblemCategory.project_id == access.project.id,
        )
    )
    if category is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Kategori tidak ditemukan pada project ini",
        )

    if category.is_fallback and payload.is_active is False:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Kategori fallback 'Lainnya' tidak dapat dinonaktifkan (D15)",
        )

    if payload.name is not None and payload.name != category.name:
        dup = db.scalar(
            select(ProblemCategory).where(
                ProblemCategory.project_id == access.project.id,
                ProblemCategory.name == payload.name,
                ProblemCategory.id != category.id,
            )
        )
        if dup is not None:
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail="Nama kategori sudah digunakan pada project ini",
            )
        category.name = payload.name

    if payload.description is not None:
        category.description = payload.description
    if "default_estimated_days" in payload.model_fields_set:
        category.default_estimated_days = payload.default_estimated_days
    if payload.is_active is not None:
        category.is_active = payload.is_active

    db.commit()
    db.refresh(category)
    return category


# --- Project Components (D04, D13, D14) ---


@router.get("/{project_id}/components", response_model=list[ProjectComponentResponse])
def list_project_components(
    access: MemberProjectAccess,
    db: DbSession,
) -> list[ProjectComponent]:
    return list(
        db.scalars(
            select(ProjectComponent)
            .where(ProjectComponent.project_id == access.project.id)
            .order_by(ProjectComponent.id)
        ).all()
    )


@router.post(
    "/{project_id}/components",
    response_model=ProjectComponentResponse,
    status_code=status.HTTP_201_CREATED,
)
def create_project_component(
    payload: ProjectComponentCreate,
    access: PmProjectAccess,
    db: DbSession,
) -> ProjectComponent:
    existing = db.scalar(
        select(ProjectComponent).where(
            ProjectComponent.project_id == access.project.id,
            ProjectComponent.name == payload.name,
        )
    )
    if existing is not None:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Nama komponen sudah ada pada project ini",
        )

    component = ProjectComponent(
        project_id=access.project.id,
        name=payload.name,
        description=payload.description,
        is_active=True,
    )
    db.add(component)
    db.commit()
    db.refresh(component)
    return component


@router.patch(
    "/{project_id}/components/{component_id}",
    response_model=ProjectComponentResponse,
)
def update_project_component(
    component_id: int,
    payload: ProjectComponentUpdate,
    access: PmProjectAccess,
    db: DbSession,
) -> ProjectComponent:
    component = db.scalar(
        select(ProjectComponent).where(
            ProjectComponent.id == component_id,
            ProjectComponent.project_id == access.project.id,
        )
    )
    if component is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Komponen tidak ditemukan pada project ini",
        )

    if payload.name is not None and payload.name != component.name:
        dup = db.scalar(
            select(ProjectComponent).where(
                ProjectComponent.project_id == access.project.id,
                ProjectComponent.name == payload.name,
                ProjectComponent.id != component.id,
            )
        )
        if dup is not None:
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail="Nama komponen sudah digunakan pada project ini",
            )
        component.name = payload.name

    if payload.description is not None:
        component.description = payload.description
    if payload.is_active is not None:
        component.is_active = payload.is_active

    db.commit()
    db.refresh(component)
    return component


# --- SPK Configuration per Project (D26, D27, D30) ---


@router.get("/{project_id}/spk-config", response_model=SpkConfigResponse)
def get_spk_config(
    access: MemberProjectAccess,
    db: DbSession,
) -> SpkConfiguration:
    config = db.scalar(
        select(SpkConfiguration).where(
            SpkConfiguration.project_id == access.project.id
        )
    )
    if config is None:
        config = SpkConfiguration(project_id=access.project.id)
        db.add(config)
        db.commit()
        db.refresh(config)
    return config


@router.put("/{project_id}/spk-config", response_model=SpkConfigResponse)
def update_spk_config(
    payload: SpkConfigUpdate,
    access: PmProjectAccess,
    db: DbSession,
) -> SpkConfiguration:
    config = db.scalar(
        select(SpkConfiguration).where(
            SpkConfiguration.project_id == access.project.id
        )
    )
    if config is None:
        config = SpkConfiguration(project_id=access.project.id)
        db.add(config)

    config.weight_urgency = payload.weight_urgency
    config.weight_workdays_to_deadline = payload.weight_workdays_to_deadline
    config.weight_max_estimated_days = payload.weight_max_estimated_days
    config.threshold_medium = payload.threshold_medium
    config.threshold_high = payload.threshold_high

    db.commit()
    db.refresh(config)
    return config


# --- AI Context Preview per Project (D18) ---


@router.get("/{project_id}/ai-context", response_model=ProjectAiContextResponse)
def get_project_ai_context(
    access: MemberProjectAccess,
    db: DbSession,
) -> ProjectAiContextResponse:
    """[INTEGRATION NOTE - AI]
    Mengembalikan snapshot konteks 1 project (deskripsi, ai_context, kategori aktif,
    komponen aktif) yang menjadi input modul AI saat menganalisis tiket project ini.
    """
    project = db.scalar(
        select(Project)
        .options(
            selectinload(Project.categories),
            selectinload(Project.components),
        )
        .where(Project.id == access.project.id)
    )
    assert project is not None
    return build_project_ai_context(project)
