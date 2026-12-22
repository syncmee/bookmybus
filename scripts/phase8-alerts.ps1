#Requires -Version 7.4
# Interrupt only the local kind demo. Creates one synthetic booking.
$ErrorActionPreference = 'Stop'
$PSNativeCommandUseErrorActionPreference = $true
$tools = Join-Path $env:LOCALAPPDATA 'BookMyBus/tools'
$env:PATH = "$tools;$tools/windows-amd64;$env:PATH"
$env:KUBECONFIG = Join-Path $tools 'kind-config'
if ((kubectl config current-context) -ne 'kind-bookmybus') { throw 'Unexpected cluster' }
function Wait-BookingAlert([string]$Name, [bool]$Firing) {
    $deadline = (Get-Date).AddMinutes(3)
    do {
        $result = kubectl get --raw '/api/v1/namespaces/bmb/services/prometheus:9090/proxy/api/v1/alerts' | ConvertFrom-Json
        $matchesForRule = @($result.data.alerts | Where-Object { $_.labels.alertname -eq $Name })
        if (($Firing -and 'firing' -in $matchesForRule.state) -or (!$Firing -and !$matchesForRule.Count)) {
            Write-Output "$Name firing=$Firing $($matchesForRule.value)"
            return
        }
        Start-Sleep -Seconds 5
    } while ((Get-Date) -lt $deadline)
    throw "Timed out checking $Name firing=$Firing"
}
python "$PSScriptRoot/verify_deployment.py"
$replicas = @{}
foreach ($name in 'worker','consumer') {
    $replicas[$name] = kubectl -n bmb get deployment $name -o jsonpath='{.spec.replicas}'
}
try {
    kubectl -n bmb scale deployment/consumer deployment/worker --replicas=0
    kubectl -n bmb wait --for=delete pods -l 'app in (consumer,worker)' --timeout=100s
    & "$PSScriptRoot/phase7-drill.ps1" -Mode race -Clients 2
    Wait-BookingAlert ConsumerBehind $true
    kubectl -n bmb scale deployment/consumer --replicas=$($replicas.consumer)
    Wait-BookingAlert DeliveryBacklog $true
} finally {
    try {
        kubectl -n bmb scale deployment/worker --replicas=$($replicas.worker)
    } finally {
        kubectl -n bmb scale deployment/consumer --replicas=$($replicas.consumer)
    }
}
kubectl -n bmb rollout status deployment/worker --timeout=120s
kubectl -n bmb rollout status deployment/consumer --timeout=120s
Wait-BookingAlert ConsumerBehind $false
Wait-BookingAlert DeliveryBacklog $false
python "$PSScriptRoot/verify_deployment.py"
