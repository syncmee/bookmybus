from ..db import clock
from ..errors import ServiceError
from ..repositories.catalogue import (
    city_names,
    inventory,
    schedule_rows,
    seat_counts,
    trip,
)
from ..schemas.catalogue import Detail, Listing, Search, Seat

DEMO_STOPS = {
    "Delhi": ["Kashmere Gate", "Dhaula Kuan"],
    "Jaipur": ["Sindhi Camp", "Narayan Singh Circle"],
    "Mumbai": ["Dadar", "Borivali"],
    "Pune": ["Swargate", "Wakad"],
    "Bengaluru": ["Majestic", "Silk Board"],
    "Chennai": ["Koyambedu", "Guindy"],
    "Hyderabad": ["MGBS", "Gachibowli"],
    "Goa": ["Panaji", "Mapusa"],
    "Agra": ["Idgah", "Agra Cantt"],
}


def cities(db, origin, q) -> list[str]:
    with db.connect() as c:
        query = q.strip().casefold()
        return sorted(
            city for city in city_names(c, origin) if query in city.casefold()
        )


def search(
    db, date, origin, to, sort, bus_type, operator, max_fare_paise, min_seats, cache
) -> Search:
    start, end = origin.strip().title(), to.strip().title()
    if not start or not end or start == end:
        raise ServiceError(422, "Choose two different cities")
    key, departures = cache.read_schedule(start, end, date)
    miss = departures is None
    with db.connect() as c:
        if miss:
            departures = schedule_rows(c, start, end, date)
        now = clock(c)
        matches = [
            t
            for t in departures
            if t.departs_at.timestamp() > now
            and (not bus_type or t.bus_type.lower() == bus_type.strip().lower())
            and (not operator or t.operator.lower() == operator.strip().lower())
            and (max_fare_paise is None or t.fare_paise <= max_fare_paise)
        ]
        # Never reuse capacity or availability from a previous request.
        counts = seat_counts(c, now, [t.id for t in matches])
    if miss:
        cache.write_schedule(key, departures)
    listings = [
        Listing(
            **t.model_dump(exclude_computed_fields=True),
            capacity=counts[t.id].capacity,
            available_seats=counts[t.id].available_seats,
        )
        for t in matches
        if t.id in counts and counts[t.id].available_seats >= min_seats
    ]
    keys = {
        "fare": lambda t: t.fare_paise,
        "duration": lambda t: t.duration_minutes,
        "availability": lambda t: -t.available_seats,
        "departure": lambda t: t.departure,
    }
    return Search(trips=sorted(listings, key=keys[sort]))


def details(db, trip_id) -> Detail:
    with db.connect() as c:
        t = trip(c, trip_id)
        now = clock(c)
        rows = inventory(c, trip_id, now)
        return Detail(
            **t.model_dump(exclude_computed_fields=True),
            capacity=len(rows),
            available_seats=sum(r.available for r in rows)
            if now < t.departs_at.timestamp()
            else 0,
            boarding_points=DEMO_STOPS.get(t.origin, []),
            dropping_points=DEMO_STOPS.get(t.destination, []),
        )


def availability(db, trip_id) -> list[Seat]:
    with db.connect() as c:
        t = trip(c, trip_id)
        now = clock(c)
        return [
            Seat(
                number=r.number,
                available=r.available and now < t.departs_at.timestamp(),
            )
            for r in inventory(c, trip_id, now)
        ]
