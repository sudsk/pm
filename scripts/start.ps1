$ErrorActionPreference = "Stop"
$root = Split-Path -Parent $PSScriptRoot

docker build -t pm-mvp $root

$prevEAP = $ErrorActionPreference
$ErrorActionPreference = "SilentlyContinue"
docker rm -f pm-mvp 2>$null | Out-Null
$ErrorActionPreference = $prevEAP

if (Test-Path "$root\.env") {
    docker run -d --name pm-mvp -p 8000:8000 -v pm-mvp-data:/app/data --env-file "$root\.env" pm-mvp
} else {
    docker run -d --name pm-mvp -p 8000:8000 -v pm-mvp-data:/app/data pm-mvp
}

Write-Host "PM MVP running at http://localhost:8000"
