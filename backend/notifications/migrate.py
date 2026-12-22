"""Run notification migrations without starting Kafka or the worker."""

import os

import psycopg
from sqlalchemy.exc import SQLAlchemyError

from .reader import provision_reader
from .storage import inbox


def main():
    engine = inbox(os.environ["BMB_NOTIFICATION_DATABASE_URL"])
    try:
        if "BMB_METRICS_DATABASE_URL" in os.environ:
            provision_reader(engine, os.environ["BMB_METRICS_DATABASE_URL"])
    finally:
        engine.dispose()


if __name__ == "__main__":
    try:
        main()
    except (SQLAlchemyError, psycopg.Error, KeyError, ValueError, OSError):
        raise SystemExit("Notification database migration failed") from None
