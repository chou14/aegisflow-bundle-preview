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
EVENT_ID="bot_evt_acceptance_wechat_$(date +%s)"
DAY="$(date -u +%F)"
PENDING_FILE="knowledge/inbox/pending/${DAY}.jsonl"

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
  echo -n "[wechat] ${label} ... "
  if "$@" >/tmp/aegisflow-wechat.out 2>&1; then
    echo "PASS"
    PASS=$((PASS + 1))
  else
    echo "FAIL"
    cat /tmp/aegisflow-wechat.out
    FAIL=$((FAIL + 1))
  fi
}

check "wechat inbox defaults pending" bash -lc "
  curl -sf -X POST '$BASE/api/bot/inbox' -H 'Content-Type: application/json' -d '{
    \"platform\":\"wechat\",
    \"channelId\":\"builder\",
    \"messageId\":\"$EVENT_ID\",
    \"sender\":{\"id\":\"tester\",\"name\":\"acceptance\"},
    \"raw\":{\"text\":\"@机器人 https://github.com/volcengine/OpenViking 先收集\",\"timestamp\":\"$(date -u +%Y-%m-%dT%H:%M:%SZ)\"}
  }' | grep -q '\"status\":\"pending\"'
"

check "pending file contains publish false" bash -lc "test -f '$PENDING_FILE' && grep -q '$EVENT_ID' '$PENDING_FILE' && grep -q 'publish\":false' '$PENDING_FILE'"

echo ""
echo "verify_wechat_pending: PASS=$PASS FAIL=$FAIL"
[ "$FAIL" -eq 0 ] || exit 1
