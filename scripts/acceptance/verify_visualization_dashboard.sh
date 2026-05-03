#!/usr/bin/env bash
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/../.." && pwd)"
REPORT="${ROOT}/artifacts/acceptance/visualization-dashboard-report.md"
mkdir -p "$(dirname "$REPORT")"

PASS=0
FAIL=0
CHECKS=()

check() {
  local name="$1" result="$2" detail="${3:-}"
  if [ "$result" = "PASS" ]; then
    PASS=$((PASS + 1))
    CHECKS+=("| $name | ✅ PASS | $detail |")
  else
    FAIL=$((FAIL + 1))
    CHECKS+=("| $name | ❌ FAIL | $detail |")
  fi
}

echo "=== Visualization Dashboard Acceptance ===\n"

# 1. Server 导入 visualization 模块
echo "--- Server 集成 ---"

if grep -q "require.*visualization" "$ROOT/server.js" 2>/dev/null; then
  check "server.js 引入 visualization 模块" PASS
else
  check "server.js 引入 visualization 模块" FAIL "检查 require 语句"
fi

# 2. API 路由存在
echo "--- API 路由 ---"

for route in "/api/visualization/render" "/api/visualization/validate" "/api/visualization/render-batch" "/api/visualization/artifacts" "/api/visualization/list"; do
  if grep -q "$route" "$ROOT/server.js" 2>/dev/null; then
    check "路由 $route 存在" PASS
  else
    check "路由 $route 存在" FAIL
  fi
done

# 3. 页面路由存在
echo "--- 页面路由 ---"

if grep -q "/personal-os/visualization" "$ROOT/server.js" 2>/dev/null; then
  check "/personal-os/visualization 路由存在" PASS
else
  check "/personal-os/visualization 路由存在" FAIL
fi

# 4. 前端页面存在（嵌入 personal-os.html 或独立文件）
echo "--- 前端页面 ---"

VIS_PAGE="$ROOT/public/personal-os.html"
if [ -f "$VIS_PAGE" ]; then
  if grep -q "visualization-panel" "$VIS_PAGE"; then
    check "personal-os.html 包含 visualization 面板" PASS
  else
    check "personal-os.html 包含 visualization 面板" FAIL
  fi
else
  check "personal-os.html 存在" FAIL "文件缺失"
fi

# 5. navigation tab 存在
echo "--- 导航标签 ---"

POS_HTML="$ROOT/public/personal-os.html"
if [ -f "$POS_HTML" ]; then
  if grep -q "visualization" "$POS_HTML"; then
    check "导航包含 visualization" PASS
  else
    check "导航包含 visualization" FAIL
  fi
else
  check "personal-os.html 存在" FAIL "文件缺失"
fi

# --- 报告 ---
TOTAL=$((PASS + FAIL))

cat > "$REPORT" <<EOF
# Visualization Dashboard — Acceptance Report

**时间**：$(date -Iseconds)
**结果**：${PASS}/${TOTAL} 通过

| 检查项 | 结果 | 详情 |
|---|---|---|
EOF

for check_line in "${CHECKS[@]}"; do
  echo "$check_line" >> "$REPORT"
done

cat >> "$REPORT" <<EOF

## 总结

- **通过**：${PASS}/${TOTAL}
- **失败**：${FAIL}/${TOTAL}
- **整体结果**：$([ "$FAIL" -eq 0 ] && echo "PASS" || echo "PARTIAL")
EOF

echo "\n=== Acceptance Complete: ${PASS}/${TOTAL} PASSED ==="
echo "Report: $REPORT"

if [ "$FAIL" -gt 0 ]; then
  echo "Some checks FAILED."
  exit 1
fi
