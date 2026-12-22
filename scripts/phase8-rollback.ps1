#Requires -Version 7.4
# Exercise a web-only rollout on the single-node kind demo.
$ErrorActionPreference = 'Stop'
$PSNativeCommandUseErrorActionPreference = $true
$tools = Join-Path $env:LOCALAPPDATA 'BookMyBus/tools'
if ($IsWindows) { $env:PATH = "$tools;$tools/windows-amd64;$env:PATH" }
$env:KUBECONFIG = Join-Path $tools 'kind-config'
Set-Location "$PSScriptRoot/.."
if ((kubectl config current-context) -ne 'kind-bookmybus') { throw 'Unexpected cluster' }
$release = helm -n bmb status app -o json | ConvertFrom-Json
if ($release.info.status -ne 'deployed') { throw 'Expected a deployed baseline' }
$baseline = $release.config.images.web
if ($baseline -notmatch '^bookmybus-web:[a-z0-9.-]+$') { throw 'Unexpected web image' }
python scripts/verify_deployment.py $baseline
$candidate = "bookmybus-web:drill-$($release.version)"
docker exec bookmybus-control-plane ctr -n k8s.io images tag "docker.io/library/$baseline" "docker.io/library/$candidate"
# A tag-only rollout needs no database migration or seed job.
helm upgrade app deploy/bookmybus -n bmb --reuse-values --set "images.web=$candidate" --atomic --no-hooks --timeout 6m
try {
    python scripts/verify_deployment.py $candidate
} finally {
    helm rollback app $release.version -n bmb --wait --timeout 6m
    python scripts/verify_deployment.py $baseline
}
