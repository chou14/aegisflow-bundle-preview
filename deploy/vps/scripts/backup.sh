#!/usr/bin/env bash
set -euo pipefail

# AegisFlow - 备份脚本
BACKUP_ROOT="/opt/backups/aegisflow"
TIMESTAMP=$(date +%Y-%m-%d_%H%M%S)
BACKUP_DIR="${BACKUP_ROOT}/${TIMESTAMP}"
PROJECT_DIR="/opt/aegisflow-personal-os-engineering"

mkdir -p "${BACKUP_DIR}"

echo "备份到 ${BACKUP_DIR}..."

# 备份 knowledge/
cp -r "${PROJECT_DIR}/knowledge" "${BACKUP_DIR}/knowledge"

# 备份 runtime/
cp -r "${PROJECT_DIR}/runtime" "${BACKUP_DIR}/runtime"

# 备份 data/
if [[ -d "${PROJECT_DIR}/data" ]]; then
  cp -r "${PROJECT_DIR}/data" "${BACKUP_DIR}/data"
fi

# 备份配置
cp "${PROJECT_DIR}/deploy/vps/.env" "${BACKUP_DIR}/.env" 2>/dev/null || true

# 打包
tar -czf "${BACKUP_DIR}.tar.gz" -C "${BACKUP_ROOT}" "${TIMESTAMP}"
rm -rf "${BACKUP_DIR}"

echo "备份完成: ${BACKUP_DIR}.tar.gz"

# 保留最近 7 个备份
ls -t "${BACKUP_ROOT}"/*.tar.gz 2>/dev/null | tail -n +8 | xargs rm -f 2>/dev/null || true
echo "已清理旧备份（保留最近 7 个）"
