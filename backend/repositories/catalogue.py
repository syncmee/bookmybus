from sqlalchemy import func, or_, select

from ..db import orders, seats, trips
from ..errors import ServiceError
from ..schemas.catalogue import Trip


def trip(c, tid):
    row = c.execute(select(trips).where(trips.c.id == tid)).mappings().first()
    if not row:
        raise ServiceError(404, "Trip not found")
    return Trip.model_validate(row)


def available(now):
    return or_(
        seats.c.reservation_id.is_(None),
        (orders.c.status == "held") & (orders.c.expires_at <= now),
    )


seat_owners = seats.outerjoin(orders, seats.c.reservation_id == orders.c.id)


def inventory(c, tid, now):
    return (
        c.execute(
            select(seats.c.number, available(now).label("available"))
            .select_from(seat_owners)
            .where(seats.c.trip_id == tid)
            .order_by(seats.c.number)
        )
        .mappings()
        .all()
    )


def city_names(c, origin):
    stmt = (
        select(trips.c.destination).distinct()
        if origin
        else select(trips.c.origin).union(select(trips.c.destination))
    )
    if origin:
        stmt = stmt.where(trips.c.origin == origin.strip().title())
    return c.scalars(stmt).all()


def schedule_rows(c, start, end, date):
    stmt = (
        select(trips)
        .where(
            trips.c.origin == start,
            trips.c.destination == end,
            trips.c.date == date,
        )
        .order_by(trips.c.departure, trips.c.id)
    )
    return [Trip.model_validate(row) for row in c.execute(stmt).mappings()]


def seat_counts(c, now, ids):
    if not ids:
        return {}
    stmt = (
        select(
            seats.c.trip_id,
            func.count(seats.c.number).label("capacity"),
            func.count(seats.c.number).filter(available(now)).label("available_seats"),
        )
        .select_from(seat_owners)
        .where(seats.c.trip_id.in_(ids))
        .group_by(seats.c.trip_id)
    )
    return {row.trip_id: row for row in c.execute(stmt)}
