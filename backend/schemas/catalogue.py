from datetime import date, datetime, timedelta

from pydantic import BaseModel, computed_field

from ..db import IST


class Trip(BaseModel):
    id: int
    origin: str
    destination: str
    date: date
    departure: str
    arrival: str
    operator: str
    bus_type: str
    fare_paise: int

    @computed_field
    @property
    def departs_at(self) -> datetime:
        return datetime.fromisoformat(f"{self.date}T{self.departure}").replace(
            tzinfo=IST
        )

    @computed_field
    @property
    def arrives_at(self) -> datetime:
        day = self.date + timedelta(days=int(self.arrival < self.departure))
        return datetime.fromisoformat(f"{day}T{self.arrival}").replace(tzinfo=IST)

    @computed_field
    @property
    def duration_minutes(self) -> int:
        return int((self.arrives_at - self.departs_at).total_seconds() // 60)


class Listing(Trip):
    available_seats: int
    capacity: int


class Detail(Listing):
    boarding_points: list[str]
    dropping_points: list[str]


class Search(BaseModel):
    trips: list[Listing]


class Seat(BaseModel):
    number: int
    available: bool
