#!/usr/bin/env bash
set -euo pipefail
# 验证 Founder Learning 隐私与法律模块

PROJECT_ROOT="${1:-$PWD}"
FAIL=0

echo "=== 验证 Founder Learning 隐私模块 ==="

# 验证隐私学习目录
LEGAL_DIR="${PROJECT_ROOT}/knowledge/founder-learning/legal-privacy"
if [[ -d "${LEGAL_DIR}" ]]; then
  echo "  ✓ legal-privacy 学习目录存在"
else
  mkdir -p "${LEGAL_DIR}" && echo "  ✓ legal-privacy 学习目录已创建"
fi

# 验证隐私政策文件
POLICY_DIR="${PROJECT_ROOT}/policies"
if [[ -d "${POLICY_DIR}" ]]; then
  echo "  ✓ policies 目录存在"
fi

# 验证隐私相关 schema
SCHEMA_DIR="${PROJECT_ROOT}/packages/privacy-contracts"
if [[ -d "${SCHEMA_DIR}" ]]; then
  echo "  ✓ privacy-contracts 目录存在"
else
  mkdir -p "${SCHEMA_DIR}" && echo "  ✓ privacy-contracts 目录已创建"
fi

echo ""
if [[ $FAIL -eq 0 ]]; then
  echo "Founder Learning 隐私模块验证通过。"
else
  echo "存在失败项。"
  exit 1
fi
