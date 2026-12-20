# BookMyBus distributed booking plan

**Status** — Proposed. The tests below define completion criteria. No benchmark results have been collected.

## First demonstration

Two browser sessions choose seat 7 on the same departure. One gets a five-minute hold. The other sees a conflict. Stop the notification service, confirm the winning booking, then restart the service. The ticket must remain available throughout and delivery must resume.

## Service boundaries

| Component | Responsibility | Data it can write |
| --- | --- | --- |
| Next.js frontend | Web UI, navigation and interactive checkout | No direct database access |
| FastAPI booking service | Login, trip catalogue, search, holds, confirmation and cancellation | Booking database and Redis search cache |
| Outbox publisher | Publish committed booking events to Kafka and retry after failures | Publication status in the booking database |
| Notification service | Consume booking events, schedule email delivery and record retries | Its own delivery database |

Keep the publisher in the booking codebase as a separate process. Give the notification service its own image, migrations and database credentials. For local development the two databases can share a PostgreSQL instance. The notification service must run and be testable without importing FastAPI booking models.

## Implementation order

1. **Establish a repeatable checkout.** Remove embedded credentials, rotate active secrets, replace tracked application data with synthetic fixtures, enforce owner-only ticket access, and move generated tickets outside the public static directory. Add an application factory, migrations and PostgreSQL integration tests. Stub external providers in tests.
2. **Own each seat in PostgreSQL.** Seed two dated direct trips with 40 seats each. Replace the duration currently used as the bus ID in the dashboard with a trip ID. Give each seat a primary key of `(trip_id, seat_no)`. Calculate prices in integer paise on the server. Lock requested rows in seat order, validate all seats, then commit a short-lived hold or reject the whole group. Release database locks before checkout. Recheck ownership and expiry at confirmation.
3. **Cache search in Redis.** Cache schedule results by normalized origin, destination and local travel date for 60 seconds. Invalidate affected keys on timetable changes. Fall back to PostgreSQL on cache errors with a bounded timeout. Exclude passenger details and seat ownership. Recheck fare and seats when making a hold. Compare warm, cold and unavailable-cache runs using the same queries.
4. **Extract notification delivery with Kafka.** Commit the confirmed booking and its outbox row together. A publisher sends events to `booking.events.v1` keyed by booking ID. Include event ID, event type, booking ID, version and timestamp. Resolve delivery details through an authenticated internal booking endpoint. Keep passenger data out of the topic. Start with a fake payment result and a local test inbox.
5. **Handle retries.** The notification consumer records a unique event ID and creates a delivery job in one transaction before committing its Kafka offset. A separate delivery loop retries failures with backoff. A publisher crash after acknowledgment can cause replay. Deduplicate by event ID and logical job key. An SMTP timeout can still lead to duplicate mail. Track ambiguous sends explicitly.
6. **Operate on Kubernetes.** Run the stack with Docker Compose first. Then use a local kind cluster with separate Deployments for web, publisher and notifications. Route /api/v1 to FastAPI and page requests to Next.js. Use a Service for web, readiness and liveness probes, resource requests and limits, configuration outside images and a migration Job. Keep liveness independent of Redis and Kafka. Start with one publisher. Use multiple Kafka partitions when testing parallel consumers.

## Evidence to collect

| Exercise | Pass condition |
| --- | --- |
| Race 100 distinct users for one seat before expiry | One hold, 99 HTTP 409 responses, zero server errors, at most one confirmed ticket |
| Request overlapping groups of seats | No partially assigned group. Seat 7 on another trip remains independent |
| Stop Redis | Search still works. The database still resolves conflicting holds |
| Stop Kafka, confirm a booking, restart Kafka | The booking remains visible. The pending outbox event is published after recovery |
| Replay the same event three times | One durable delivery job for the confirmation |
| Stop notifications, then restart with two replicas | Consumer lag drains and all expected jobs are accounted for |
| Roll out and roll back a web image | Healthy replicas continue serving requests and inventory stays consistent |

For each exercise, save the commit, setup command, synthetic dataset, concurrency, measured latency, error counts and relevant database assertions. Record failures alongside successful runs. Use only results you have reproduced in interviews and portfolio claims.
