# Local booking and notification monitoring

Run from PowerShell 7.4+ at the repository root. Use the [isolated kind setup](kubernetes.md). For a fresh cluster omit `-Stage Apps` to install the backing services too. For a Phase 8 upgrade run both scripts in order. The old Prometheus configuration receives HTTP 401 between upgrades.

```powershell
pwsh -File scripts/phase7.ps1 -Stage Apps
pwsh -File scripts/phase8.ps1
$env:KUBECONFIG = "$env:LOCALAPPDATA/BookMyBus/tools/kind-config"
kubectl -n bmb get deployments
python scripts/verify_deployment.py
kubectl -n bmb port-forward --address 127.0.0.1 svc/grafana 3300:3000
```

Open [BookMyBus in Grafana](http://127.0.0.1:3300/d/bookmybus). Sign in as admin. Copy the generated password in a separate local PowerShell session. Keep the clipboard private and clear it after signing in.

```powershell
$env:KUBECONFIG = "$env:LOCALAPPDATA/BookMyBus/tools/kind-config"
$password = kubectl -n bmb get secret grafana-admin -o jsonpath='{.data.password}'
[Text.Encoding]::UTF8.GetString([Convert]::FromBase64String($password)) | Set-Clipboard
Remove-Variable password
```

## Phase 9 access controls

The app script creates two independent Kubernetes Secrets on first use and reuses them on upgrade. Keep the generated values out of Helm values, shell arguments, ConfigMaps and logs.

| Secret | Recipients | Purpose |
| --- | --- | --- |
| `metrics-db` | Inbox migration and exporter | `BMB_METRICS_DATABASE_URL` uses the PostgreSQL login `bmb_metrics` on the notification store. |
| `metrics-scrape` | API, exporter and Prometheus | API and exporter read `BMB_METRICS_TOKEN`. Prometheus reads the mounted token file for both scrape jobs. |

The migration uses the owner connection to provision the reader. The reader can select only `status` and `attempts` from `public.delivery_jobs` in the demo schema. Transactions default to read-only. The exporter receives neither the owner URL nor the contact token. A conflicting unmanaged reader role fails the upgrade. Investigate ownership before retrying.

Direct scrapes require a bearer token. A missing or incorrect header returns HTTP 401. The web proxy returns HTTP 404 for private paths. The verification script checks both responses, effective database permissions, web headers, actual Prometheus target health, dashboard queries and rule evaluation. For HTTP 401 after an upgrade, check both releases and the Secret references. If the reader cannot connect, check the inbox migration and the exporter rollout.

Changes to Secret values require restarting pods that consume them through environment variables. When rotating the reader password, run the migration with the new Secret before restarting the exporter. For a scrape token change restart both the API and exporter and ensure Prometheus has picked up the mounted file. Expect a scrape gap during rotation. Repeat verification. Rolling back the app to Phase 8 restores unauthenticated scrapes and the exporter's owner credentials.

## Read the dashboard

- Check the number of successfully scraped API pods against the desired replica count. The headless Service resolves ready API pods. Prometheus refreshes DNS and scrapes every 15 seconds. A missing pod can disappear from discovery.
- Send search and checkout traffic through the web app. Latency covers requests to public API routes up to response headers. The p95 uses histogram buckets over five minutes. Rates need two scrapes. Missing traffic can leave panels blank.
- Seat conflicts count failed holds due to seat contention. Other HTTP 409 responses can have different causes. Server errors use HTTP 5xx responses.
- The API processes have separate counters. Sum their rates. The outbox is shared. Use the maximum pending count, oldest age and retries to avoid counting each row twice. Retries count attempts after the first on currently pending rows.
- A failed outbox query yields a success gauge of zero and omits the other gauges. Check scrape health before reading zero as an empty queue.
- The single notification exporter polls Kafka and PostgreSQL independently every five seconds. A failed sample or one at least 20 seconds old drops that source's business metrics and reports zero for its query health. Lag sums end offsets minus committed offsets over the booking topic. Missing or invalid commits start at the earliest retained offset. This reader never joins the consumer group.
- Retries count attempts beyond the first for each retained job. Failures count unsuccessful attempts, including reclaimed leases. A later successful retry leaves its earlier failures visible. These gauges can fall when jobs are removed. Check unfinished jobs for current impact.

## Verify and exercise recovery

On the local Windows demo run these separately with PowerShell 7.4 or later. Use the private kubeconfig above and put the local tools directory on PATH for the Python command.

```powershell
python scripts/verify_deployment.py
pwsh -File scripts/phase8-alerts.ps1
pwsh -File scripts/phase8-rollback.ps1
pwsh -File scripts/phase7-drill.ps1 -Mode race -Clients 50
```

The alert drill pauses consumers and the delivery worker, books one seat and checks that ConsumerBehind fires. Restoring consumers moves the message to a pending job and triggers DeliveryBacklog. The script restores the saved replica counts in a finally block and checks both alerts clear. If interrupted, restore two consumers and one worker. Both backlog alerts require 30 seconds of sustained work. Rules evaluate every ten seconds. Inspect the Prometheus Alerts page through a loopback forward to service prometheus port 9090. No external notification receiver is configured.

The [deployment workflow](../.github/workflows/deployment.yml) builds the three images on a disposable kind cluster. Helm uses atomic upgrades. The rollback drill tags the same web image, skips migration hooks for that web-only change, checks the candidate, then restores and checks the saved release even on smoke failure. This tests workload recovery. Database changes require their own compatibility plan. The load drill accepts 2–100 clients and writes a synthetic booking per run.

## Limits

Use only on the local demo cluster. The Prometheus query API remains unauthenticated inside the cluster and HTTP traffic is plaintext. Keep these services private and use loopback port forwarding for diagnostics. Outside Helm, omitting `BMB_METRICS_TOKEN` preserves unauthenticated development scrapes. Only use that mode on a trusted local network. The monitoring pods use ephemeral storage. Replacing a pod clears its local history or Grafana state. The dashboard and data source come from the chart. Prometheus retains up to six hours with a 256 MB block target.

Remove the monitoring release with `helm -n bmb uninstall monitoring` using the private kubeconfig. This leaves the generated Secrets, database role and app exporter in place.
