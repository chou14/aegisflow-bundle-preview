#!/usr/bin/env bash
set -euo pipefail

# AegisFlow - 部署脚本（git pull + docker compose restart）
PROJECT_DIR="/opt/aegisflow-personal-os-engineering"
DEPLOY_DIR="${PROJECT_DIR}/deploy/vps"

echo "=== AegisFlow 部署 ==="

cd "${PROJECT_DIR}"

# 拉取最新代码
echo "git pull..."
git pull origin personal-os-engineering

# 重启服务
echo "重启 docker compose..."
cd "${DEPLOY_DIR}"
docker compose down
docker compose up -d --build

# 等待启动
sleep 5

# 健康检查
HEALTH=$(curl -s -o /dev/null -w '%{http_code}' http://localhost:4338/healthz || echo "000")
if [[ "$HEALTH" == "200" ]]; then
  echo "部署成功，/healthz 返回 200"
else
  echo "警告：/healthz 返回 ${HEALTH}，请检查日志。"
  docker compose logs --tail=20 aegisflow
  exit 1
fi

echo "部署完成。"
