#!/usr/bin/env bash
set -euo pipefail
# 验证 VPS 部署文件完整性

PROJECT_ROOT="${1:-$PWD}"
DEPLOY_DIR="${PROJECT_ROOT}/deploy/vps"
FAIL=0

echo "=== 验证 VPS 部署文件 ==="

check_file() {
  local path="$1"
  local name="$2"
  if [[ -f "${DEPLOY_DIR}/${path}" ]]; then
    echo "  ✓ ${name}"
  else
    echo "  ✗ ${name} 缺失"
    FAIL=1
  fi
}

check_file "docker-compose.yml" "docker-compose.yml"
check_file ".env.example" ".env.example"
check_file "Caddyfile" "Caddyfile"
check_file "systemd/aegisflow.service" "aegisflow.service"
check_file "systemd/aegisflow-scheduler.service" "aegisflow-scheduler.service"
check_file "systemd/aegisflow-scheduler.timer" "aegisflow-scheduler.timer"
check_file "scripts/install-vps.sh" "install-vps.sh"
check_file "scripts/deploy.sh" "deploy.sh"
check_file "scripts/backup.sh" "backup.sh"
check_file "scripts/restore.sh" "restore.sh"
check_file "scripts/healthcheck.sh" "healthcheck.sh"
check_file "scripts/setup-domain.sh" "setup-domain.sh"

# 验证 docker-compose 语法
if command -v docker &>/dev/null && docker compose version &>/dev/null 2>&1; then
  if docker compose -f "${DEPLOY_DIR}/docker-compose.yml" config -q 2>/dev/null; then
    echo "  ✓ docker-compose.yml 语法正确"
  else
    echo "  ✗ docker-compose.yml 语法错误"; FAIL=1;
  fi
else
  echo "  - docker-compose.yml 语法检查跳过 (Docker 未安装)"
fi

echo ""
if [[ $FAIL -eq 0 ]]; then
  echo "VPS 部署文件验证通过。"
else
  echo "存在缺失文件，请检查。"
  exit 1
fi
