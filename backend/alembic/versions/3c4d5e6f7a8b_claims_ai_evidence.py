"""claims ai_evidence

Revision ID: 3c4d5e6f7a8b
Revises: 2b3c4d5e6f7a
Create Date: 2026-12-01

"""
from alembic import op
import sqlalchemy as sa


revision = "3c4d5e6f7a8b"
down_revision = "2b3c4d5e6f7a"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column("claims", sa.Column("ai_evidence", sa.JSON(), nullable=True))


def downgrade() -> None:
    op.drop_column("claims", "ai_evidence")
