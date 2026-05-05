#!/usr/bin/env bash
set -euo pipefail
# 验证 /healthz 和系统状态接口

BASE_URL="${BASE_URL:-http://localhost:4338}"
FAIL=0

echo "=== 验证健康检查接口 ==="

check() {
  local url="$1"
  local name="$2"
  local expect="${3:-200}"
  local code
  code=$(curl -s -o /dev/null -w '%{http_code}' "${url}" 2>/dev/null || echo "000")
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
HEALTH=$(curl -s "${BASE_URL}/healthz" 2>/dev/null || echo '{}')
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
