#!/usr/bin/env bash
set -euo pipefail
# verify_personal_os_dashboard.sh — 验证 Personal OS 看板
ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
cd "$ROOT"

PASS=0
FAIL=0

check() {
  local label="$1" expected="$2"
  shift 2
  local url="$1"
  echo -n "[dashboard] ${label} ... "
  local out
  if out=$(curl -sf "$url" 2>&1); then
    if echo "$out" | grep -qF "$expected"; then
      echo "PASS"
      PASS=$((PASS + 1))
    else
      echo "FAIL (unexpected output)"
      echo "  got: $(echo "$out" | head -3)"
      FAIL=$((FAIL + 1))
    fi
  else
    echo "FAIL (command error: $out)"
    FAIL=$((FAIL + 1))
  fi
}

check_status() {
  local label="$1" expected="$2" method="$3" url="$4" body="${5:-}"
  echo -n "[dashboard] ${label} ... "
  local out
  out=$(curl -s -o /tmp/aegisflow-dashboard-check.json -w '%{http_code}' -X "$method" "$url" \
    -H 'Content-Type: application/json' \
    ${body:+-d "$body"} 2>&1) || true
  if [ "$out" = "$expected" ]; then
    echo "PASS"
    PASS=$((PASS + 1))
  else
    echo "FAIL (expected $expected, got: $out body: $(head -c 200 /tmp/aegisflow-dashboard-check.json 2>/dev/null || true))"
    FAIL=$((FAIL + 1))
  fi
}

# 查找空闲端口
PORT=4338
while lsof -i :$PORT >/dev/null 2>&1; do
  PORT=$((PORT + 1))
done
BASE="http://127.0.0.1:$PORT"

echo "[dashboard] starting server on port $PORT ..."
PORT=$PORT node server.js >/dev/null 2>&1 &
SERVER_PID=$!

# 等待服务器就绪，最多 10 秒
for i in $(seq 1 20); do
  if curl -sf "$BASE/api/personal-os/health" >/dev/null 2>&1; then
    break
  fi
  sleep 0.5
done

if ! kill -0 $SERVER_PID 2>/dev/null; then
  echo "[dashboard] server failed to start"
  FAIL=$((FAIL + 10))
  exit 1
fi

# 确认服务可用
if ! curl -sf "$BASE/api/personal-os/health" >/dev/null 2>&1; then
  echo "[dashboard] server not responding after 10s"
  kill $SERVER_PID 2>/dev/null; wait $SERVER_PID 2>/dev/null
  FAIL=$((FAIL + 10))
  exit 1
fi

check "dashboard endpoint returns ok" \
  '"ok":true' \
  "$BASE/api/personal-os/dashboard"

check "dashboard includes reading stats (cards)" \
  '"cards"' \
  "$BASE/api/personal-os/dashboard"

check "dashboard includes engineeringComponents" \
  '"engineeringComponents"' \
  "$BASE/api/personal-os/dashboard"

check "dashboard includes learning" \
  '"learning"' \
  "$BASE/api/personal-os/dashboard"

check "dashboard includes scheduler" \
  '"scheduler"' \
  "$BASE/api/personal-os/dashboard"

check "dashboard includes knowledgeBase" \
  '"knowledgeBase"' \
  "$BASE/api/personal-os/dashboard"

check "engineering-components endpoint returns ok" \
  '"ok":true' \
  "$BASE/api/personal-os/engineering-components"

check "learning summary endpoint returns ok" \
  '"ok":true' \
  "$BASE/api/personal-os/learning/summary"

check "scheduler status endpoint returns ok" \
  '"ok":true' \
  "$BASE/api/personal-os/scheduler/status"

check "knowledge recent endpoint returns ok" \
  '"ok":true' \
  "$BASE/api/personal-os/knowledge/recent"

check "diagnostics endpoint returns ok" \
  '"ok":true' \
  "$BASE/api/personal-os/diagnostics"

check "daily reading endpoint exposes delete permission" \
  '"canDeleteCards":true' \
  "$BASE/api/personal-os/daily-reading"

check_status "daily reading delete API protects README" \
  "400" \
  "DELETE" \
  "$BASE/api/personal-os/daily-reading/card" \
  '{"path":"knowledge/daily-reading/README.md"}'

check "personal-os.html is served" \
  '<!doctype html' \
  "$BASE/personal-os"

check "support agent page is served" \
  '<!doctype html' \
  "$BASE/personal-os/support-agent"

if grep -q 'support-agent-panel' "$ROOT/public/personal-os.html" && grep -q 'support-agent/chat' "$ROOT/public/personal-os.js"; then
  echo "[dashboard] support agent UI wired ... PASS"
  PASS=$((PASS + 1))
else
  echo "[dashboard] support agent UI wired ... FAIL"
  FAIL=$((FAIL + 1))
fi

# 关闭服务器
kill $SERVER_PID 2>/dev/null
wait $SERVER_PID 2>/dev/null || true

echo ""
echo "verify_personal_os_dashboard: PASS=$PASS FAIL=$FAIL"
[ "$FAIL" -eq 0 ] || exit 1
