"""Run via phase7-drill.ps1 inside the isolated local publisher pod."""

import hashlib
import json
import os
import secrets
import sys
import threading
import time
from collections import Counter
from concurrent.futures import ThreadPoolExecutor
from datetime import timedelta
from urllib.error import HTTPError
from urllib.request import Request, urlopen

from sqlalchemy import text

from backend.db import clock, database, sessions, today, users
from backend.services.auth import dummy as disabled

mode = sys.argv[1]
db = database(os.environ["BMB_DATABASE_URL"])
if (
    mode not in {"race", "redis", "kafka"}
    or db.url.host != "booking-db"
    or db.url.database != "bmb"
    or not __debug__
):
    raise RuntimeError("Requires the kind demo booking database and Python assertions")
n = (
    int(sys.argv[2])
    if mode == "race" and len(sys.argv) > 2
    else (100 if mode == "race" else 2)
)
if not 2 <= n <= 100:
    raise ValueError("Use 2 to 100 clients")
tokens = [secrets.token_hex(24) for _ in range(n)]
with db.begin() as c:
    deadline = clock(c) + 600
    for token in tokens:
        name = secrets.token_hex(12)
        uid = c.scalar(
            users.insert()
            .values(
                name="Demo",
                username=name,
                email=name + "@example.invalid",
                password=disabled,
            )
            .returning(users.c.id)
        )
        c.execute(
            sessions.insert().values(
                digest=hashlib.sha256(token.encode()).hexdigest(),
                user_id=uid,
                expires=deadline,
            )
        )


def call(i, path, data=None):
    req = Request(
        "http://api:8000/api/v1/" + path,
        None if data is None else json.dumps(data).encode(),
        headers={
            "Content-Type": "application/json",
            "X-Requested-With": "BookMyBus",
            "Cookie": "bmb_session=" + tokens[i],
        },
    )
    try:
        with urlopen(req, timeout=45) as r:
            return r.status, (
                r.read(4)
                if path.endswith("/ticket")
                else json.load(r)
                if r.status != 204
                else None
            )
    except HTTPError as e:
        return e.code, None


start = time.monotonic()
status, body = call(
    0, "trips?from=Delhi&to=Jaipur&date=" + str(today() + timedelta(days=3))
)
print(mode, "search", status, round((time.monotonic() - start) * 1000), "ms")
trips = [t["id"] for t in body["trips"]]
for days in range(4, 14):
    code, page = call(
        0, "trips?from=Delhi&to=Jaipur&date=" + str(today() + timedelta(days=days))
    )
    assert code == 200
    trips.extend(t["id"] for t in page["trips"])
with db.connect() as c:
    tids = [
        tid
        for tid in trips
        if c.scalar(
            text(
                "select count(*) from trip_seats where trip_id=:id and number in (7,8,9) and reservation_id is null"
            ),
            {"id": tid},
        )
        == 3
    ]
if len(tids) < (2 if mode == "redis" else 1):
    raise RuntimeError("Not enough unused trips. Extend the synthetic schedule.")
tid = tids[0]
barrier = threading.Barrier(n)


def hold(i):
    barrier.wait(timeout=20)
    start = time.monotonic()
    status, body = call(i, "holds", {"trip_id": tid, "seats": [7]})
    return status, i, body, round((time.monotonic() - start) * 1000)


with ThreadPoolExecutor(n) as pool:
    results = list(pool.map(hold, range(n)))
counts = Counter(r[0] for r in results)
ms = sorted(r[3] for r in results)
print(
    "trip",
    tid,
    counts,
    "ms p50/p95/max",
    ms[(n - 1) // 2],
    ms[(95 * n - 1) // 100],
    ms[-1],
)
assert counts == {201: 1, 409: n - 1}
_, i, h, _ = next(r for r in results if r[0] == 201)
bid = h["id"]
if mode == "redis":
    assert call(1 - i, "holds", {"trip_id": tid, "seats": [7, 8]})[0] == 409
    with db.connect() as c:
        assert (
            c.scalar(
                text(
                    "select reservation_id from trip_seats where trip_id=:id and number=8"
                ),
                {"id": tid},
            )
            is None
        )
    code, other = call(1 - i, "holds", {"trip_id": tids[1], "seats": [7]})
    assert code == 201
    for idx, r in [(i, h), (1 - i, other)]:
        assert call(idx, "holds/" + r["id"] + "/release", {})[0] == 204
    print("overlap atomic, second trip independent, released")
else:
    start = time.monotonic()
    assert call(i, "bookings", {"hold_id": bid, "passenger": "Demo"})[0] == 200
    print("confirm ms", round((time.monotonic() - start) * 1000))
    assert call(i, "bookings/" + bid)[0] == 200
    assert call(i, "bookings/" + bid + "/ticket") == (200, b"%PDF")
    with db.connect() as c:
        assert (
            c.scalar(
                text(
                    "select count(*) from reservations where trip_id=:tid and seats='7' and status='confirmed'"
                ),
                {"tid": tid},
            )
            == 1
        )
        assert (
            c.scalar(
                text(
                    "select reservation_id from trip_seats where trip_id=:tid and number=7"
                ),
                {"tid": tid},
            )
            == bid
        )
        event, pending = c.execute(
            text(
                "select event_id,published_at is null from booking_outbox where booking_id=:bid"
            ),
            {"bid": bid},
        ).one()
        print("confirmed once, PDF ok, event", event, "pending", pending)
        if mode == "kafka":
            assert pending
