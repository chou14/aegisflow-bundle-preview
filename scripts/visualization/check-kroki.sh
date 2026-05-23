#!/usr/bin/env bash
set -euo pipefail

KROKI_URL="${KROKI_URL:-http://127.0.0.1:8000}"

echo "Checking Kroki health at $KROKI_URL ..."
HTTP_CODE=$(curl -s -o /dev/null -w "%{http_code}" "$KROKI_URL/" || echo "000")

if [ "$HTTP_CODE" -ge 200 ] && [ "$HTTP_CODE" -lt 400 ]; then
  echo "✅ Kroki is healthy (HTTP $HTTP_CODE)"
  exit 0
else
  echo "❌ Kroki is not available (HTTP $HTTP_CODE)"
  exit 1
fi
