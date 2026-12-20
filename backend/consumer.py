"""Demo inbox: durable delivery jobs only, no mail or booking DB access."""

import logging
import os
import signal
from threading import Event
from time import time

from confluent_kafka import Consumer, KafkaException
from pydantic import ValidationError
from sqlalchemy import (
    BigInteger,
    Column,
    ForeignKey,
    MetaData,
    String,
    Table,
    UniqueConstraint,
    create_engine,
    inspect,
)
from sqlalchemy.dialects.postgresql import insert as pg_insert
from sqlalchemy.dialects.sqlite import insert as sqlite_insert
from sqlalchemy.exc import SQLAlchemyError

from .events import TOPIC, BookingEvent

log = logging.getLogger(__name__)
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


def insert_once(c, table, **data):
    insert = pg_insert if c.dialect.name == "postgresql" else sqlite_insert
    return (
        c.execute(insert(table).values(**data).on_conflict_do_nothing()).rowcount == 1
    )


def record_event(engine, event: BookingEvent):
    with engine.begin() as c:
        if not insert_once(
            c, processed_events, event_id=str(event.event_id), processed_at=int(time())
        ):
            return False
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


def inbox(url):
    engine = create_engine(url, pool_pre_ping=True)
    if engine.dialect.name not in ("sqlite", "postgresql") or engine.url.database in (
        None,
        "",
        ":memory:",
    ):
        raise ValueError("Choose a persistent notification database")
    with engine.begin() as c:
        if c.dialect.name == "postgresql":
            c.exec_driver_sql("SELECT pg_advisory_xact_lock(485702115)")
        else:
            c.exec_driver_sql("BEGIN IMMEDIATE")
        if {"booking_outbox", "reservations", "accounts"} & set(
            inspect(c).get_table_names()
        ):
            raise ValueError("Use a separate notification database")
        metadata.create_all(c)
    return engine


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
