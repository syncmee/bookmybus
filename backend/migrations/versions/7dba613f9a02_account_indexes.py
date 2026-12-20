"""Index per-account session cleanup and booking history."""

from alembic import op

revision = "7dba613f9a02"
down_revision = "4c26058559bc"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_index("ix_session_user_expiry", "sessions", ["user_id", "expires"])
    op.create_index("ix_booking_history", "reservations", ["user_id", "expires_at"])


def downgrade() -> None:
    op.drop_index("ix_booking_history", table_name="reservations")
    op.drop_index("ix_session_user_expiry", table_name="sessions")
