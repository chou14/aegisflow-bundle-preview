#!/usr/bin/env bash
set -euo pipefail
# 验证 Knowledge Integration Engine

PROJECT_ROOT="${1:-$PWD}"
FAIL=0

echo "=== 验证 Knowledge Integration Engine ==="

PACKAGE_DIR="${PROJECT_ROOT}/packages/knowledge-integration"
check_file() {
  if [[ -f "$1" ]]; then
    echo "  ✓ $2"
  else
    echo "  ✗ $2 缺失"
    FAIL=1
  fi
}

check_file "${PACKAGE_DIR}/index.js" "index.js"
check_file "${PACKAGE_DIR}/classify-card.js" "classify-card.js"
check_file "${PACKAGE_DIR}/update-component-index.js" "update-component-index.js"
check_file "${PACKAGE_DIR}/update-concept-pages.js" "update-concept-pages.js"
check_file "${PACKAGE_DIR}/update-moc.js" "update-moc.js"
check_file "${PACKAGE_DIR}/update-backlinks.js" "update-backlinks.js"
check_file "${PACKAGE_DIR}/generate-integration-report.js" "generate-integration-report.js"

check_file "${PROJECT_ROOT}/policies/knowledge_integration_policy.yaml" "knowledge_integration_policy.yaml"

# 验证目录
check_dir() {
  if [[ -d "$1" ]]; then
    echo "  ✓ $2"
  else
    mkdir -p "$1" && echo "  ✓ $2 (已创建)" || { echo "  ✗ $2 创建失败"; FAIL=1; }
  fi
}

check_dir "${PROJECT_ROOT}/knowledge/concepts" "knowledge/concepts"
check_dir "${PROJECT_ROOT}/knowledge/integration-reports" "knowledge/integration-reports"
check_dir "${PROJECT_ROOT}/knowledge/maps" "knowledge/maps"
check_dir "${PROJECT_ROOT}/knowledge/backups" "knowledge/backups"

# 验证 Node 模块加载
if command -v node &>/dev/null; then
  NODE_OUT=$(node -e "
    try {
      const { KnowledgeIntegrationEngine } = require('${PACKAGE_DIR}/index.js');
      const engine = new KnowledgeIntegrationEngine({ root: '${PROJECT_ROOT}' });
      console.log('OK');
    } catch(e) {
      console.log('FAIL:' + e.message);
    }
  " 2>&1 || echo "FAIL: node error")
  if echo "${NODE_OUT}" | grep -q "^OK"; then
    echo "  ✓ KnowledgeIntegrationEngine 可加载"
  else
    echo "  ✗ KnowledgeIntegrationEngine 加载失败: ${NODE_OUT}"
    FAIL=1
  fi
fi

echo ""
if [[ $FAIL -eq 0 ]]; then
  echo "Knowledge Integration Engine 验证通过。"
else
  echo "存在失败项。"
  exit 1
fi
