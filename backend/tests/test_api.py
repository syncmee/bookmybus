import os
import socket
from collections import Counter
from concurrent.futures import ThreadPoolExecutor
from datetime import timedelta
from threading import Barrier, Event
from uuid import uuid4

import pytest
from alembic import command
from alembic.config import Config
from fastapi.testclient import TestClient
from sqlalchemy import create_engine, select, update
from sqlalchemy.schema import CreateSchema, DropSchema

from backend.auth import digest
from backend.db import clock, orders, seats, seed, sessions, today, users
from backend.main import create_app
from backend.redis_store import RedisStore

base = "/api/v1"
headers = {"X-Requested-With": "BookMyBus"}


@pytest.fixture()
def api(tmp_path, monkeypatch):
    url = os.getenv("BMB_TEST_DATABASE_URL", f"sqlite:///{tmp_path}/test.db")
    if url.startswith("postgresql+psycopg:"):
        admin = create_engine(url)
        schema = "test_" + uuid4().hex
        with admin.begin() as conn:
            conn.execute(CreateSchema(schema))
        monkeypatch.setenv("PGOPTIONS", f"-c search_path={schema}")
    monkeypatch.setenv("BMB_DATABASE_URL", url)
    monkeypatch.setenv("BMB_REDIS_URL", "")
    monkeypatch.setenv("BMB_DEMO_CHECKOUT", "true")
    command.upgrade(Config("backend/alembic.ini"), "head")
    app = create_app(secure=False)
    store = RedisStore(os.getenv("BMB_TEST_REDIS_URL"), prefix="test:" + uuid4().hex)
    app.state.redis = store
    seed(app.state.db)
    yield app
    if store.client is not None:
        keys = list(store.client.scan_iter(match=store.prefix + ":*"))
        if keys:
            store.client.delete(*keys)
        store.client.close()
    app.state.db.dispose()
    if url.startswith("postgresql+psycopg:"):
        with admin.begin() as conn:
            conn.execute(DropSchema(schema, cascade=True))
        admin.dispose()


def client(api):
    return TestClient(api, headers=headers)


def account(c):
    name = uuid4().hex
    data = {
        "username": name,
        "email": name + "@example.com",
        "password": "synthetic-test",
        "name": "Test",
    }
    r = c.post(base + "/auth/register", json=data)
    assert r.status_code == 201, r.text
    assert "password" not in r.json()
    return data


def trips(c):
    result = c.get(
        base + "/trips",
        params={
            "from": "Delhi",
            "to": "Jaipur",
            "date": str(today() + timedelta(days=1)),
        },
    )
    return result.json()["trips"]


@pytest.fixture()
def store(api):
    cache = api.state.redis
    if cache.client is None:
        pytest.skip("Set BMB_TEST_REDIS_URL for Redis integration tests")
    assert cache.client.ping()
    return cache


def test_cached_schedule_live_inventory(api, store):
    c = client(api)
    rider = account(c)
    trip = trips(c)[0]
    cache = store.client
    pattern = store.prefix + ":schedule:*"
    (key,) = cache.scan_iter(match=pattern)
    assert 0 < cache.ttl(key) <= 60
    raw = cache.get(key)
    assert b"available_seats" not in raw
    params = {"from": "delhi", "to": "JAIPUR", "date": trip["date"]}
    assert c.get(base + "/trips", params=params).json()["trips"][0] == trip
    assert list(cache.scan_iter(match=pattern)) == [key]
    body = {"trip_id": trip["id"], "seats": [3, 4]}
    hold = c.post(base + "/holds", json=body).json()
    mirror = store.prefix + ":hold:" + hold["id"]
    assert 0 < cache.ttl(mirror) <= 300
    assert rider["email"].encode() not in cache.get(mirror)
    assert trips(c)[0]["available_seats"] == 38
    assert cache.get(key) == raw
    assert c.post(base + "/holds/" + hold["id"] + "/release").status_code == 204
    assert not cache.exists(mirror)
    assert trips(c)[0] == trip
    cache.set(key, b"invalid-json", ex=60)
    assert trips(c)[0] == trip
    assert cache.get(key) == raw
    store.invalidate_schedule()
    assert trips(c)[0] == trip
    assert set(cache.scan_iter(match=pattern)) - {key}


def test_lock_contention_and_lease_ownership(api, store):
    c = client(api)
    account(c)
    tid = trips(c)[0]["id"]
    body = {"trip_id": tid, "seats": [7, 8]}
    key = f"{store.prefix}:lock:{{{tid}}}:8"
    with store.seat_locks(tid, [8]):
        assert 0 < store.client.ttl(key) <= 10
        assert c.post(base + "/holds", json=body).status_code == 409
        assert not store.client.exists(f"{store.prefix}:lock:{{{tid}}}:7")
        store.client.set(key, "new-owner", ex=10)
    assert store.client.get(key) == b"new-owner"
    assert trips(c)[0]["available_seats"] == 40


def test_shared_rate_limit(api, store):
    c = client(api)
    peer = RedisStore(os.environ["BMB_TEST_REDIS_URL"], prefix=store.prefix)
    try:
        data = {"username": "unknown", "password": "invalid"}
        for _ in range(10):
            assert c.post(base + "/auth/login", json=data).status_code == 401
        api.state.redis = peer
        blocked = client(api).post(base + "/auth/login", json=data)
        assert blocked.status_code == 429
        assert 0 < int(blocked.headers["retry-after"]) <= 60
    finally:
        api.state.redis = store
        peer.client.close()


def test_unreachable_redis_preserves_ownership(api):
    offline = RedisStore("redis://127.0.0.1:1/0")
    api.state.redis = offline
    try:
        a, b = client(api), client(api)
        account(a)
        account(b)
        tid = trips(a)[0]["id"]
        body = {"trip_id": tid, "seats": [7]}
        assert a.post(base + "/holds", json=body).status_code == 201
        assert b.post(base + "/holds", json=body).status_code == 409
        assert trips(b)[0]["available_seats"] == 39
        assert b.get("/health/ready").status_code == 200
    finally:
        offline.client.close()


def test_redis_dns_delay_does_not_block_fallback(monkeypatch):
    # Simulate Docker DNS hanging when the Redis container disappears.
    resolve = Event()
    started = Event()
    timed_out = Event()

    def stalled_lookup(*args, **kwargs):
        started.set()
        if not resolve.wait(timeout=2):
            timed_out.set()
        raise socket.gaierror("Redis unavailable")

    monkeypatch.setattr(socket, "getaddrinfo", stalled_lookup)
    cache = RedisStore("redis://redis:6379/0")
    try:
        assert cache.call("ping") is None
        assert started.is_set() and not timed_out.is_set()
    finally:
        resolve.set()
        cache.close()


def test_session(api):
    c = client(api)
    assert c.get("/health/ready").status_code == 200
    assert c.get(base + "/auth/me").status_code == 401
    assert TestClient(api).post(base + "/auth/logout").status_code == 403
    data = account(c)
    assert c.post(base + "/auth/register", json=data).status_code == 409
    assert c.get(base + "/auth/me").json()["email"] == data["email"]
    assert c.post(base + "/auth/logout").status_code == 204
    assert c.get(base + "/auth/me").status_code == 401
    assert (
        c.post(
            base + "/auth/login",
            json={"username": data["email"], "password": data["password"]},
        ).status_code
        == 200
    )
    assert trips(c) == trips(c)


def test_demo_guard_and_validation(api):
    c = client(api)
    account(c)
    api.state.demo = False
    assert (
        c.post(
            base + "/bookings", json={"hold_id": "demo", "passenger": "Test"}
        ).status_code
        == 403
    )
    assert (
        c.post(base + "/holds", json={"trip_id": 1, "seats": [7, 7]}).status_code == 422
    )
    bad = c.post(base + "/auth/register", json={"password": "toosmall"})
    assert bad.status_code == 422
    assert "toosmall" not in bad.text


def test_ownership_and_expiry(api):
    a, b = client(api), client(api)
    account(a)
    account(b)
    tid = trips(a)[0]["id"]
    body = {"trip_id": tid, "seats": [11, 12]}
    assert a.post(base + "/holds", json={**body, "total_paise": 1}).status_code == 422
    first = a.post(base + "/holds", json=body).json()
    assert first["total_paise"] == 159800
    with api.state.db.begin() as conn:
        conn.execute(
            update(orders).where(orders.c.id == first["id"]).values(expires_at=1)
        )
    hold = b.post(base + "/holds", json=body).json()

    def confirm(c, h):
        return c.post(
            base + "/bookings", json={"passenger": "Test", "hold_id": h["id"]}
        )

    assert confirm(a, first).status_code == 409
    assert confirm(a, hold).status_code == 404
    result = confirm(b, hold).json()
    assert result["pnr"] == confirm(b, hold).json()["pnr"]
    assert len(b.get(base + "/bookings").json()) == 1
    url = base + "/bookings/" + hold["id"]
    assert a.get(url + "/ticket").status_code == 404
    assert a.post(url + "/cancel").status_code == 404
    assert b.get(url + "/ticket").content.startswith(b"%PDF")
    assert b.post(url + "/cancel").json()["status"] == "cancelled"
    assert b.get(url + "/ticket").status_code == 409
    assert b.get(url).json()["status"] == "cancelled"
    assert a.post(base + "/holds", json=body).status_code == 201


def test_hold_recovery_and_release(api):
    a, b = client(api), client(api)
    account(a)
    account(b)
    body = {"trip_id": trips(a)[0]["id"], "seats": [7]}
    first = a.post(base + "/holds", json=body).json()
    path = base + "/holds/" + first["id"]
    assert a.get(path).json() == first
    assert b.get(path).status_code == 404
    assert b.post(path + "/release").status_code == 404
    assert a.post(path + "/release").status_code == 204
    assert a.get(path).status_code == 410
    second = b.post(base + "/holds", json=body).json()
    assert a.post(path + "/release").status_code == 204
    assert a.post(base + "/holds", json=body).status_code == 409
    receipt = b.post(
        base + "/bookings", json={"passenger": "Test", "hold_id": second["id"]}
    )
    second_path = base + "/holds/" + second["id"]
    assert b.get(second_path).json()["pnr"] == receipt.json()["pnr"]
    assert b.post(second_path + "/release").status_code == 409


def test_competing_groups(api):
    a, b = client(api), client(api)
    account(a)
    account(b)
    tid, other = [t["id"] for t in trips(a)]
    barrier = Barrier(2)

    def hold(c, nums):
        barrier.wait(timeout=10)
        return c.post(base + "/holds", json={"trip_id": tid, "seats": nums})

    with ThreadPoolExecutor(2) as pool:
        results = list(pool.map(hold, [a, b], [[7, 8], [8, 9]]))
    assert sorted(r.status_code for r in results) == [201, 409]
    inventory = a.get(f"{base}/trips/{tid}/seats").json()
    assert len(inventory) == 40
    assert sum(not s["available"] for s in inventory if s["number"] in [7, 8, 9]) == 2
    assert (
        a.post(base + "/holds", json={"trip_id": other, "seats": [8]}).status_code
        == 201
    )


def test_catalogue(api):
    c = client(api)
    seed(api.state.db)
    assert c.get(base + "/cities", params={"from": "Delhi", "q": "aip"}).json() == [
        "Jaipur"
    ]
    params = {
        "from": "Mumbai",
        "to": "Goa",
        "date": str(today() + timedelta(days=1)),
        "bus_type": "AC Sleeper",
    }
    (night,) = c.get(base + "/trips", params=params).json()["trips"]
    assert night["duration_minutes"] == 690 and night["arrives_at"][:10] == str(
        today() + timedelta(days=2)
    )
    assert night["capacity"] == night["available_seats"] == 40
    assert (
        c.get(base + "/trips", params={**params, "max_fare_paise": 100}).json()["trips"]
        == []
    )
    assert c.get(base + "/trips", params={**params, "to": "Mumbai"}).status_code == 422


def test_retry_and_stops(api):
    c = client(api)
    account(c)
    tid = trips(c)[0]["id"]
    body = {"trip_id": tid, "seats": [7, 8]}
    key = {"Idempotency-Key": uuid4().hex}

    def send(payload):
        return c.post(base + "/holds", json=payload, headers=key)

    first = send(body).json()
    assert send({**body, "seats": [8, 7]}).json() == first
    assert send({**body, "seats": [9]}).status_code == 409
    details = c.get(f"{base}/trips/{tid}").json()
    assert details["available_seats"] == trips(c)[0]["available_seats"] == 38
    confirm = {
        "hold_id": first["id"],
        "passenger": "Test",
        "boarding_point": details["boarding_points"][0],
        "dropping_point": details["dropping_points"][0],
    }
    assert (
        c.post(
            base + "/bookings", json={**confirm, "boarding_point": "Invalid"}
        ).status_code
        == 422
    )
    assert (
        c.post(base + "/bookings", json=confirm).json()["boarding_point"]
        == confirm["boarding_point"]
    )
    assert send(body).status_code == 409
    assert c.post(base + "/bookings/" + first["id"] + "/cancel").status_code == 200
    assert trips(c)[0]["available_seats"] == 40


@pytest.mark.skipif(
    os.getenv("BMB_RACE") != "1", reason="Opt-in PostgreSQL concurrency exercise"
)
def test_same_seat_race(api):
    assert api.state.db.dialect.name == "postgresql"
    tid = trips(client(api))[0]["id"]
    tokens = [uuid4().hex for _ in range(100)]
    with api.state.db.begin() as conn:
        deadline = clock(conn) + 600
        for token in tokens:
            uid = conn.execute(
                users.insert().values(
                    username=token,
                    email=token + "@example.invalid",
                    name="Test",
                    password="disabled",
                )
            ).inserted_primary_key[0]
            conn.execute(
                sessions.insert().values(
                    digest=digest(token), user_id=uid, expires=deadline
                )
            )
    barrier = Barrier(len(tokens))

    def submit(token):
        c = client(api)
        c.cookies.set("bmb_session", token)
        barrier.wait(timeout=45)
        result = c.post(base + "/holds", json={"trip_id": tid, "seats": [7]})
        return result.status_code, c, result.json()

    with ThreadPoolExecutor(len(tokens)) as pool:
        results = list(pool.map(submit, tokens))
    counts = Counter(r[0] for r in results)
    print("Seat 7 HTTP outcomes", counts)
    assert counts == {201: 1, 409: 99}
    winner, hold = next((c, data) for code, c, data in results if code == 201)
    assert (
        winner.post(
            base + "/bookings", json={"hold_id": hold["id"], "passenger": "Winner"}
        ).status_code
        == 200
    )
    with api.state.db.connect() as conn:
        assert conn.execute(select(orders.c.status)).scalars().all() == ["confirmed"]
        assert (
            conn.scalar(
                select(seats.c.reservation_id).where(
                    seats.c.trip_id == tid, seats.c.number == 7
                )
            )
            == hold["id"]
        )
