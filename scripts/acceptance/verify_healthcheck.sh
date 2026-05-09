#!/usr/bin/env bash
set -euo pipefail
# 验证 /healthz 和系统状态接口

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
BASE_URL="${BASE_URL:-http://localhost:4338}"
CURL_MAX_TIME="${CURL_MAX_TIME:-5}"
SERVER_PID=""
FAIL=0

echo "=== 验证健康检查接口 ==="

cleanup() {
  if [[ -n "$SERVER_PID" ]]; then
    kill "$SERVER_PID" 2>/dev/null || true
    wait "$SERVER_PID" 2>/dev/null || true
  fi
}
trap cleanup EXIT

curl_code() {
  local code
  code=$(curl --max-time "$CURL_MAX_TIME" -s -o /dev/null -w '%{http_code}' "$1" 2>/dev/null || true)
  echo "${code:-000}"
}

if [[ -z "${BASE_URL_OVERRIDE:-}" && "${BASE_URL}" == "http://localhost:4338" ]]; then
  initial_code="$(curl_code "${BASE_URL}/healthz")"
  if [[ "$initial_code" != "200" ]]; then
    PORT=4338
    while lsof -i ":$PORT" >/dev/null 2>&1; do PORT=$((PORT + 1)); done
    BASE_URL="http://127.0.0.1:$PORT"
    echo "默认 4338 不可用（${initial_code}），启动临时 server: ${BASE_URL}"
    (cd "$ROOT" && PORT="$PORT" node server.js >/tmp/aegisflow-healthcheck-server.log 2>&1) &
    SERVER_PID=$!
    for _ in $(seq 1 30); do
      [[ "$(curl_code "${BASE_URL}/healthz")" == "200" ]] && break
      sleep 0.5
    done
  fi
fi

check() {
  local url="$1"
  local name="$2"
  local expect="${3:-200}"
  local code
  code=$(curl_code "${url}")
  if [[ "$code" == "$expect" ]]; then
    echo "  ✓ ${name}: ${code}"
  else
    echo "  ✗ ${name}: 预期 ${expect}，实际 ${code}"
    FAIL=1
  fi
}

check "${BASE_URL}/healthz" "/healthz"
check "${BASE_URL}/api/system/status" "/api/system/status"
check "${BASE_URL}/api/system/deployment" "/api/system/deployment"
check "${BASE_URL}/api/system/scheduler" "/api/system/scheduler"

# 验证 /healthz 返回内容
HEALTH=$(curl --max-time "$CURL_MAX_TIME" -s "${BASE_URL}/healthz" 2>/dev/null || echo '{}')
echo ""
echo "--- /healthz 返回内容 ---"
echo "${HEALTH}" | python3 -m json.tool 2>/dev/null || echo "${HEALTH}"
echo ""

# 检查关键字段
if echo "${HEALTH}" | grep -q '"status"' && echo "${HEALTH}" | grep -q '"version"'; then
  echo "  ✓ /healthz 含 status 和 version 字段"
else
  echo "  ✗ /healthz 缺少 status 或 version 字段"
  FAIL=1
fi

echo ""
if [[ $FAIL -eq 0 ]]; then
  echo "健康检查接口验证通过。"
else
  echo "存在失败项。"
  exit 1
fi
