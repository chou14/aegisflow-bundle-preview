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
  echo -n "[bot-command] ${label} ... "
  if "$@" >/tmp/aegisflow-bot-command.out 2>&1; then
    echo "PASS"
    PASS=$((PASS + 1))
  else
    echo "FAIL"
    cat /tmp/aegisflow-bot-command.out
    FAIL=$((FAIL + 1))
  fi
}

check "repo command routes to decomposition queue" bash -lc "
  curl -sf -X POST '$BASE/api/bot/command' -H 'Content-Type: application/json' -d '{\"raw\":\"/repo https://github.com/volcengine/OpenViking\",\"dryRun\":true,\"platform\":\"feishu\"}' |
  grep -q 'engineering_decomposition'
"

check "telegram bot-suffixed repo command routes" bash -lc "
  curl -sf -X POST '$BASE/api/bot/command' -H 'Content-Type: application/json' -d '{\"raw\":\"/repo@KnowledgeShareBot https://github.com/volcengine/OpenViking\",\"dryRun\":true,\"platform\":\"platformmetadata(name='\"'\"'telegram'\"'\"', id='\"'\"'bot'\"'\"')\"}' |
  grep -q 'engineering_decomposition'
"

check "bot chat returns accepted for async outbox reply" bash -lc "
  curl -sf -X POST '$BASE/api/bot/chat' -H 'Content-Type: application/json' -d '{\"text\":\"hello\",\"platform\":\"platformmetadata(name='\"'\"'telegram'\"'\"', id='\"'\"'bot'\"'\"')\",\"profile\":\"deepseek-v4-pro\"}' |
  grep -q '\"mode\":\"accepted\"'
"

check "status command returns BotOps status" bash -lc "
  curl -sf -X POST '$BASE/api/bot/command' -H 'Content-Type: application/json' -d '{\"raw\":\"/status\",\"dryRun\":true,\"platform\":\"feishu\"}' |
  grep -q 'todayMessages'
"

check "command log API returns commands" bash -lc "curl -sf '$BASE/api/personal-os/botops/commands' | grep -q '\"commands\"'"

echo ""
echo "verify_bot_commands: PASS=$PASS FAIL=$FAIL"
[ "$FAIL" -eq 0 ] || exit 1
