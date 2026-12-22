"""Check the independently deployed notification service and its API boundary."""

import sqlite3
from secrets import token_hex
from uuid import uuid4

import pytest
from sqlalchemy import select

from backend.events import BookingEvent
from backend.notifications import consumer, storage, worker
from backend.tests.test_api import account, base, client, trips
from backend.tests.test_api import api as booking_api  # noqa: F401


def test_private_lookup(booking_api):  # noqa: F811
    c = client(booking_api)
    rider = account(c)
    trip = trips(c)[0]
    rid = c.post(base + "/holds", json={"trip_id": trip["id"], "seats": [5]}).json()[
        "id"
    ]
    url = f"/internal/v1/bookings/{rid}/contact"
    assert not any("/internal/" in p for p in booking_api.openapi()["paths"])
    booking_api.state.notification_token = ""
    assert c.get(url).status_code == 503
    token = token_hex(32)
    booking_api.state.notification_token = token
    auth = {"Authorization": "Bearer " + token}
    assert c.get(url, headers=auth).status_code == 404
    c.post(
        base + "/bookings", json={"hold_id": rid, "passenger": "Test"}
    ).raise_for_status()
    assert c.get(url).status_code == 401
    assert c.get(url, headers={"Authorization": "Bearer invalid"}).status_code == 401
    response = c.get(url, headers=auth)
    assert response.json() == {"email": rider["email"]}
    assert response.headers["Cache-Control"] == "no-store"
    c.post(base + f"/bookings/{rid}/cancel").raise_for_status()
    assert c.get(url, headers=auth).json() == response.json()


@pytest.fixture
def inbox_db(tmp_path):
    engine = storage.inbox(f"sqlite:///{tmp_path}/inbox.db")
    yield engine
    engine.dispose()


def enqueue(engine, rid, kind="booking.confirmed"):
    event = BookingEvent(
        event_id=uuid4(), booking_id=rid, event_type=kind, version=1, timestamp=10
    )
    wire = consumer.BookingEvent.model_validate_json(
        event.model_dump_json(), strict=True
    )
    assert consumer.record_event(engine, wire)
    return wire


def test_replay_repairs_missing_job_once(inbox_db):
    event = consumer.BookingEvent(
        event_id=uuid4(),
        booking_id=uuid4(),
        event_type="booking.confirmed",
        version=1,
        timestamp=10,
    )
    with inbox_db.begin() as conn:
        conn.execute(
            storage.processed_events.insert().values(
                event_id=str(event.event_id), processed_at=11
            )
        )
    assert consumer.record_event(inbox_db, event)
    assert not consumer.record_event(inbox_db, event)
    with inbox_db.connect() as conn:
        assert conn.scalar(select(storage.processed_events.c.processed_at)) == 11
        job = conn.execute(select(storage.delivery_jobs)).one()
        assert job.booking_id == str(event.booking_id)
        assert job.status == "pending"


def test_retry_order_and_replay(inbox_db, monkeypatch, caplog):
    now = 100
    monkeypatch.setattr(worker, "time", lambda: now)
    rid = uuid4()
    event = enqueue(inbox_db, rid)
    enqueue(inbox_db, rid, "booking.cancelled")

    def unavailable(_):
        raise OSError("sensitive@example.com")

    assert worker.deliver_once(inbox_db, unavailable)
    assert "sensitive@example.com" not in caplog.text
    assert worker.claim(inbox_db) is None
    now += 2
    for expected in ["booking.confirmed", "booking.cancelled"]:
        assert worker.deliver_once(inbox_db, lambda _: "demo@example.com")
        with inbox_db.connect() as conn:
            row = conn.execute(
                select(storage.local_inbox).where(
                    storage.local_inbox.c.event_type == expected
                )
            ).one()
            assert "demo@example.com" not in repr(row)
            assert len(row.recipient_hash) == 64
    assert not consumer.record_event(inbox_db, event)
    assert worker.claim(inbox_db) is None


def test_expired_lease_cannot_overwrite_reclaimed_delivery(inbox_db, monkeypatch):
    now = 100
    monkeypatch.setattr(worker, "time", lambda: now)
    enqueue(inbox_db, uuid4())

    def delayed_lookup(_):
        nonlocal now
        assert worker.claim(inbox_db) is None
        now += 31
        assert worker.deliver_once(inbox_db, lambda _: "recipient@example.com")
        raise OSError("late failure")

    assert worker.deliver_once(inbox_db, delayed_lookup)
    with inbox_db.connect() as conn:
        job = conn.execute(select(storage.delivery_jobs)).one()
        assert (job.status, job.attempts) == ("delivered", 2)
        assert conn.execute(select(storage.local_inbox)).one().event_id == job.event_id


def test_stale_success_cannot_deliver_after_lease_reclaimed(inbox_db, monkeypatch):
    now = 100
    monkeypatch.setattr(worker, "time", lambda: now)
    enqueue(inbox_db, uuid4())

    def delayed_lookup(_):
        nonlocal now
        now += 31
        assert worker.claim(inbox_db) is not None
        return "stale@example.com"

    assert worker.deliver_once(inbox_db, delayed_lookup)
    with inbox_db.connect() as conn:
        job = conn.execute(select(storage.delivery_jobs)).one()
        assert job.attempts == 2 and job.lease_token is not None
        assert conn.execute(select(storage.local_inbox)).first() is None


def test_legacy_inbox_upgrade(tmp_path):
    path = tmp_path / "legacy.db"
    event_id, rid = str(uuid4()), str(uuid4())
    db = sqlite3.connect(path)
    with db:
        db.executescript("""
        CREATE TABLE processed_events(event_id TEXT PRIMARY KEY, processed_at INTEGER NOT NULL);
        CREATE TABLE delivery_jobs(event_id TEXT PRIMARY KEY REFERENCES processed_events(event_id),
            booking_id TEXT NOT NULL, event_type TEXT NOT NULL, status TEXT NOT NULL,
            UNIQUE(booking_id,event_type));
        """)
        db.execute("INSERT INTO processed_events VALUES (?,1)", (event_id,))
        db.execute(
            "INSERT INTO delivery_jobs VALUES (?,?,'booking.confirmed','pending')",
            (event_id, rid),
        )
    db.close()
    for _ in range(2):
        engine = storage.inbox(f"sqlite:///{path}")
        worker.deliver_once(engine, lambda _: "recipient@example.com")
        with engine.connect() as conn:
            assert conn.execute(select(storage.local_inbox)).one().event_id == event_id
            assert conn.execute(select(storage.delivery_jobs)).one().attempts == 1
        engine.dispose()
