"""Transactional booking event outbox."""

from alembic import op
from sqlalchemy import BigInteger, Column, ForeignKey, Integer, String, UniqueConstraint

revision = "8fa4816deb13"
down_revision = "7dba613f9a02"
branch_labels = None
depends_on = None


def upgrade():
    op.create_table(
        "booking_outbox",
        Column("event_id", String(36), primary_key=True),
        Column("booking_id", String, ForeignKey("reservations.id"), nullable=False),
        Column("event_type", String(32), nullable=False),
        Column("version", Integer, nullable=False),
        Column("timestamp", BigInteger, nullable=False),
        Column("attempts", Integer, nullable=False, server_default="0"),
        Column("next_attempt_at", BigInteger, nullable=False, server_default="0"),
        Column("published_at", BigInteger),
        Column("lease_token", String(36)),
        Column("lease_until", BigInteger, nullable=False, server_default="0"),
        UniqueConstraint("booking_id", "event_type", name="uq_outbox_booking_event"),
    )
    op.create_index(
        "ix_outbox_due",
        "booking_outbox",
        ["published_at", "next_attempt_at", "lease_until"],
    )
    conn = op.get_bind()
    if conn.dialect.name == "postgresql":
        roles = (
            conn.exec_driver_sql(
                "SELECT rolname FROM pg_catalog.pg_roles WHERE rolname IN ('anon','authenticated','service_role')"
            )
            .scalars()
            .all()
        )
        grantees = ", ".join(["PUBLIC", *roles])
        conn.exec_driver_sql(f"REVOKE ALL ON TABLE booking_outbox FROM {grantees}")
        conn.exec_driver_sql("ALTER TABLE booking_outbox ENABLE ROW LEVEL SECURITY")


def downgrade():
    op.drop_table("booking_outbox")
