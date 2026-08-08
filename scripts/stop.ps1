$ErrorActionPreference = "SilentlyContinue"
docker rm -f pm-mvp 2>$null | Out-Null
Write-Host "PM MVP stopped"
