#!/usr/bin/env bash
set -euo pipefail

# AegisFlow Personal OS - VPS 安装脚本
# 用法: sudo bash install-vps.sh

echo "=== AegisFlow VPS 安装 ==="

# 检查 root
if [[ $EUID -ne 0 ]]; then
  echo "请用 sudo 运行。"
  exit 1
fi

PROJECT_DIR="/opt/aegisflow-personal-os-engineering"
DEPLOY_DIR="${PROJECT_DIR}/deploy/vps"

# 安装 Docker
if ! command -v docker &>/dev/null; then
  echo "安装 Docker..."
  curl -fsSL https://get.docker.com | bash
  systemctl enable docker
  systemctl start docker
fi

# 安装 docker compose plugin
if ! docker compose version &>/dev/null 2>&1; then
  echo "安装 Docker Compose..."
  apt-get update -qq
  apt-get install -y -qq docker-compose-plugin
fi

# 创建项目目录
echo "创建项目目录 ${PROJECT_DIR}..."
mkdir -p "${PROJECT_DIR}"

# 复制 .env 模板
if [[ ! -f "${DEPLOY_DIR}/.env" ]]; then
  cp "${DEPLOY_DIR}/.env.example" "${DEPLOY_DIR}/.env"
  echo "请编辑 ${DEPLOY_DIR}/.env 填入实际配置。"
fi

# 安装 systemd 服务
echo "安装 systemd 服务..."
cp "${DEPLOY_DIR}/systemd/aegisflow.service" /etc/systemd/system/
cp "${DEPLOY_DIR}/systemd/aegisflow-scheduler.service" /etc/systemd/system/
cp "${DEPLOY_DIR}/systemd/aegisflow-scheduler.timer" /etc/systemd/system/
systemctl daemon-reload
systemctl enable aegisflow.service
systemctl enable aegisflow-scheduler.timer

echo ""
echo "=== 安装完成 ==="
echo "1. 编辑 ${DEPLOY_DIR}/.env"
echo "2. 编辑 ${DEPLOY_DIR}/Caddyfile 填入域名"
echo "3. systemctl start aegisflow"
echo "4. systemctl start aegisflow-scheduler.timer"
echo "5. journalctl -fu aegisflow 查看日志"
