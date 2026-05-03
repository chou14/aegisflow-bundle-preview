#!/usr/bin/env bash
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/../.." && pwd)"
REPORT="${ROOT}/artifacts/acceptance/visualization-public-publish-report.md"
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

echo "=== Visualization Public Publish Acceptance ===\n"

# 1. 发布脚本存在
echo "--- 发布脚本 ---"

if [ -f "$ROOT/scripts/publish/render-public-diagrams.js" ]; then
  check "render-public-diagrams.js 存在" PASS
else
  check "render-public-diagrams.js 存在" FAIL
fi

if [ -f "$ROOT/scripts/publish/verify-public-diagrams.sh" ]; then
  check "verify-public-diagrams.sh 存在" PASS
else
  check "verify-public-diagrams.sh 存在" FAIL
fi

# 2. 发布策略检查
echo "--- 发布策略 ---"

if [ -f "$ROOT/policies/publishing_policy.yaml" ]; then
  if grep -q "default_publish: false" "$ROOT/policies/publishing_policy.yaml"; then
    check "default_publish 为 false" PASS
  else
    check "default_publish 为 false" FAIL
  fi
fi

if [ -f "$ROOT/policies/visualization_policy.yaml" ]; then
  if grep -q "default_publish: false" "$ROOT/policies/visualization_policy.yaml"; then
    check "visualization default_publish 为 false" PASS
  else
    check "visualization default_publish 为 false" FAIL
  fi
fi

# 3. 渲染脚本可解析
echo "--- 脚本可解析 ---"

RENDER_OUTPUT=$(node -e "
try {
  require('${ROOT}/scripts/publish/render-public-diagrams.js');
  console.log('OK');
} catch(e) {
  console.log('FAIL:' + e.message.slice(0,200));
}
" 2>&1) || true
if echo "$RENDER_OUTPUT" | grep -q "OK"; then
  check "render-public-diagrams.js 可加载" PASS
else
  check "render-public-diagrams.js 可加载" FAIL "$RENDER_OUTPUT"
fi

# --- 报告 ---
TOTAL=$((PASS + FAIL))

cat > "$REPORT" <<EOF
# Visualization Public Publish — Acceptance Report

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
