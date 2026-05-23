#!/usr/bin/env bash
set -euo pipefail
# 验证 Founder Learning 每日学习

PROJECT_ROOT="${1:-$PWD}"
FAIL=0

echo "=== 验证 Founder Learning 每日学习 ==="

# 验证 daily lesson 脚本
SCRIPT="${PROJECT_ROOT}/scripts/founder-learning/generate-daily-lesson.js"
if [[ -f "${SCRIPT}" ]]; then
  echo "  ✓ generate-daily-lesson.js 存在"
  if node -c "${SCRIPT}" 2>/dev/null; then
    echo "  ✓ generate-daily-lesson.js 语法正确"
  else
    echo "  ✗ generate-daily-lesson.js 语法错误"
    FAIL=1
  fi
fi

# 验证 lessons 目录
LESSONS_DIR="${PROJECT_ROOT}/knowledge/founder-learning/lessons"
if [[ -d "${LESSONS_DIR}" ]]; then
  echo "  ✓ lessons 目录存在"
else
  mkdir -p "${LESSONS_DIR}" && echo "  ✓ lessons 目录已创建"
fi

# 验证今日页面路由
SERVER_JS="${PROJECT_ROOT}/server.js"
if grep -q 'founder-learning/today' "${SERVER_JS}"; then
  echo "  ✓ 今日学习页面路由存在"
else
  echo "  ✗ 今日学习页面路由缺失"
  FAIL=1
fi

echo ""
if [[ $FAIL -eq 0 ]]; then
  echo "Founder Learning 每日学习验证通过。"
else
  echo "存在失败项。"
  exit 1
fi
