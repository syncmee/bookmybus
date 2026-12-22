"""Check the private kind demo from the exporter and web pods."""

import json
import subprocess
import sys
from pathlib import Path


def kubectl(*args, source=None):
    return subprocess.check_output(
        ["kubectl", "-n", "bmb", *args], input=source, text=True, timeout=180
    ).strip()


if kubectl("config", "current-context") != "kind-bookmybus":
    sys.exit("Expected kind-bookmybus")
# Helm can return while a surge pod is still counted as ready.
kubectl("rollout", "status", "deployment", "--timeout=150s")
deployments = json.loads(kubectl("get", "deployments", "-o", "json"))
images = {}
for item in deployments["items"]:
    name = item["metadata"]["name"]
    count = item["spec"]["replicas"]
    status = item["status"]
    if not count or any(
        status.get(key) != count for key in ("updatedReplicas", "readyReplicas")
    ):
        sys.exit(f"{name} rollout incomplete")
    images[name] = item["spec"]["template"]["spec"]["containers"][0]["image"]
required = {
    "api",
    "web",
    "consumer",
    "worker",
    "publisher",
    "notification-metrics",
    "prometheus",
    "grafana",
    "kafka",
    "redis",
}
if required.difference(images):
    sys.exit(f"Missing deployments: {sorted(required.difference(images))}")
if len(sys.argv) > 1 and images["web"] != sys.argv[1]:
    sys.exit("Unexpected web revision")

# Verify effective permissions through the exporter's own connection. Check
# privileges separately from the session's default read-only setting.
print(
    kubectl(
        "exec",
        "-i",
        "deployment/notification-metrics",
        "--",
        "python",
        "-",
        source="""
import os
from sqlalchemy import create_engine

if "BMB_NOTIFICATION_DATABASE_URL" in os.environ or "BMB_NOTIFICATION_TOKEN" in os.environ:
    raise SystemExit("Unexpected notification credentials in exporter")
with create_engine(os.environ["BMB_METRICS_DATABASE_URL"]).connect() as conn:
    valid = conn.exec_driver_sql('''
        SELECT current_user = 'bmb_metrics'
           AND current_setting('transaction_read_only') = 'on'
           AND NOT has_schema_privilege('public', 'CREATE')
           AND NOT EXISTS (
               SELECT FROM information_schema.columns
               WHERE table_schema = 'public'
                 AND (table_name <> 'delivery_jobs' OR column_name NOT IN ('status','attempts'))
           )
           AND NOT has_any_column_privilege('public.delivery_jobs', 'INSERT, UPDATE, REFERENCES')
           AND NOT has_table_privilege('public.delivery_jobs', 'DELETE, TRUNCATE, TRIGGER')
    ''').scalar_one()
    if not valid:
        raise SystemExit("Unexpected metrics role or privileges")
    conn.exec_driver_sql("SELECT status, sum(attempts) FROM public.delivery_jobs GROUP BY status")
print("Exporter login and column grants passed")
""",
    )
)

dashboard = Path(__file__).resolve().parents[1] / "deploy/monitoring/booking.json"
queries = [
    target["expr"]
    for panel in json.loads(dashboard.read_text(encoding="utf8"))["panels"]
    for target in panel["targets"]
]
print(
    kubectl(
        "exec",
        "-i",
        "deployment/web",
        "--",
        "node",
        "--input-type=module",
        source="const queries = "
        + json.dumps(queries)
        + ";\n"
        + """
async function check(url, expected = 200, headers = {}) {
  const response = await fetch(url, {headers, redirect:"manual", signal:AbortSignal.timeout(8000)});
  if (response.status !== expected) throw Error(url + " returned " + response.status);
  return response;
}
for (const path of ["/", "/health/live", "/api/v1/cities"]) {
  const {headers} = await check("http://web:3000" + path);
  if (headers.get("x-frame-options") !== "DENY" ||
      headers.get("x-content-type-options") !== "nosniff" ||
      headers.get("referrer-policy") !== "same-origin" ||
      !headers.get("content-security-policy")?.includes("frame-ancestors 'none'"))
    throw Error("Missing security headers on " + path);
  if (path === "/health/live" && !headers.get("cache-control")?.includes("no-store"))
    throw Error("Web probe must not be cached");
}
for (const path of ["/metrics", "/internal", "/api/v1/metrics", "/api/v1/internal",
                    "/internal/v1/bookings/example/contact", "/api/v1/internal/v1/bookings/example/contact"])
  await check("http://web:3000" + path, 404);
for (const url of ["http://api:8000/metrics", "http://notification-metrics:9100/metrics",
                   "http://notification-metrics:9100/"]) {
  for (const headers of [{}, {Authorization:"Bearer invalid"}]) {
    const response = await check(url, 401, headers);
    if (response.headers.get("www-authenticate") !== "Bearer" || (await response.text()).includes("bmb_"))
      throw Error("Expected a Bearer challenge without metrics from " + url);
  }
}
await check("http://grafana:3000/api/health");
const prom = "http://prometheus:9090/api/v1/";
async function query(expr) {
  return (await (await check(prom+"query?query="+encodeURIComponent(expr))).json()).data.result;
}
for (let attempt=0; ; attempt++) {
  const healthy = await query('sum(up{job="bookmybus-api"}) == 2 and on() (min(bmb_kafka_query_up) == 1) and on() (min(bmb_notification_query_up) == 1) and on() (min(bmb_outbox_scrape_success) == 1)');
  if (healthy.length) break;
  if (attempt >= 18) throw Error("Missing healthy scrape targets");
  await new Promise(resolve => setTimeout(resolve, 5000));
}
for (const expr of queries) await query(expr);
const rules = (await (await check(prom+"rules")).json()).data.groups.find(g=>g.name==="booking");
if (!rules?.rules.length || rules.rules.some(r=>r.health!=="ok")) throw Error("Invalid alerts");
console.log("Web and proxy checks passed,", queries.length, "queries,",rules.rules.length,"rules");
""",
    )
)
