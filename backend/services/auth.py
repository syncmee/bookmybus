import hashlib
import secrets

from pwdlib import PasswordHash
from sqlalchemy.exc import IntegrityError

from ..db import clock, transaction
from ..errors import ServiceError
from ..repositories import auth as repo
from ..schemas.auth import Login, Profile, Register

hasher = PasswordHash.recommended()
dummy = hasher.hash(secrets.token_urlsafe())
lifetime = 86400


def digest(token):
    return hashlib.sha256(token.encode()).hexdigest()


def current(db, token):
    if token:
        with db.connect() as c:
            row = repo.active_profile(c, digest(token), clock(c))
        if row:
            return Profile.model_validate(row)
    raise ServiceError(401, "Sign in required")


def sign_in(c, previous, row):
    token = secrets.token_urlsafe(32)
    if previous:
        repo.revoke(c, digest(previous))
    repo.save_session(c, row["id"], digest(token), clock(c), lifetime)
    return Profile.model_validate(row), token


def register(db, data: Register, previous):
    password = hasher.hash(data.password)
    try:
        with transaction(db) as c:
            row = repo.create_account(
                c,
                data.name.strip(),
                data.username.lower(),
                data.email.lower(),
                password,
            )
            return sign_in(c, previous, row)
    except IntegrityError:
        raise ServiceError(409, "Username or email already registered") from None


def login(db, data: Login, previous):
    with db.connect() as c:
        row = repo.credentials(c, data.username.strip().lower())
    if not hasher.verify(data.password, row["password"] if row else dummy) or not row:
        raise ServiceError(401, "Invalid login")
    with transaction(db) as c:
        return sign_in(c, previous, row)


def logout(db, token):
    if token:
        with transaction(db) as c:
            repo.revoke(c, digest(token))
