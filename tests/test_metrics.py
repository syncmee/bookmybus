"""Check API telemetry without exposing rider data or double-counting conflicts."""

from fastapi.testclient import TestClient
from prometheus_client.parser import text_string_to_metric_families

from backend.db import clock, outbox
from backend.main import create_app
from backend.tests.test_api import account, base, client, trips
from backend.tests.test_api import api as booking_api  # noqa: F401


def scrape(c):
    response = c.get("/metrics")
    assert response.status_code == 200
    assert response.headers["content-type"].startswith("text/plain")
    assert response.headers["cache-control"] == "no-store"
    return {
        (sample.name, tuple(sorted(sample.labels.items()))): sample.value
        for family in text_string_to_metric_families(response.text)
        for sample in family.samples
    }


def test_private_bounded_metrics(booking_api):  # noqa: F811
    c = client(booking_api)
    assert "/metrics" not in booking_api.openapi()["paths"]
    rider = account(c)
    selection = {"trip_id": trips(c)[0]["id"], "seats": [7]}
    headers = {"Idempotency-Key": "private-request-key"}
    held = c.post(base + "/holds", json=selection, headers=headers)
    assert held.status_code == 201
    rid = held.json()["id"]
    assert c.get(f"{base}/holds/{rid}").status_code == 200
    assert c.get(f"{base}/unknown/{rid}").status_code == 404
    assert c.post(base + "/holds", json=selection).status_code == 409
    changed = {**selection, "seats": [8]}
    assert c.post(base + "/holds", json=changed, headers=headers).status_code == 409

    metrics = scrape(c)
    assert metrics["bmb_seat_conflicts_total", ()] == 1
    count = "bmb_http_request_duration_seconds_count"
    labels = (("method", "POST"), ("route", base + "/holds"), ("status", "409"))
    assert metrics[count, labels] == 2
    assert any(
        name == count and dict(tags)["route"] == base + "/holds/{hold_id}"
        for name, tags in metrics
    )
    raw = c.get("/metrics").text
    for private in (rid, rider["email"], rider["username"], "private-request-key"):
        assert private not in raw


def test_outbox_only_counts_unpublished_events(booking_api):  # noqa: F811
    c = client(booking_api)
    account(c)
    selection = {"trip_id": trips(c)[0]["id"], "seats": [7]}
    rid = c.post(base + "/holds", json=selection).json()["id"]
    body = {"hold_id": rid, "passenger": "Sample Rider"}
    assert c.post(base + "/bookings", json=body).status_code == 200
    with booking_api.state.db.begin() as conn:
        now = clock(conn)
        conn.execute(outbox.update().values(timestamp=now - 60, attempts=3))
    metrics = scrape(c)
    assert metrics["bmb_outbox_scrape_success", ()] == 1
    assert metrics["bmb_outbox_pending", ()] == 1
    assert metrics["bmb_outbox_pending_retries", ()] == 2
    assert metrics["bmb_outbox_oldest_age_seconds", ()] >= 60
    with booking_api.state.db.begin() as conn:
        conn.execute(outbox.update().values(published_at=now))
    metrics = scrape(c)
    for gauge in ("pending", "pending_retries", "oldest_age_seconds"):
        assert metrics["bmb_outbox_" + gauge, ()] == 0


def test_missing_schema_never_reports_healthy_empty_queue(monkeypatch):
    monkeypatch.setenv("BMB_REDIS_URL", "")
    with TestClient(create_app("sqlite://")) as c:
        metrics = scrape(c)
        assert metrics["bmb_outbox_scrape_success", ()] == 0
        for gauge in ("pending", "pending_retries", "oldest_age_seconds"):
            assert ("bmb_outbox_" + gauge, ()) not in metrics
