#!/usr/bin/env bash
set -euo pipefail
# 验证 .env.production.example 包含任务书 §7.3 要求的全部变量

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
ENV_FILE="${ROOT}/deploy/vps/.env.production.example"
FAIL=0

echo "=== 验证环境变量模板 ==="

if [[ ! -f "${ENV_FILE}" ]]; then
  echo "  ✗ .env.production.example 缺失"
  exit 1
fi

echo "  ✓ .env.production.example 存在"

# §7.3 必需变量清单
REQUIRED_VARS=(
  "APP_DOMAIN="
  "BLOG_DOMAIN="
  "GIT_DOMAIN="
  "BOT_DOMAIN="
  "KNOWLEDGE_ROOT="
  "RUNTIME_ROOT="
  "NODE_ENV="
  "PORT="
  "AEGISFLOW_LLM_ENDPOINT="
  "AEGISFLOW_LLM_KEY="
  "PUBLISH_REVIEW_REQUIRED="
  "PUBLISH_SENSITIVE_SCAN_REQUIRED="
  "FEISHU_APP_ID="
  "FEISHU_APP_SECRET="
  "FEISHU_VERIFY_TOKEN="
  "FEISHU_WEBHOOK_URL="
  "FEISHU_DRY_RUN="
  "WECHAT_ASTRBOT_API="
  "WECHAT_ASTRBOT_KEY="
)

for var in "${REQUIRED_VARS[@]}"; do
  if grep -q "^${var}" "${ENV_FILE}" 2>/dev/null; then
    echo "  ✓ ${var%%=*}"
  else
    echo "  ✗ ${var%%=*} 缺失（§7.3）"
    FAIL=1
  fi
done

# 额外检查：敏感 key 应为占位符而非真实值
SENSITIVE_KEYS=("AEGISFLOW_LLM_KEY" "FEISHU_APP_SECRET" "FEISHU_VERIFY_TOKEN" "WECHAT_ASTRBOT_KEY")
for key in "${SENSITIVE_KEYS[@]}"; do
  val=$(grep "^${key}=" "${ENV_FILE}" 2>/dev/null | cut -d= -f2- || true)
  if echo "${val}" | grep -qiE '(your-|changeme|placeholder|xxxx|your_)'; then
    echo "  ✓ ${key} 为占位符（安全）"
  elif [[ -z "${val}" ]]; then
    echo "  - ${key} 为空（可接受）"
  else
    echo "  ⚠ ${key} 可能含真实密钥，请确认是否泄露（§1.3 安全约束）"
  fi
done

echo ""
if [[ $FAIL -eq 0 ]]; then
  echo "环境变量模板验证通过。"
else
  echo "存在缺失变量，请补全。"
  exit 1
fi
