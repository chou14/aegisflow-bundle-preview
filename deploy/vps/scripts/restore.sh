#!/usr/bin/env bash
set -euo pipefail

# AegisFlow - 恢复脚本 (§15)
# 用法: bash restore.sh <backup-file.tar.gz>
# 关键约束：恢复前必须确认，不自动覆盖（§15.4/P0-11 假设停止点）

PROJECT_DIR="/opt/aegisflow-personal-os-engineering"
BACKUP_ROOT="${PROJECT_DIR}/runtime/backups"

show_available_backups() {
  echo "可用备份："
  if ls "${BACKUP_ROOT}"/aegisflow-*.tar.gz &>/dev/null 2>&1; then
    ls -lh "${BACKUP_ROOT}"/aegisflow-*.tar.gz 2>/dev/null
    echo ""
    echo "对应 sha256 校验文件："
    ls "${BACKUP_ROOT}"/aegisflow-*.sha256 2>/dev/null || echo "(无)"
  else
    echo "  无备份文件。"
  fi
}

if [[ $# -lt 1 ]]; then
  echo "用法: $0 <backup-file.tar.gz>"
  echo ""
  show_available_backups
  exit 1
fi

BACKUP_FILE="$1"

# 支持相对路径：如果只给了文件名，自动补全 runtime/backups/
if [[ ! -f "${BACKUP_FILE}" ]]; then
  if [[ -f "${BACKUP_ROOT}/${BACKUP_FILE}" ]]; then
    BACKUP_FILE="${BACKUP_ROOT}/${BACKUP_FILE}"
  fi
fi

if [[ ! -f "${BACKUP_FILE}" ]]; then
  echo "错误：备份文件不存在: ${BACKUP_FILE}"
  echo ""
  show_available_backups
  exit 1
fi

# §15.3: 如有 sha256，先校验
BASENAME=$(basename "${BACKUP_FILE}" .tar.gz)
SHA256_FILE="${BACKUP_ROOT}/${BASENAME}.sha256"
if [[ -f "${SHA256_FILE}" ]]; then
  echo "=== 校验备份完整性 ==="
  if command -v sha256sum &>/dev/null; then
    if sha256sum -c "${SHA256_FILE}" --status 2>/dev/null; then
      echo "[OK] sha256 校验通过"
    else
      echo "[FAIL] sha256 校验失败！备份文件可能已损坏。"
      echo "正在校验的详细信息："
      sha256sum -c "${SHA256_FILE}" 2>/dev/null || true
      read -rp "校验失败，是否仍要继续恢复？(yes/no): " force_restore
      if [[ "${force_restore}" != "yes" ]]; then
        echo "已取消恢复。"
        exit 1
      fi
    fi
  fi
else
  echo "[WARN] 未找到 sha256 校验文件，跳过完整性验证"
fi

# §15.4: 恢复前必须确认
echo ""
echo "=== 即将从以下备份恢复 ==="
echo "  备份文件: ${BACKUP_FILE}"
echo "  目标路径: ${PROJECT_DIR}"
echo ""
echo "恢复范围（§15.1）："
echo "  - knowledge/"
echo "  - runtime/important/"
echo "  - public-site/content/"
echo "  - public-site/dist/"
echo "  - .env.production.example"
echo ""
echo "注意：.env.production 不在备份中，恢复后需手动重建。"
echo "注意：gitea_data volume 不在备份中，需单独恢复。"
echo ""

read -rp "确认恢复？这将覆盖目标目录中的现有文件 (yes/no): " CONFIRM
if [[ "${CONFIRM}" != "yes" ]]; then
  echo "已取消恢复。"
  exit 0
fi

echo ""
echo "=== 开始恢复 ==="

TMP_DIR=$(mktemp -d)
tar -xzf "${BACKUP_FILE}" -C "${TMP_DIR}"

# 恢复 knowledge/
if [[ -d "${TMP_DIR}/knowledge" ]]; then
  rm -rf "${PROJECT_DIR}/knowledge"
  cp -r "${TMP_DIR}/knowledge" "${PROJECT_DIR}/knowledge"
  echo "[OK] knowledge/ 已恢复"
fi

# 恢复 runtime/important/
if [[ -d "${TMP_DIR}/runtime-important" ]]; then
  mkdir -p "${PROJECT_DIR}/runtime/important"
  rm -rf "${PROJECT_DIR}/runtime/important"
  cp -r "${TMP_DIR}/runtime-important" "${PROJECT_DIR}/runtime/important"
  echo "[OK] runtime/important/ 已恢复"
fi

# 恢复 public-site/content/
if [[ -d "${TMP_DIR}/public-site-content" ]]; then
  mkdir -p "${PROJECT_DIR}/public-site/content"
  rm -rf "${PROJECT_DIR}/public-site/content"
  cp -r "${TMP_DIR}/public-site-content" "${PROJECT_DIR}/public-site/content"
  echo "[OK] public-site/content/ 已恢复"
fi

# 恢复 public-site/dist/
if [[ -d "${TMP_DIR}/public-site-dist" ]]; then
  mkdir -p "${PROJECT_DIR}/public-site/dist"
  rm -rf "${PROJECT_DIR}/public-site/dist"
  cp -r "${TMP_DIR}/public-site-dist" "${PROJECT_DIR}/public-site/dist"
  echo "[OK] public-site/dist/ 已恢复"
fi

# 恢复 .env.production.example
if [[ -f "${TMP_DIR}/.env.production.example" ]]; then
  cp "${TMP_DIR}/.env.production.example" "${PROJECT_DIR}/deploy/vps/.env.production.example"
  echo "[OK] .env.production.example 已恢复"
fi

rm -rf "${TMP_DIR}"

echo ""
echo "=== 恢复完成 ==="
echo "请验证："
echo "  - knowledge/ → ls ${PROJECT_DIR}/knowledge/"
echo "  - runtime/important/ → ls ${PROJECT_DIR}/runtime/important/"
echo "  - public-site/content/ → ls ${PROJECT_DIR}/public-site/content/"
echo ""
echo "注意：.env.production 不在备份中，需手动重建。"
echo "注意：gitea_data volume 需单独恢复（docker volume + gitea backup）。"
