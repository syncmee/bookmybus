from fastapi import APIRouter, Header, Request, Response

from .auth import User
from .redis_store import RATE_LIMIT_RESPONSE
from .schemas.booking import Confirm, Hold, Reservation
from .services import booking as service
from .services.ticket import render_ticket

router = APIRouter(tags=["Journeys"])


@router.post("/holds", status_code=201, responses=RATE_LIMIT_RESPONSE)
def hold(
    request: Request,
    user: User,
    data: Hold,
    idempotency_key: str | None = Header(
        None, min_length=1, max_length=128, pattern=r"^[A-Za-z0-9_.:-]+$"
    ),
) -> Reservation:
    cache = request.app.state.redis
    cache.check_limit("hold", user.id, 20)
    return service.hold(request.app.state.db, user, data, idempotency_key, cache)


@router.get("/holds/{hold_id}")
def restore_hold(request: Request, user: User, hold_id: str) -> Reservation:
    """Resume a checkout or recover its receipt after an interrupted response."""
    return service.restore_hold(request.app.state.db, user, hold_id)


@router.post("/holds/{hold_id}/release", status_code=204)
def release_hold(request: Request, user: User, hold_id: str):
    service.release_hold(request.app.state.db, user, hold_id)
    request.app.state.redis.forget(hold_id)


@router.post(
    "/bookings",
    description="Local demonstration only. Confirms a hold without charging a payment.",
)
def confirm(request: Request, user: User, data: Confirm) -> Reservation:
    reservation = service.confirm(
        request.app.state.db, user, data, request.app.state.demo
    )
    request.app.state.redis.forget(reservation.id)
    return reservation


@router.get("/bookings")
def bookings(request: Request, user: User) -> list[Reservation]:
    return service.bookings(
        request.app.state.db,
        user,
    )


@router.get("/bookings/{booking_id}")
def booking(request: Request, user: User, booking_id: str) -> Reservation:
    return service.booking(request.app.state.db, user, booking_id)


@router.post("/bookings/{booking_id}/cancel")
def cancel(request: Request, user: User, booking_id: str) -> Reservation:
    reservation = service.cancel(request.app.state.db, user, booking_id)
    request.app.state.redis.forget(reservation.id)
    return reservation


@router.get(
    "/bookings/{booking_id}/ticket",
    response_class=Response,
    responses={200: {"content": {"application/pdf": {}}}},
)
def ticket(request: Request, user: User, booking_id: str):
    r = service.ticket(request.app.state.db, user, booking_id)
    return Response(
        render_ticket(r),
        media_type="application/pdf",
        headers={"Content-Disposition": f'attachment; filename="{r.pnr}.pdf"'},
    )
