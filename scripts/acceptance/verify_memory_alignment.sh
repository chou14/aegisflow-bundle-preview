#!/usr/bin/env bash
set -euo pipefail
# 验证 Memory Alignment Engine

PROJECT_ROOT="${1:-$PWD}"
FAIL=0

echo "=== 验证 Memory Alignment Engine ==="

# 验证包文件
PACKAGE_DIR="${PROJECT_ROOT}/packages/memory-alignment"
check_file() {
  if [[ -f "$1" ]]; then
    echo "  ✓ $2"
  else
    echo "  ✗ $2 缺失"
    FAIL=1
  fi
}

check_file "${PACKAGE_DIR}/index.js" "index.js"
check_file "${PACKAGE_DIR}/load-memory-index.js" "load-memory-index.js"
check_file "${PACKAGE_DIR}/build-evidence-pack.js" "build-evidence-pack.js"
check_file "${PACKAGE_DIR}/compare-with-history.js" "compare-with-history.js"
check_file "${PACKAGE_DIR}/generate-delta-report.js" "generate-delta-report.js"
check_file "${PACKAGE_DIR}/update-memory-links.js" "update-memory-links.js"

# 验证 prompt 文件
check_file "${PROJECT_ROOT}/prompts/memory/compare-with-history.md" "compare-with-history.md"

# 验证目录
check_dir() {
  if [[ -d "$1" ]]; then
    echo "  ✓ $2"
  else
    mkdir -p "$1" && echo "  ✓ $2 (已创建)" || { echo "  ✗ $2 创建失败"; FAIL=1; }
  fi
}

check_dir "${PROJECT_ROOT}/knowledge/memory/index" "knowledge/memory/index"
check_dir "${PROJECT_ROOT}/knowledge/memory/deltas" "knowledge/memory/deltas"
check_dir "${PROJECT_ROOT}/knowledge/memory/conflicts" "knowledge/memory/conflicts"
check_dir "${PROJECT_ROOT}/knowledge/memory/superseded" "knowledge/memory/superseded"

# 验证 Node 模块加载
if command -v node &>/dev/null; then
  NODE_OUT=$(node -e "
    try {
      const { MemoryAlignmentEngine } = require('${PACKAGE_DIR}/index.js');
      const engine = new MemoryAlignmentEngine({ root: '${PROJECT_ROOT}' });
      console.log('OK:' + Object.keys(engine).join(','));
    } catch(e) {
      console.log('FAIL:' + e.message);
    }
  " 2>&1 || echo "FAIL: node error")
  if echo "${NODE_OUT}" | grep -q "^OK:"; then
    echo "  ✓ MemoryAlignmentEngine 可加载"
  else
    echo "  ✗ MemoryAlignmentEngine 加载失败: ${NODE_OUT}"
    FAIL=1
  fi
fi

echo ""
if [[ $FAIL -eq 0 ]]; then
  echo "Memory Alignment Engine 验证通过。"
else
  echo "存在失败项。"
  exit 1
fi
