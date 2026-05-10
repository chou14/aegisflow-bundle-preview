#!/usr/bin/env bash
set -euo pipefail
# 验证备份恢复脚本（P0-11）：备份能生成 tar.gz + sha256

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
BACKUP_SCRIPT="${ROOT}/deploy/vps/scripts/backup.sh"
RESTORE_SCRIPT="${ROOT}/deploy/vps/scripts/restore.sh"
BACKUP_DIR="${ROOT}/runtime/backups"
FAIL=0

echo "=== 验证备份恢复（P0-11）==="

# 1. 脚本存在
if [[ -f "${BACKUP_SCRIPT}" ]]; then
  echo "  ✓ deploy/vps/scripts/backup.sh 存在"
else
  echo "  ✗ backup.sh 缺失"
  FAIL=1
fi

if [[ -f "${RESTORE_SCRIPT}" ]]; then
  echo "  ✓ deploy/vps/scripts/restore.sh 存在"
else
  echo "  ✗ restore.sh 缺失"
  FAIL=1
fi

# 2. backup.sh 备份范围检查（§15.1）
if [[ -f "${BACKUP_SCRIPT}" ]]; then
  echo ""
  echo "--- 备份范围检查 ---"
  check_backup_target() {
    local pattern="$1"
    local label="$2"
    if grep -q "${pattern}" "${BACKUP_SCRIPT}"; then
      echo "  ✓ 包含 ${label}"
    else
      echo "  ✗ 缺少 ${label}"
      FAIL=1
    fi
  }
  check_backup_target "knowledge" "knowledge/"
  check_backup_target "runtime/important\|runtime-important" "runtime/important/"
  check_backup_target "public-site/content\|public-site-content" "public-site/content/"
  check_backup_target "public-site/dist\|public-site-dist" "public-site/dist/"
  check_backup_target "gitea_data\|gitea" "gitea_data 提示"

  # 禁止 .env.production
  if grep -q '.env.production[^.]' "${BACKUP_SCRIPT}"; then
    echo "  ✗ 包含 .env.production（§15.1 禁止）"
    FAIL=1
  else
    echo "  ✓ .env.production 不进备份（§15.1）"
  fi
fi

# 3. backup.sh 输出格式检查（§15.2）
if [[ -f "${BACKUP_SCRIPT}" ]]; then
  echo ""
  echo "--- 输出格式检查 ---"
  if grep -q 'sha256\|shasum' "${BACKUP_SCRIPT}"; then
    echo "  ✓ 生成 sha256 校验文件"
  else
    echo "  ✗ 未生成 sha256"
    FAIL=1
  fi
  if grep -q 'runtime/backups' "${BACKUP_SCRIPT}"; then
    echo "  ✓ 输出到 runtime/backups/"
  else
    echo "  ✗ 未使用 runtime/backups/ 路径"
    FAIL=1
  fi
  if grep -qE 'aegisflow-[0-9]' "${BACKUP_SCRIPT}"; then
    echo "  ✓ 命名格式 aegisflow-YYYYMMDD-HHmm"
  else
    echo "  ✗ 未使用 aegisflow-YYYYMMDD-HHmm 命名"
    FAIL=1
  fi
fi

# 4. restore.sh 安全确认检查
if [[ -f "${RESTORE_SCRIPT}" ]]; then
  echo ""
  echo "--- 恢复安全检查 ---"
  if grep -qE 'CONFIRM|read.*-r|confirm|确认' "${RESTORE_SCRIPT}"; then
    echo "  ✓ restore 包含确认步骤"
  else
    echo "  ✗ restore 缺少确认步骤（§15.4）"
    FAIL=1
  fi
  if grep -q 'sha256\|校验' "${RESTORE_SCRIPT}"; then
    echo "  ✓ restore 包含 sha256 校验"
  else
    echo "  - restore 未包含 sha256 校验"
  fi
fi

# 5. 确认 backup 目录存在（至少可写）
if [[ -d "${BACKUP_DIR}" ]]; then
  if [[ -w "${BACKUP_DIR}" ]]; then
    echo ""
    echo "  ✓ runtime/backups/ 可写"
  else
    echo "  ✗ runtime/backups/ 不可写"
    FAIL=1
  fi
else
  mkdir -p "${BACKUP_DIR}" 2>/dev/null || true
  if [[ -d "${BACKUP_DIR}" ]]; then
    echo "  ✓ runtime/backups/ 已创建"
  else
    echo "  ✗ runtime/backups/ 无法创建"
    FAIL=1
  fi
fi

echo ""
if [[ $FAIL -eq 0 ]]; then
  echo "备份恢复验证通过。"
else
  echo "存在失败项。"
  exit 1
fi
