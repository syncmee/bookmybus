"""Check scrape authorization before collection and isolate the metrics login."""

from unittest.mock import MagicMock, Mock
from wsgiref.util import setup_testing_defaults

import pytest
from fastapi.testclient import TestClient
from prometheus_client import CollectorRegistry
from sqlalchemy.engine import make_url

from backend import metrics
from backend.main import create_app
from backend.notifications.metrics import metrics_app
from backend.notifications.reader import provision_reader, reader_url


def test_public_api_security_headers(monkeypatch):
    monkeypatch.setenv("BMB_REDIS_URL", "")
    monkeypatch.setattr("backend.services.catalogue.cities", Mock(return_value=[]))
    with TestClient(create_app("sqlite://")) as client:
        for path, expected in (("/api/v1/cities", 200), ("/api/v1/trips", 422)):
            response = client.get(path)
            assert response.status_code == expected
            headers = response.headers
            assert headers["cache-control"] == "no-store"
            assert headers["x-frame-options"] == "DENY"
            assert headers["x-content-type-options"] == "nosniff"
            assert headers["referrer-policy"] == "same-origin"
            assert set(headers["content-security-policy"].split("; ")) >= {
                "frame-ancestors 'none'",
                "base-uri 'self'",
                "object-src 'none'",
            }


@pytest.mark.parametrize(
    "token,auth,allowed",
    [
        (None, None, True),
        ("", None, False),
        (" ", "Bearer  ", False),
        ("test-only", None, False),
        ("test-only", "Basic test-only", False),
        ("test-only", "Bearer wrong", False),
        ("test-only", "Bearer test-only", True),
    ],
)
def test_scrape_access(monkeypatch, token, auth, allowed):
    monkeypatch.setenv("BMB_REDIS_URL", "")
    if token is None:
        monkeypatch.delenv("BMB_METRICS_TOKEN", raising=False)
    else:
        monkeypatch.setenv("BMB_METRICS_TOKEN", token)
    collect = Mock(return_value=b"test_metric 1\n")
    monkeypatch.setattr(metrics, "generate_latest", collect)
    with TestClient(create_app("sqlite://")) as client:
        assert client.get("/health/live").status_code == 200
        headers = {"Authorization": auth} if auth else {}
        response = client.get("/metrics", headers=headers)
        assert response.status_code == (200 if allowed else 401)
        assert collect.call_count == int(allowed)
        if not allowed:
            assert response.headers["www-authenticate"] == "Bearer"
            assert not response.content

    registry = CollectorRegistry()
    collector = Mock()
    collector.describe.return_value = []
    collector.collect.return_value = []
    registry.register(collector)
    app = metrics_app(registry, token)
    for path in ("/metrics", "/", "/other"):
        environ = {"PATH_INFO": path}
        setup_testing_defaults(environ)
        if auth:
            environ["HTTP_AUTHORIZATION"] = auth
        start = Mock()
        body = b"".join(app(environ, start))
        status, headers = start.call_args.args
        assert status.startswith("200 " if allowed else "401 ")
        if not allowed:
            assert dict(headers)["WWW-Authenticate"] == "Bearer"
            assert not body
        assert collector.collect.call_count == int(allowed)
        collector.collect.reset_mock()


READER = "postgresql+psycopg://bmb_metrics:reader-only@notification-db:5432/bmb"
OWNER = "postgresql+psycopg://postgres:owner-only@notification-db:5432/bmb"


@pytest.mark.parametrize(
    "url",
    [
        OWNER,
        "sqlite://",
        READER + "?user=postgres",
        READER.replace("reader-only", ""),
        READER.replace("reader-only", "owner-only"),
        READER.replace("notification-db", "booking-db"),
        READER.replace("5432", "5433"),
        READER + "_other",
    ],
)
def test_reader_rejected_before_provisioning(url):
    engine = Mock(url=make_url(OWNER))
    with pytest.raises(ValueError) as error:
        provision_reader(engine, url)
    engine.begin.assert_not_called()
    assert "owner-only" not in str(error.value)
    assert "reader-only" not in str(error.value)


def test_owner_connection_must_not_override_host():
    engine = Mock(url=make_url(OWNER + "?host=other-db"))
    with pytest.raises(ValueError):
        provision_reader(engine, READER)
    engine.begin.assert_not_called()


def test_reader_does_not_take_over_existing_role():
    assert reader_url(READER).username == "bmb_metrics"
    engine = MagicMock(url=make_url(OWNER))
    conn = engine.begin.return_value.__enter__.return_value
    conn.exec_driver_sql.return_value.first.return_value = (False,)
    with pytest.raises(ValueError, match="Unexpected metrics role"):
        provision_reader(engine, READER)
    conn.connection.driver_connection.execute.assert_not_called()
