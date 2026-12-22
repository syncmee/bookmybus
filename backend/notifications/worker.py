"""Deliver only to the service-owned local test inbox. No SMTP or external mail."""

import hashlib
import json
import logging
import os
import signal
from functools import partial
from http.client import HTTPConnection, HTTPException, HTTPSConnection
from threading import Event
from time import time
from urllib.parse import urlsplit
from uuid import UUID, uuid4

from sqlalchemy import select, update
from sqlalchemy.exc import SQLAlchemyError

from .storage import delivery_jobs as jobs
from .storage import inbox, insert_once, local_inbox, transaction

log = logging.getLogger(__name__)


def lookup_contact(base_url, token, booking_id):
    url = urlsplit(base_url)
    if (
        url.scheme not in ("https", "http")
        or not url.hostname
        or url.username
        or url.password
        or url.query
        or url.fragment
        or url.path not in ("", "/")
    ):
        raise ValueError("Invalid API origin")
    # A direct single request never forwards the bearer credential to a redirect or proxy.
    transport = HTTPSConnection if url.scheme == "https" else HTTPConnection
    conn = transport(url.hostname, url.port, timeout=4)
    try:
        conn.request(
            "GET",
            f"/internal/v1/bookings/{UUID(booking_id)}/contact",
            headers={"Authorization": f"Bearer {token}"},
        )
        response = conn.getresponse()
        if response.status != 200:
            raise OSError("Lookup failed")
        body = json.loads(response.read(4096))
        return body.get("email") if isinstance(body, dict) else None
    finally:
        conn.close()


def claim(engine):
    prior = jobs.alias("confirmation")
    waiting = (
        select(prior.c.event_id)
        .where(
            prior.c.booking_id == jobs.c.booking_id,
            prior.c.event_type == "booking.confirmed",
            prior.c.status != "delivered",
        )
        .exists()
    )
    with transaction(engine) as c:
        now = int(time())
        row = (
            c.execute(
                select(jobs)
                .where(
                    jobs.c.status.in_(("pending", "retry", "processing")),
                    jobs.c.next_attempt_at <= now,
                    jobs.c.lease_until <= now,
                    (jobs.c.event_type != "booking.cancelled") | ~waiting,
                )
                .order_by(jobs.c.next_attempt_at, jobs.c.event_id)
                .limit(1)
                .with_for_update(skip_locked=True)
            )
            .mappings()
            .first()
        )
        if row is None:
            return None
        changed = {
            "lease_token": str(uuid4()),
            "lease_until": now + 30,
            "attempts": row.attempts + 1,
            "status": "processing",
        }
        c.execute(update(jobs).where(jobs.c.event_id == row.event_id).values(**changed))
        return {**row, **changed}


def deliver_once(engine, lookup):
    job = claim(engine)
    if job is None:
        return False
    try:
        email = lookup(job["booking_id"])
        if not isinstance(email, str) or "@" not in email or len(email) > 320:
            raise ValueError("Invalid recipient")
        recipient = hashlib.sha256(email.strip().lower().encode()).hexdigest()
    except (OSError, HTTPException, ValueError, RuntimeError):
        recipient = None

    # A stale worker cannot complete or retry a job reclaimed by another replica.
    # Delivery and status are atomic, so there is no ambiguous external send.
    with transaction(engine) as c:
        now = int(time())
        stmt = (
            update(jobs)
            .where(
                jobs.c.event_id == job["event_id"],
                jobs.c.lease_token == job["lease_token"],
            )
            .values(lease_token=None, lease_until=0)
        )
        if recipient is None:
            delay = min(300, 2 ** min(job["attempts"], 9))
            c.execute(
                stmt.values(
                    status="retry",
                    next_attempt_at=now + delay,
                    last_error="contact_unavailable",
                )
            )
            log.warning("Contact lookup unavailable. Retry scheduled.")
        elif (
            c.scalar(
                stmt.values(
                    status="delivered", last_error=None, next_attempt_at=0
                ).returning(jobs.c.event_id)
            )
            is not None
        ):
            insert_once(
                c,
                local_inbox,
                event_id=job["event_id"],
                booking_id=job["booking_id"],
                event_type=job["event_type"],
                recipient_hash=recipient,
                subject="Booking confirmed"
                if job["event_type"] == "booking.confirmed"
                else "Booking cancelled",
                delivered_at=now,
            )
    return True


def main():
    token = os.environ["BMB_NOTIFICATION_TOKEN"]
    if (
        len(token) < 32
        or not token.isascii()
        or not token.isprintable()
        or token.strip() != token
    ):
        raise ValueError("Missing notification credential")
    lookup = partial(lookup_contact, os.environ["BMB_BOOKING_API_URL"], token)
    stop = Event()
    for sig in (signal.SIGTERM, signal.SIGINT):
        signal.signal(sig, lambda *_: stop.set())
    engine = inbox(os.environ["BMB_NOTIFICATION_DATABASE_URL"])
    log.info("Local notification worker started")
    try:
        while not stop.is_set():
            try:
                if not deliver_once(engine, lookup):
                    stop.wait(1)
            except SQLAlchemyError:
                log.warning("Notification storage unavailable")
                stop.wait(3)
    finally:
        engine.dispose()


if __name__ == "__main__":
    logging.basicConfig(level=logging.INFO)
    try:
        main()
    except (OSError, ValueError, KeyError, SQLAlchemyError, RuntimeError):
        raise SystemExit(
            "Worker stopped. Check notification service configuration."
        ) from None
