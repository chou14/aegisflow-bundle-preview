#!/usr/bin/env bash
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/../.." && pwd)"
REPORT="${ROOT}/artifacts/acceptance/visualization-mermaid-report.md"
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

echo "=== Visualization Mermaid Acceptance ===\n"

# 1. 模块存在性
echo "--- 模块存在性 ---"

if [ -f "$ROOT/packages/visualization-core/diagram-types.js" ]; then
  check "diagram-types.js 存在" PASS
else
  check "diagram-types.js 存在" FAIL
fi

if [ -f "$ROOT/packages/visualization-core/renderer-router.js" ]; then
  check "renderer-router.js 存在" PASS
else
  check "renderer-router.js 存在" FAIL
fi

if [ -f "$ROOT/apps/worker-visualization/index.js" ]; then
  check "worker-visualization/index.js 存在" PASS
else
  check "worker-visualization/index.js 存在" FAIL
fi

if [ -f "$ROOT/policies/visualization_policy.yaml" ]; then
  check "visualization_policy.yaml 存在" PASS
else
  check "visualization_policy.yaml 存在" FAIL
fi

# 2. 脚本可加载
echo "--- 脚本可加载 ---"

DIAGRAM_TYPES_OUTPUT=$(node -e "
try {
  const m = require('${ROOT}/packages/visualization-core/diagram-types');
  console.log('OK:' + m.SUPPORTED_ENGINES.join(','));
} catch(e) {
  console.log('FAIL:' + e.message.slice(0,200));
}
" 2>&1) || true
if echo "$DIAGRAM_TYPES_OUTPUT" | grep -q "OK"; then
  check "diagram-types.js 可加载" PASS
else
  check "diagram-types.js 可加载" FAIL "$DIAGRAM_TYPES_OUTPUT"
fi

RENDER_ROUTER_OUTPUT=$(node -e "
try {
  const m = require('${ROOT}/packages/visualization-core/renderer-router');
  console.log('OK:' + (typeof m.renderDiagram) + ',' + (typeof m.validateSpec));
} catch(e) {
  console.log('FAIL:' + e.message.slice(0,200));
}
" 2>&1) || true
if echo "$RENDER_ROUTER_OUTPUT" | grep -q "OK"; then
  check "renderer-router.js 可加载" PASS
else
  check "renderer-router.js 可加载" FAIL "$RENDER_ROUTER_OUTPUT"
fi

WORKER_OUTPUT=$(node -e "
try {
  const m = require('${ROOT}/apps/worker-visualization');
  console.log('OK:' + (typeof m.render) + ',' + (typeof m.validate));
} catch(e) {
  console.log('FAIL:' + e.message.slice(0,200));
}
" 2>&1) || true
if echo "$WORKER_OUTPUT" | grep -q "OK"; then
  check "worker-visualization 可加载" PASS
else
  check "worker-visualization 可加载" FAIL "$WORKER_OUTPUT"
fi

# 3. DiagramSpec 校验
echo "--- DiagramSpec 校验 ---"

VALID_OUTPUT=$(node -e "
const w = require('${ROOT}/apps/worker-visualization');
const r = w.validate({ engine: 'mermaid', diagram_type: 'flowchart', source: 'flowchart TD\nA-->B' });
console.log(JSON.stringify(r));
" 2>&1) || true
if echo "$VALID_OUTPUT" | grep -q '"ok":true'; then
  check "有效 Mermaid Spec 校验通过" PASS
else
  check "有效 Mermaid Spec 校验通过" FAIL "$VALID_OUTPUT"
fi

INVALID_OUTPUT=$(node -e "
const w = require('${ROOT}/apps/worker-visualization');
const r = w.validate({ engine: 'unknown', diagram_type: 'flowchart', source: '' });
console.log(JSON.stringify(r));
" 2>&1) || true
if echo "$INVALID_OUTPUT" | grep -q '"ok":false'; then
  check "无效 Spec 校验失败" PASS
else
  check "无效 Spec 校验失败" FAIL "$INVALID_OUTPUT"
fi

# 4. artifacts 目录
echo "--- Artifacts 目录 ---"

if [ -d "$ROOT/artifacts/diagrams/sources" ]; then
  check "artifacts/diagrams/sources 存在" PASS
else
  check "artifacts/diagrams/sources 存在" FAIL
fi

if [ -d "$ROOT/artifacts/diagrams/svg" ]; then
  check "artifacts/diagrams/svg 存在" PASS
else
  check "artifacts/diagrams/svg 存在" FAIL
fi

if [ -d "$ROOT/artifacts/diagrams/errors" ]; then
  check "artifacts/diagrams/errors 存在" PASS
else
  check "artifacts/diagrams/errors 存在" FAIL
fi

# 5. Mermaid 语法快速检查
echo "--- Mermaid 语法检查 ---"

MERMAID_CHECK_OUTPUT=$(node -e "
const v = require('${ROOT}/apps/worker-visualization/diagram-validator');
const r = v.quickCheckMermaid('flowchart TD\nA-->B');
console.log(JSON.stringify(r));
" 2>&1) || true
if echo "$MERMAID_CHECK_OUTPUT" | grep -q '"ok":true'; then
  check "Mermaid 快速检查通过" PASS
else
  check "Mermaid 快速检查通过" FAIL "$MERMAID_CHECK_OUTPUT"
fi

MERMAID_EMPTY_OUTPUT=$(node -e "
const v = require('${ROOT}/apps/worker-visualization/diagram-validator');
const r = v.quickCheckMermaid('');
console.log(JSON.stringify(r));
" 2>&1) || true
if echo "$MERMAID_EMPTY_OUTPUT" | grep -q '"ok":false'; then
  check "空 Mermaid 源码被拒绝" PASS
else
  check "空 Mermaid 源码被拒绝" FAIL "$MERMAID_EMPTY_OUTPUT"
fi

# --- 报告 ---
TOTAL=$((PASS + FAIL))

cat > "$REPORT" <<EOF
# Visualization Mermaid — Acceptance Report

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
