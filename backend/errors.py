class ServiceError(Exception):
    """A rejected operation with a client-safe explanation."""

    def __init__(self, status_code: int, detail: str):
        super().__init__(detail)
        self.status_code = status_code
        self.detail = detail


class SeatConflict(ServiceError):
    def __init__(self):
        super().__init__(409, "Seat unavailable")
