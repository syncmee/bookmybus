import os

from backend.config import database_url
from backend.db import database, seed
from backend.redis_store import RedisStore

if __name__ == "__main__":
    seed(database(database_url()))
    cache = RedisStore(os.getenv("BMB_REDIS_URL"))
    try:
        cache.invalidate_schedule()
    finally:
        cache.close()
