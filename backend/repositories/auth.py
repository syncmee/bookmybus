from sqlalchemy import delete, or_, select

from ..db import sessions, users


def active_profile(c, token_digest, now):
    return (
        c.execute(
            select(users.c.id, users.c.name, users.c.username, users.c.email)
            .join(sessions)
            .where(sessions.c.digest == token_digest, sessions.c.expires > now)
        )
        .mappings()
        .first()
    )


def revoke(c, token_digest):
    c.execute(delete(sessions).where(sessions.c.digest == token_digest))


def save_session(c, user_id, token_digest, now, lifetime):
    c.execute(
        delete(sessions).where(sessions.c.user_id == user_id, sessions.c.expires <= now)
    )
    c.execute(
        sessions.insert().values(
            user_id=user_id, digest=token_digest, expires=now + lifetime
        )
    )


def create_account(c, name, username, email, password):
    return (
        c.execute(
            users.insert()
            .values(name=name, username=username, email=email, password=password)
            .returning(users.c.id, users.c.name, users.c.username, users.c.email)
        )
        .mappings()
        .one()
    )


def credentials(c, name):
    return (
        c.execute(
            select(users).where(or_(users.c.email == name, users.c.username == name))
        )
        .mappings()
        .first()
    )
