# BookMyBus project handoff

**Current milestone** — Publish the refreshed BookMyBus interface and engineering walkthrough on [main](https://github.com/syncmee/bookmybus). The public demo remains a separate, manually deployed build. The owner chose to keep Redis, Kafka and Kubernetes local for now. The repository includes the implementation and repeatable exercises.

**Next planned milestone** — Verify the two GitHub workflows for the published revision. For the next staging update, deploy the reviewed frontend from a clean archive and check cold start and browser checkout against the demo API. Keep the [monitoring access controls](observability.md#phase-9-access-controls) follow-up separate.

**Last hosted application verification** — [d676a47](https://github.com/syncmee/bookmybus/commit/d676a47) passed [Backend](https://github.com/syncmee/bookmybus/actions/runs/51134506878) and [Local deployment and rollback](https://github.com/syncmee/bookmybus/actions/runs/51134506939). GitHub Actions verified Kafka recovery, OpenAPI, the kind baseline, rollout and rollback.

## GitHub showcase on 23 December 2026

- Prepared the release from `d676a47` on local `codex/showcase`. Agent instructions and the optional root Redis helper are separate commits. The helper reads environment variables and is outside the Next.js build. It does not enable hosted Redis. Its standalone TypeScript check passed.
- FRIDAY's [frontend refresh](https://github.com/syncmee/bookmybus/commit/3b4e7dd) restores the original wordmark and favicon, adds local travel photos to search and checkout, and uses GSAP and Lenis with reduced-motion support. The earlier illustration now appears on the 404 page. See [desktop](showcase/home.jpg), [mobile](showcase/mobile.jpg), [departures](showcase/departures.jpg) and [photo credits](../frontend/public/travel/credits.txt). JARVIS drafted the replacement root README with the hosted and local stacks documented separately.
- Production build, standalone server path, ESLint, TypeScript, 31 Vitest tests and all five Chromium Playwright cases passed. Browser coverage included guest search, sessions, mobile booking, ticket PDF, cancellation, conflicting holds, release and expiry. Across 320, 390, 768, 1024 and 1280 px, search inputs were 16 px with no horizontal overflow. Both themes rendered and reduced motion disabled Lenis and hero movement. All six popular routes returned two departures each. No physical iOS keyboard or Safari check.
- Used a disposable SQLite database with dotenv disabled for local checks. Alembic and seed completed, readiness passed and Delhi to Jaipur returned two departures for tomorrow. Ruff lint and formatting passed, 52 tests passed, four Redis/PostgreSQL integration cases skipped and the OpenAPI snapshot matched. The public API and event contracts are unchanged.
- No staging deployment or infrastructure change was requested for this release. The public homepage returned HTTP 200 during the review. The cloud verification below refers to the earlier deployed version.

## Cloud showcase on 23 December 2026

**[Open staging](https://bookmybus-staging.vercel.app)** — Both services use commit `d676a47`. The owner approved reusing the existing BookMyBus Supabase demo database when the free project quota blocked a separate project. Its schema was already at `8fa4816deb13`. Do not bootstrap it. Only enter synthetic data. Local Compose and staging share the store.

- Vercel Hobby serves a clean archive of `d676a47:frontend` under the dedicated `bookmybus-staging` project. Its production alias is the public showcase. The project stores `API_PROXY_ORIGIN` and `NEXT_PUBLIC_MOCK_MODE=false` for future builds. Local UI edits were excluded.
- Render Free runs the separate `bookmybus-staging-api` Python service in Singapore. The existing Render Production environment was left alone. The service tracks `codex/phase-7-kubernetes` with automatic deployment disabled. Its startup command loads a private Render secret file, extends the demo timetable and runs Uvicorn. Check [database readiness](https://bookmybus-staging-api.onrender.com/health/ready) before a walkthrough. Secure cookies and demo checkout are enabled. Contact lookup has no token. Direct metrics require authentication.
- The staging deployment has no Redis, Kafka, workers or monitoring stack. Booking events stay in the shared outbox until a publisher processes them. Local Compose can process these events. No real payment, ticket issuance or external messaging.
- Verified over public HTTPS. The homepage and health route returned 200, private web paths returned 404 and direct API metrics returned 401. Delhi to Jaipur for tomorrow returned two trips. A synthetic account received a Secure HttpOnly cookie. Verified the profile, held a seat, confirmed a booking, checked PDF bytes, cancelled it, logged out and confirmed the profile returned 401. The test account and cancelled booking remain. No browser automation or cold-start timing was performed.
- [Render Free](https://render.com/docs/free) sleeps after 15 minutes without traffic. Waking may take about a minute, beyond the frontend's 15-second timeout. Retry after the API is ready. No keepalive job. The workspace shares 750 monthly free hours with other services. [Supabase Free](https://supabase.com/docs/guides/platform/free-project-pausing) can pause after a quiet week and require manual restoration.
- To update, verify the intended Git commit and both CI workflows, deploy that revision manually on Render and deploy a clean archive of the matching frontend to the staging project on Vercel. Repeat the HTTPS checks. Avoid uploading the root directory, local secrets or uncommitted edits.

## Phase 9 local work on 22 December 2026

- JARVIS added bearer authentication to the API and notification exporter scrapes. The exporter requires its own PostgreSQL URL. The optional inbox migration provisions `bmb_metrics` with column grants for `delivery_jobs.status` and `delivery_jobs.attempts`. Consumer and worker credentials stay separate from the exporter. No event format changes.
- FRIDAY limited web rewrites to the 15 public OpenAPI paths and added frame, content type and referrer protections. ESLint, TypeScript and 31 Vitest cases passed. The route check matched all 15 paths and excluded nine local paths.
- Stark wired two new Secrets into the app and monitoring charts and expanded the deployment smoke check. All three Helm charts passed lint. The Docker builds used the current working tree, including the earlier UI edits.
- ULTRON ran the SQLite suite with 50 passes and four integration skips. Review found an owner URL option could override the database host. JARVIS rejected owner query options during provisioning. All 17 access tests passed after the fix, including the new regression. Ruff and the OpenAPI snapshot comparison passed.
- After Docker restarted, two migration attempts failed while cluster DNS recovered. The retry completed on app revision 11. The exporter login and column grants passed. A live proxy check found missing security headers on the cities response. JARVIS added them at the [API](https://github.com/syncmee/bookmybus/commit/ad34b5a). ULTRON verified HTTP 200 and 422 responses. All 18 focused tests passed.
- Local kind app revision 12 runs API and notifications image tag `phase9-r2` with web `phase9-r1` and monitoring revision 3. `python scripts/verify_deployment.py` passed the database login and permissions check, unauthorized scrape checks, web proxy and headers, Prometheus health, 14 queries and eight rules. No public deployment, live CVE scan or Phase 9 Playwright run.
- Keep both monitoring services private. In kind, missing or invalid scrape credentials return HTTP 401. Standalone development without `BMB_METRICS_TOKEN` still permits unauthenticated scrapes. The Prometheus query API remains reachable from other pods. The local cluster has no TLS or external alert receiver.

## Hosted verification on 22 December 2026

- [Backend](https://github.com/syncmee/bookmybus/actions/runs/51049851379) passed Ruff checks, 38 tests with PostgreSQL and Redis, and the OpenAPI snapshot comparison. The Kafka exercise verified offline booking, ticket PDF, cancellation, ordered retries and recovery. Three confirmation replays left one local delivery per event type.
- [Local deployment and rollback](https://github.com/syncmee/bookmybus/actions/runs/51049851524) passed all three Helm chart checks and deployed the stack to a disposable kind cluster on GitHub. Web and proxy checks, 14 dashboard queries and eight alert rules passed before the rollout, on the candidate and after restoring the baseline.
- Both workflows passed on their first attempt. GitHub reported Node.js 20 deprecation warnings for checkout, setup-python and setup-helm. Update these actions in a future maintenance pass.

## Start here in a new chat

1. Read [AGENTS.md](../AGENTS.md), then run `git status -sb` and `git log -3 --oneline`. Preserve local changes. Use the current code and the user's latest request to resolve discrepancies.
2. Keep updates concise. Report what changed, what was tested, and what remains. Check the running services before claiming the app is online.
3. Stark coordinates work and maintains this handoff. Only launch named agents when the user explicitly requests them. Keep each file with one owner and stay available while agents work. Past assignments do not authorize another run.

| Owner | Scope |
| --- | --- |
| JARVIS | Backend, APIs, database and messaging in `backend/`. Reports route and event contracts to Stark. |
| FRIDAY | UI and integration in `frontend/`, `templates/` and `static/`. Follow [frontend instructions](../frontend/AGENTS.md). Earlier chats called this role ORANGE. |
| ULTRON | Verification and security review. Writes only in top-level `tests/`. Reports failures to Stark for routing. |

JARVIS and FRIDAY do not edit tests. Existing tests also live under `backend/tests/` and `frontend/`. Escalate ownership questions to Stark. The [agent configurations](../.codex/agents/) contain the detailed boundaries.

## Product goal and decisions

Build a working bus booking demo that demonstrates hands-on Python backend engineering. The portfolio evidence should show what happens when customers compete for seats, infrastructure fails or messages arrive twice. Distinguish measured local results from production claims.

- **Frontend** uses Next.js App Router, React, TypeScript, Tailwind, TanStack Query and Zustand. Preserve responsive layouts, keyboard access and reduced-motion support for Lenis and GSAP ScrollTrigger.
- **Backend** uses FastAPI, SQLAlchemy Core and Alembic. Start at [backend/main.py](../backend/main.py). The root Flask `main.py`, Jinja templates and Procfile belong to the legacy app.
- **Storage** uses a fresh Supabase PostgreSQL database. The user chose to leave legacy data behind. Never import the old database or repeat the fresh bootstrap on an existing project. Demo schedules are synthetic. No real tickets, charges, refunds or customer messages are issued.
- **Deployment** supports Docker Compose plus Next.js or an isolated local kind cluster. A push to GitHub is separate from a deployment. Keep Compose credentials in the ignored root `.env`. The kind setup generates its own secrets. Keep credentials out of chat, Git, frontend variables, logs and this document.

## Milestones

| Phase | Delivered |
| --- | --- |
| 1–2 | Next.js and FastAPI foundation, registration, login, trip search, seat selection, checkout, My Trips and PDF tickets. |
| 3 | Split routers, schemas, services and repositories. Added PostgreSQL, Alembic and container support. Retained cookie sessions. |
| 4 | Redis schedules, seat locks, expiring hold copies, throttling and database fallback. [Commit 25ec3e2](https://github.com/syncmee/bookmybus/commit/25ec3e2). |
| 5 | Transactional outbox, Kafka publisher, ordered retries and replay-safe consumer. [Commit c78615e](https://github.com/syncmee/bookmybus/commit/c78615e). |
| 6 | Independent [notification service](../backend/notifications/) with its own image, storage migration, consumer and delivery worker. The worker uses authenticated contact lookup and a local inbox. |
| 7 | [Local kind deployment](kubernetes.md) with separate services, two PostgreSQL stores, migrations, rollback, contention and outage drills. |
| 8 | Private API, outbox, Kafka and notification monitoring, outage alerts, CI rollout and rollback exercise, and load measurements. |
| 9 (in progress) | Authenticated kind scrapes, a restricted notification reader and web proxy hardening. |

## Follow one booking

1. Next.js forwards `/api/v1/*` to FastAPI. Login sets a 24-hour HttpOnly session cookie. Every POST requires `X-Requested-With: BookMyBus`. See the [public API contract](openapi.json).
2. Search caches schedules for 60 seconds in Redis. PostgreSQL supplies current availability. A request for seat 7 acquires a short Redis lock and checks ordered seat rows inside a SQL transaction. PostgreSQL decides ownership even during a Redis outage.
3. A hold lasts up to five minutes or departure, whichever comes first. Retrying with the same `Idempotency-Key` can recover the active hold. A conflicting selection returns HTTP 409. Fares use integer paise and schedules use India time.
4. Confirmation or cancellation commits the reservation change and its outbox event together. The publisher sends `booking.confirmed` or `booking.cancelled` to `booking.events.v1`, keyed by booking ID. Keep passenger data off Kafka.
5. The notification consumer saves the job before committing the Kafka offset. The worker calls the bearer-protected `/internal/v1/bookings/{booking_id}/contact` endpoint outside the frontend proxy. It records delivery locally using a recipient hash. Retries and duplicate events must preserve one delivery per booking and event type.

Accounts, catalogue and bookings still share one FastAPI deployment. Notifications are the first extracted business service. See [Kafka and notification operations](kafka.md) for the current design. The [architecture walkthrough](BookMyBus-architecture.md) includes historical material and the Word version is a Phase 4 snapshot.

## Run locally

Use PowerShell from the repository root with Docker Desktop running. Check [backend setup](../backend/README.md) for fresh environments. The existing Supabase setup uses `BMB_DATABASE_URL` and `BMB_NOTIFICATION_TOKEN`. Only the booking API and delivery worker share the token.

```powershell
docker compose -f compose.supabase.yaml ps -a
docker compose -f compose.supabase.yaml up -d --build --wait
Invoke-RestMethod http://127.0.0.1:8000/health/ready
Set-Location frontend
npm run dev
```

Run `npm ci` in `frontend/` on first setup. Keep mock mode off for integration. Open [the app](http://127.0.0.1:3000/) or [Swagger](http://127.0.0.1:8000/docs). Try Delhi to Jaipur for tomorrow. If the 15-day demo timetable has aged out, extend it from the root with `docker compose -f compose.supabase.yaml exec api python -m backend.seed`. The topic setup container should exit with code 0.

## Phase 7 local verification

- On Windows with Docker Desktop, kind v0.29.0, Kubernetes v1.33.1 and Helm v3.18.6, installed `services` and `app` in namespace `bmb` of `kind-bookmybus`. Both charts passed Helm lint. The pre-install Job migrated two local PostgreSQL stores, seeded 360 trips and created the Kafka topic. Verified web and API at two Ready replicas each, with separate publisher, consumer and worker.
- Loopback web access returned 200 for the homepage and cities and 404 for an internal contact URL. Deleting one API pod left the cities endpoint available and Kubernetes restored two Ready replicas.
- FRIDAY reported 31 unit tests, lint and TypeScript passing. Against the first deployed image the account, mobile checkout and seat conflict Playwright cases passed. Guest search exposed an unnamed button. FRIDAY corrected its accessible name.
- With the consumer at zero replicas, checkout and cancellation produced two published events. Restarting with two replicas and replaying the confirmation three times exposed a PostgreSQL bug. Two processed events produced zero delivery jobs. A transaction rolled back after a diagnostic insert confirmed rowcount -1 despite a successful insert.

- JARVIS switched inserts and worker lease checks to SQL RETURNING and made duplicate events repair missing jobs. JARVIS reported 14 focused tests passing. Replayed the original confirmation three times and cancellation once after deployment. PostgreSQL contained one delivered job per event type. The event and API contracts are unchanged.
- With the updated images, all five existing Playwright cases passed in 26.3 seconds on loopback. The consumer was stopped during the suite. After restarting two consumers, both populated partitions had zero lag, the third was empty and all four distinct booking events across both runs had a delivered job and local inbox entry.
- Application Helm revision 3 uses the corrected web and notification images tagged `phase7-r2`, API `phase7` and two consumers. Use a new image tag on the next build. The script defaults to timestamped tags. The environment uses a private kubeconfig, see [local commands](kubernetes.md).
- The initial in-cluster rollout check returned 54 HTTP 200 responses and one URL error. Added a five-second preStop delay and three-second minimum ready period to web and API. Repeated the web image rollout and undo with 177 successful cities requests and zero failures over 65 seconds. Confirmed the corrected image and both Ready replicas after rollback. The local port forward needed reconnecting after pod replacement.

### Remaining exercises completed on 22 December 2026

App revision 3 ran with two API replicas, two consumers and the seeded Delhi to Jaipur timetable. The driver ran in the publisher pod with synthetic accounts and distinct temporary sessions. It sent HTTP requests to the API Service and checked PostgreSQL. Docker builds ran during these measurements. See [repeat commands](kubernetes.md#repeat-the-local-acceptance-drills).

| Exercise | Observed result |
| --- | --- |
| 100 users, trip 97 seat 7 | 1 HTTP 201, 99 HTTP 409, zero 5xx. Hold p50 9,233 ms, p95 13,092 ms, max 13,979 ms. Confirmation took 346 ms. One confirmed reservation owned the seat. PDF returned 200. Event published in 2 seconds and delivered once. |
| Redis scaled to zero, trip 146 | Search HTTP 200 in 1,092 ms. Two concurrent holds returned 201 and 409 in 2,044 and 2,133 ms. Overlapping group failed with 409 and left seat 8 free. Seat 7 on another trip succeeded. Released both holds and restored Redis. |
| Kafka scaled to zero, trip 145 | Search HTTP 200 in 293 ms. Two holds returned 201 and 409. Confirmed in 517 ms. Booking and PDF returned 200 while the event remained pending. After restart PostgreSQL showed publication on attempt 8, 167 seconds after creation, and exactly one delivered job and inbox row. |

Two early Redis runs exposed driver errors. The first had no second unused trip on the chosen date. The second sent GET for release. Expanded the date range and used POST. Both runs restored Redis and left short-lived synthetic holds to expire.

## Phase 8 local verification

- JARVIS added Prometheus latency histograms by route template, method and status, a seat conflict counter, and outbox count, age, retries and query health. The private API exposes unauthenticated GET /metrics. The public OpenAPI and Kafka contracts stayed unchanged.
- FRIDAY added uncached GET /health/live on the web server. Both web probes use it. The isolated proxy check returned 404 for /metrics and /internal without forwarding either. ESLint, TypeScript and all 31 Vitest tests passed.
- ULTRON added telemetry, replay repair and stale worker tests. Security review found no confirmed new defect. No live CVE scan was performed. The final SQLite run passed 28 tests with three Redis tests and one PostgreSQL test skipped. The Phase 7 measurements above used the earlier app revision.
- Stark added a separate Helm release for Prometheus and Grafana, a provisioned dashboard and a local deployment script. Discovery uses a headless Service. Keep metrics and monitoring cluster-private. Storage is ephemeral. All three charts passed lint and the monitoring manifests passed server-side dry run.
- Installed app revision 4 with API and publisher `phase8-r2`, web `phase8-r1` and unchanged notifications `phase7-r2`. The migration Job completed. Verified web health and cities returned 200. The web server returned 404 for metrics and an internal contact URL. The direct API scrape returned 200.
- Monitoring revision 1 runs Prometheus and Grafana. Both API targets reported up. Grafana health returned 200, provisioning completed and all eight dashboard queries ran successfully. The 5xx query returned no series during verification. No dashboard visual review was performed.
- Repeated `pwsh -File scripts/phase7-drill.ps1 -Mode race` on revision 4 during monitoring startup and integration tests. Trip 146 seat 7 had one winner, 99 HTTP 409s and no server errors. Hold p50 was 10,290 ms, p95 14,417 ms and max 15,383 ms. The ticket confirmed in 316 ms. Publication took one second and delivery produced one inbox entry. Prometheus recorded 99 seat conflicts and 99 HTTP 409 hold responses across the two replicas.

- The full suite on disposable PostgreSQL 17 and Redis passed all 32 tests in 439.23 seconds with the race enabled. All five Playwright cases passed on revision 4 through the loopback web forward in 1.2 minutes. Stopped the temporary databases and port forward. The local kind deployments remain ready.
- With builds and both suites finished, the same drill on trip 169 returned one 201 and 99 conflicts. Search took 36 ms. Hold p50 was 1,455 ms, p95 2,230 ms and max 2,548 ms. Confirmation took 71 ms. The event published in one second and delivered once. This single local sample does not establish production capacity.

### Phase 8 follow-up on 22 December 2026

- JARVIS added a dedicated read-only exporter process using the notification image. App revision 5 upgraded notifications to `phase8-r3` and retained API `phase8-r2` and web `phase8-r1`. Monitoring revision 2 scrapes the exporter on port 9100. Both query health gauges reported 1. The public API and event formats stayed unchanged.
- FRIDAY verified the web probe was uncached, the homepage and cities returned 200, and direct and proxied metrics and internal URLs returned 404. Lint, TypeScript and 31 Vitest cases passed. No frontend edits were needed.
- ULTRON added six exporter regression cases. SQLite passed 34 tests with three Redis checks and the PostgreSQL race skipped. Ruff and the OpenAPI snapshot check passed. Review identified duplicate Grafana annotations, a CI environment issue and missing deployment detection, all corrected. No new public exposure was found. No live CVE scan or new Playwright run. The exporter still shares database privileges with the notification service. Keep the unauthenticated endpoints private.
- All three charts passed Helm lint. The live smoke check verified healthy scrapes, Grafana health, 14 PromQL queries and eight evaluated rules. The queries ran directly against Prometheus. Dashboard appearance was not checked.
- Ran `pwsh -File scripts/phase8-alerts.ps1` with both consumers and the worker stopped. Trip 242 had one 201 and one 409. ConsumerBehind fired at lag 1. Restarting two consumers drained lag and DeliveryBacklog fired at one pending job. Restoring the worker cleared the backlog. Both alerts cleared and PostgreSQL showed one delivered job on attempt one with one inbox row. Retry and failure gauges remained zero. Nonzero values were covered by automated tests. No external alerts were sent.

- Added [deployment CI](../.github/workflows/deployment.yml) for isolated kind with atomic Helm upgrades. The first local rollback drill restored revision 5 as revision 7 but failed both replica checks during rollout transitions. Added an explicit Kubernetes rollout check. Repeated `pwsh -File scripts/phase8-rollback.ps1` successfully on baseline 7, candidate 8 and restored revision 9. The drill used another tag for the same web build. Verified `phase8-r1` restored, all ten deployments ready and no active alerts.

### Seat-hold latency

Ran the publisher-pod driver with separate synthetic sessions against two API replicas on local kind. Repeat with `pwsh -File scripts/phase7-drill.ps1 -Mode race -Clients 10`, changing clients in the order below. Each round consumes seat 7 on a fresh Delhi to Jaipur trip. After these drills only two eligible trips remained in the current search window. Use a fresh seeded demo for a full repeat.

| Clients | Revision 9 trip | Hold p50 / p95 / max (ms) | Confirmation (ms) | Earlier revision 4 trip / p95 (ms) |
| ---: | ---: | ---: | ---: | ---: |
| 10 | 265 | 124 / 166 / 166 | 65 | 170 / 586 |
| 50 | 266 | 579 / 1,276 / 1,318 | 69 | 193 / 2,399 |
| 100 | 289 | 1,162 / 1,634 / 1,934 | 69 | 194 / 2,828 |
| 100 | 290 | 1,048 / 1,480 / 1,610 | 81 | 217 / 3,409 |
| 50 | 313 | 485 / 1,076 / 1,149 | 38 | 218 / 3,925 |
| 10 | 314 | 127 / 201 / 201 | 37 | 241 / 816 |

Revision 9 ran after builds, rollout and test suites finished. Its 320 holds returned six 201s, 314 conflicts and zero 5xx. Each round confirmed one reservation and returned a PDF. PostgreSQL showed six distinct delivered events and six matching inbox rows. The earlier series overlapped other work and also had one winner per round. The API image stayed fixed. Latency increased with concurrency on an otherwise quiet stack. The slower shared-host runs cannot isolate CPU contention, client scheduling or lock time. Profile those separately before tuning. These are local measurements only.

## Phase 6 verified results

These are Phase 6 local results. Rerun affected checks after changes. Use disposable test databases and a separate seeded API for browser tests. Browser tests create accounts and bookings.

| Check | Result |
| --- | --- |
| PostgreSQL 17 and Redis | 27 passed. Of 100 simultaneous requests for one seat, 1 succeeded and 99 returned HTTP 409. |
| SQLite and Redis | 26 passed. The PostgreSQL-only race was skipped. |
| Frontend | 31 Vitest and 5 Playwright tests passed. |
| Real Kafka and worker outages | Ticket download still worked. Jobs caught up after restart. Three confirmation replays created no duplicate delivery. |
| Contract and quality | Public OpenAPI snapshot matched. Ruff lint and formatting passed. |

Run `python -m pytest backend/tests tests -q` with the development dependencies. For full coverage set `BMB_TEST_DATABASE_URL`, `BMB_TEST_REDIS_URL` and `BMB_RACE=1` against isolated services. Run `npm run test` and `npm run e2e` from `frontend/`. Check the Playwright server on port 3000 points to the isolated API before running. See [CI](../.github/workflows/backend.yml) and the [outage exercise](kafka.md#repeat-the-outage-exercise).

## Next work when requested

- **Deployment follow-up** — Protect the Prometheus query API, secure transport, separate runtime roles from database owners and define alert routing and thresholds for the deployment.
- **Product gaps** — Real operator inventory, payment verification and refunds, external delivery, multiple passenger details and frontend cancellation. The cancellation API already exists. Production also needs broker redundancy, secure transport and review of proxy-based rate limits.

See the [distributed booking plan](distributed-booking-plan.md) for acceptance exercises. Update this handoff after milestones with the branch, verified commit, decisions, results, blockers and next work. Keep proposed features separate from completed work.
