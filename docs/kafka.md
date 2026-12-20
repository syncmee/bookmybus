# Booking events and notification delivery

The passenger gets a ticket as soon as PostgreSQL confirms the booking. Delivery jobs can wait for Kafka to recover. The Phase 6 worker delivers each job to a local test inbox. It sends no email or SMS.

```text
Next.js → FastAPI → PostgreSQL transaction
                     ├─ update reservation and seat ownership
                     └─ insert booking_outbox event
                              ↓
                  publisher → Kafka → inbox consumer → SQLite delivery_jobs
                                                             ↓
                  booking contact API ← delivery worker → local_inbox
```

## What happens to a booking

1. A successful confirmation writes `booking.confirmed` alongside the booking change. Cancellation writes `booking.cancelled` alongside the seat release. PostgreSQL rolls back both changes if either write fails. An identical retry returns the existing result. Holds generate no events.
2. The publisher claims one due row with a 30-second lease, commits the claim and sends outside the transaction. Competing workers skip locked rows. Each failed send schedules another attempt after 1, 2, 4, 8, 16, 32 and then 60 seconds. A cancellation waits for the preceding confirmation to be acknowledged.
3. The topic `booking.events.v1` has three partitions. The booking UUID is the message key, keeping the two events for one booking on the same partition. The JSON contains only `event_id`, `booking_id`, `event_type`, `version` (1) and `timestamp` (Unix seconds). Passenger details, account credentials and ticket PDFs stay out of the topic.
4. A crash after Kafka acknowledges a send but before PostgreSQL marks it published can produce a duplicate. The consumer records the event ID and inserts a unique job for the booking and event type in one transaction. Only then does it commit the Kafka offset. Invalid messages are recorded by topic, partition and offset without storing the payload.

## Notification service

The `inbox` consumer and `delivery` worker share an image built from `backend/notifications/`. They own the notification database on the inbox_data volume. Startup serializes migrations and retains Phase 5 jobs and processed event IDs. Neither process has booking database credentials.

The worker claims a job for 30 seconds and calls `GET /internal/v1/bookings/{booking_id}/contact` with a private bearer token. This endpoint sits outside the Next.js API proxy and public OpenAPI contract. It returns only the account email for confirmed or cancelled bookings. Missing service configuration returns 503, incorrect credentials return 401 and unavailable bookings return 404.

Lookup failures schedule retries after 2, 4, 8 seconds and so on up to 300 seconds per retry. Cancellation waits for its confirmation job. If a worker crashes, another worker can reclaim the expired lease. The worker saves a recipient hash, subject, event identifiers and delivery time in the same transaction that marks the job delivered. The local inbox stores no raw addresses.

## Running the application

Follow the [backend setup](../backend/README.md) for dependencies, database configuration and the required BMB_NOTIFICATION_TOKEN. For an existing Phase 4 database, apply revision `8fa4816deb13` before running the new API. The migration adds the outbox and leaves earlier bookings unchanged. The local PostgreSQL stack applies it automatically. For Supabase use the configured root .env with the following commands.

```powershell
.\.venv\Scripts\python.exe -m alembic -c backend/alembic.ini upgrade head
docker compose -f compose.supabase.yaml up -d --build --wait
docker compose -f compose.supabase.yaml ps -a
docker compose -f compose.supabase.yaml logs --tail 30 publisher inbox delivery
```

Use `compose.backend.yaml` for the local PostgreSQL alternative. Start Next.js separately with `npm run dev` from `frontend/`. Running only Uvicorn records events but leaves them pending until a publisher starts.

The `topic` container should exit with status 0. Kafka, publisher, inbox, delivery, Redis and API should stay running. Check the consumer group's lag and the number of pending jobs from the repository root.

```powershell
docker compose -f compose.supabase.yaml exec kafka /opt/kafka/bin/kafka-consumer-groups.sh --bootstrap-server kafka:9092 --describe --group bmb-notifications-v1
docker compose -f compose.supabase.yaml exec inbox python -c "import sqlite3; print(sqlite3.connect('/var/lib/bmb/inbox.db').execute('select event_type, status, count(*) from delivery_jobs group by event_type, status').fetchall())"
```

Use `SELECT count(*) FROM booking_outbox WHERE published_at IS NULL` on PostgreSQL to inspect the backlog. A growing backlog points to the publisher or broker. A rising Kafka lag points to the consumer. Check delivery logs and credentials for retrying jobs. A delivered job means the local inbox has a record.

## Repeat the outage exercise

Use a fresh, isolated Compose project. The script verifies checkout while both notification processes are stopped and checks that delivery resumes on restart. The script checks the local database host, creates a synthetic passenger, stops the test broker and restarts it. It checks the ticket, confirms cancellation ordering, replays the confirmation three times and checks committed offsets and job counts.

```powershell
$env:COMPOSE_PROJECT_NAME = 'bmbqa5local'
$env:BMB_DEV_PASSWORD = 'localtestonly'
$env:BMB_API_PORT = '18001'
docker compose -f compose.backend.yaml up -d --build --wait
.\.venv\Scripts\python.exe scripts/check_kafka.py
docker compose -f compose.backend.yaml down
Remove-Item Env:COMPOSE_PROJECT_NAME, Env:BMB_DEV_PASSWORD, Env:BMB_API_PORT
```

## Operating limits

This is a single KRaft broker with a replication factor of one and internal plaintext listeners. A named volume preserves Kafka data through container recreation. Another volume holds the SQLite inbox. Keep both volumes when restarting. The publisher uses the booking image. Use a dedicated PostgreSQL notification database for multi-host workers.

External delivery still needs a provider and reconciliation for uncertain outcomes. Production work also includes broker redundancy, TLS and access control, backlog monitoring and retention policies.
