# Phase 7 local deployment

Use PowerShell 7.4+, Docker Desktop with Linux AMD64 containers and support for `docker image save --platform`, kind, kubectl and Helm 3. The script uses a separate kubeconfig under the current user's local application data. It accepts kind and Helm on PATH or in the local tools directory below. Run from the repository root.

```powershell
$tools = "$env:LOCALAPPDATA\BookMyBus\tools"
$env:PATH = "$tools;$tools\windows-amd64;$env:PATH"
$env:KUBECONFIG = "$tools\kind-config"
helm lint deploy/local-services deploy/bookmybus
pwsh -File scripts/phase7.ps1
kubectl -n bmb get deployments,statefulsets,jobs,pvc
kubectl -n bmb port-forward --address 127.0.0.1 svc/web 3000:3000
```

Open http://127.0.0.1:3000 and search Delhi to Jaipur for tomorrow. The only local entry point is the web port forward. The Next.js image forwards /api/v1/* to the API Service. Keep /internal/* private. The web image uses the API Service name at build time. A port forward attaches to one pod and may need restarting after a rollout.

## Isolation and updates

- The services release runs two PostgreSQL 17 instances with independent credentials and persistent claims, a disposable Redis cache and one persistent Kafka broker. The script creates secrets through stdin and reuses them. Preserve the database passwords with their volumes. No root .env or Supabase bootstrap is required.
- The app release runs a pre-install and pre-upgrade Job for Alembic, the synthetic timetable, notification migrations and the three-partition topic. The API and worker alone receive the contact token. Inspect failures with `kubectl -n bmb logs job/prepare-bookmybus --all-containers`.
- Deploy a new build with `pwsh -File scripts/phase7.ps1 -Stage Apps`. Use a new tag for every changed build. Run `helm -n bmb history app` and roll back with `helm -n bmb rollback app REVISION --wait`. Rollback leaves the schema in place. Keep migrations backward compatible. Versions using the dedicated web probe require an image with /health/live.
- For isolated end-to-end checks, ensure the port forward owns port 3000 before running the existing Playwright suite. It writes synthetic bookings and accounts. Check API replica replacement, two-consumer recovery, duplicate delivery counts and availability through a rollout separately.
- Local demo only. The databases use administrative logins, HTTP cookies permit loopback development, and cluster traffic is plaintext. Background process probes detect exits only. Inspect outbox age, lag and job counts for stalled processing. A single kind node cannot demonstrate host failover.

## Repeat the local acceptance drills

Run one command at a time on the disposable kind cluster. These commands create synthetic users and bookings, consume inventory and briefly stop the named dependency. Do not run during another checkout or deployment. Each run needs unused Delhi to Jaipur trips in the next two weeks. The fixtures insert ten-minute sessions directly in the local booking database. The hold, confirmation, history and PDF requests go through the API Service.

```powershell
pwsh -File scripts/phase7-drill.ps1 -Mode race
pwsh -File scripts/phase7-drill.ps1 -Mode redis
pwsh -File scripts/phase7-drill.ps1 -Mode kafka
```

The race requires one successful hold and 99 conflicts. The Redis drill also checks overlapping seats and independent inventory on another trip. The outage commands restore the original single replica in a finally block. If the terminal closes unexpectedly, check `kubectl -n bmb get deploy` and restore a stopped dependency with `kubectl -n bmb scale deploy/NAME --replicas=1`.

The Kafka drill prints an event ID while the publisher is offline from Kafka. After the broker recovers, replace EVENT_ID in both queries. Allow for publisher retry backoff. Check for a publication timestamp and exactly one delivered job with one inbox entry.

```powershell
kubectl -n bmb exec booking-db-0 -- psql -U postgres -d bmb -c "select attempts,published_at from booking_outbox where event_id='EVENT_ID'"
kubectl -n bmb exec notification-db-0 -- psql -U postgres -d bmb -c "select status,count(*) from delivery_jobs join local_inbox using(event_id) where event_id='EVENT_ID' group by status"
```

See [local monitoring](observability.md) for the dashboard and Phase 9 access controls. When upgrading from Phase 8, run `pwsh -File scripts/phase8.ps1` after the app upgrade to switch both Prometheus jobs to authenticated scrapes.
