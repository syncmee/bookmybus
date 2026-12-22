from contextlib import contextmanager

from sqlalchemy import (
    BigInteger,
    Column,
    ForeignKey,
    Integer,
    MetaData,
    String,
    Table,
    UniqueConstraint,
    create_engine,
    inspect,
    select,
)
from sqlalchemy.dialects.postgresql import insert as pg_insert
from sqlalchemy.dialects.sqlite import insert as sqlite_insert

metadata = MetaData()
processed_events = Table(
    "processed_events",
    metadata,
    Column("event_id", String(36), primary_key=True),
    Column("processed_at", BigInteger, nullable=False),
)
delivery_jobs = Table(
    "delivery_jobs",
    metadata,
    Column("event_id", ForeignKey("processed_events.event_id"), primary_key=True),
    Column("booking_id", String(36), nullable=False),
    Column("event_type", String(32), nullable=False),
    Column("status", String(16), nullable=False),
    Column("attempts", Integer, nullable=False, server_default="0"),
    Column("next_attempt_at", BigInteger, nullable=False, server_default="0"),
    Column("lease_token", String(36)),
    Column("lease_until", BigInteger, nullable=False, server_default="0"),
    Column("last_error", String(64)),
    UniqueConstraint("booking_id", "event_type"),
)
rejected_events = Table(
    "rejected_events",
    metadata,
    Column("topic", String(255), primary_key=True),
    Column("partition", BigInteger, primary_key=True),
    Column("offset", BigInteger, primary_key=True),
    Column("rejected_at", BigInteger, nullable=False),
)


local_inbox = Table(
    "local_inbox",
    metadata,
    Column("event_id", ForeignKey("delivery_jobs.event_id"), primary_key=True),
    Column("booking_id", String(36), nullable=False),
    Column("event_type", String(32), nullable=False),
    Column("recipient_hash", String(64), nullable=False),
    Column("subject", String(100), nullable=False),
    Column("delivered_at", BigInteger, nullable=False),
    UniqueConstraint("booking_id", "event_type"),
)
versions = Table(
    "notification_migrations",
    metadata,
    Column("version", Integer, primary_key=True, autoincrement=False),
)


def insert_once(c, table, **data):
    insert = pg_insert if c.dialect.name == "postgresql" else sqlite_insert
    # psycopg can report -1 for a successful INSERT. Check the returned row.
    stmt = insert(table).values(**data).on_conflict_do_nothing()
    return c.execute(stmt.returning(*table.primary_key.columns)).first() is not None


@contextmanager
def transaction(engine):
    with engine.begin() as c:
        if c.dialect.name == "sqlite":
            c.exec_driver_sql("BEGIN IMMEDIATE")
        yield c


def upgrade(c):
    """Adopt the Phase 5 inbox in place, preserving event and job identities."""
    if c.dialect.name == "postgresql":
        c.exec_driver_sql("SELECT pg_advisory_xact_lock(485702115)")
    tables = set(inspect(c).get_table_names())
    if {"booking_outbox", "reservations", "accounts", "alembic_version"} & tables:
        raise ValueError("Use a separate notification database")
    versions.create(c, checkfirst=True)
    applied = set(c.scalars(select(versions.c.version)))
    if applied - {1}:
        raise ValueError("Newer notification schema detected")
    if 1 not in applied:
        if "delivery_jobs" in tables:
            existing = {col["name"] for col in inspect(c).get_columns("delivery_jobs")}
            if not {"event_id", "booking_id", "event_type", "status"} <= existing:
                raise ValueError("Unrecognized legacy notification schema")
            for field, ddl in (
                ("attempts", "INTEGER DEFAULT 0 NOT NULL"),
                ("next_attempt_at", "BIGINT DEFAULT 0 NOT NULL"),
                ("lease_token", "VARCHAR(36)"),
                ("lease_until", "BIGINT DEFAULT 0 NOT NULL"),
                ("last_error", "VARCHAR(64)"),
            ):
                if field not in existing:
                    c.exec_driver_sql(
                        f"ALTER TABLE delivery_jobs ADD COLUMN {field} {ddl}"
                    )
        metadata.create_all(c)
        c.exec_driver_sql(
            "CREATE INDEX IF NOT EXISTS ix_inbox_due ON delivery_jobs (status, next_attempt_at, lease_until)"
        )
        c.execute(versions.insert().values(version=1))


def inbox(url):
    engine = create_engine(url, pool_pre_ping=True, hide_parameters=True)
    if engine.dialect.name not in ("sqlite", "postgresql") or engine.url.database in (
        None,
        "",
        ":memory:",
    ):
        raise ValueError("Choose a persistent notification database")
    with transaction(engine) as c:
        upgrade(c)
    return engine
