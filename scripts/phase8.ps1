#Requires -Version 7.4
# Install private monitoring on the local kind cluster after the app upgrade.
$ErrorActionPreference = 'Stop'
$PSNativeCommandUseErrorActionPreference = $true
$tools = Join-Path $env:LOCALAPPDATA 'BookMyBus/tools'
if ($IsWindows) { $env:PATH = "$tools;$tools/windows-amd64;$env:PATH" }
$env:KUBECONFIG = Join-Path $tools 'kind-config'
Set-Location "$PSScriptRoot/.."
if ((kubectl config current-context) -ne 'kind-bookmybus') { throw 'Unexpected cluster' }
kubectl -n bmb get secret metrics-scrape -o name
kubectl -n bmb rollout status deployment/api --timeout=120s
kubectl -n bmb rollout status deployment/notification-metrics --timeout=120s
helm lint deploy/monitoring
if (!(kubectl -n bmb get secret grafana-admin --ignore-not-found -o name)) {
    $password = [Convert]::ToHexString([Security.Cryptography.RandomNumberGenerator]::GetBytes(32))
    @{ apiVersion = 'v1'; kind = 'Secret'; metadata = @{name = 'grafana-admin'}; stringData = @{password = $password} } |
        ConvertTo-Json | kubectl -n bmb create -f -
}
helm upgrade --install monitoring deploy/monitoring -n bmb --atomic --timeout 8m
kubectl -n bmb get deployments prometheus grafana
