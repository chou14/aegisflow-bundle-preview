#!/usr/bin/env bash
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
cd "$ROOT"

PASS=0
FAIL=0
PORT=4338
while lsof -i :$PORT >/dev/null 2>&1; do PORT=$((PORT + 1)); done
BASE="http://127.0.0.1:$PORT"
SERVER_PID=""

cleanup() {
  if [ -n "$SERVER_PID" ]; then
    kill "$SERVER_PID" 2>/dev/null || true
    wait "$SERVER_PID" 2>/dev/null || true
  fi
}
trap cleanup EXIT

PORT=$PORT node server.js >/dev/null 2>&1 &
SERVER_PID=$!
for _ in $(seq 1 30); do
  curl -sf "$BASE/api/personal-os/health" >/dev/null 2>&1 && break
  sleep 0.5
done

check() {
  local label="$1"
  shift
  echo -n "[trend] ${label} ... "
  if "$@" >/tmp/aegisflow-trend.out 2>&1; then
    echo "PASS"
    PASS=$((PASS + 1))
  else
    echo "FAIL"
    cat /tmp/aegisflow-trend.out
    FAIL=$((FAIL + 1))
  fi
}

check "TrendShift dry-run writes inbox" bash -lc "
  curl -sf -X POST '$BASE/api/bot/trend/run' -H 'Content-Type: application/json' -d '{\"source\":\"trendshift\",\"dryRun\":true}' |
  grep -q 'trendshift'
"

check "trend latest endpoint returns items" bash -lc "curl -sf '$BASE/api/bot/trend/latest' | grep -q 'github-trending-repositories'"

echo ""
echo "verify_trend_sources: PASS=$PASS FAIL=$FAIL"
[ "$FAIL" -eq 0 ] || exit 1
