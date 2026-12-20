"""Exercise a disposable local Compose stack. Never target the Supabase stack."""

import os
import subprocess
import time
from datetime import datetime, timedelta, timezone
from uuid import UUID, uuid4

import httpx2


def docker(*args):
    return subprocess.check_output(["docker", *args], text=True, timeout=60).strip()


def wait_for(check, timeout=100):
    end = time.monotonic() + timeout
    while not check():
        if time.monotonic() >= end:
            raise TimeoutError(check.__name__)
        time.sleep(1)


def exercise():
    project = os.environ["COMPOSE_PROJECT_NAME"]
    if not project.startswith("bmbqa"):
        raise ValueError("Use a disposable bmbqa project")
    api, broker, db, inbox = [
        f"{project}-{s}-1" for s in ("api", "kafka", "db", "inbox")
    ]
    port = docker("port", api, "8000/tcp")
    if not port.startswith("127.0.0.1:"):
        raise ValueError("Expected a loopback-only API")
    docker(
        "exec",
        api,
        "python",
        "-c",
        "import os;from sqlalchemy.engine import make_url;"
        "assert make_url(os.environ['BMB_DATABASE_URL']).host == 'db'",
    )
    user = "qa_" + uuid4().hex[:16]
    tomorrow = datetime.now(
        timezone(timedelta(hours=5, minutes=30))
    ).date() + timedelta(days=1)
    client = httpx2.Client(
        base_url=f"http://{port}/api/v1/",
        headers={"X-Requested-With": "BookMyBus"},
        timeout=20,
    )
    client.post(
        "auth/register",
        json={
            "name": "Test Rider",
            "username": user,
            "email": user + "@example.com",
            "password": uuid4().hex,
        },
    ).raise_for_status()
    trip = (
        client.get(
            "trips", params={"from": "Mumbai", "to": "Goa", "date": str(tomorrow)}
        )
        .raise_for_status()
        .json()["trips"][0]
    )
    reservation = (
        client.post("holds", json={"trip_id": trip["id"], "seats": [33]})
        .raise_for_status()
        .json()
    )
    bid = str(UUID(reservation["id"]))
    path = "bookings/" + bid

    def query(sql):
        return docker("exec", db, "psql", "-U", "bmb", "-d", "bookmybus", "-Atc", sql)

    def jobs():
        code = (
            "import sqlite3;db=sqlite3.connect('/var/lib/bmb/inbox.db');"
            "print(db.execute('SELECT count(*) FROM delivery_jobs WHERE booking_id=?',"
            f"('{bid}',)).fetchone()[0])"
        )
        return int(docker("exec", inbox, "python", "-c", code))

    def delivered():
        code = (
            "import sqlite3;db=sqlite3.connect('/var/lib/bmb/inbox.db');"
            "print(db.execute('SELECT count(*) FROM local_inbox WHERE booking_id=?',"
            f"('{bid}',)).fetchone()[0])"
        )
        return int(docker("exec", inbox, "python", "-c", code))

    # Stop both notification processes. The booking remains usable while
    # Kafka holds the event. Resume the consumer before the delivery worker.
    delivery = f"{project}-delivery-1"
    docker("stop", delivery, inbox)
    try:
        client.post(
            "bookings", json={"hold_id": bid, "passenger": "Demo Rider"}
        ).raise_for_status()
        assert (
            client.get(path + "/ticket").raise_for_status().content.startswith(b"%PDF")
        )
        wait_for(
            lambda: (
                query(
                    f"SELECT count(*) FROM booking_outbox WHERE booking_id='{bid}' AND published_at IS NOT NULL"
                )
                == "1"
            )
        )
        docker("start", inbox)
        wait_for(lambda: jobs() == 1)
        assert delivered() == 0
    finally:
        docker("start", inbox, delivery)
    wait_for(lambda: delivered() == 1)
    client.post(path + "/cancel").raise_for_status()
    wait_for(lambda: delivered() == 2)
    print("Notification outage, catch-up and local delivery passed", flush=True)

    # Use a separate booking to test a broker outage, including cancellation.
    reservation = (
        client.post("holds", json={"trip_id": trip["id"], "seats": [33]})
        .raise_for_status()
        .json()
    )
    bid = str(UUID(reservation["id"]))
    path = "bookings/" + bid
    where = f" FROM booking_outbox WHERE booking_id='{bid}'"
    docker("stop", broker)
    try:
        for _ in range(2):
            client.post(
                "bookings", json={"hold_id": bid, "passenger": "Demo Rider"}
            ).raise_for_status()
        assert (
            client.get(path + "/ticket").raise_for_status().content.startswith(b"%PDF")
        )
        for _ in range(2):
            client.post(path + "/cancel").raise_for_status()
        wait_for(
            lambda: (
                query(
                    "SELECT count(*)" + where + " AND attempts>0 AND next_attempt_at>0"
                )
                == "1"
            )
        )
        assert query("SELECT count(*)" + where + " AND published_at IS NULL") == "2"
        assert (
            query("SELECT attempts" + where + " AND event_type='booking.cancelled'")
            == "0"
        )
        print("Offline booking, PDF, cancellation and ordered retry passed", flush=True)
    finally:
        docker("start", broker)
        client.close()
    wait_for(
        lambda: (
            query("SELECT count(*)" + where + " AND published_at IS NOT NULL") == "2"
        )
    )
    wait_for(lambda: jobs() == 2)
    wait_for(lambda: delivered() == 2)
    # Replay the same event using its original key and ID, then wait for the
    # consumer group's committed offset to advance beyond the replay.
    replay = """
from backend.db import database, outbox
from backend.events import BookingEvent, TOPIC
from confluent_kafka import Producer
from sqlalchemy import select
import os,sys
with database(os.environ['BMB_DATABASE_URL']).connect() as c:
    row = c.execute(select(outbox).where(outbox.c.booking_id==sys.argv[1],
                       outbox.c.event_type=='booking.confirmed')).mappings().one()
event=BookingEvent.model_validate({k:row[k] for k in BookingEvent.model_fields})
p=Producer({'bootstrap.servers':'kafka:9092','acks':'all'})
def ack(err,msg):
    assert err is None
    print(msg.partition(),msg.offset())
for _ in range(3):
    p.produce(TOPIC,key=sys.argv[1],value=event.model_dump_json(),on_delivery=ack)
assert p.flush(15)==0
"""
    offsets = docker("exec", api, "python", "-c", replay, bid).splitlines()
    assert len(offsets) == 3
    partition, last = map(int, offsets[-1].split())
    check = """
from confluent_kafka import Consumer, TopicPartition
import sys
c=Consumer({'bootstrap.servers':'kafka:9092','group.id':'bmb-notifications-v1'})
print(c.committed([TopicPartition('booking.events.v1',int(sys.argv[1]))],timeout=10)[0].offset)
c.close()
"""
    wait_for(
        lambda: int(docker("exec", inbox, "python", "-c", check, str(partition))) > last
    )
    assert jobs() == delivered() == 2
    print("Recovery passed. Three replays consumed. One local delivery per event type.")


if __name__ == "__main__":
    exercise()
