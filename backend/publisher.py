"""At-least-once outbox relay. Run independently of the API."""

import logging
import os
import signal
from threading import Event
from uuid import uuid4

from confluent_kafka import KafkaException, Producer
from sqlalchemy import select, update
from sqlalchemy.exc import SQLAlchemyError

from .db import clock, database, outbox, transaction
from .events import TOPIC, BookingEvent

log = logging.getLogger(__name__)


def claim(engine):
    # Cancellation must wait for a successful confirmation acknowledgment, even
    # if another publisher holds the lease or that confirmation is backing off.
    prev = outbox.alias("confirmation")
    pending = (
        select(prev.c.event_id)
        .where(
            prev.c.booking_id == outbox.c.booking_id,
            prev.c.event_type == "booking.confirmed",
            prev.c.published_at.is_(None),
        )
        .exists()
    )
    with transaction(engine) as c:
        now = clock(c)
        row = (
            c.execute(
                select(outbox)
                .where(
                    outbox.c.published_at.is_(None),
                    outbox.c.next_attempt_at <= now,
                    outbox.c.lease_until <= now,
                    (outbox.c.event_type != "booking.cancelled") | ~pending,
                )
                .order_by(
                    outbox.c.next_attempt_at, outbox.c.timestamp, outbox.c.event_id
                )
                .limit(1)
                .with_for_update(skip_locked=True)
            )
            .mappings()
            .first()
        )
        if row is None:
            return None
        event = BookingEvent.model_validate(
            {k: row[k] for k in BookingEvent.model_fields}
        )
        token = str(uuid4())
        c.execute(
            update(outbox)
            .where(outbox.c.event_id == row.event_id)
            .values(lease_token=token, lease_until=now + 30, attempts=row.attempts + 1)
        )
        return event, token, row.attempts + 1


def publish_once(engine, producer):
    claim_result = claim(engine)
    if not claim_result:
        return False
    event, token, attempts = claim_result
    acknowledgments = []

    def delivered(error, _message):
        acknowledgments.append(error is None)

    # Never hold a DB transaction while waiting for the broker.
    try:
        producer.produce(
            TOPIC,
            key=str(event.booking_id).encode(),
            value=event.model_dump_json().encode(),
            on_delivery=delivered,
        )
        producer.flush(6)
    except (KafkaException, BufferError, OSError):
        log.warning("Kafka publish failed")
    # A timeout, negative ack or process crash can cause a replay with the same ID.
    with transaction(engine) as c:
        now = clock(c)
        values = {"lease_token": None, "lease_until": 0}
        if acknowledgments == [True]:
            values["published_at"] = now
        else:
            values["next_attempt_at"] = now + min(60, 2 ** min(attempts - 1, 6))
            log.warning("Kafka acknowledgment missing. Retry scheduled.")
        c.execute(
            update(outbox)
            .where(
                outbox.c.event_id == str(event.event_id),
                outbox.c.lease_token == token,
            )
            .values(**values)
        )
    return True


def main():
    stop = Event()
    for sig in (signal.SIGTERM, signal.SIGINT):
        signal.signal(sig, lambda *_: stop.set())
    engine = database(os.environ["BMB_DATABASE_URL"])
    producer = Producer(
        {
            "bootstrap.servers": os.environ["BMB_KAFKA_BOOTSTRAP_SERVERS"],
            "enable.idempotence": True,
            "acks": "all",
            "delivery.timeout.ms": 5000,
            "request.timeout.ms": 3000,
            "allow.auto.create.topics": False,
            "log_level": 0,
        }
    )
    log.info("Booking publisher started")
    try:
        while not stop.is_set():
            try:
                if not publish_once(engine, producer):
                    stop.wait(1)
            except SQLAlchemyError:
                log.warning("Outbox database unavailable")
                stop.wait(3)
    finally:
        producer.flush(6)
        engine.dispose()


if __name__ == "__main__":
    logging.basicConfig(level=logging.INFO)
    try:
        main()
    except (SQLAlchemyError, KafkaException, OSError, ValueError, KeyError, TypeError):
        raise SystemExit(
            "Publisher failed. Check database, schema and Kafka settings."
        ) from None
