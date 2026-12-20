"""Redis is advisory. Only a committed SQL reservation grants ownership."""

import hashlib
import logging
import secrets
import time
from collections import OrderedDict
from concurrent.futures import ThreadPoolExecutor
from contextlib import contextmanager
from threading import BoundedSemaphore, Lock

from fastapi import HTTPException
from pydantic import TypeAdapter, ValidationError
from redis import Redis
from redis.backoff import NoBackoff
from redis.connection import Connection, SSLConnection
from redis.exceptions import RedisError
from redis.retry import Retry

from .errors import ServiceError
from .schemas.catalogue import Trip

logger = logging.getLogger(__name__)
schedule = TypeAdapter(list[Trip])
RATE_LIMIT_RESPONSE = {
    429: {
        "description": "Rate limit reached. Retry after the specified number of seconds.",
        "headers": {"Retry-After": {"schema": {"type": "integer", "minimum": 1}}},
        "content": {
            "application/json": {
                "schema": {
                    "type": "object",
                    "required": ["detail"],
                    "properties": {"detail": {"type": "string"}},
                }
            }
        },
    }
}

# All requested seats are acquired together, with a short crash recovery lease.
ACQUIRE = """
for _, key in ipairs(KEYS) do
    local holder = redis.call('GET',key)
    if holder then
        if ARGV[2] ~= '' and string.sub(holder,1,64) == ARGV[2] then return 2 end
        return 0
    end
end
for _, key in ipairs(KEYS) do redis.call('SET', key, ARGV[1], 'EX', 10) end
return 1
"""
RELEASE = """
for _, key in ipairs(KEYS) do
    if redis.call('GET', key) == ARGV[1] then redis.call('DEL', key) end
end
return 1
"""
LIMIT = """
local n = redis.call('INCR', KEYS[1])
if n == 1 then redis.call('EXPIRE', KEYS[1], 60) end
if n > tonumber(ARGV[1]) then return math.max(1, redis.call('TTL', KEYS[1])) end
return 0
"""


def fingerprint(value):
    return hashlib.sha256(value.encode()).hexdigest()


# Socket timeouts start after getaddrinfo. Bound the entire socket setup, never
# the command: a late connection may only be closed, never authenticated or used.
_dialers = ThreadPoolExecutor(max_workers=8, thread_name_prefix="redis-connect")
_pool_size = 64
_slots = BoundedSemaphore(_pool_size)


def _discard_socket(future):
    if not future.cancelled() and future.exception() is None:
        future.result().close()


class _BoundedDial:
    def _connect(self):
        if not _slots.acquire(blocking=False):
            raise TimeoutError("Redis connection workers busy")
        try:
            pending = _dialers.submit(super()._connect)
        except RuntimeError:
            _slots.release()
            raise
        pending.add_done_callback(lambda _: _slots.release())
        try:
            return pending.result(timeout=0.15)
        except TimeoutError:
            if not pending.cancel():
                pending.add_done_callback(_discard_socket)
            raise


class _TCPConnection(_BoundedDial, Connection):
    pass


class _TLSConnection(_BoundedDial, SSLConnection):
    pass


class RedisStore:
    def __init__(self, url, prefix="bmb:v1"):
        self.prefix = prefix
        self.client = None
        self.retry_at = 0
        self.local = OrderedDict()
        self.lock = Lock()
        if url:
            options = {}
            if url.startswith("rediss://"):
                options["connection_class"] = _TLSConnection
            elif url.startswith("redis://"):
                options["connection_class"] = _TCPConnection
            self.client = Redis.from_url(
                url,
                socket_connect_timeout=0.15,
                socket_timeout=0.15,
                retry=Retry(NoBackoff(), 0),
                max_connections=_pool_size,
                **options,
            )

    def close(self):
        if self.client is not None:
            self.client.close()

    def call(self, command, *args, **kwargs):
        if self.client is None or time.monotonic() < self.retry_at:
            return None
        try:
            return getattr(self.client, command)(*args, **kwargs)
        except (RedisError, OSError):
            self.retry_at = time.monotonic() + 2
            logger.warning("Redis unavailable, using database and local limits")
            return None

    def invalidate_schedule(self):
        # Rotating the generation prevents a late cache fill reviving stale schedules.
        self.call("set", f"{self.prefix}:generation", secrets.token_hex(12))

    def read_schedule(self, start, end, date):
        version = self.call("get", f"{self.prefix}:generation") or b"initial"
        route = fingerprint(repr((start, end, date.isoformat())))
        key = f"{self.prefix}:schedule:{version.hex()}:{route}"
        raw = self.call("get", key)
        if raw is not None:
            try:
                values = schedule.validate_json(raw)
                if all(
                    (t.origin, t.destination, t.date) == (start, end, date)
                    for t in values
                ):
                    return key, values
            except ValidationError:
                logger.warning("Discarding invalid schedule cache entry")
        return key, None

    def write_schedule(self, key, values):
        self.call(
            "set", key, schedule.dump_json(values, exclude_computed_fields=True), ex=60
        )

    @contextmanager
    def seat_locks(self, trip_id, numbers, *, retry=False):
        keys = [f"{self.prefix}:lock:{{{trip_id}}}:{n}" for n in numbers]
        request_id = fingerprint(repr(retry)) if retry else ""
        token = request_id + secrets.token_hex(16)
        acquired = self.call("eval", ACQUIRE, len(keys), *keys, token, request_id)
        if acquired == 0:
            raise ServiceError(409, "Seat unavailable")
        # Idempotent retries still need the database to recover an earlier response.
        try:
            yield acquired == 2
        finally:
            if acquired == 1:
                self.call("eval", RELEASE, len(keys), *keys, token)

    def mirror(self, reservation):
        self.call(
            "set",
            f"{self.prefix}:hold:{reservation.id}",
            f"{reservation.trip.id}:" + ",".join(map(str, reservation.seats)),
            exat=reservation.expires_at,
        )

    def forget(self, rid):
        self.call("delete", f"{self.prefix}:hold:{rid}")

    def local_limit(self, key, limit):
        now = time.monotonic()
        with self.lock:
            expiry, count = self.local.pop(key, (0, 0))
            if expiry <= now:
                expiry, count = now + 60, 0
            if len(self.local) >= 4096:
                self.local.popitem(last=False)
            self.local[key] = (expiry, count + 1)
            return max(1, int(expiry - now)) if count >= limit else 0

    def check_limit(self, action, subject, limit):
        if self.client is None:
            return
        key = f"{self.prefix}:limit:{action}:{fingerprint(str(subject))}"
        wait = self.call("eval", LIMIT, 1, key, limit)
        if wait is None:
            wait = self.local_limit(key, limit)
        if wait:
            raise HTTPException(
                429, "Too many requests", headers={"Retry-After": str(wait)}
            )
