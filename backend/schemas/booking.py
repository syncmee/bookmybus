from pydantic import BaseModel, ConfigDict, Field

from .catalogue import Trip


class Hold(BaseModel):
    model_config = ConfigDict(extra="forbid", strict=True)
    trip_id: int = Field(gt=0, le=2147483647)
    seats: list[int] = Field(min_length=1, max_length=40)


class Confirm(BaseModel):
    model_config = ConfigDict(extra="forbid")
    boarding_point: str | None = Field(None, max_length=100)
    dropping_point: str | None = Field(None, max_length=100)
    hold_id: str = Field(max_length=36)
    passenger: str = Field(min_length=1, max_length=100, pattern=r"\S")


class Reservation(BaseModel):
    id: str
    trip: Trip
    seats: list[int]
    total_paise: int
    status: str
    expires_at: int = Field(description="Hold deadline in Unix seconds")
    passenger: str | None
    pnr: str | None
    boarding_point: str | None
    dropping_point: str | None
