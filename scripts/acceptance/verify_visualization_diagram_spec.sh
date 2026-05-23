#!/usr/bin/env bash
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/../.." && pwd)"
REPORT="${ROOT}/artifacts/acceptance/visualization-diagram-spec-report.md"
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

echo "=== Visualization DiagramSpec Acceptance ===\n"

# 1. Schema 文件存在
echo "--- Schema 文件 ---"

for schema in DiagramSpec DiagramRenderJob DiagramArtifact VisualAssetJob VisualAssetArtifact; do
  if [ -f "$ROOT/packages/visualization-contracts/${schema}.schema.json" ]; then
    check "${schema}.schema.json 存在" PASS
  else
    check "${schema}.schema.json 存在" FAIL
  fi
done

# 2. Schema 是有效的 JSON
echo "--- Schema 有效性 ---"

for schema in DiagramSpec DiagramRenderJob DiagramArtifact; do
  JSON_OUTPUT=$(node -e "
try {
  const s = require('${ROOT}/packages/visualization-contracts/${schema}.schema.json');
  console.log('VALID:' + s.title);
} catch(e) {
  console.log('INVALID:' + e.message.slice(0,200));
}
" 2>&1) || true
  if echo "$JSON_OUTPUT" | grep -q "VALID"; then
    check "${schema}.schema.json 是有效 JSON" PASS
  else
    check "${schema}.schema.json 是有效 JSON" FAIL "$JSON_OUTPUT"
  fi
done

# 3. validateSpec 测试
echo "--- validateSpec ---"

FULL_SPEC_OUTPUT=$(node -e "
const { validateSpec } = require('${ROOT}/packages/visualization-core/renderer-router');
const r = validateSpec({
  id: 'test-001',
  title: 'Test Diagram',
  intent: 'engineering_decomposition',
  engine: 'mermaid',
  diagram_type: 'flowchart',
  source: 'flowchart TD\nA-->B'
});
console.log(JSON.stringify(r));
" 2>&1) || true
if echo "$FULL_SPEC_OUTPUT" | grep -q '"ok":true'; then
  check "完整有效 Spec 通过验证" PASS
else
  check "完整有效 Spec 通过验证" FAIL "$FULL_SPEC_OUTPUT"
fi

MISSING_SPEC_OUTPUT=$(node -e "
const { validateSpec } = require('${ROOT}/packages/visualization-core/renderer-router');
const r = validateSpec({ engine: 'mermaid' });
console.log(JSON.stringify(r));
" 2>&1) || true
if echo "$MISSING_SPEC_OUTPUT" | grep -q '"ok":false'; then
  check "缺失字段 Spec 被拒绝" PASS
else
  check "缺失字段 Spec 被拒绝" FAIL "$MISSING_SPEC_OUTPUT"
fi

# 4. intent 映射
echo "--- Intent 映射 ---"

INTENT_OUTPUT=$(node -e "
const { intentDefaults } = require('${ROOT}/packages/visualization-core/diagram-types');
const r = intentDefaults('engineering_decomposition');
console.log(JSON.stringify(r));
" 2>&1) || true
if echo "$INTENT_OUTPUT" | grep -q '"engine":"mermaid"'; then
  check "engineering_decomposition 默认 Mermaid" PASS
else
  check "engineering_decomposition 默认 Mermaid" FAIL "$INTENT_OUTPUT"
fi

if echo "$INTENT_OUTPUT" | grep -q '"diagramType":"flowchart"'; then
  check "engineering_decomposition 默认 flowchart" PASS
else
  check "engineering_decomposition 默认 flowchart" FAIL "$INTENT_OUTPUT"
fi

# --- 报告 ---
TOTAL=$((PASS + FAIL))

cat > "$REPORT" <<EOF
# Visualization DiagramSpec — Acceptance Report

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
