"""Private, read-only exporter. Scrapes never wait on the broker or database."""

import os
from threading import Thread
from time import monotonic, sleep

from confluent_kafka import OFFSET_INVALID, Consumer, KafkaException, TopicPartition
from prometheus_client import CollectorRegistry, start_http_server
from prometheus_client.core import GaugeMetricFamily
from sqlalchemy import case, create_engine, func, select
from sqlalchemy.exc import SQLAlchemyError

from .events import TOPIC
from .storage import delivery_jobs as jobs

STATES = ("pending", "processing", "retry", "delivered")


def consumer_lag(consumer):
    # Query committed offsets without subscribing, joining or committing.
    topic = consumer.list_topics(topic=TOPIC, timeout=2).topics.get(TOPIC)
    if not topic or topic.error or not topic.partitions:
        raise RuntimeError("Topic unavailable")
    partitions = [TopicPartition(TOPIC, i) for i in topic.partitions]
    offsets = consumer.committed(partitions, timeout=2)
    if len(offsets) != len(partitions):
        raise RuntimeError("Incomplete offsets")
    total = 0
    for part in offsets:
        if part.error:
            raise RuntimeError("Offset unavailable")
        low, high = consumer.get_watermark_offsets(part, timeout=2)
        if low < 0 or high < low or (part.offset < 0 and part.offset != OFFSET_INVALID):
            raise RuntimeError("Invalid offset")
        # The consumer resets missing or out-of-range offsets to earliest.
        start = part.offset if low <= part.offset <= high else low
        total += high - start
    yield GaugeMetricFamily(
        "bmb_kafka_consumer_lag", "Unconsumed offsets across all partitions.", total
    )


def delivery_metrics(engine):
    counts = dict.fromkeys(STATES, 0)
    retries = failures = 0
    with engine.connect() as conn:
        rows = conn.execute(
            select(
                jobs.c.status,
                func.count(),
                func.sum(jobs.c.attempts),
                func.sum(case((jobs.c.attempts > 0, 1), else_=0)),
            ).group_by(jobs.c.status)
        )
        for status, count, attempts, started in rows:
            if status not in counts:
                raise RuntimeError("Unknown job state")
            counts[status] = count
            retries += attempts - started
            # All finished attempts except a successful delivery failed or
            # lost their lease. A processing attempt is still outstanding.
            failures += attempts - (
                started if status in ("processing", "delivered") else 0
            )

    states = GaugeMetricFamily(
        "bmb_notification_jobs", "Retained jobs by delivery state.", labels=["status"]
    )
    for status, count in counts.items():
        states.add_metric([status], count)
    yield states
    yield GaugeMetricFamily(
        "bmb_notification_retries", "Repeat attempts on retained jobs.", retries
    )
    yield GaugeMetricFamily(
        "bmb_notification_delivery_failures",
        "Unsuccessful attempts including reclaimed leases on retained jobs.",
        failures,
    )


class Snapshot:
    """Publish whole snapshots and expire them if a dependency hangs."""

    def __init__(self, name, query, source):
        self.name = name
        self.query = query
        self.source = source
        self.latest = None

    def refresh(self):
        try:
            self.latest = (tuple(self.query(self.source)), monotonic())
        except (KafkaException, SQLAlchemyError, RuntimeError, ValueError, OSError):
            self.latest = None

    def run(self):
        while True:
            self.refresh()
            sleep(5)

    def collect(self):
        latest = self.latest
        healthy = latest is not None and monotonic() - latest[1] < 20
        yield GaugeMetricFamily(
            self.name,
            "Latest sample succeeded and is under 20 seconds old.",
            int(healthy),
        )
        if healthy:
            yield from latest[0]


def main():
    engine = create_engine(
        os.environ["BMB_NOTIFICATION_DATABASE_URL"],
        pool_pre_ping=True,
        hide_parameters=True,
    )
    consumer = Consumer(
        {
            "bootstrap.servers": os.environ["BMB_KAFKA_BOOTSTRAP_SERVERS"],
            "group.id": os.getenv("BMB_KAFKA_GROUP_ID", "bmb-notifications-v1"),
            "enable.auto.commit": False,
            "enable.auto.offset.store": False,
            "allow.auto.create.topics": False,
            "log_level": 0,
        }
    )
    registry = CollectorRegistry()
    for snapshot in (
        Snapshot("bmb_kafka_query_up", consumer_lag, consumer),
        Snapshot("bmb_notification_query_up", delivery_metrics, engine),
    ):
        registry.register(snapshot)
        Thread(target=snapshot.run, daemon=True).start()
    _, server = start_http_server(9100, registry=registry)
    server.join()


if __name__ == "__main__":
    main()
