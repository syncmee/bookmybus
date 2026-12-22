#Requires -Version 7.4
param(
    [ValidateSet('All','Services','Apps')][string]$Stage = 'All',
    [ValidatePattern('^[a-z0-9][a-z0-9.-]{0,80}$')][string]$Tag = "local-$(Get-Date -Format yyyyMMddHHmmss)",
    [switch]$SkipBuild
)
$ErrorActionPreference = 'Stop'
$PSNativeCommandUseErrorActionPreference = $true
if ($SkipBuild -and !$PSBoundParameters.ContainsKey('Tag')) { throw 'Specify the existing image tag with -Tag.' }
$tools = Join-Path $env:LOCALAPPDATA 'BookMyBus/tools'
New-Item -ItemType Directory -Path $tools -Force | Out-Null
if ($IsWindows) { $env:PATH = "$tools;$tools/windows-amd64;$env:PATH" }
$env:KUBECONFIG = Join-Path $tools 'kind-config'
Set-Location "$PSScriptRoot/.."
if ('bookmybus' -notin @(kind get clusters)) {
    kind create cluster --name bookmybus --kubeconfig $env:KUBECONFIG --wait 120s
} else {
    kind export kubeconfig --name bookmybus --kubeconfig $env:KUBECONFIG
}
if ((kubectl config current-context) -ne 'kind-bookmybus') { throw 'Unexpected cluster' }
kubectl wait --for=condition=Ready nodes --all --timeout=120s

function Initialize-DemoSecret([string]$Name) {
    if (kubectl -n bmb get secret $Name --ignore-not-found -o name) { return }
    $password = [Convert]::ToHexString([Security.Cryptography.RandomNumberGenerator]::GetBytes(32))
    $fields = switch ($Name) {
        { $_ -in 'contact','metrics-scrape' } { @{ token = $password } }
        'metrics-db' { @{ url = "postgresql+psycopg://bmb_metrics:$password@notification-db:5432/bmb" } }
        default { @{ password = $password; url = "postgresql+psycopg://postgres:$password@${Name}:5432/bmb" } }
    }
    @{ apiVersion = 'v1'; kind = 'Secret'; metadata = @{name = $Name}; stringData = $fields } |
        ConvertTo-Json | kubectl -n bmb create -f -
}

if ($Stage -ne 'Apps') {
    if (!(kubectl get namespace bmb --ignore-not-found -o name)) { kubectl create namespace bmb }
    foreach ($name in 'booking-db','notification-db','contact') { Initialize-DemoSecret $name }
    helm upgrade --install services deploy/local-services -n bmb --wait --timeout 6m
}
if ($Stage -ne 'Services') {
    # Existing clusters also need these secrets on their first Phase 9 app upgrade.
    foreach ($name in 'metrics-db','metrics-scrape') { Initialize-DemoSecret $name }
    $images = @()
    foreach ($name in 'api','notifications','web') {
        $source = @{api='backend'; notifications='backend/notifications'; web='frontend'}[$name]
        $image = "bookmybus-${name}:$Tag"
        if (!$SkipBuild) { docker build -t $image $source }
        $images += $image
    }
    # Docker Desktop may cache only the host platform of multi-arch manifests.
    # PowerShell 7.4+ preserves binary streams between these native commands.
    if ($IsLinux) {
        kind load docker-image @images --name bookmybus
    } else {
        docker image save --platform linux/amd64 @images |
            docker exec -i bookmybus-control-plane ctr -n k8s.io images import --platform linux/amd64 -
    }
    helm upgrade --install app deploy/bookmybus -n bmb --atomic --timeout 6m --set "images.api=$($images[0]),images.notifications=$($images[1]),images.web=$($images[2])"
}
kubectl -n bmb get pods
