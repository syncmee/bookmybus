"""Run notification migrations without starting Kafka or the worker."""

import os

from sqlalchemy.exc import SQLAlchemyError

from .storage import inbox

if __name__ == "__main__":
    try:
        inbox(os.environ["BMB_NOTIFICATION_DATABASE_URL"]).dispose()
    except (SQLAlchemyError, KeyError, ValueError, OSError):
        raise SystemExit("Notification database migration failed") from None
