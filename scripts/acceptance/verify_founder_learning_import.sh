#!/usr/bin/env bash
set -euo pipefail
# 验证 Founder Learning 导入功能

PROJECT_ROOT="${1:-$PWD}"
FAIL=0

echo "=== 验证 Founder Learning 导入功能 ==="

SCRIPTS_DIR="${PROJECT_ROOT}/scripts/founder-learning"

check_file() {
  if [[ -f "$1" ]]; then
    echo "  ✓ $2"
  else
    echo "  ✗ $2 缺失"
    FAIL=1
  fi
}

check_file "${SCRIPTS_DIR}/import-source.js" "import-source.js"
check_file "${SCRIPTS_DIR}/create-learning-target.js" "create-learning-target.js"
check_file "${SCRIPTS_DIR}/extract-toc.js" "extract-toc.js"
check_file "${SCRIPTS_DIR}/generate-roadmap.js" "generate-roadmap.js"
check_file "${SCRIPTS_DIR}/generate-daily-lesson.js" "generate-daily-lesson.js"
check_file "${SCRIPTS_DIR}/generate-feynman-task.js" "generate-feynman-task.js"
check_file "${SCRIPTS_DIR}/generate-practice-task.js" "generate-practice-task.js"
check_file "${SCRIPTS_DIR}/update-progress.js" "update-progress.js"
check_file "${SCRIPTS_DIR}/weekly-review.js" "weekly-review.js"

echo ""
if [[ $FAIL -eq 0 ]]; then
  echo "Founder Learning 导入脚本验证通过。"
else
  echo "存在缺失脚本。"
  exit 1
fi
