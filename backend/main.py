import os
from contextlib import asynccontextmanager
from typing import Annotated

from fastapi import Depends, FastAPI, Header, HTTPException, Request
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse
from sqlalchemy import select
from sqlalchemy.exc import SQLAlchemyError

from . import auth, booking, catalogue, internal
from .config import database_url
from .db import database, trips
from .errors import ServiceError
from .redis_store import RedisStore


def write_guard(
    request: Request, x_requested_with: Annotated[str | None, Header()] = None
):
    # Only same-origin clients. Cross-origin forms cannot set this header.
    if (
        request.method not in ("GET", "HEAD", "OPTIONS")
        and x_requested_with != "BookMyBus"
    ):
        raise HTTPException(403, "Set X-Requested-With: BookMyBus")


@asynccontextmanager
async def lifespan(api: FastAPI):
    try:
        yield
    finally:
        api.state.redis.close()
        api.state.db.dispose()


def create_app(url=None, secure=None):
    api = FastAPI(title="BookMyBus", version="1.0.0", lifespan=lifespan)
    api.state.db = database(url or database_url())
    api.state.notification_token = os.getenv("BMB_NOTIFICATION_TOKEN", "")
    api.include_router(internal.router)
    api.state.redis = RedisStore(os.getenv("BMB_REDIS_URL"))
    api.state.demo = os.getenv("BMB_DEMO_CHECKOUT", "false").lower() == "true"
    api.state.secure = (
        os.getenv("BMB_SECURE_COOKIE", "true").lower() == "true"
        if secure is None
        else secure
    )
    for router in (auth.router, catalogue.router, booking.router):
        api.include_router(
            router, prefix="/api/v1", dependencies=[Depends(write_guard)]
        )

    @api.middleware("http")
    async def privacy(request, call_next):
        response = await call_next(request)
        response.headers["Cache-Control"] = "no-store"
        return response

    @api.exception_handler(ServiceError)
    async def service_error(request, error):
        return JSONResponse(
            status_code=error.status_code, content={"detail": error.detail}
        )

    @api.exception_handler(RequestValidationError)
    async def validation_error(request, error):
        return JSONResponse(
            status_code=422,
            content={
                "detail": [
                    {"loc": list(e["loc"]), "msg": e["msg"], "type": e["type"]}
                    for e in error.errors()
                ]
            },
        )

    @api.get("/health/live")
    def live():
        return {"status": "ok"}

    @api.get("/health/ready")
    def ready():
        try:
            with api.state.db.connect() as c:
                c.execute(select(trips.c.id).limit(1))
        except SQLAlchemyError:
            raise HTTPException(503, "Database unavailable") from None
        return {"status": "ready"}

    return api


app = create_app()
