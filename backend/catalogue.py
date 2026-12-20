from datetime import date
from typing import Literal

from fastapi import APIRouter, Query, Request

from .redis_store import RATE_LIMIT_RESPONSE
from .schemas.catalogue import Detail, Search, Seat
from .services import catalogue

router = APIRouter(tags=["Catalogue"])


@router.get("/cities")
def cities(
    request: Request,
    q: str = "",
    origin: str | None = Query(default=None, alias="from"),
) -> list[str]:
    return catalogue.cities(request.app.state.db, origin, q)


@router.get("/trips", responses=RATE_LIMIT_RESPONSE)
def search(
    request: Request,
    date: date,
    origin: str = Query(alias="from", min_length=1),
    to: str = Query(min_length=1),
    sort: Literal["departure", "fare", "duration", "availability"] = "departure",
    bus_type: str | None = None,
    operator: str | None = None,
    max_fare_paise: int | None = Query(None, ge=0, le=2147483647),
    min_seats: int = Query(0, ge=0, le=40),
) -> Search:
    request.app.state.redis.check_limit(
        "search", request.client.host if request.client else "unknown", 300
    )
    return catalogue.search(
        request.app.state.db,
        date,
        origin,
        to,
        sort,
        bus_type,
        operator,
        max_fare_paise,
        min_seats,
        request.app.state.redis,
    )


@router.get("/trips/{trip_id}")
def details(request: Request, trip_id: int) -> Detail:
    return catalogue.details(request.app.state.db, trip_id)


@router.get("/trips/{trip_id}/seats")
def availability(request: Request, trip_id: int) -> list[Seat]:
    return catalogue.availability(request.app.state.db, trip_id)
