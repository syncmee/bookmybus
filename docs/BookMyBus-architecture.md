# BookMyBus architecture

**Phase 6 update** — The first extracted service handles notifications. A Kafka consumer and a separate delivery worker run from their own image. Their database holds delivery jobs, retry deadlines and a local inbox. Only the worker requests contact information from the booking API. Accounts, search and bookings still run together. See [current configuration and recovery checks](kafka.md) before using the older setup instructions below.

**Phase 5 update** — Confirmation and cancellation now write events to a PostgreSQL outbox. A publisher sends them to Kafka and a consumer creates delivery jobs in an independent demo inbox. See the [Kafka flow and operations guide](kafka.md). The original Phase 4 walkthrough below describes the application before this change.

## 1. What works today

A passenger can search a demo timetable, choose seats, create an account, hold seats, confirm a simulated booking, revisit My Trips and download a PDF ticket. The API also supports cancellation before departure. No operator receives a reservation and no money moves.

The key design decision is simple. PostgreSQL decides who owns each seat. Redis helps process requests quickly. A Redis restart cannot erase a confirmed booking.

### Follow a request

Browser → Next.js on port 3000 → FastAPI on port 8000 → Supabase PostgreSQL

FastAPI also talks to Redis on the private Docker network. The browser never needs a database password. Supabase hosts PostgreSQL, while the application handles accounts and sessions itself.

| Component | Job | Where to look |
| --- | --- | --- |
| Next.js and React | Render pages, gather input and display API responses | frontend/src/app/(site), frontend/src/components |
| TypeScript API client | Send cookies and headers, handle errors and support optional mock responses | frontend/src/lib/api, frontend/next.config.ts |
| FastAPI | Validate requests, authenticate users and route work | backend/main.py, auth.py, catalogue.py, booking.py |
| Business rules | Decide whether a hold, confirmation or cancellation is allowed | backend/services, backend/schemas |
| Database access | Run SQL queries, lock rows and manage schema versions | backend/repositories, backend/db.py, backend/migrations |
| Redis | Cache schedules, coordinate competing requests and count attempts | backend/redis_store.py, compose.redis.yaml |

The backend is a modular monolith. Accounts, catalogue and reservations are separate Python modules deployed together as one API. A microservice would run and deploy independently, with its own interface and clear ownership of data. Redis and PostgreSQL are supporting infrastructure.

### What the frontend does

The home page starts a search. The results page offers sorting and filters. The booking page combines seat selection, sign-in, a countdown, passenger details and confirmation. My Trips shows the signed-in user's history. Tailwind handles styling, and Lenis and GSAP provide scrolling and animation with reduced-motion support.

TanStack Query manages server responses. Zustand stores client-side account state. Next.js forwards requests under /api/v1 to FastAPI, so the browser sees one site. The session cookie travels automatically. Reloading a checkout asks the API whether its hold is still valid.

## 2. Two passengers want seat 7

### Search and selection

Two passengers search Delhi → Jaipur for tomorrow. FastAPI normalizes the city names and checks Redis for the date and route. On a miss it loads the timetable from PostgreSQL and saves it for 60 seconds. It checks availability in PostgreSQL on every search, including a cache hit.

Both passengers may see seat 7 available on the 08:00 departure. The seat map is a snapshot. Selecting a seat in the browser gives neither passenger ownership.

### Competing requests

| Step | Passenger A | Passenger B |
| --- | --- | --- |
| Submit | Sends POST /holds for seat 7 | Sends the same selection from another account |
| Coordinate | In this example, A gets a short Redis lock | If the lock is busy, B receives HTTP 409 |
| Commit | PostgreSQL locks the seat row, rechecks availability, stores the hold and commits | Even after the Redis lock clears, the database rejects B while A owns the seat |
| Checkout | A gets HTTP 201, a hold ID, fare and deadline | B refreshes availability and chooses another seat |
| Finish | A confirms the demo booking and receives a booking reference called a PNR | If A releases the seat or the hold expires instead, B can try again |

A transaction groups database changes so they succeed or fail together. The API locks seat rows in numerical order and checks the entire selection before saving anything. A request for seats 7 and 8 cannot leave the passenger with only seat 8. Seat 7 on another departure is independent.

### Three different clocks

| Duration | Purpose | What expires |
| --- | --- | --- |
| 10 seconds maximum | Redis lock during a hold request | Normally released immediately after the operation. A crashed worker cannot leave it indefinitely |
| Up to 5 minutes | Checkout hold | Ends at the earlier of the database deadline and departure. Redis stores a temporary copy with that deadline |
| 24 hours | Sign-in session | The passenger must authenticate again. Existing bookings stay in PostgreSQL |

The API calculates prices in integer paise. A ₹799 seat costs 79,900 paise. Two cost 159,800 paise. Dates follow India Standard Time. The hold deadline uses Unix seconds, which represent the same instant regardless of a passenger's time zone.

### What if a response is lost?

The client can send an Idempotency-Key, a unique label for one attempt. Retrying the same active selection with that key can recover the original hold without extending it. Reusing it for different seats or after closure returns a conflict. An in-flight attempt may need to finish before a retry can recover it.

Confirmation rechecks ownership, seat assignment and expiry. Repeating a successful confirmation with identical details returns the same receipt. Changing those details produces a conflict. Cancelling releases the seats and retains the booking history.

### One checkout in API calls

Suppose search returns trip 25. The signed-in browser sends POST /api/v1/holds with `{"trip_id":25,"seats":[7]}`. FastAPI returns 201 with a reservation ID, the price and an expiry time. If the ID is H, the browser can reload the timer using GET /api/v1/holds/H.

To confirm, the browser sends POST /api/v1/bookings with `{"hold_id":"H","passenger":"Demo Rider"}`. The reservation keeps ID H and gains a PNR. GET /api/v1/bookings/H/ticket returns PDF bytes. H is a placeholder for the full ID returned by the server.

## 3. Data and access

The fresh Supabase schema started with 360 synthetic departures and 14,400 seat records. The seed covers six routes in both directions, two departures per direction each day and 15 days. No legacy accounts or bookings were imported.

| PostgreSQL table | What it holds |
| --- | --- |
| accounts | User identity and a password hash |
| sessions | A digest of the login token, account ID and expiry |
| trips | One dated departure, route, operator, timing and price |
| trip_seats | One row per trip and seat number, linked to its current reservation |
| reservations | Owner, seats, amount, deadline, retry key, status and ticket details |
| alembic_version | The installed database schema revision |

Alembic records and applies schema changes. SQLAlchemy Core builds database queries. The fresh database setup enabled row-level security on all six tables and revoked ordinary Supabase API role access. FastAPI checks ownership before returning private data. A separate restricted runtime database role is a useful production improvement.

### Sign-in and request checks

Passwords are hashed with Argon2. Successful registration or login creates a random token. FastAPI stores its digest and sets the bmb_session cookie with HttpOnly and SameSite=Lax. HttpOnly prevents page scripts from reading the cookie. Logout revokes the session. Local HTTP demos disable the Secure flag. Public deployment requires HTTPS and secure cookies.

Every POST requires the X-Requested-With header with value BookMyBus. Private endpoints also require a valid session. The backend returns 404 for another user's reservation to avoid revealing its existence.

## 4. API reference

Prefix each application path below with /api/v1. GET reads data and POST requests a change. The authoritative machine-readable contract is docs/openapi.json. The local interactive explorer is http://127.0.0.1:8000/docs.

### Account and catalogue

| Method and path | Input and result |
| --- | --- |
| POST /auth/register | Name, username, email and password. Creates an account and signs in |
| POST /auth/login | Username or email plus password. Starts a session |
| GET /auth/me | Returns the signed-in profile |
| POST /auth/logout | Clears the session and returns 204 with no body |
| GET /cities | Optional q text and from city. Lists matching destinations |
| GET /trips | Requires from, to and date in YYYY-MM-DD. Supports sort, bus_type, operator, max_fare_paise and min_seats |
| GET /trips/{trip_id} | Returns departure details, remaining seats and available stop choices |
| GET /trips/{trip_id}/seats | Returns numbered seats and current availability |

### Authenticated checkout and trip history

| Method and path | Input and result |
| --- | --- |
| POST /holds | trip_id and unique seat numbers from 1 to 40. Returns the temporary reservation |
| GET /holds/{hold_id} | Restores checkout or retrieves the resulting receipt |
| POST /holds/{hold_id}/release | Releases an unconfirmed selection and returns 204 |
| POST /bookings | hold_id, passenger and optional boarding_point and dropping_point. Confirms a demo booking |
| GET /bookings | Lists the account's booking history |
| GET /bookings/{booking_id} | Returns one owned booking |
| GET /bookings/{booking_id}/ticket | Generates a PDF for a confirmed ticket |
| POST /bookings/{booking_id}/cancel | Cancels before departure. Repeating cancellation returns the cancelled booking |

### When something goes wrong

| HTTP status | Meaning and next action |
| --- | --- |
| 401 or 403 | Check login, the required write header and whether demo checkout is enabled |
| 404 | Check the identifier and signed-in account |
| 409 | A seat, account, retry key or reservation state conflicts. Refresh before trying again |
| 410 | The checkout hold expired. Select seats again |
| 422 | Correct the route, seat numbers, passenger fields or other invalid input |
| 429 | Wait the number of seconds in Retry-After before repeating the request |
| 503 on readiness | Check PostgreSQL connectivity and the schema |

## 5. Operating the demo

Use one Compose configuration at a time. Docker Compose starts related containers from a configuration file. Run commands from the project root with Docker Desktop running. Keep credentials in the ignored root .env and never in frontend variables.

### Current Supabase setup

- Set BMB_DATABASE_URL to the existing initialized PostgreSQL connection using the session pooler and TLS.
- Run docker compose -f compose.supabase.yaml up -d --build --wait
- Verify with docker compose -f compose.supabase.yaml ps
- Inspect the cache with docker compose -f compose.supabase.yaml exec redis redis-cli ping
- Stop with docker compose -f compose.supabase.yaml down

For a brand-new, empty PostgreSQL project only, configure BMB_FRESH_DATABASE_URL and run python -m backend.bootstrap --seed-demo with the backend dependencies installed. The command refuses an occupied public schema. After success, configure the runtime variable BMB_DATABASE_URL. The existing Supabase project does not need another bootstrap.

### Independent local PostgreSQL setup

- Set BMB_DEV_PASSWORD to a local alphanumeric development password.
- Run docker compose -f compose.backend.yaml up -d --build --wait
- This starts PostgreSQL 17, Redis and FastAPI, applies migrations and seeds the local timetable.
- Stop with docker compose -f compose.backend.yaml down. The named PostgreSQL volume retains local data.

### Start the web application

From frontend run npm ci on first setup, then npm run dev. Keep NEXT_PUBLIC_MOCK_MODE disabled. Open http://127.0.0.1:3000. The default API destination is http://127.0.0.1:8000.

GET /health/live checks whether the API process responds. GET /health/ready checks whether it can query the trips table. Both routes sit outside /api/v1. For the Supabase demo, use docker compose -f compose.supabase.yaml exec api python -m backend.seed to extend the sample timetable. Seeding changes the Redis cache generation so subsequent searches ignore old entries.

## 6. Redis, outages and test evidence

Redis stores short-lived information in memory. Schedule entries omit seat ownership and passenger data. PostgreSQL checks eligibility even if Redis has no record of a hold. The API bounds connection setup, including name lookup, to about 150 milliseconds and bypasses Redis for two seconds after a failure. The entire HTTP request can take longer.

With Redis configured, each 60-second window allows 10 login attempts per submitted identity, 20 registrations per network peer, 300 searches per peer and 20 holds per account. A proxy can make multiple passengers share one peer limit. During outages, each API process counts attempts locally, so limits across multiple workers become less precise.

### Verification on isolated data

| Exercise | Observed result |
| --- | --- |
| PostgreSQL 17 and Redis | 13 passed, including delayed Redis name resolution |
| SQLite and Redis | 12 passed. The PostgreSQL-only race was skipped here |
| 100 sessions requesting seat 7 | One successful hold, 99 conflicts and one confirmed booking |
| Vitest frontend suite | 31 passed |
| Playwright browser suite | 5 passed across desktop and mobile search, account access, checkout, conflicts and expiry |
| Code and interface checks | Ruff, ESLint and the OpenAPI snapshot comparison passed |

The local Docker test repeated the same ten Mumbai → Goa searches, one per travel date, with an empty cache, a warm cache, Redis offline and Redis restarted. All four runs returned matching results. With Redis offline, the slowest request fell from 4,085 ms to 196 ms after the DNS fix. Redis keys reappeared after restart. This small exercise measures local behavior only.

For repeatable backend checks, install backend/requirements-dev.txt and run python -m pytest backend/tests -q. Use disposable BMB_TEST_DATABASE_URL and BMB_TEST_REDIS_URL values and BMB_RACE=1 for the complete PostgreSQL run. From frontend, run npm run test and npm run e2e against a separate seeded API. Browser tests create accounts and reservations.

## 7. What is still planned

### Next milestone — reliable notifications

Kafka is an event log that lets independent programs read changes after they happen. A booking event tells another service that a booking was confirmed. It should contain the event ID, booking ID, event type, version and timestamp. Keep passenger contact information out of the event.

- Save the confirmation and a pending event in one PostgreSQL transaction. This pending-event table is called a transactional outbox.
- Run a publisher that reads the outbox, sends events to booking.events.v1 using the booking ID as the key, and records acknowledgment. Retry failures with increasing delays.
- A notification service reads events and saves a delivery job in its own database. Record the event ID and a unique delivery key before acknowledging progress to Kafka. Replayed events then reuse an existing job.
- A delivery worker retrieves authorized contact details, tries the provider and records the outcome. A provider timeout can leave delivery uncertain. Reconcile ambiguous responses before resending.

The acceptance test is to stop notification delivery, confirm a booking and download its ticket. Restart delivery and replay the same event. The passenger should keep the booking and the system should create one delivery job.

### Candidate service boundaries

| Future service | Responsibility |
| --- | --- |
| Identity | Accounts, sign-in, session validation and authorization |
| Search | Timetables, route discovery and cache updates |
| Booking | Authoritative inventory, reservations, expiry, confirmation, cancellation and tickets |
| Payment | Payment orders, verified provider callbacks, refunds and reconciliation |
| Notification | Delivery jobs, retries and provider outcomes |

Extract notifications first. Keep ownership of seats and reservations together. If search becomes independent, it can show an availability snapshot, but booking must still check the current seat rows before promising a seat.

### Production work

- Add live operator data, payment verification and refunds, multiple passenger details, front-end cancellation and a clear retry timer for rate limits.
- Introduce Kubernetes after the independent services work in Compose. Kubernetes manages replicas, replaces failed containers and rolls out updated versions. Run database migrations as a separate job.
- Automate deployment checks and rollback. Keep credentials outside images and separate development, test and production resources.
- Measure API latency, conflicts, Redis hits and failures, pending outbox age, Kafka consumer delay and notification retries. Use request IDs to trace a booking across services while excluding passwords, tokens and passenger details from logs.

### Delivery roadmap

| Phase | Deliverable | How to verify it |
| --- | --- | --- |
| 5 | Kafka and transactional outbox | Confirm a booking during a broker outage and publish the pending event after recovery |
| 6 | Independent notification service | Replay an event and verify that only one delivery job exists |
| 7 | Kubernetes and Helm | Roll out a new image, check readiness and roll back without losing reservations |
| 8 | Monitoring and delivery | Use Prometheus for metrics, Grafana for dashboards and GitHub Actions for controlled releases |

The repository already contains a GitHub Actions workflow for backend tests, formatting, contract checks and an image build. Automated deployment and production monitoring remain open.
