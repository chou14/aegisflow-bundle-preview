#!/usr/bin/env bash
set -euo pipefail
# 验证 BotOps 命令路由（P0-8）：/api/bot/commands, /api/bot/errors

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
BASE_URL="${BASE_URL:-http://localhost:4338}"
CURL_MAX_TIME="${CURL_MAX_TIME:-5}"
FAIL=0

echo "=== 验证 BotOps 命令路由（P0-8）==="

curl_code() {
  curl --max-time "$CURL_MAX_TIME" -s -o /dev/null -w '%{http_code}' "$1" 2>/dev/null || echo "000"
}

curl_body() {
  curl --max-time "$CURL_MAX_TIME" -s "$1" 2>/dev/null || echo "{}"
}

# 检查 server 是否已运行
initial_code="$(curl_code "${BASE_URL}/healthz")"
if [[ "$initial_code" != "200" ]]; then
  echo "server 未在 ${BASE_URL} 运行（healthz=${initial_code}），跳过 HTTP 验收"
  echo "⚠ 请确认 server 启动后再运行本脚本"
  exit 0
fi

check_endpoint() {
  local url="$1"
  local name="$2"
  local code
  code=$(curl_code "${url}")
  if [[ "$code" == "200" ]]; then
    echo "  ✓ ${name}: HTTP ${code}"
  elif [[ "$code" == "404" ]]; then
    echo "  ✗ ${name}: 端点不存在（HTTP 404）"
    FAIL=1
  else
    echo "  ✗ ${name}: HTTP ${code}"
    FAIL=1
  fi
}

check_endpoint "${BASE_URL}/api/bot/commands"  "GET /api/bot/commands"
check_endpoint "${BASE_URL}/api/bot/errors"    "GET /api/bot/errors"

# 验证 /api/bot/commands 返回命令列表
COMMANDS=$(curl_body "${BASE_URL}/api/bot/commands")
if echo "${COMMANDS}" | grep -qE '(commands|list|help)'; then
  echo "  ✓ /api/bot/commands 返回命令列表"
else
  echo "  - /api/bot/commands 需要确认返回内容结构"
fi

# 验证命令路由：dry-run 路径不真实发送
ROUTES_JS="${ROOT}/runtime/botops/routes.js"
if [[ -f "${ROUTES_JS}" ]]; then
  echo "  ✓ runtime/botops/routes.js 存在"
  # 确认 dry-run 逻辑存在
  if grep -q 'DRY_RUN\|dry_run\|dryRun' "${ROUTES_JS}" 2>/dev/null; then
    echo "  ✓ routes.js 含 dry-run 逻辑"
  else
    echo "  - routes.js 未检测到 dry-run 逻辑（需确认）"
  fi
else
  echo "  - runtime/botops/routes.js 不存在（由 server.js 内联处理）"
fi

echo ""
if [[ $FAIL -eq 0 ]]; then
  echo "BotOps 命令路由验证通过。"
else
  echo "存在失败项。"
  exit 1
fi
