from contextlib import contextmanager
from datetime import datetime, timedelta, timezone

from sqlalchemy import (
    BigInteger,
    Column,
    Date,
    ForeignKey,
    Index,
    Integer,
    MetaData,
    String,
    Table,
    UniqueConstraint,
    create_engine,
    event,
    func,
    insert,
    select,
)
from sqlalchemy.engine import make_url
from sqlalchemy.pool import StaticPool

metadata = MetaData()
IST = timezone(timedelta(hours=5, minutes=30))


def today():
    return datetime.now(IST).date()


users = Table(
    "accounts",
    metadata,
    Column("id", Integer, primary_key=True),
    Column("name", String, nullable=False),
    Column("username", String, nullable=False, unique=True),
    Column("email", String, nullable=False, unique=True),
    Column("password", String, nullable=False),
)
sessions = Table(
    "sessions",
    metadata,
    Column("digest", String, primary_key=True),
    Column("user_id", ForeignKey("accounts.id"), nullable=False),
    Column("expires", BigInteger, nullable=False),
    Index("ix_session_user_expiry", "user_id", "expires"),
)
trips = Table(
    "trips",
    metadata,
    Column("id", Integer, primary_key=True),
    Column("origin", String, nullable=False),
    Column("destination", String, nullable=False),
    Column("date", Date, nullable=False),
    Column("departure", String, nullable=False),
    Column("arrival", String, nullable=False),
    Column("operator", String, nullable=False),
    Column("bus_type", String, nullable=False),
    Column("fare_paise", Integer, nullable=False),
    UniqueConstraint("origin", "destination", "date", "departure", "operator"),
)
orders = Table(
    "reservations",
    metadata,
    Column("id", String, primary_key=True),
    Column("user_id", ForeignKey("accounts.id"), nullable=False),
    Column("trip_id", ForeignKey("trips.id"), nullable=False),
    Column("seats", String, nullable=False),
    Column("total_paise", Integer, nullable=False),
    Column("expires_at", BigInteger, nullable=False),
    Column("status", String, nullable=False),
    Column("passenger", String),
    Column("pnr", String, unique=True),
    Column("request_key", String(128)),
    Column("boarding_point", String),
    Column("dropping_point", String),
    Index("ix_booking_history", "user_id", "expires_at"),
    Index("ix_hold_request", "user_id", "request_key", unique=True),
)
seats = Table(
    "trip_seats",
    metadata,
    Column("trip_id", ForeignKey("trips.id"), primary_key=True),
    Column("number", Integer, primary_key=True),
    Column("reservation_id", ForeignKey("reservations.id")),
    Index("ix_seat_reservation", "reservation_id"),
)

outbox = Table(
    "booking_outbox",
    metadata,
    Column("event_id", String(36), primary_key=True),
    Column("booking_id", ForeignKey("reservations.id"), nullable=False),
    Column("event_type", String(32), nullable=False),
    Column("version", Integer, nullable=False),
    Column("timestamp", BigInteger, nullable=False),
    Column("attempts", Integer, nullable=False, server_default="0"),
    Column("next_attempt_at", BigInteger, nullable=False, server_default="0"),
    Column("published_at", BigInteger),
    Column("lease_token", String(36)),
    Column("lease_until", BigInteger, nullable=False, server_default="0"),
    UniqueConstraint("booking_id", "event_type", name="uq_outbox_booking_event"),
    Index("ix_outbox_due", "published_at", "next_attempt_at", "lease_until"),
)


def database(url):
    if url.startswith(("postgres://", "postgresql://")):
        url = "postgresql+psycopg://" + url.split("://", 1)[1]
    options = {}
    if url.startswith("postgresql"):
        options["pool_pre_ping"] = True
        target = make_url(url)
        if (target.host or "").lower().endswith((".supabase.co", ".supabase.com")):
            args = {"connect_timeout": 10}
            if target.query.get("sslmode") not in ("verify-ca", "verify-full"):
                args["sslmode"] = "require"
            if target.port == 6543:
                args["prepare_threshold"] = None
            options["connect_args"] = args
    if url.startswith("sqlite"):
        options["connect_args"] = {"check_same_thread": False, "timeout": 15}
        if url in ("sqlite://", "sqlite:///:memory:"):
            options["poolclass"] = StaticPool
    engine = create_engine(url, **options)
    if engine.dialect.name == "sqlite":

        @event.listens_for(engine, "connect")
        def configure(connection, _):
            connection.execute("PRAGMA foreign_keys=ON")

    return engine


@contextmanager
def transaction(engine):
    with engine.connect() as conn:
        # SQLite has no row locks. Serialize writers before reading availability.
        if engine.dialect.name == "sqlite":
            conn.exec_driver_sql("BEGIN IMMEDIATE")
        yield conn
        conn.commit()


def clock(conn):
    if conn.dialect.name == "sqlite":
        return int(conn.scalar(select(func.strftime("%s", "now"))))
    return int(conn.scalar(select(func.clock_timestamp())).timestamp())


def seed(engine):
    # Demo only. Keep existing IDs and reservations on restart.
    with transaction(engine) as conn:
        seed_catalogue(conn)


def seed_catalogue(conn):
    if conn.dialect.name == "postgresql":
        conn.exec_driver_sql("LOCK TABLE trips IN SHARE ROW EXCLUSIVE MODE")
    first = today()
    existing = set(
        conn.execute(
            select(
                trips.c.origin,
                trips.c.destination,
                trips.c.date,
                trips.c.departure,
                trips.c.operator,
            )
        )
    )
    routes = [
        ("Delhi", "Jaipur", 300, 79900),
        ("Mumbai", "Pune", 300, 79900),
        ("Bengaluru", "Chennai", 390, 89900),
        ("Hyderabad", "Bengaluru", 540, 109900),
        ("Delhi", "Agra", 210, 54900),
        ("Mumbai", "Goa", 690, 139900),
    ]
    for day in range(15):
        for origin, destination, minutes, base in routes + [
            (b, a, m, p) for a, b, m, p in routes
        ]:
            for dep, operator, kind, fare in [
                ("08:00", "Aravali Express", "AC Seater", base),
                ("21:30", "Nightline", "AC Sleeper", base + 50000),
            ]:
                arr = (
                    datetime.strptime(dep, "%H:%M") + timedelta(minutes=minutes)
                ).strftime("%H:%M")
                key = (
                    origin,
                    destination,
                    first + timedelta(days=day),
                    dep,
                    operator,
                )
                if key in existing:
                    continue
                trip_id = conn.execute(
                    insert(trips).values(
                        origin=origin,
                        destination=destination,
                        date=key[2],
                        departure=dep,
                        arrival=arr,
                        operator=operator,
                        bus_type=kind,
                        fare_paise=fare,
                    )
                ).inserted_primary_key[0]
                conn.execute(
                    insert(seats),
                    [{"trip_id": trip_id, "number": n} for n in range(1, 41)],
                )
