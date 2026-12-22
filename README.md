# BookMyBus

Search intercity bus routes in India, compare fares, choose seats and download a demo ticket. The booking API handles competing requests for the same seat and lets passengers finish checkout during a message broker outage.

[Try the hosted demo](https://bookmybus-staging.vercel.app) · [Mobile view](docs/showcase/mobile.jpg) · [Departures](docs/showcase/departures.jpg) · [OpenAPI](docs/openapi.json)

![BookMyBus route search and popular routes to Jaipur, Goa and Agra](docs/showcase/home.jpg)

## Try a booking

Search **Delhi → Jaipur** for **tomorrow**. Choose a departure, select a seat and create a test account to hold it for up to five minutes. Confirm the booking and open **My trips** to download the PDF.

Use fictional details only. The timetable is synthetic, checkout collects no payment and the PDF is invalid for travel. The hosted demo runs an earlier interface than the screenshots. If the first search times out, allow about a minute for Render to wake up, then [check API readiness](https://bookmybus-staging-api.onrender.com/health/ready) and retry.

## How booking works

The hosted demo runs **Next.js on Vercel**, **FastAPI on Render** and **PostgreSQL on Supabase**. The browser calls same-origin `/api/v1` routes. PostgreSQL determines which passenger owns each seat. A confirmation or cancellation saves the reservation change and its event in one transaction.

The repository also includes a larger stack for local development and GitHub Actions. These services stay outside the hosted demo.

| Component | What it does | Explore |
| --- | --- | --- |
| Redis | Caches schedules, limits requests and coordinates short seat locks. The API falls back to the database if Redis goes offline. | [Backend setup](backend/README.md) |
| Kafka and notification workers | Publish pending events from the outbox, retry failures and deduplicate delivery to a local inbox. | [Recovery and replay](docs/kafka.md) |
| Kubernetes and Helm | Run replicas, migrations, rollout and rollback exercises on a local kind cluster. | [Deployment drills](docs/kubernetes.md) |
| Prometheus and Grafana | Track seat conflicts, request latency, event backlog and consumer lag. | [Monitoring](docs/observability.md) |

In a [local contention test](docs/progress.md#seat-hold-latency), 100 simultaneous requests for one seat produced **one successful hold, 99 conflicts and zero server errors**. In a [Kafka outage drill](docs/progress.md#remaining-exercises-completed-on-22-december-2026), checkout and PDF download succeeded while Kafka was down. After recovery, one notification reached the local inbox.

## Run locally

Start with a fresh clone, Python 3.11, Node.js 22 and two PowerShell terminals at the repository root. This setup uses SQLite and the real API. The root Flask entry point belongs to the legacy app.

**Terminal 1 · API**

```powershell
python -m venv .venv
$py = '.\.venv\Scripts\python.exe'
& $py -m pip install -r backend/requirements-dev.txt
$env:PYTHON_DOTENV_DISABLED = '1'
$env:BMB_DATABASE_URL = 'sqlite:///./bookmybus-dev.db'
$env:BMB_SECURE_COOKIE = 'false'
$env:BMB_DEMO_CHECKOUT = 'true'
& $py -m alembic -c backend/alembic.ini upgrade head
& $py -m backend.seed
& $py -m uvicorn backend.main:app --host 127.0.0.1 --port 8000
```

**Terminal 2 · Web**

```powershell
Set-Location frontend
npm ci
npm run dev
```

Open [BookMyBus](http://127.0.0.1:3000) or the [interactive API docs](http://127.0.0.1:8000/docs). To refresh the 15-day timetable, rerun the seed command in the API terminal.

## Verification

| Check | Command |
| --- | --- |
| API tests, from the repository root | `.\.venv\Scripts\python.exe -m pytest backend/tests tests -q` |
| Frontend checks, from `frontend/` | `npm run lint`, `npm test`, `npm run build` |
| Browser flows, with a disposable local API | `npx playwright install chromium`, then `npm run e2e` from `frontend/` |

GitHub Actions runs [PostgreSQL, Redis and Kafka checks](.github/workflows/backend.yml) and a [Kubernetes rollout and rollback](.github/workflows/deployment.yml). See [verification notes](docs/progress.md) for measured results and known limits.

[Photo credits](frontend/public/travel/credits.txt)
