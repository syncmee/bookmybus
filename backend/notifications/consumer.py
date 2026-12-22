"""Persist notification jobs before committing Kafka offsets."""

import logging
import os
import signal
from threading import Event
from time import time

from confluent_kafka import Consumer, KafkaException
from pydantic import ValidationError
from sqlalchemy.exc import SQLAlchemyError

from .events import TOPIC, BookingEvent
from .storage import (
    delivery_jobs,
    inbox,
    insert_once,
    processed_events,
    rejected_events,
)

log = logging.getLogger(__name__)


def record_event(engine, event: BookingEvent):
    with engine.begin() as c:
        insert_once(
            c, processed_events, event_id=str(event.event_id), processed_at=int(time())
        )
        # Replays can repair an orphaned processed marker. Both the event ID
        # and the booking/type constraint protect existing jobs from changes.
        return insert_once(
            c,
            delivery_jobs,
            event_id=str(event.event_id),
            booking_id=str(event.booking_id),
            event_type=event.event_type,
            status="pending",
        )


def consume_one(engine, consumer, message):
    try:
        event = BookingEvent.model_validate_json(message.value() or b"", strict=True)
        if message.key() != str(event.booking_id).encode():
            raise ValueError("Unexpected booking key")
    except (ValidationError, ValueError):
        # Do not persist or log untrusted payloads.
        with engine.begin() as c:
            insert_once(
                c,
                rejected_events,
                topic=message.topic(),
                partition=message.partition(),
                offset=message.offset(),
                rejected_at=int(time()),
            )
        log.warning("Invalid event recorded by Kafka position")
    else:
        record_event(engine, event)
    # Never poll another record after a persistence or synchronous commit error.
    # Exit and let the supervisor restart from the last committed position.
    offsets = consumer.commit(message=message, asynchronous=False)
    if any(p.error is not None for p in offsets or ()):
        raise RuntimeError("Kafka offset commit failed")


def main():
    stop = Event()
    for sig in (signal.SIGTERM, signal.SIGINT):
        signal.signal(sig, lambda *_: stop.set())
    engine = inbox(os.environ["BMB_NOTIFICATION_DATABASE_URL"])
    consumer = Consumer(
        {
            "bootstrap.servers": os.environ["BMB_KAFKA_BOOTSTRAP_SERVERS"],
            "group.id": os.getenv("BMB_KAFKA_GROUP_ID", "bmb-notifications-v1"),
            "enable.auto.commit": False,
            "enable.auto.offset.store": False,
            "auto.offset.reset": "earliest",
            "allow.auto.create.topics": False,
            "log_level": 0,
        }
    )
    try:
        consumer.subscribe([TOPIC])
        log.info("Demo inbox started")
        while not stop.is_set():
            message = consumer.poll(1)
            if message is None:
                continue
            if message.error():
                if message.error().fatal():
                    raise KafkaException(message.error())
                log.warning("Kafka poll error. Retrying.")
                stop.wait(1)
                continue
            consume_one(engine, consumer, message)
    finally:
        consumer.close()
        engine.dispose()


if __name__ == "__main__":
    logging.basicConfig(level=logging.INFO)
    try:
        main()
    except (
        SQLAlchemyError,
        KafkaException,
        OSError,
        ValueError,
        KeyError,
        TypeError,
        RuntimeError,
    ):
        raise SystemExit(
            "Inbox stopped. Check notification database and Kafka settings."
        ) from None
