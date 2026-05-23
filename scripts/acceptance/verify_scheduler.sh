#!/usr/bin/env bash
set -euo pipefail
# verify_scheduler.sh — 验证定时调度器可用性
ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
cd "$ROOT"

PASS=0
FAIL=0

checkfile() {
  local label="$1" path="$2"
  echo -n "[scheduler] ${label} ... "
  if [ -f "$path" ]; then
    echo "PASS"
    PASS=$((PASS + 1))
  else
    echo "FAIL (missing: $path)"
    FAIL=$((FAIL + 1))
  fi
}

checkcmd() {
  local label="$1"
  shift 1
  local cmd="$1"
  echo -n "[scheduler] ${label} ... "
  if eval "$cmd" 2>/dev/null; then
    echo "PASS"
    PASS=$((PASS + 1))
  else
    echo "FAIL"
    FAIL=$((FAIL + 1))
  fi
}

checkfile "run-once.js exists" "scripts/scheduler/run-once.js"
checkcmd "run-once.js is node-parseable" "node -c scripts/scheduler/run-once.js"
checkfile "install-launchd-macos.sh exists" "scripts/scheduler/install-launchd-macos.sh"
checkfile "install-cron.sh exists" "scripts/scheduler/install-cron.sh"
checkfile "install-systemd.sh exists" "scripts/scheduler/install-systemd.sh"
checkcmd "runtime/logs/scheduler dir exists or can be created" "mkdir -p runtime/logs/scheduler && test -d runtime/logs/scheduler"

# 启动服务器进行 API 检查
PORT=4338
while lsof -i :$PORT >/dev/null 2>&1; do
  PORT=$((PORT + 1))
done
BASE="http://127.0.0.1:$PORT"

echo "[scheduler] starting server on port $PORT ..."
PORT=$PORT node server.js >/dev/null 2>&1 &
SERVER_PID=$!
for i in $(seq 1 20); do
  if curl -sf "$BASE/api/personal-os/health" >/dev/null 2>&1; then
    break
  fi
  sleep 0.5
done

if ! kill -0 $SERVER_PID 2>/dev/null; then
  echo "[scheduler] server failed to start, API check will fail"
  FAIL=$((FAIL + 1))
else
  echo -n "[scheduler] scheduler status API returns ok ... "
  if curl -sf "$BASE/api/personal-os/scheduler/status" 2>/dev/null | grep -qF '"ok":true'; then
    echo "PASS"
    PASS=$((PASS + 1))
  else
    echo "FAIL"
    FAIL=$((FAIL + 1))
  fi
fi

kill $SERVER_PID 2>/dev/null
wait $SERVER_PID 2>/dev/null || true

echo ""
echo "verify_scheduler: PASS=$PASS FAIL=$FAIL"
[ "$FAIL" -eq 0 ] || exit 1
