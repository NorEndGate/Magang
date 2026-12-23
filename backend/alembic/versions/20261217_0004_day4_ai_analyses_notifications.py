"""Day 4: ai_analyses and notifications tables

Revision ID: 20261217_0004
Revises: 20261216_0003
Create Date: 2026-12-17 21:10:00
"""

from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


revision: str = "20261217_0004"
down_revision: Union[str, Sequence[str], None] = "20261216_0003"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.create_table(
        "ai_analyses",
        sa.Column("id", sa.Integer(), autoincrement=True, nullable=False),
        sa.Column("project_id", sa.Integer(), nullable=False),
        sa.Column("ticket_id", sa.Integer(), nullable=False),
        sa.Column("attempt_number", sa.Integer(), nullable=False, server_default="1"),
        sa.Column("status", sa.String(length=20), nullable=False),
        sa.Column("provider_name", sa.String(length=100), nullable=False),
        sa.Column(
            "input_payload_json", sa.Text(), nullable=False, server_default="{}"
        ),
        sa.Column("raw_output_json", sa.Text(), nullable=True),
        sa.Column("suggested_category_id", sa.Integer(), nullable=True),
        sa.Column("suggested_category_name", sa.String(length=100), nullable=True),
        sa.Column("suggested_new_category", sa.String(length=100), nullable=True),
        sa.Column("suggested_component_id", sa.Integer(), nullable=True),
        sa.Column("suggested_component_name", sa.String(length=100), nullable=True),
        sa.Column("summary", sa.Text(), nullable=True),
        sa.Column(
            "clarification_questions_json",
            sa.Text(),
            nullable=False,
            server_default="[]",
        ),
        sa.Column("suggested_urgency", sa.Integer(), nullable=True),
        sa.Column("estimated_days_min", sa.Float(), nullable=True),
        sa.Column("estimated_days_max", sa.Float(), nullable=True),
        sa.Column("estimation_rationale", sa.Text(), nullable=True),
        sa.Column("estimation_uncertainty", sa.Text(), nullable=True),
        sa.Column("error_message", sa.Text(), nullable=False, server_default=""),
        sa.Column("requested_by_id", sa.Integer(), nullable=True),
        sa.Column("is_reviewed", sa.Boolean(), nullable=False, server_default=sa.false()),
        sa.Column("reviewed_by_id", sa.Integer(), nullable=True),
        sa.Column("reviewed_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("review_note", sa.Text(), nullable=False, server_default=""),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
        sa.CheckConstraint(
            "suggested_urgency IS NULL OR (suggested_urgency >= 1 AND suggested_urgency <= 4)",
            name="ck_ai_urgency_range",
        ),
        sa.CheckConstraint(
            "estimated_days_min IS NULL OR estimated_days_min > 0",
            name="ck_ai_est_min_pos",
        ),
        sa.CheckConstraint(
            "estimated_days_max IS NULL OR estimated_days_max > 0",
            name="ck_ai_est_max_pos",
        ),
        sa.CheckConstraint(
            "estimated_days_min IS NULL OR estimated_days_max IS NULL OR estimated_days_min <= estimated_days_max",
            name="ck_ai_est_range_valid",
        ),
        sa.ForeignKeyConstraint(["project_id"], ["projects.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["ticket_id"], ["tickets.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(
            ["suggested_category_id"], ["problem_categories.id"], ondelete="SET NULL"
        ),
        sa.ForeignKeyConstraint(
            ["suggested_component_id"], ["project_components.id"], ondelete="SET NULL"
        ),
        sa.ForeignKeyConstraint(["requested_by_id"], ["users.id"], ondelete="SET NULL"),
        sa.ForeignKeyConstraint(["reviewed_by_id"], ["users.id"], ondelete="SET NULL"),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index("ix_ai_analyses_project_id", "ai_analyses", ["project_id"])
    op.create_index("ix_ai_analyses_ticket_id", "ai_analyses", ["ticket_id"])

    op.create_table(
        "notifications",
        sa.Column("id", sa.Integer(), autoincrement=True, nullable=False),
        sa.Column("project_id", sa.Integer(), nullable=False),
        sa.Column("ticket_id", sa.Integer(), nullable=False),
        sa.Column("recipient_user_id", sa.Integer(), nullable=False),
        sa.Column(
            "notification_type",
            sa.String(length=40),
            nullable=False,
            server_default="ticket_overdue",
        ),
        sa.Column("title", sa.String(length=200), nullable=False),
        sa.Column("message", sa.Text(), nullable=False),
        sa.Column("is_read", sa.Boolean(), nullable=False, server_default=sa.false()),
        sa.Column("read_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
        sa.ForeignKeyConstraint(["project_id"], ["projects.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["ticket_id"], ["tickets.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(
            ["recipient_user_id"], ["users.id"], ondelete="CASCADE"
        ),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index("ix_notifications_project_id", "notifications", ["project_id"])
    op.create_index("ix_notifications_ticket_id", "notifications", ["ticket_id"])
    op.create_index(
        "ix_notifications_recipient_user_id", "notifications", ["recipient_user_id"]
    )
    op.create_index("ix_notifications_is_read", "notifications", ["is_read"])


def downgrade() -> None:
    op.drop_index("ix_notifications_is_read", table_name="notifications")
    op.drop_index("ix_notifications_recipient_user_id", table_name="notifications")
    op.drop_index("ix_notifications_ticket_id", table_name="notifications")
    op.drop_index("ix_notifications_project_id", table_name="notifications")
    op.drop_table("notifications")
    op.drop_index("ix_ai_analyses_ticket_id", table_name="ai_analyses")
    op.drop_index("ix_ai_analyses_project_id", table_name="ai_analyses")
    op.drop_table("ai_analyses")
