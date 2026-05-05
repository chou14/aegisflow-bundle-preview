#!/usr/bin/env bash
set -euo pipefail
# 验证 Dark Mode

PROJECT_ROOT="${1:-$PWD}"
FAIL=0

echo "=== 验证 Dark Mode ==="

# 验证 localStorage 持久化逻辑
JS_FILE="${PROJECT_ROOT}/public/js/theme-manager.js"
if grep -q 'localStorage' "${JS_FILE}"; then
  echo "  ✓ theme-manager.js 使用 localStorage 持久化"
else
  echo "  ✗ theme-manager.js 未使用 localStorage"
  FAIL=1
fi

if grep -q 'prefers-color-scheme' "${JS_FILE}"; then
  echo "  ✓ theme-manager.js 检测系统主题偏好"
else
  echo "  ✗ theme-manager.js 未检测系统主题偏好"
  FAIL=1
fi

# 验证 Mermaid 深色主题
MERMAID_JS="${PROJECT_ROOT}/public/js/mermaid-renderer.js"
if grep -q 'theme' "${MERMAID_JS}"; then
  echo "  ✓ mermaid-renderer.js 含主题切换逻辑"
else
  echo "  ✗ mermaid-renderer.js 缺少主题切换"
  FAIL=1
fi

# 验证 CSS 深色变量
CSS="${PROJECT_ROOT}/public/css/themes.css"
if grep -q '\[data-theme="dark"\]' "${CSS}"; then
  echo "  ✓ themes.css 含深色主题变量"
else
  echo "  ✗ themes.css 缺少深色主题"
  FAIL=1
fi

# 验证代码块深色
if grep -q 'code-bg' "${CSS}"; then
  echo "  ✓ 代码块颜色变量存在"
else
  echo "  ✗ 缺少代码块颜色变量"
  FAIL=1
fi

echo ""
if [[ $FAIL -eq 0 ]]; then
  echo "Dark Mode 验证通过。"
else
  echo "存在失败项。"
  exit 1
fi
