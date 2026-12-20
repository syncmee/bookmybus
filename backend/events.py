"""Shared wire contract. No booking database or API imports."""

from typing import Literal
from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field

TOPIC = "booking.events.v1"


class BookingEvent(BaseModel):
    model_config = ConfigDict(extra="forbid", frozen=True)
    event_id: UUID
    booking_id: UUID
    event_type: Literal["booking.confirmed", "booking.cancelled"]
    version: Literal[1]
    timestamp: int = Field(strict=True, ge=0)
