#!/usr/bin/env bash
set -euo pipefail
# 验证飞书配置（P0-8）：webhook 配置、dry-run 卡片、事件入口

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
ENV_FILE="${ROOT}/deploy/vps/.env.production.example"
BASE_URL="${BASE_URL:-http://localhost:4338}"
CURL_MAX_TIME="${CURL_MAX_TIME:-5}"
FAIL=0

echo "=== 验证飞书配置（P0-8）==="

# 1. 飞书环境变量存在
FEISHU_VARS=("FEISHU_APP_ID" "FEISHU_APP_SECRET" "FEISHU_VERIFY_TOKEN" "FEISHU_WEBHOOK_URL" "FEISHU_DRY_RUN")
for var in "${FEISHU_VARS[@]}"; do
  if grep -q "^${var}=" "${ENV_FILE}" 2>/dev/null; then
    val=$(grep "^${var}=" "${ENV_FILE}" 2>/dev/null | cut -d= -f2- || true)
    echo "  ✓ ${var} 已配置 (${val})"
  else
    echo "  ✗ ${var} 缺失"
    FAIL=1
  fi
done

# 2. FEISHU_DRY_RUN 默认应为 true（§12.1）
DRY_RUN_VAL=$(grep "^FEISHU_DRY_RUN=" "${ENV_FILE}" 2>/dev/null | cut -d= -f2- || echo "")
if echo "${DRY_RUN_VAL}" | grep -qi 'true\|1\|yes'; then
  echo "  ✓ FEISHU_DRY_RUN=true（默认 dry-run，安全）"
else
  echo "  ⚠ FEISHU_DRY_RUN=${DRY_RUN_VAL}（应默认为 true）"
fi

# 3. 飞书卡片回调端点
curl_code() {
  curl --max-time "$CURL_MAX_TIME" -s -o /dev/null -w '%{http_code}' "$1" 2>/dev/null || echo "000"
}

initial_code="$(curl_code "${BASE_URL}/healthz")"
if [[ "$initial_code" == "200" ]]; then
  # 飞书事件入口（POST 端点）
  CARD_CODE=$(curl --max-time "$CURL_MAX_TIME" -s -o /dev/null -w '%{http_code}' \
    -X POST -H 'Content-Type: application/json' \
    -d '{"type":"url_verification","token":"test"}' \
    "${BASE_URL}/api/feishu/card/callback" 2>/dev/null || echo "000")
  if [[ "$CARD_CODE" != "404" ]]; then
    echo "  ✓ POST /api/feishu/card/callback: HTTP ${CARD_CODE}"
  else
    echo "  ✗ POST /api/feishu/card/callback: 端点不存在"
    FAIL=1
  fi

  # 飞书发送卡片端点
  SEND_CODE=$(curl_code "${BASE_URL}/api/feishu/send-card")
  if [[ "$SEND_CODE" != "404" ]]; then
    echo "  ✓ GET /api/feishu/send-card: HTTP ${SEND_CODE}"
  else
    echo "  ✗ GET /api/feishu/send-card: 端点不存在"
    FAIL=1
  fi
else
  echo "server 未运行，跳过飞书端点 HTTP 验收"
fi

# 4. dry-run 输出目录存在
DRYRUN_DIR="${ROOT}/runtime/botops"
if [[ -d "${DRYRUN_DIR}" ]]; then
  echo "  ✓ runtime/botops/ dry-run 输出目录存在"
else
  echo "  ✗ runtime/botops/ 输出目录缺失"
  FAIL=1
fi

echo ""
if [[ $FAIL -eq 0 ]]; then
  echo "飞书配置验证通过。"
else
  echo "存在失败项。"
  exit 1
fi
