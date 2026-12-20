"""Private service lookup, deliberately outside the frontend API proxy."""

from secrets import compare_digest
from uuid import UUID

from fastapi import APIRouter, HTTPException, Request
from sqlalchemy import select

from .db import orders, users

router = APIRouter(prefix="/internal/v1", include_in_schema=False)


@router.get("/bookings/{booking_id}/contact")
def contact(request: Request, booking_id: str):
    token = request.app.state.notification_token
    if (
        len(token) < 32
        or not token.isascii()
        or not token.isprintable()
        or token.strip() != token
    ):
        raise HTTPException(503, "Notification lookup disabled")
    supplied = request.headers.get("authorization", "")
    if not compare_digest(supplied.encode(), ("Bearer " + token).encode()):
        raise HTTPException(
            401,
            "Service authentication required",
            headers={"WWW-Authenticate": "Bearer"},
        )
    try:
        rid = str(UUID(booking_id))
    except ValueError:
        raise HTTPException(404, "Booking unavailable") from None
    with request.app.state.db.connect() as c:
        email = c.scalar(
            select(users.c.email)
            .join(orders, orders.c.user_id == users.c.id)
            .where(orders.c.id == rid, orders.c.status.in_(("confirmed", "cancelled")))
        )
    if not email:
        raise HTTPException(404, "Booking unavailable")
    return {"email": email}
