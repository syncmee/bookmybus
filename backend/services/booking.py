import secrets
from uuid import uuid4

from ..db import clock, transaction
from ..errors import ServiceError
from ..repositories import booking as repo
from ..repositories.catalogue import inventory, trip
from ..schemas.booking import Confirm, Hold, Reservation
from .catalogue import DEMO_STOPS


def hold(db, user, data: Hold, idempotency_key: str | None, cache) -> Reservation:
    numbers = sorted(set(data.seats))
    if len(numbers) != len(data.seats) or numbers[0] < 1 or numbers[-1] > 40:
        raise ServiceError(422, "Invalid seat selection")
    with cache.seat_locks(
        data.trip_id,
        numbers,
        retry=(user.id, idempotency_key, data.trip_id, tuple(numbers))
        if idempotency_key
        else False,
    ) as recover_only:
        reservation = _reserve(db, user, data, numbers, idempotency_key, recover_only)
        cache.mirror(reservation)
        return reservation


def _reserve(db, user, data, numbers, idempotency_key, recover_only):
    with transaction(db) as c:
        if idempotency_key:
            previous = repo.prior_request(c, user, idempotency_key)
            if previous:
                prior = repo.reservation(c, previous)
                if prior.trip.id != data.trip_id or prior.seats != numbers:
                    raise ServiceError(
                        409, "Key already used for a different selection"
                    )
                if prior.status != "held" or prior.expires_at <= clock(c):
                    raise ServiceError(409, "Hold no longer active")
                return prior
        if recover_only:
            raise ServiceError(409, "Hold request in progress")
        t = trip(c, data.trip_id)
        repo.lock_seats(c, t.id, numbers)
        now = clock(c)
        if now >= t.departs_at.timestamp():
            raise ServiceError(409, "Trip has departed")
        free = {row.number for row in inventory(c, t.id, now) if row.available}
        if not free.issuperset(numbers):
            raise ServiceError(409, "Seat unavailable")
        rid = str(uuid4())
        repo.save_hold(
            c,
            rid,
            user,
            t,
            numbers,
            idempotency_key,
            total_paise=t.fare_paise * len(numbers),
            expires_at=min(now + 300, int(t.departs_at.timestamp())),
        )
        return repo.owned(c, user, rid, include_hold=True)


def restore_hold(db, user, hold_id: str) -> Reservation:
    with db.connect() as c:
        r = repo.owned(c, user, hold_id, include_hold=True)
        if r.status == "held" and r.expires_at <= clock(c):
            raise ServiceError(410, "Hold expired")
        return r


def release_hold(db, user, hold_id: str) -> None:
    with transaction(db) as c:
        r = repo.owned(c, user, hold_id, lock=True, include_hold=True)
        if r.status != "held":
            raise ServiceError(409, "Only an unconfirmed hold can be released")
        # Keep the original request key spent. Never touch a new owner's seats.
        repo.clear_seats(c, r)
        repo.expire(c, r, clock(c))


def confirm(db, user, data: Confirm, demo: bool) -> Reservation:
    if not demo:
        raise ServiceError(403, "Demo checkout disabled")
    with transaction(db) as c:
        r = repo.owned(c, user, data.hold_id, lock=True, include_hold=True)
        if r.status == "confirmed":
            if (r.passenger, r.boarding_point, r.dropping_point) != (
                data.passenger.strip(),
                data.boarding_point,
                data.dropping_point,
            ):
                raise ServiceError(
                    409, "Booking already confirmed with different details"
                )
            return r
        for point, city in [
            (data.boarding_point, r.trip.origin),
            (data.dropping_point, r.trip.destination),
        ]:
            if point is not None and point not in DEMO_STOPS.get(city, []):
                raise ServiceError(422, "Invalid boarding or dropping point")
        rows = repo.lock_seats(c, r.trip.id, r.seats)
        if (
            r.status != "held"
            or r.expires_at <= clock(c)
            or any(s.reservation_id != r.id for s in rows)
        ):
            raise ServiceError(409, "Hold no longer valid")
        repo.confirm(c, r, data, "BMB" + secrets.token_hex(8).upper())
        repo.enqueue(c, r.id, "booking.confirmed")
        return repo.owned(c, user, r.id)


def bookings(
    db,
    user,
) -> list[Reservation]:
    with db.connect() as c:
        return repo.history(c, user)


def booking(db, user, booking_id: str) -> Reservation:
    with db.connect() as c:
        return repo.owned(c, user, booking_id)


def cancel(db, user, booking_id: str) -> Reservation:
    with transaction(db) as c:
        r = repo.owned(c, user, booking_id, lock=True)
        if r.status == "cancelled":
            return r
        if r.trip.departs_at.timestamp() <= clock(c):
            raise ServiceError(409, "Trip has departed")
        repo.clear_seats(c, r)
        repo.cancel(c, r)
        repo.enqueue(c, r.id, "booking.cancelled")
        return repo.owned(c, user, r.id)


def ticket(db, user, booking_id: str) -> Reservation:
    r = booking(db, user, booking_id)
    if r.status != "confirmed":
        raise ServiceError(409, "Ticket cancelled")
    return r
