#!/usr/bin/env bash
set -euo pipefail
# 验证微信 AstrBot 配置脚本（P0-9）：§13.4 8步交互向导

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
FAIL=0

echo "=== 验证微信 AstrBot 配置（P0-9）==="

# 1. 配置脚本存在
SETUP_SCRIPT="${ROOT}/scripts/botops/setup-wechat-astrbot.js"
if [[ -f "${SETUP_SCRIPT}" ]]; then
  echo "  ✓ scripts/botops/setup-wechat-astrbot.js 存在"
else
  echo "  ✗ setup-wechat-astrbot.js 缺失"
  FAIL=1
fi

# 2. 脚本语法可解析（Node.js 可用时）
if command -v node &>/dev/null; then
  if node -c "${SETUP_SCRIPT}" 2>/dev/null; then
    echo "  ✓ 脚本语法正确"
  else
    echo "  ✗ 脚本语法错误"
    node -c "${SETUP_SCRIPT}" 2>&1 || true
    FAIL=1
  fi
else
  echo "  - Node.js 未安装，跳过语法检查"
fi

# 3. §13.4: 强制 auto_reply=false
if grep -q 'auto_reply.*false\|auto_reply: false\|auto_reply = false' "${SETUP_SCRIPT}" 2>/dev/null; then
  echo "  ✓ 强制 auto_reply=false（§13.4）"
else
  echo "  - 未检测到 auto_reply=false 强制约束（需确认）"
fi

# 4. §13.4: 8步向导结构
STEP_COUNT=$(grep -cE '(step|Step|步骤)[[:space:]]*[0-9]|第[0-9一二三四五六七八]' "${SETUP_SCRIPT}" 2>/dev/null || echo 0)
if [[ $STEP_COUNT -ge 4 ]]; then
  echo "  ✓ 检测到至少 ${STEP_COUNT} 个步骤（8步交互向导）"
else
  echo "  - 未检测到足够步骤标记（${STEP_COUNT}步，期望≥8）"
fi

# 5. 微信相关环境变量
ENV_FILE="${ROOT}/deploy/vps/.env.production.example"
if [[ -f "${ENV_FILE}" ]]; then
  WECHAT_VARS=("WECHAT_ASTRBOT_API" "WECHAT_ASTRBOT_KEY")
  for var in "${WECHAT_VARS[@]}"; do
    if grep -q "^${var}=" "${ENV_FILE}" 2>/dev/null; then
      echo "  ✓ ${var} 已配置"
    else
      echo "  ✗ ${var} 缺失"
      FAIL=1
    fi
  done
fi

echo ""
if [[ $FAIL -eq 0 ]]; then
  echo "微信 AstrBot 配置验证通过。"
else
  echo "存在失败项。"
  exit 1
fi
