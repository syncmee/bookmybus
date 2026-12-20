from typing import Annotated

from fastapi import APIRouter, Depends, Request, Response
from fastapi.security import APIKeyCookie

from .redis_store import RATE_LIMIT_RESPONSE
from .schemas.auth import Login, Profile, Register
from .services import auth

digest = auth.digest

router = APIRouter(prefix="/auth", tags=["Account"])
cookie = APIKeyCookie(name="bmb_session", auto_error=False)


def current(request: Request, token: Annotated[str | None, Depends(cookie)]):
    return auth.current(request.app.state.db, token)


User = Annotated[Profile, Depends(current)]


def set_session(request, response, token):
    response.set_cookie(
        cookie.model.name,
        token,
        max_age=auth.lifetime,
        httponly=True,
        secure=request.app.state.secure,
        samesite="lax",
        path="/api",
    )


@router.post("/register", status_code=201, responses=RATE_LIMIT_RESPONSE)
def register(data: Register, request: Request, response: Response) -> Profile:
    request.app.state.redis.check_limit(
        "register", request.client.host if request.client else "unknown", 20
    )
    profile, token = auth.register(
        request.app.state.db, data, request.cookies.get(cookie.model.name)
    )
    set_session(request, response, token)
    return profile


@router.post("/login", responses=RATE_LIMIT_RESPONSE)
def login(data: Login, request: Request, response: Response) -> Profile:
    request.app.state.redis.check_limit("login", data.username.strip().lower(), 10)
    profile, token = auth.login(
        request.app.state.db, data, request.cookies.get(cookie.model.name)
    )
    set_session(request, response, token)
    return profile


@router.get("/me")
def me(user: User) -> Profile:
    return user


@router.post("/logout", status_code=204)
def logout(
    request: Request, response: Response, token: Annotated[str | None, Depends(cookie)]
):
    auth.logout(request.app.state.db, token)
    response.delete_cookie(
        cookie.model.name,
        path="/api",
        secure=request.app.state.secure,
        httponly=True,
        samesite="lax",
    )
