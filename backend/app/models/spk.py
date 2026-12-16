from datetime import date
from typing import TYPE_CHECKING

from sqlalchemy import CheckConstraint, Date, Float, ForeignKey, String, Text
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.database import Base
from app.models.mixins import TimestampMixin

if TYPE_CHECKING:
    from app.models.project import Project


class SpkConfiguration(TimestampMixin, Base):
    """Konfigurasi bobot & ambang prioritas SPK per project (D26, D27, D30).

    - Kriteria TOPSIS sesuai `app/spk/topsis.py`:
      1. `weight_urgency` (benefit)
      2. `weight_workdays_to_deadline` (cost)
      3. `weight_max_estimated_days` (benefit)
    - Ambang label prioritas pada rentang skor [0.0, 1.0]:
      - score < threshold_medium       -> Low
      - threshold_medium <= score < threshold_high -> Medium
      - score >= threshold_high        -> High
    """

    __tablename__ = "spk_configurations"
    __table_args__ = (
        CheckConstraint("weight_urgency >= 0", name="ck_spk_w_urgency_nonneg"),
        CheckConstraint(
            "weight_workdays_to_deadline >= 0", name="ck_spk_w_deadline_nonneg"
        ),
        CheckConstraint(
            "weight_max_estimated_days >= 0", name="ck_spk_w_duration_nonneg"
        ),
        CheckConstraint(
            "(weight_urgency + weight_workdays_to_deadline + weight_max_estimated_days) > 0",
            name="ck_spk_weight_sum_pos",
        ),
        CheckConstraint(
            "threshold_medium > 0 AND threshold_medium < threshold_high AND threshold_high < 1",
            name="ck_spk_thresholds_ordered",
        ),
    )

    id: Mapped[int] = mapped_column(primary_key=True, autoincrement=True)
    project_id: Mapped[int] = mapped_column(
        ForeignKey("projects.id", ondelete="CASCADE"),
        unique=True,
        index=True,
        nullable=False,
    )
    weight_urgency: Mapped[float] = mapped_column(Float, default=1.0, nullable=False)
    weight_workdays_to_deadline: Mapped[float] = mapped_column(
        Float, default=1.0, nullable=False
    )
    weight_max_estimated_days: Mapped[float] = mapped_column(
        Float, default=1.0, nullable=False
    )
    threshold_medium: Mapped[float] = mapped_column(Float, default=0.40, nullable=False)
    threshold_high: Mapped[float] = mapped_column(Float, default=0.70, nullable=False)

    project: Mapped["Project"] = relationship(back_populates="spk_configuration")

    def weights_dict(self) -> dict[str, float]:
        return {
            "urgency": self.weight_urgency,
            "workdays_to_deadline": self.weight_workdays_to_deadline,
            "max_estimated_days": self.weight_max_estimated_days,
        }


class Holiday(TimestampMixin, Base):
    """Kalender hari libur nasional untuk perhitungan hari kerja SPK (D28, D43).

    Deadline tiket pada hari akhir pekan atau tanggal di tabel ini akan ditolak.
    """

    __tablename__ = "holidays"

    id: Mapped[int] = mapped_column(primary_key=True, autoincrement=True)
    holiday_date: Mapped[date] = mapped_column(
        Date, unique=True, index=True, nullable=False
    )
    name: Mapped[str] = mapped_column(String(150), nullable=False)
    description: Mapped[str] = mapped_column(Text, default="", nullable=False)
