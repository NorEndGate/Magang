"""Day 3: spk_decisions snapshot table for TOPSIS auditability

Revision ID: 20261216_0003
Revises: 20261216_0002
Create Date: 2026-12-16 21:50:00
"""

from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


revision: str = "20261216_0003"
down_revision: Union[str, Sequence[str], None] = "20261216_0002"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.create_table(
        "spk_decisions",
        sa.Column("id", sa.Integer(), autoincrement=True, nullable=False),
        sa.Column("project_id", sa.Integer(), nullable=False),
        sa.Column("ticket_id", sa.Integer(), nullable=False),
        sa.Column("decided_by_id", sa.Integer(), nullable=False),
        sa.Column("reference_date", sa.Date(), nullable=False),
        sa.Column("urgency", sa.Integer(), nullable=False),
        sa.Column("final_deadline", sa.Date(), nullable=False),
        sa.Column("workdays_to_deadline", sa.Integer(), nullable=False),
        sa.Column("max_estimated_days", sa.Float(), nullable=False),
        sa.Column("weight_urgency", sa.Float(), nullable=False),
        sa.Column("weight_workdays_to_deadline", sa.Float(), nullable=False),
        sa.Column("weight_max_estimated_days", sa.Float(), nullable=False),
        sa.Column("threshold_medium", sa.Float(), nullable=False),
        sa.Column("threshold_high", sa.Float(), nullable=False),
        sa.Column("queue_size", sa.Integer(), nullable=False),
        sa.Column("distance_best", sa.Float(), nullable=False),
        sa.Column("distance_worst", sa.Float(), nullable=False),
        sa.Column("topsis_score", sa.Float(), nullable=False),
        sa.Column("topsis_rank", sa.Integer(), nullable=False),
        sa.Column("recommended_priority", sa.String(length=20), nullable=False),
        sa.Column("final_priority", sa.String(length=20), nullable=False),
        sa.Column("override_reason", sa.Text(), nullable=False, server_default=""),
        sa.Column(
            "calculation_breakdown_json",
            sa.Text(),
            nullable=False,
            server_default="{}",
        ),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
        sa.ForeignKeyConstraint(["project_id"], ["projects.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["ticket_id"], ["tickets.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["decided_by_id"], ["users.id"], ondelete="RESTRICT"),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index("ix_spk_decisions_project_id", "spk_decisions", ["project_id"])
    op.create_index(
        "ix_spk_decisions_ticket_id", "spk_decisions", ["ticket_id"], unique=True
    )


def downgrade() -> None:
    op.drop_index("ix_spk_decisions_ticket_id", table_name="spk_decisions")
    op.drop_index("ix_spk_decisions_project_id", table_name="spk_decisions")
    op.drop_table("spk_decisions")
