#!/usr/bin/env bash
set -euo pipefail
# 验证任务书 §6 要求的目录结构已创建

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
FAIL=0

echo "=== 验证目录标准化（P0-4）==="

check_dir() {
  local path="$1"
  local label="$2"
  if [[ -d "${ROOT}/${path}" ]]; then
    echo "  ✓ ${label}"
  else
    echo "  ✗ ${label} 缺失（需创建 ${path}）"
    FAIL=1
  fi
}

# §6 knowledge 子目录
check_dir "knowledge/index" "knowledge/index/"
check_dir "knowledge/engineering-components" "knowledge/engineering-components/"

# §6 runtime 子目录
check_dir "runtime/logs" "runtime/logs/"
check_dir "runtime/errors" "runtime/errors/"
check_dir "runtime/jobs" "runtime/jobs/"
check_dir "runtime/botops" "runtime/botops/"
check_dir "runtime/publish" "runtime/publish/"
check_dir "runtime/backups" "runtime/backups/"

# §6 public-site 子目录
check_dir "public-site/quartz" "public-site/quartz/"
check_dir "public-site/content" "public-site/content/"
check_dir "public-site/dist" "public-site/dist/"

echo ""
if [[ $FAIL -eq 0 ]]; then
  echo "目录标准化验证通过。"
else
  echo "存在缺失目录，请按 §6 创建。"
  exit 1
fi
