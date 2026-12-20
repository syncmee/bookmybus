"""Real SQL transactions with deterministic Kafka callbacks. No live broker required."""

import json
from types import SimpleNamespace
from unittest.mock import Mock
from uuid import uuid4

import pytest
from sqlalchemy import select
from sqlalchemy.exc import SQLAlchemyError

from backend import publisher
from backend.db import orders, outbox, seats
from backend.events import TOPIC, BookingEvent
from backend.notifications import consumer
from backend.repositories import booking
from backend.tests.test_api import account, base, client, trips
from backend.tests.test_api import api as booking_api  # noqa: F401


def rows(db, table):
    with db.connect() as conn:
        return conn.execute(select(table)).mappings().all()


@pytest.fixture
def hold(booking_api):  # noqa: F811 - shared pytest fixture
    rider = client(booking_api)
    account(rider)
    trip = trips(rider)[0]["id"]
    response = rider.post(base + "/holds", json={"trip_id": trip, "seats": [7]})
    assert response.status_code == 201
    return booking_api.state.db, rider, response.json()["id"]


def test_atomic_outbox_and_idempotence(hold, monkeypatch):
    db, rider, rid = hold
    confirm = {"hold_id": rid, "passenger": "Private Rider"}
    cancel = base + "/bookings/" + rid + "/cancel"
    enqueue = booking.enqueue

    def fail_after_insert(*args):
        enqueue(*args)
        raise SQLAlchemyError("simulated write failure")

    with monkeypatch.context() as patch:
        patch.setattr(booking, "enqueue", fail_after_insert)
        with pytest.raises(SQLAlchemyError, match="simulated"):
            rider.post(base + "/bookings", json=confirm)
    assert not rows(db, outbox)
    assert rows(db, orders)[0].status == "held"
    for _ in range(2):
        assert rider.post(base + "/bookings", json=confirm).status_code == 200
    with monkeypatch.context() as patch:
        patch.setattr(booking, "enqueue", fail_after_insert)
        with pytest.raises(SQLAlchemyError, match="simulated"):
            rider.post(cancel)
    assert rows(db, orders)[0].status == "confirmed"
    assert [row.event_type for row in rows(db, outbox)] == ["booking.confirmed"]
    with db.connect() as c:
        assert (
            c.scalar(select(seats.c.number).where(seats.c.reservation_id == rid)) == 7
        )
    for _ in range(2):
        assert rider.post(cancel).status_code == 200
    assert sorted(r.event_type for r in rows(db, outbox)) == [
        "booking.cancelled",
        "booking.confirmed",
    ]


def test_publisher_lease_retry_order_and_wire_format(hold, monkeypatch):
    db, rider, rid = hold
    data = {"hold_id": rid, "passenger": "Private Rider"}
    assert rider.post(base + "/bookings", json=data).status_code == 200
    assert rider.post(base + "/bookings/" + rid + "/cancel").status_code == 200
    now = 1000
    monkeypatch.setattr(publisher, "clock", lambda _: now)
    event, _, attempts = publisher.claim(db)
    assert event.event_type == "booking.confirmed" and attempts == 1
    assert publisher.claim(db) is None
    now += 30
    sent = []
    producer = Mock()

    def produce(topic, *, key, value, on_delivery):
        assert topic == TOPIC == "booking.events.v1"
        assert key == rid.encode()
        payload = json.loads(value)
        assert set(payload) == {
            "booking_id",
            "event_id",
            "event_type",
            "version",
            "timestamp",
        }
        assert payload["booking_id"] == rid and payload["version"] == 1
        sent.append(payload)
        if len(sent) == 1:
            assert publisher.claim(db) is None
            on_delivery("negative acknowledgment", None)
        else:
            on_delivery(None, None)

    producer.produce.side_effect = produce
    assert publisher.publish_once(db, producer)
    pending = next(
        row for row in rows(db, outbox) if row.event_id == str(event.event_id)
    )
    assert pending.published_at is None and pending.attempts == 2
    assert pending.lease_token is None and pending.next_attempt_at == now + 2
    assert not publisher.publish_once(db, producer)
    now += 2
    assert publisher.publish_once(db, producer)
    assert publisher.publish_once(db, producer)
    assert not publisher.publish_once(db, producer)
    assert sent[0] == sent[1] == event.model_dump(mode="json")
    assert sent[2]["event_type"] == "booking.cancelled"
    assert all(row.published_at == now for row in rows(db, outbox))


@pytest.fixture
def inbox(tmp_path):
    db = consumer.inbox(f"sqlite:///{tmp_path}/inbox.db")
    yield db
    db.dispose()


def message():
    event = BookingEvent(
        event_id=uuid4(),
        booking_id=uuid4(),
        event_type="booking.confirmed",
        version=1,
        timestamp=42,
    )
    msg = Mock()
    msg.value.return_value = event.model_dump_json().encode()
    msg.key.return_value = str(event.booking_id).encode()
    msg.topic.return_value = TOPIC
    msg.partition.return_value = 1
    msg.offset.return_value = 11
    return event, msg


def test_durable_before_commit_and_replay(inbox):
    event, msg = message()
    reader = Mock()

    def commit(*, message, asynchronous):
        assert message is msg and asynchronous is False
        (job,) = rows(inbox, consumer.delivery_jobs)
        assert job.status == "pending" and job.event_id == str(event.event_id)
        return [SimpleNamespace(error="commit failed")]

    reader.commit.side_effect = commit
    with pytest.raises(RuntimeError, match="offset commit failed"):
        consumer.consume_one(inbox, reader, msg)
    reader.commit.side_effect = None
    reader.commit.return_value = []
    consumer.consume_one(inbox, reader, msg)
    assert len(rows(inbox, consumer.processed_events)) == 1
    assert not consumer.record_event(
        inbox, event.model_copy(update={"event_id": uuid4()})
    )
    assert len(rows(inbox, consumer.delivery_jobs)) == 1
    assert consumer.record_event(
        inbox,
        event.model_copy(
            update={"event_id": uuid4(), "event_type": "booking.cancelled"}
        ),
    )
    assert len(rows(inbox, consumer.delivery_jobs)) == 2


@pytest.mark.parametrize(
    "invalid", ["empty", "bad_json", "wrong_key", "pii", "wrong_version"]
)
def test_invalid_record_quarantined_by_position(inbox, invalid, caplog):
    event, msg = message()
    if invalid == "wrong_key":
        msg.key.return_value = b"other"
    elif invalid in ("empty", "bad_json"):
        msg.value.return_value = None if invalid == "empty" else b"{"
    else:
        extra = {"passenger": "Private Rider"} if invalid == "pii" else {"version": 2}
        msg.value.return_value = json.dumps(
            {**event.model_dump(mode="json"), **extra}
        ).encode()
    reader = Mock()
    reader.commit.return_value = []
    for _ in range(2):
        consumer.consume_one(inbox, reader, msg)
    (rejected,) = rows(inbox, consumer.rejected_events)
    assert (rejected.topic, rejected.partition, rejected.offset) == (TOPIC, 1, 11)
    assert "Private Rider" not in repr(rejected) + caplog.text
    assert not rows(inbox, consumer.delivery_jobs)
    assert not rows(inbox, consumer.processed_events)
    reader.commit.assert_called_with(message=msg, asynchronous=False)


@pytest.mark.parametrize("malformed", [False, True])
def test_storage_failure_never_commits(inbox, monkeypatch, malformed):
    _, msg = message()
    if malformed:
        msg.value.return_value = b"invalid"
    reader = Mock()
    original = consumer.insert_once

    def fail(c, table, **values):
        if table is consumer.processed_events:
            return original(c, table, **values)
        raise SQLAlchemyError("inbox unavailable")

    monkeypatch.setattr(consumer, "insert_once", fail)
    with pytest.raises(SQLAlchemyError):
        consumer.consume_one(inbox, reader, msg)
    reader.commit.assert_not_called()
    assert not rows(inbox, consumer.processed_events)
    assert not rows(inbox, consumer.rejected_events)
