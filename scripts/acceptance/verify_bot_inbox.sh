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
EVENT_ID="bot_evt_acceptance_inbox_$(date +%s)"
DAY="$(date -u +%F)"
INBOX_FILE="knowledge/inbox/channels/feishu/${DAY}.jsonl"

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
  echo -n "[bot-inbox] ${label} ... "
  if "$@" >/tmp/aegisflow-bot-inbox.out 2>&1; then
    echo "PASS"
    PASS=$((PASS + 1))
  else
    echo "FAIL"
    cat /tmp/aegisflow-bot-inbox.out
    FAIL=$((FAIL + 1))
  fi
}

check "server ready" curl -sf "$BASE/api/personal-os/health"

check "POST /api/bot/inbox writes queued JSONL" bash -lc "
  curl -sf -X POST '$BASE/api/bot/inbox' -H 'Content-Type: application/json' -d '{
    \"platform\":\"feishu\",
    \"channelId\":\"acceptance\",
    \"messageId\":\"$EVENT_ID\",
    \"sender\":{\"id\":\"tester\",\"name\":\"acceptance\"},
    \"raw\":{\"text\":\"https://github.com/volcengine/OpenViking 这个帮我拆一下\",\"timestamp\":\"$(date -u +%Y-%m-%dT%H:%M:%SZ)\"},
    \"extracted\":{\"links\":[\"https://github.com/volcengine/OpenViking\"],\"commands\":[],\"mentionsBot\":true}
  }' | grep -q '\"status\":\"queued\"'
"

check "inbox file contains event" bash -lc "test -f '$INBOX_FILE' && grep -q '$EVENT_ID' '$INBOX_FILE' && grep -q 'publish\":false' '$INBOX_FILE'"

check "dashboard exposes botops status" bash -lc "curl -sf '$BASE/api/personal-os/botops/status' | grep -q '\"ok\":true'"

echo ""
echo "verify_bot_inbox: PASS=$PASS FAIL=$FAIL"
[ "$FAIL" -eq 0 ] || exit 1
