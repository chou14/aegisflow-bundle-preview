#!/usr/bin/env bash
set -euo pipefail
# 验证 Founder Learning 路线图生成

PROJECT_ROOT="${1:-$PWD}"
FAIL=0

echo "=== 验证 Founder Learning 路线图 ==="

# 验证 roadmap.js 可执行
SCRIPT="${PROJECT_ROOT}/scripts/founder-learning/generate-roadmap.js"
if [[ -f "${SCRIPT}" ]]; then
  echo "  ✓ generate-roadmap.js 存在"
  if node -c "${SCRIPT}" 2>/dev/null; then
    echo "  ✓ generate-roadmap.js 语法正确"
  else
    echo "  ✗ generate-roadmap.js 语法错误"
    FAIL=1
  fi
else
  echo "  ✗ generate-roadmap.js 缺失"
  FAIL=1
fi

# 验证产品方向模板
PRODUCT_DIR="${PROJECT_ROOT}/knowledge/founder-learning/product"
if [[ -d "${PRODUCT_DIR}" ]]; then
  echo "  ✓ product 学习目录存在"
else
  mkdir -p "${PRODUCT_DIR}" && echo "  ✓ product 学习目录已创建"
fi

echo ""
if [[ $FAIL -eq 0 ]]; then
  echo "Founder Learning 路线图验证通过。"
else
  echo "存在失败项。"
  exit 1
fi
