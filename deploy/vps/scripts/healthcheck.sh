#!/usr/bin/env bash
set -euo pipefail

# AegisFlow - 健康检查脚本
# 用法: bash healthcheck.sh

BASE_URL="${BASE_URL:-http://localhost:3000}"
FAIL=0

check() {
  local name="$1"
  local url="$2"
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

echo "=== AegisFlow 健康检查 ==="
echo "目标: ${BASE_URL}"
echo ""

check "/healthz"                  "${BASE_URL}/healthz"
check "/api/system/status"        "${BASE_URL}/api/system/status"
check "/api/system/deployment"    "${BASE_URL}/api/system/deployment"
check "/api/system/scheduler"     "${BASE_URL}/api/system/scheduler"
check "static assets"             "${BASE_URL}/personal-os"

# Docker 服务状态
echo ""
echo "--- Docker 服务 ---"
docker compose -f /opt/aegisflow-personal-os-engineering/deploy/vps/docker-compose.yml ps 2>/dev/null || echo "  无法获取 Docker 状态"

echo ""
if [[ $FAIL -eq 0 ]]; then
  echo "所有检查通过。"
else
  echo "存在失败项，请检查。"
  exit 1
fi
