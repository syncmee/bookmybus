#Requires -Version 7.4
# Writes synthetic bookings. The redis and kafka modes interrupt the local demo.
param([Parameter(Mandatory)][ValidateSet('race','redis','kafka')][string]$Mode,
      [ValidateRange(2,100)][int]$Clients = 100)
$tools = Join-Path $env:LOCALAPPDATA "BookMyBus/tools"
$env:PATH = "$tools;$tools\windows-amd64;$env:PATH"
$env:KUBECONFIG = "$tools\kind-config"
$ErrorActionPreference="Stop"
$PSNativeCommandUseErrorActionPreference=$true
if ((kubectl config current-context) -ne 'kind-bookmybus') { throw 'Unexpected cluster' }

$Mode = $Mode.ToLowerInvariant()
function Invoke-BookingDrill {
    Get-Content -Raw "$PSScriptRoot/kind_drill.py" | kubectl -n bmb exec -i deploy/publisher -- python - $Mode $Clients
}
if ($Mode -eq 'race') {
    Invoke-BookingDrill
    return
}
$deployment = kubectl -n bmb get deployment $Mode -o json | ConvertFrom-Json
if ($deployment.spec.replicas -ne 1 -or $deployment.status.readyReplicas -ne 1) {
    throw "Expected one ready $Mode replica"
}
try {
    kubectl -n bmb scale deployment/$Mode --replicas=0
    kubectl -n bmb wait --for=delete pods -l app=$Mode --timeout=100s
    Invoke-BookingDrill
} finally {
    kubectl -n bmb scale deployment/$Mode --replicas=1
    kubectl -n bmb rollout status deployment/$Mode --timeout=300s
}
