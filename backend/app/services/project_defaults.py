from sqlalchemy.orm import Session

from app.models.project import ProblemCategory, Project
from app.models.spk import SpkConfiguration


# Kategori default saat PM membuat project baru (D03, D14, D15).
# PM tetap dapat menambah/mengedit kategori setelah project dibuat.
DEFAULT_PROBLEM_CATEGORIES: tuple[dict[str, object], ...] = (
    {
        "name": "Hardware",
        "description": "Gangguan perangkat fisik, sensor, aktuator, atau kelistrikan.",
        "default_estimated_days": 3.0,
        "is_fallback": False,
    },
    {
        "name": "Software",
        "description": "Bug aplikasi, API, database, dashboard, atau logic program.",
        "default_estimated_days": 2.0,
        "is_fallback": False,
    },
    {
        "name": "Integrasi Hardware-Software",
        "description": "Masalah komunikasi data antara perangkat keras dan aplikasi.",
        "default_estimated_days": 4.0,
        "is_fallback": False,
    },
    {
        "name": "Lainnya",
        "description": "Kategori fallback bila masalah belum cocok dengan kategori lain (D15).",
        "default_estimated_days": None,
        "is_fallback": True,
    },
)


def seed_project_defaults(db: Session, project: Project) -> None:
    """Mengisi kategori default dan konfigurasi SPK awal untuk project baru."""
    for item in DEFAULT_PROBLEM_CATEGORIES:
        db.add(
            ProblemCategory(
                project_id=project.id,
                name=str(item["name"]),
                description=str(item["description"]),
                default_estimated_days=(
                    float(item["default_estimated_days"])
                    if item["default_estimated_days"] is not None
                    else None
                ),
                is_fallback=bool(item["is_fallback"]),
            )
        )

    db.add(
        SpkConfiguration(
            project_id=project.id,
            weight_urgency=1.0,
            weight_workdays_to_deadline=1.0,
            weight_max_estimated_days=1.0,
            threshold_medium=0.40,
            threshold_high=0.70,
        )
    )
