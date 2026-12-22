"""Per-API-process request metrics and shared booking database gauges."""

import os
from secrets import compare_digest
from time import perf_counter

from fastapi import FastAPI, Request, Response
from prometheus_client import (
    CONTENT_TYPE_LATEST,
    CollectorRegistry,
    Counter,
    Histogram,
    generate_latest,
)
from prometheus_client.core import GaugeMetricFamily
from sqlalchemy import case, func, select
from sqlalchemy.exc import SQLAlchemyError

from .db import clock, outbox


class OutboxCollector:
    def __init__(self, engine):
        self.engine = engine

    def collect(self):
        attempts = outbox.c.attempts
        query = select(
            func.count(),
            func.min(outbox.c.timestamp),
            func.sum(case((attempts > 1, attempts - 1), else_=0)),
        ).where(outbox.c.published_at.is_(None))
        try:
            with self.engine.connect() as conn:
                count, oldest, retries = conn.execute(query).one()
                age = max(0, clock(conn) - oldest) if oldest is not None else 0
        except SQLAlchemyError:
            # Missing data must never look like an empty queue.
            success = 0
        else:
            success = 1
            yield GaugeMetricFamily(
                "bmb_outbox_pending", "Unpublished booking events.", value=count
            )
            yield GaugeMetricFamily(
                "bmb_outbox_oldest_age_seconds",
                "Age of the oldest unpublished booking event.",
                value=age,
            )
            yield GaugeMetricFamily(
                "bmb_outbox_pending_retries",
                "Publication attempts beyond the first for unpublished events.",
                value=retries or 0,
            )
        yield GaugeMetricFamily(
            "bmb_outbox_scrape_success",
            "Whether the booking outbox query succeeded.",
            value=success,
        )


def install_metrics(api: FastAPI):
    token = os.getenv("BMB_METRICS_TOKEN")
    registry = CollectorRegistry()
    registry.register(OutboxCollector(api.state.db))
    conflicts = Counter(
        "bmb_seat_conflicts_total",
        "Hold requests rejected because a seat was unavailable.",
        registry=registry,
    )
    duration = Histogram(
        "bmb_http_request_duration_seconds",
        "Time to response headers for public API requests.",
        ("method", "route", "status"),
        registry=registry,
    )

    @api.middleware("http")
    async def observe(request, call_next):
        started = perf_counter()
        status = 500
        try:
            response = await call_next(request)
            status = response.status_code
            response.headers["Cache-Control"] = "no-store"
            if request.scope["path"].startswith("/api/v1/"):
                response.headers["X-Frame-Options"] = "DENY"
                response.headers["X-Content-Type-Options"] = "nosniff"
                response.headers["Referrer-Policy"] = "same-origin"
                response.headers["Content-Security-Policy"] = (
                    "frame-ancestors 'none'; base-uri 'self'; object-src 'none'"
                )
            return response
        finally:
            if request.scope["path"].startswith("/api/v1/"):
                route = getattr(request.scope.get("route"), "path", "unmatched")
                # Included FastAPI routers may expose a prefix-relative template.
                if route.startswith("/") and not route.startswith("/api/v1/"):
                    route = "/api/v1" + route
                method = (
                    request.method if request.method in {"GET", "POST"} else "OTHER"
                )
                duration.labels(method, route, str(status)).observe(
                    perf_counter() - started
                )

    @api.get("/metrics", include_in_schema=False)
    def metrics(request: Request):
        if token is not None:
            auth = request.headers.getlist("authorization")
            if (
                not token
                or not token.isascii()
                or not token.isprintable()
                or " " in token
                or len(auth) != 1
                or not compare_digest(auth[0].encode(), f"Bearer {token}".encode())
            ):
                return Response(status_code=401, headers={"WWW-Authenticate": "Bearer"})
        return Response(
            generate_latest(registry), headers={"Content-Type": CONTENT_TYPE_LATEST}
        )

    return conflicts
