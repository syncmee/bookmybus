"""Exercise private exporter snapshots without a live consumer group."""

from types import SimpleNamespace
from unittest.mock import Mock

import pytest
from confluent_kafka import OFFSET_INVALID, TopicPartition
from prometheus_client import CollectorRegistry, generate_latest
from sqlalchemy import create_engine

from backend.notifications import metrics, storage


def test_retained_attempts_and_privacy():
    db = create_engine("sqlite://")
    storage.metadata.create_all(db)
    registry = CollectorRegistry()
    snapshot = metrics.Snapshot(
        "bmb_notification_query_up", metrics.delivery_metrics, db
    )
    registry.register(snapshot)
    snapshot.refresh()
    assert registry.get_sample_value("bmb_notification_delivery_failures") == 0
    with db.begin() as conn:
        for status, attempts in [
            ("pending", 0),
            ("retry", 2),
            ("processing", 3),
            ("delivered", 2),
        ]:
            key = "private-id-" + status
            conn.execute(
                storage.processed_events.insert().values(event_id=key, processed_at=1)
            )
            conn.execute(
                storage.delivery_jobs.insert().values(
                    event_id=key,
                    booking_id=key,
                    event_type="booking.confirmed",
                    status=status,
                    attempts=attempts,
                    last_error="private-error",
                )
            )
    snapshot.refresh()
    for state in metrics.STATES:
        assert (
            registry.get_sample_value("bmb_notification_jobs", {"status": state}) == 1
        )
    assert registry.get_sample_value("bmb_notification_retries") == 4
    assert registry.get_sample_value("bmb_notification_delivery_failures") == 5
    assert registry.get_sample_value("bmb_notification_query_up") == 1
    assert b"private-" not in generate_latest(registry)
    db.dispose()
    snapshot.refresh()
    assert registry.get_sample_value("bmb_notification_query_up") == 0
    assert registry.get_sample_value("bmb_notification_delivery_failures") is None


@pytest.mark.parametrize(
    "offset, lag", [(7, 3), (10, 0), (OFFSET_INVALID, 6), (2, 6), (11, 6)]
)
def test_lag_and_stale_data(monkeypatch, offset, lag):
    consumer = Mock()
    consumer.list_topics.return_value.topics = {
        metrics.TOPIC: SimpleNamespace(error=None, partitions={0: None, 1: None})
    }
    consumer.committed.return_value = [
        TopicPartition(metrics.TOPIC, 0, offset),
        TopicPartition(metrics.TOPIC, 1, 4),
    ]
    consumer.get_watermark_offsets.return_value = (4, 10)
    snapshot = metrics.Snapshot("bmb_kafka_query_up", metrics.consumer_lag, consumer)
    registry = CollectorRegistry()
    registry.register(snapshot)
    monkeypatch.setattr(metrics, "monotonic", lambda: 0)
    snapshot.refresh()
    assert registry.get_sample_value("bmb_kafka_consumer_lag") == lag + 6
    assert registry.get_sample_value("bmb_kafka_query_up") == 1
    monkeypatch.setattr(metrics, "monotonic", lambda: 20)
    assert registry.get_sample_value("bmb_kafka_query_up") == 0
    assert registry.get_sample_value("bmb_kafka_consumer_lag") is None
    consumer.committed.return_value.pop()
    snapshot.refresh()
    assert registry.get_sample_value("bmb_kafka_query_up") == 0
    assert registry.get_sample_value("bmb_kafka_consumer_lag") is None
    consumer.subscribe.assert_not_called()
    consumer.commit.assert_not_called()
