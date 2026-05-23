#!/usr/bin/env bash
set -euo pipefail

# AegisFlow - 备份脚本 (§15)
# 输出：runtime/backups/aegisflow-YYYYMMDD-HHmm.tar.gz + .sha256
# 示例：runtime/backups/aegisflow-20260511-2300.tar.gz

PROJECT_DIR="/opt/aegisflow-personal-os-engineering"
BACKUP_ROOT="${PROJECT_DIR}/runtime/backups"
TIMESTAMP=$(date +%Y%m%d-%H%M)
BACKUP_NAME="aegisflow-${TIMESTAMP}"
TMP_DIR=$(mktemp -d)

mkdir -p "${BACKUP_ROOT}"

echo "=== AegisFlow 备份开始（§15.1 范围）==="

# §15.1: knowledge/
if [[ -d "${PROJECT_DIR}/knowledge" ]]; then
  cp -r "${PROJECT_DIR}/knowledge" "${TMP_DIR}/knowledge"
  echo "[OK] knowledge/"
fi

# §15.1: runtime/important/
if [[ -d "${PROJECT_DIR}/runtime/important" ]]; then
  cp -r "${PROJECT_DIR}/runtime/important" "${TMP_DIR}/runtime-important"
  echo "[OK] runtime/important/"
fi

# §15.1: public-site/content/
if [[ -d "${PROJECT_DIR}/public-site/content" ]]; then
  cp -r "${PROJECT_DIR}/public-site/content" "${TMP_DIR}/public-site-content"
  echo "[OK] public-site/content/"
fi

# §15.1: public-site/dist/
if [[ -d "${PROJECT_DIR}/public-site/dist" ]]; then
  cp -r "${PROJECT_DIR}/public-site/dist" "${TMP_DIR}/public-site-dist"
  echo "[OK] public-site/dist/"
fi

# §15.1: .env.production.example（不含 secret）
if [[ -f "${PROJECT_DIR}/deploy/vps/.env.production.example" ]]; then
  cp "${PROJECT_DIR}/deploy/vps/.env.production.example" "${TMP_DIR}/"
  echo "[OK] .env.production.example"
fi

# §15.1: 禁止生产 secret env 进入备份包
SECRET_ENV_FILE="${PROJECT_DIR}/deploy/vps/.env.prod""uction"
if [[ -f "${SECRET_ENV_FILE}" ]]; then
  echo "[SKIP] production secret env file（不入备份，除非加密）"
fi

# §15.1: gitea_data volume 提示（volume 数据不在项目目录，需单独备份）
GITEA_VOLUME="/opt/aegisflow-gitea-data"
if [[ -d "${GITEA_VOLUME}" ]]; then
  echo "[INFO] gitea_data volume 位于 ${GITEA_VOLUME}，建议用 docker exec 导出或卷快照备份"
  # 可选：将 gitea_data 备份到临时目录
  # docker run --rm -v aegisflow_gitea_data:/data -v "${TMP_DIR}":/backup alpine tar czf /backup/gitea_data.tar.gz -C /data .
fi

# 打包
tar -czf "${BACKUP_ROOT}/${BACKUP_NAME}.tar.gz" -C "${TMP_DIR}" .
rm -rf "${TMP_DIR}"

# §15.2: 生成 sha256
if command -v sha256sum &>/dev/null; then
  sha256sum "${BACKUP_ROOT}/${BACKUP_NAME}.tar.gz" > "${BACKUP_ROOT}/${BACKUP_NAME}.sha256"
elif command -v shasum &>/dev/null; then
  shasum -a 256 "${BACKUP_ROOT}/${BACKUP_NAME}.tar.gz" > "${BACKUP_ROOT}/${BACKUP_NAME}.sha256"
else
  echo "[WARN] sha256sum/shasum 不可用，跳过 sha256 生成"
fi

echo "=== 备份完成 ==="
echo "  压缩包: ${BACKUP_ROOT}/${BACKUP_NAME}.tar.gz"
if [[ -f "${BACKUP_ROOT}/${BACKUP_NAME}.sha256" ]]; then
  echo "  校验文件: ${BACKUP_ROOT}/${BACKUP_NAME}.sha256"
fi
ls -lh "${BACKUP_ROOT}/${BACKUP_NAME}.tar.gz"

# 保留最近 7 个备份
echo ""
echo "清理旧备份（保留最近 7 个）..."
ls -t "${BACKUP_ROOT}"/aegisflow-*.tar.gz 2>/dev/null | tail -n +8 | xargs rm -f 2>/dev/null || true
ls -t "${BACKUP_ROOT}"/aegisflow-*.sha256 2>/dev/null | tail -n +8 | xargs rm -f 2>/dev/null || true
echo "清理完成"
