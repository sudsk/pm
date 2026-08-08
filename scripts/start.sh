#!/usr/bin/env bash
set -euo pipefail
root="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"

docker build -t pm-mvp "$root"

docker rm -f pm-mvp >/dev/null 2>&1 || true

if [ -f "$root/.env" ]; then
  docker run -d --name pm-mvp -p 8000:8000 -v pm-mvp-data:/app/data --env-file "$root/.env" pm-mvp
else
  docker run -d --name pm-mvp -p 8000:8000 -v pm-mvp-data:/app/data pm-mvp
fi

echo "PM MVP running at http://localhost:8000"
