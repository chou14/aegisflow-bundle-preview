#!/usr/bin/env bash
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/../.." && pwd)"
COMPOSE_FILE="$ROOT/services/kroki/docker-compose.kroki.yml"

echo "Starting Kroki..."
docker compose -f "$COMPOSE_FILE" up -d

echo "Waiting for Kroki health check..."
for i in $(seq 1 30); do
  if curl -s -o /dev/null -w "%{http_code}" http://127.0.0.1:8000/ | grep -q "200"; then
    echo "Kroki is healthy."
    exit 0
  fi
  sleep 2
done

echo "Kroki failed to start within 60s."
exit 1
