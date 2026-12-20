from uuid import uuid4

from sqlalchemy import select, update

from ..db import clock, orders, outbox, seats, users
from ..errors import ServiceError
from ..events import BookingEvent
from ..schemas.booking import Reservation
from .catalogue import trip


def reservation(c, row):
    return Reservation(
        **{
            **row,
            "seats": list(map(int, row["seats"].split(","))),
            "trip": trip(c, row["trip_id"]),
        }
    )


def owned(c, user, rid, *, lock=False, include_hold=False):
    stmt = select(orders).where(orders.c.id == rid, orders.c.user_id == user.id)
    if not include_hold:
        stmt = stmt.where(orders.c.status != "held")
    row = c.execute(stmt.with_for_update() if lock else stmt).mappings().first()
    if not row:
        raise ServiceError(404, "Reservation not found")
    return reservation(c, row)


def selection(tid, numbers):
    return (seats.c.trip_id == tid) & seats.c.number.in_(numbers)


def lock_seats(c, tid, numbers):
    rows = c.execute(
        select(seats)
        .where(selection(tid, numbers))
        .order_by(seats.c.number)
        .with_for_update()
    ).all()
    if len(rows) != len(numbers):
        raise ServiceError(422, "Unknown seat")
    return rows


def prior_request(c, user, idempotency_key):
    # Serialize retries for this account even when the payload has different seats.
    c.execute(select(users.c.id).where(users.c.id == user.id).with_for_update())
    previous = (
        c.execute(
            select(orders).where(
                orders.c.user_id == user.id,
                orders.c.request_key == idempotency_key,
            )
        )
        .mappings()
        .first()
    )
    return previous


def save_hold(c, rid, user, t, numbers, idempotency_key, total_paise, expires_at):
    c.execute(
        orders.insert().values(
            id=rid,
            request_key=idempotency_key,
            user_id=user.id,
            trip_id=t.id,
            seats=",".join(map(str, numbers)),
            total_paise=total_paise,
            expires_at=expires_at,
            status="held",
        )
    )
    c.execute(update(seats).where(selection(t.id, numbers)).values(reservation_id=rid))


def clear_seats(c, r):
    c.execute(
        update(seats).where(seats.c.reservation_id == r.id).values(reservation_id=None)
    )


def expire(c, r, now):
    c.execute(update(orders).where(orders.c.id == r.id).values(expires_at=now))


def cancel(c, r):
    c.execute(update(orders).where(orders.c.id == r.id).values(status="cancelled"))


def confirm(c, r, data, pnr):
    c.execute(
        update(orders)
        .where(orders.c.id == r.id)
        .values(
            status="confirmed",
            passenger=data.passenger.strip(),
            boarding_point=data.boarding_point,
            dropping_point=data.dropping_point,
            pnr=pnr,
        )
    )


def history(c, user):
    rows = (
        c.execute(
            select(orders)
            .where(orders.c.user_id == user.id, orders.c.status != "held")
            .order_by(orders.c.expires_at.desc())
        )
        .mappings()
        .all()
    )
    return [reservation(c, row) for row in rows]


def enqueue(c, booking_id, event_type):
    event = BookingEvent(
        event_id=uuid4(),
        booking_id=booking_id,
        event_type=event_type,
        version=1,
        timestamp=clock(c),
    )
    c.execute(outbox.insert().values(**event.model_dump(mode="json")))
