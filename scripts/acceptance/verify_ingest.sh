#!/usr/bin/env bash
set -euo pipefail
# verify_ingest.sh — 验证 URL 一键拆解
ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
cd "$ROOT"

PASS=0
FAIL=0

checkcmd() {
  local label="$1" expected="$2"
  shift 2
  local cmd="$1"
  echo -n "[ingest] ${label} ... "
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

checkcmd "ingest script exists" \
  "" \
  "test -f scripts/ingest/run-ingest.js && echo 'exists'"

checkcmd "ingest script is node-parseable" \
  "" \
  "node -c scripts/ingest/run-ingest.js && echo 'ok'"

checkcmd "ingest CLI --help shows usage" \
  "" \
  "node scripts/ingest/run-ingest.js --help 2>&1 | head -1"

# 启动服务器进行 API 检查
PORT=4338
while lsof -i :$PORT >/dev/null 2>&1; do
  PORT=$((PORT + 1))
done
BASE="http://127.0.0.1:$PORT"

echo "[ingest] starting server on port $PORT ..."
PORT=$PORT node server.js >/dev/null 2>&1 &
SERVER_PID=$!
for i in $(seq 1 20); do
  if curl -sf "$BASE/api/personal-os/health" >/dev/null 2>&1; then
    break
  fi
  sleep 0.5
done

if ! kill -0 $SERVER_PID 2>/dev/null; then
  echo "[ingest] server failed to start, API check will fail"
  FAIL=$((FAIL + 1))
else
  echo -n "[ingest] ingest API endpoint validates empty url ... "
  _out=""
  _out=$(curl -s -o /dev/null -w '%{http_code}' -X POST "$BASE/api/personal-os/ingest-url" \
    -H 'Content-Type: application/json' \
    -d '{"url":""}' 2>&1)
  if [ "$_out" = "400" ]; then
    echo "PASS"
    PASS=$((PASS + 1))
  else
    _body=$(curl -s -X POST "$BASE/api/personal-os/ingest-url" \
      -H 'Content-Type: application/json' \
      -d '{"url":""}' 2>&1)
    echo "FAIL (expected 400, got: $_out body: $(echo "$_body" | head -c 200))"
    FAIL=$((FAIL + 1))
  fi
fi

kill $SERVER_PID 2>/dev/null
wait $SERVER_PID 2>/dev/null || true

echo ""
echo "verify_ingest: PASS=$PASS FAIL=$FAIL"
[ "$FAIL" -eq 0 ] || exit 1
