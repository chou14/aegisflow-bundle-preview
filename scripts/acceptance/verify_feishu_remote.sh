#!/usr/bin/env bash
set -euo pipefail
# verify_feishu_remote.sh — 验证飞书远程触发与推送能力
ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
cd "$ROOT"

PASS=0
FAIL=0

# 启动服务器
PORT=4338
while lsof -i :$PORT >/dev/null 2>&1; do
  PORT=$((PORT + 1))
done
BASE="http://127.0.0.1:$PORT"

start_server() {
  PORT=$PORT node server.js >/dev/null 2>&1 &
  SERVER_PID=$!
  for i in $(seq 1 20); do
    if curl -sf "$BASE/api/personal-os/health" >/dev/null 2>&1; then
      return 0
    fi
    sleep 0.5
  done
  return 1
}

stop_server() {
  kill $SERVER_PID 2>/dev/null
  wait $SERVER_PID 2>/dev/null || true
}

checkcmd() {
  local label="$1" expected="$2"
  shift 2
  local cmd="$1"
  echo -n "[feishu] ${label} ... "
  local out
  if out=$(eval "$cmd" 2>&1); then
    if [ -z "$expected" ] || echo "$out" | grep -qF "$expected"; then
      echo "PASS"
      PASS=$((PASS + 1))
    else
      echo "FAIL (missing expected: $expected)"
      echo "  got: $(echo "$out" | head -3)"
      FAIL=$((FAIL + 1))
    fi
  else
    echo "FAIL (command error: $out)"
    FAIL=$((FAIL + 1))
  fi
}

checkfile() {
  local label="$1" path="$2"
  echo -n "[feishu] ${label} ... "
  if [ -f "$path" ]; then
    echo "PASS"
    PASS=$((PASS + 1))
  else
    echo "FAIL (missing: $path)"
    FAIL=$((FAIL + 1))
  fi
}

# 文件级检查（不需要服务器）
checkfile "feishu push script exists" "scripts/daily-reading/push-feishu.js"

checkcmd "feishu daily reading script is runnable" \
  "" \
  "node scripts/daily-reading/run-daily-reading.js --help 2>&1 | head -1"

checkcmd "server.js has feishu handler" \
  "handleFeishuTextInput" \
  "grep -q 'handleFeishuTextInput' server.js && echo 'handleFeishuTextInput'"

checkcmd "server.js has feishu verify function" \
  "verifyFeishuRequest" \
  "grep -q 'verifyFeishuRequest' server.js && echo 'verifyFeishuRequest'"

# 启动服务器进行 API 级检查
echo "[feishu] starting server on port $PORT ..."
if ! start_server; then
  echo "[feishu] server failed to start, API checks will fail"
  FAIL=$((FAIL + 4))
  exit 1
fi

checkcmd "feishu status API returns ok" \
  '"ok":true' \
  "curl -sf $BASE/api/personal-os/feishu/status"

checkcmd "feishu status includes inbound path" \
  'inboundPath' \
  "curl -sf $BASE/api/personal-os/feishu/status"

checkcmd "feishu events endpoint exists (POST)" \
  '"challenge"' \
  "curl -sf -X POST $BASE/api/feishu/events -H 'Content-Type: application/json' -d '{\"challenge\":\"test\"}'"

checkcmd "dashboard includes feishu status info" \
  'feishu' \
  "curl -sf $BASE/api/personal-os/dashboard"

stop_server

echo ""
echo "verify_feishu_remote: PASS=$PASS FAIL=$FAIL"
[ "$FAIL" -eq 0 ] || exit 1
