#!/usr/bin/env bash
set -euo pipefail
# 验证 Founder Learning Engine 目录结构

PROJECT_ROOT="${1:-$PWD}"
FAIL=0

echo "=== 验证 Founder Learning Engine 结构 ==="

check_dir() {
  if [[ -d "$1" ]]; then
    echo "  ✓ $2"
  else
    mkdir -p "$1" && echo "  ✓ $2 (已创建)" || { echo "  ✗ $2 创建失败"; FAIL=1; }
  fi
}

BASE="${PROJECT_ROOT}/knowledge/founder-learning"
check_dir "${BASE}/sources/books" "sources/books"
check_dir "${BASE}/sources/courses" "sources/courses"
check_dir "${BASE}/sources/pdfs" "sources/pdfs"
check_dir "${BASE}/sources/official-docs" "sources/official-docs"
check_dir "${BASE}/cards" "cards"
check_dir "${BASE}/lessons" "lessons"
check_dir "${BASE}/progress" "progress"
check_dir "${BASE}/feynman" "feynman"
check_dir "${BASE}/practice-tasks" "practice-tasks"
check_dir "${BASE}/product" "product"
check_dir "${BASE}/data-engineering" "data-engineering"
check_dir "${BASE}/device-api" "device-api"
check_dir "${BASE}/ai-agent-retrieval" "ai-agent-retrieval"
check_dir "${BASE}/legal-privacy" "legal-privacy"

check_dir "${PROJECT_ROOT}/scripts/founder-learning" "scripts/founder-learning"

# 验证页面路由
HTML="${PROJECT_ROOT}/public/personal-os.html"
if grep -q 'founder-learning' "${HTML}"; then
  echo "  ✓ HTML 含 Founder Learning 导航"
else
  echo "  ✗ HTML 缺少 Founder Learning 导航"
  FAIL=1
fi

echo ""
if [[ $FAIL -eq 0 ]]; then
  echo "Founder Learning Engine 结构验证通过。"
else
  echo "存在失败项。"
  exit 1
fi
