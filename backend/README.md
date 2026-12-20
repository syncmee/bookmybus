# BookMyBus FastAPI development

Run from the repository root with Python 3.11. The root Flask entry point remains separate. Do not point this service at the old application database. No legacy accounts or bookings are imported.

## Supabase, Redis, Kafka and notifications

For both Compose configurations, generate a 64-character service token with `python -c "import secrets; print(secrets.token_hex(32))"` and set BMB_NOTIFICATION_TOKEN in the private root .env. Only the API and delivery worker need this token. Keep it out of Git and frontend configuration.

Keep BMB_DATABASE_URL in the ignored root .env. For an existing Phase 4 database, install the updated backend dependencies and run `python -m alembic -c backend/alembic.ini upgrade head` once before starting Phase 5. Revision 8fa4816deb13 adds booking_outbox. Do not bootstrap an existing database.

Run `docker compose -f compose.supabase.yaml up -d --build --wait` with Docker Compose 2.20.2 or newer. This starts FastAPI on loopback port 8000, Redis, a single Kafka broker, the publisher, the notification consumer and the local delivery worker. The topic setup container exits successfully after creating booking.events.v1. The stack does not initialize or reseed Supabase. Use only one Compose configuration at a time. Both configurations enable demo checkout for local HTTP.

See the [Kafka operations guide](../docs/kafka.md) for failure handling and the isolated broker test.

Redis caches schedules for 60 seconds. PostgreSQL provides current availability and determines seat ownership. The seed command invalidates schedules when it can reach the same Redis instance as the API. A Redis outage leaves search and booking available with per-process rate limits. Anonymous search and registration limits group requests by the connecting address, which may be shared behind a proxy.

## Local API in PowerShell

```powershell
python -m venv .venv
$py = ".\.venv\Scripts\python.exe"
& $py -m pip install -r backend/requirements-dev.txt
$env:BMB_SECURE_COOKIE = "false"
$env:BMB_DEMO_CHECKOUT = "true"
& $py -m alembic -c backend/alembic.ini upgrade head
& $py -m backend.seed
& $py -m uvicorn backend.main:app --reload --host 127.0.0.1 --port 8000
```

Default storage is a new SQLite file called bookmybus-dev.db. For PostgreSQL set BMB_DATABASE_URL to a dedicated postgresql+psycopg URL before migrations. The optional root .env follows [this example](.env.example). Keep real secrets out of version control. Secure cookies default on. Only disable for local HTTP. Demo checkout bypasses payment and defaults off. Never enable it in production.

Alternatively, set BMB_DEV_PASSWORD to a local alphanumeric password and run `docker compose -f compose.backend.yaml up --build`. This development stack migrates and seeds PostgreSQL at startup and enables local demo checkout. It binds only to loopback.

## Next.js integration

[Swagger UI](http://127.0.0.1:8000/docs) · [OpenAPI snapshot](../docs/openapi.json) · [Readiness](http://127.0.0.1:8000/health/ready)

Proxy /api/v1/* to http://127.0.0.1:8000/api/v1/* through the Next.js development server. Forward Cookie, Set-Cookie and X-Requested-With. Use same-origin requests, disable shared caching and send `X-Requested-With: BookMyBus` on every POST, including logout. Cross-origin browser access is intentionally disabled.

All paths below use /api/v1. Dates use YYYY-MM-DD in India time. Monetary amounts are integer INR paise. The synthetic timetable includes today and the following 14 days. Each route has two departures per direction per day and 40 seats per departure. Rerun the seed command to extend the dates. Existing IDs, fares and reservations are preserved.

| Demo route (both directions) | Duration | Seater / sleeper |
| --- | --- | --- |
| Delhi – Jaipur | 5h | ₹799 / ₹1,299 |
| Mumbai – Pune | 5h | ₹799 / ₹1,299 |
| Bengaluru – Chennai | 6h 30m | ₹899 / ₹1,399 |
| Hyderabad – Bengaluru | 9h | ₹1,099 / ₹1,599 |
| Delhi – Agra | 3h 30m | ₹549 / ₹1,049 |
| Mumbai – Goa | 11h 30m | ₹1,399 / ₹1,899 |

### Search and checkout

1. GET /cities supports `q` for substring matching and `from` for reachable destinations. GET /trips?from=Delhi&to=Jaipur&date=YYYY-MM-DD supports `sort` (departure, fare, duration, availability), `bus_type`, `operator`, `max_fare_paise` and `min_seats`. Use trips[].id for selection. Display departs_at and arrives_at in India time, including the arrival date. available_seats is a snapshot at request time.
2. GET /trips/{id}/seats returns 40 numbered seats. Recheck availability after any conflict.
3. POST /auth/register with name, username, email and password (10–128 characters) or POST /auth/login with username (also accepts email) and password. Both set a 24-hour HttpOnly session cookie. GET /auth/me returns the current profile. POST /auth/logout revokes the session.
4. POST /holds with `{"trip_id":1,"seats":[7,8]}` using a real trip ID. The response includes id, total_paise and expires_at (Unix seconds). A group is all-or-nothing. A 409 requires refreshing availability. The server reclaims expired seats on demand.
   GET /holds/{id} restores the active reservation or receipt for the owner. Expired holds return 410. POST /holds/{id}/release ends an unconfirmed hold, returns 204 and releases only seats still assigned to that hold.
5. Demo only, POST /bookings with `{"hold_id":"...","passenger":"Test Rider"}`. Repeating confirmation of the same confirmed hold returns the existing booking. No payment, mail or provider calls occur.
6. GET /bookings, GET /bookings/{id}, GET /bookings/{id}/ticket (PDF) and POST /bookings/{id}/cancel. Cancellation retains history and releases seats. Other users receive 404 for private reservations.

GET /trips/{id} provides boarding_points and dropping_points. Pass selected names as optional boarding_point and dropping_point on POST /bookings. These demo locations are city-level choices, not intermediate route legs.

Set `Idempotency-Key` on POST /holds to a new UUID per selection. Retry the same request with the same key to recover an active hold without extending it. The same key with different seats, another trip or a closed hold returns 409. Keys are scoped to the account.

The API currently supports a single lead passenger and local accounts. Social sign-in, payment orders, refunds, email delivery and Kubernetes remain future work. Do not expose the demo publicly.

## Verification

Use a dedicated disposable Redis database for BMB_TEST_REDIS_URL to include cache, lease and rate limit integration tests. The tests use unique prefixes. Never use the application database as BMB_TEST_DATABASE_URL.

```powershell
& $py -m pytest backend/tests tests -q
& $py -m backend.export
& $py -m alembic -c backend/alembic.ini check
```

Tests default to temporary SQLite databases. To test PostgreSQL set BMB_TEST_DATABASE_URL to a disposable postgresql+psycopg URL with permission to create schemas. Tests use unique schemas. Run the export command when the API changes.

To run the opt-in concurrency test, set BMB_TEST_DATABASE_URL as above and run:

```powershell
$env:BMB_RACE = '1'
& $py -m pytest backend/tests -q -s -k same_seat_race
```

The test uses 100 synthetic account sessions, concurrent in-process FastAPI requests and real PostgreSQL transactions. It checks one successful hold, 99 conflicts and one confirmed booking attached to seat 7. This checks correctness, not public network latency or throughput.

Legacy Flask uses EMAIL, EMAIL_PASSWORD, PDFCROWD_USER and PDFCROWD_KEY for optional external services. Rotate previously committed credentials before use. Removing tracked content does not remove Git history.
