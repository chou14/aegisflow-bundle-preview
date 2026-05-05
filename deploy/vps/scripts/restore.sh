#!/usr/bin/env bash
set -euo pipefail

# AegisFlow - 恢复脚本
# 用法: bash restore.sh <backup-file.tar.gz>

if [[ $# -lt 1 ]]; then
  echo "用法: $0 <backup-file.tar.gz>"
  echo "可用备份:"
  ls -t /opt/backups/aegisflow/*.tar.gz 2>/dev/null || echo "无备份文件。"
  exit 1
fi

BACKUP_FILE="$1"
PROJECT_DIR="/opt/aegisflow-personal-os-engineering"

if [[ ! -f "${BACKUP_FILE}" ]]; then
  echo "备份文件不存在: ${BACKUP_FILE}"
  exit 1
fi

echo "从 ${BACKUP_FILE} 恢复..."

TMP_DIR=$(mktemp -d)
tar -xzf "${BACKUP_FILE}" -C "${TMP_DIR}"
BACKUP_CONTENT=$(ls "${TMP_DIR}")

# 恢复 knowledge/
if [[ -d "${TMP_DIR}/${BACKUP_CONTENT}/knowledge" ]]; then
  cp -r "${TMP_DIR}/${BACKUP_CONTENT}/knowledge/"* "${PROJECT_DIR}/knowledge/"
  echo "knowledge/ 恢复完成"
fi

# 恢复 runtime/
if [[ -d "${TMP_DIR}/${BACKUP_CONTENT}/runtime" ]]; then
  cp -r "${TMP_DIR}/${BACKUP_CONTENT}/runtime/"* "${PROJECT_DIR}/runtime/"
  echo "runtime/ 恢复完成"
fi

# 恢复 data/
if [[ -d "${TMP_DIR}/${BACKUP_CONTENT}/data" ]]; then
  cp -r "${TMP_DIR}/${BACKUP_CONTENT}/data/"* "${PROJECT_DIR}/data/"
  echo "data/ 恢复完成"
fi

rm -rf "${TMP_DIR}"
echo "恢复完成。"
