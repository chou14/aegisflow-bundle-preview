#!/usr/bin/env bash
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/../.." && pwd)"
COMPOSE_FILE="$ROOT/services/kroki/docker-compose.kroki.yml"

echo "Stopping Kroki..."
docker compose -f "$COMPOSE_FILE" down
echo "Kroki stopped."
