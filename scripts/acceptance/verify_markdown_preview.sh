#!/usr/bin/env bash
set -euo pipefail
# 验证 Markdown Preview 和 Dark Mode

PROJECT_ROOT="${1:-$PWD}"
FAIL=0

echo "=== 验证 Markdown Preview + Dark Mode ==="

# 验证 CSS 文件
check_file() {
  if [[ -f "$1" ]]; then
    echo "  ✓ $2"
  else
    echo "  ✗ $2 缺失"
    FAIL=1
  fi
}

check_file "${PROJECT_ROOT}/public/css/themes.css" "themes.css"
check_file "${PROJECT_ROOT}/public/css/markdown-preview.css" "markdown-preview.css"
check_file "${PROJECT_ROOT}/public/js/theme-manager.js" "theme-manager.js"
check_file "${PROJECT_ROOT}/public/js/mermaid-renderer.js" "mermaid-renderer.js"
check_file "${PROJECT_ROOT}/public/js/markdown-preview.js" "markdown-preview.js"

# 验证 HTML 引用了这些文件
HTML="${PROJECT_ROOT}/public/personal-os.html"
if grep -q 'themes.css' "${HTML}"; then
  echo "  ✓ HTML 引用了 themes.css"
else
  echo "  ✗ HTML 未引用 themes.css"
  FAIL=1
fi
if grep -q 'markdown-preview.css' "${HTML}"; then
  echo "  ✓ HTML 引用了 markdown-preview.css"
else
  echo "  ✗ HTML 未引用 markdown-preview.css"
  FAIL=1
fi
if grep -q 'theme-manager.js' "${HTML}"; then
  echo "  ✓ HTML 引用了 theme-manager.js"
else
  echo "  ✗ HTML 未引用 theme-manager.js"
  FAIL=1
fi
if grep -q 'mermaid-renderer.js' "${HTML}"; then
  echo "  ✓ HTML 引用了 mermaid-renderer.js"
else
  echo "  ✗ HTML 未引用 mermaid-renderer.js"
  FAIL=1
fi
if grep -q 'markdown-preview.js' "${HTML}"; then
  echo "  ✓ HTML 引用了 markdown-preview.js"
else
  echo "  ✗ HTML 未引用 markdown-preview.js"
  FAIL=1
fi

JS="${PROJECT_ROOT}/public/personal-os.js"
SERVER="${PROJECT_ROOT}/server.js"
if grep -q 'card-markdown-preview' "${JS}" && grep -q 'AegisFlowMarkdown.render' "${JS}"; then
  echo "  ✓ Daily Card 正文支持一键 Markdown 预览"
else
  echo "  ✗ Daily Card 缺少 Markdown 预览切换"
  FAIL=1
fi
if grep -q '/personal-os/card' "${SERVER}" && grep -q 'daily-card' "${JS}"; then
  echo "  ✓ /personal-os/card 可打开单张卡片"
else
  echo "  ✗ /personal-os/card 单卡片路由缺失"
  FAIL=1
fi

# 验证 dark mode CSS 变量
if grep -q 'data-theme="dark"' "${PROJECT_ROOT}/public/css/themes.css"; then
  echo "  ✓ themes.css 含 data-theme=dark 变量"
else
  echo "  ✗ themes.css 缺少 data-theme=dark 变量"
  FAIL=1
fi

echo ""
if [[ $FAIL -eq 0 ]]; then
  echo "Markdown Preview + Dark Mode 验证通过。"
else
  echo "存在失败项。"
  exit 1
fi
