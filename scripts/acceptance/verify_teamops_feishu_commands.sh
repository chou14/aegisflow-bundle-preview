#!/usr/bin/env bash
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
cd "$ROOT"

PASS=0
FAIL=0

check() {
  local label="$1"
  shift
  echo -n "[teamops-feishu] ${label} ... "
  if "$@" >/tmp/aegisflow-teamops-feishu-check.log 2>&1; then
    echo "PASS"
    PASS=$((PASS + 1))
  else
    echo "FAIL"
    cat /tmp/aegisflow-teamops-feishu-check.log
    FAIL=$((FAIL + 1))
  fi
}

check "parse /team" bash -lc "node scripts/teamops/parse-feishu-command.js --text '/team tasks' | grep -q '\"domain\": \"team\"'"
check "parse /me" bash -lc "node scripts/teamops/parse-feishu-command.js --text '/me today' | grep -q '\"domain\": \"me\"'"
check "parse /learn" bash -lc "node scripts/teamops/parse-feishu-command.js --text '/learn card' | grep -q '\"domain\": \"learn\"'"
check "sidecar plan exists" test -f docs/FEISHU-SIDECAR-PLAN.md

PORT=4338
while lsof -i :$PORT >/dev/null 2>&1; do PORT=$((PORT + 1)); done
BASE="http://127.0.0.1:$PORT"
PORT=$PORT node server.js >/tmp/aegisflow-teamops-feishu-server.log 2>&1 &
SERVER_PID=$!
trap 'kill $SERVER_PID >/dev/null 2>&1 || true' EXIT
for _ in $(seq 1 30); do
  curl -sf "$BASE/api/personal-os/health" >/dev/null 2>&1 && break
  sleep 0.3
done
check "feishu status lists command domains" bash -lc "curl -sf '$BASE/api/personal-os/feishu/status' | grep -q '/team'"
check "feishu challenge still works" bash -lc "curl -sf -X POST '$BASE/api/feishu/events' -H 'Content-Type: application/json' -d '{\"challenge\":\"ok\"}' | grep -q '\"challenge\":\"ok\"'"
EVENT_ID="teamops-command-acceptance-$(date +%s%N)"
check "feishu /team command routed" bash -lc "curl -sf -X POST '$BASE/api/feishu/events' -H 'Content-Type: application/json' -H 'X-AegisFlow-Dry-Run: true' -d '{\"event\":{\"message\":{\"content\":\"{\\\"text\\\":\\\"/team tasks\\\"}\"}},\"header\":{\"event_id\":\"$EVENT_ID\"}}' | grep -q 'personal-os-command'"

kill $SERVER_PID >/dev/null 2>&1 || true
wait $SERVER_PID 2>/dev/null || true
trap - EXIT

echo "verify_teamops_feishu_commands: PASS=$PASS FAIL=$FAIL"
[ "$FAIL" -eq 0 ] || exit 1
