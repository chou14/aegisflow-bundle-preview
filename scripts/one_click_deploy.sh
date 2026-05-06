#!/usr/bin/env bash
set -euo pipefail

# ============================================================
# AegisFlow Personal OS - 一键部署脚本（本地执行版）
# 在本地 Mac 终端运行此脚本完成所有部署操作
# ============================================================

SERVER="prod-server"
DOMAIN="easoncode.uk"
REPO="git@github.com:chou14/aegisflow-personal-os-engineering.git"
OS_DIR="/home/protectfamily/aegisflow-personal-os-engineering"
ASTRBOT_LOCAL="/Users/easonchan/Desktop/AstrBot-master"
ASTRBOT_REMOTE="/home/protectfamily/astrbot-personal"
CONFIG_LOCAL="/Users/easonchan/Desktop/aegisflow-personal-os-engineering/config/providers.local.json"

echo "=========================================="
echo " AegisFlow Full Deploy"
echo " Domain: ${DOMAIN}"
echo "=========================================="

# ---- Step 1: 彻底删除 gmgn-bot ----
echo ""
echo "=== Step 1: Clean gmgn-bot ==="
ssh ${SERVER} "
  # 用 docker 以 root 权限删除残留文件
  docker run --rm -v /home/protectfamily/gmgn-trade-bot:/target alpine:latest sh -c 'rm -rf /target' 2>/dev/null || true
  # 清理 docker 资源
  docker rm -f gmgn-bot-prod gmgn-feishu-prod gmgn-redis-prod gmgn-mysql-prod 2>/dev/null || true
  docker rmi gmgn-trade-bot-bot gmgn-trade-bot-feishu 2>/dev/null || true
  docker volume rm gmgn-trade-bot_mysql-data gmgn-trade-bot_redis-data 2>/dev/null || true
  echo 'gmgn-bot fully removed'
"

# ---- Step 2: 克隆 OS 代码（全新克隆） ----
echo ""
echo "=== Step 2: Clone OS code ==="
ssh ${SERVER} "
  rm -rf ${OS_DIR}
  mkdir -p /home/protectfamily
  git clone ${REPO} ${OS_DIR}
  echo 'OS code cloned'
"

# ---- Step 3: 配置域名和 .env ----
echo ""
echo "=== Step 3: Configure domain ==="
ssh ${SERVER} "
  cd ${OS_DIR}/deploy/vps
  sed -i 's/your-domain.com/${DOMAIN}/g' Caddyfile
  cp .env.example .env
  sed -i 's|BASE_URL=https://your-domain.com|BASE_URL=https://${DOMAIN}|g' .env
  echo 'Caddyfile:'
  head -3 Caddyfile
  echo ''
  echo '.env BASE_URL:'
  grep BASE_URL .env
"

# ---- Step 4: 复制 providers.local.json ----
echo ""
echo "=== Step 4: Copy provider config ==="
scp ${CONFIG_LOCAL} ${SERVER}:${OS_DIR}/config/providers.local.json
ssh ${SERVER} "echo 'Providers config copied:'; head -5 ${OS_DIR}/config/providers.local.json"

# ---- Step 5: 上传 AstrBot 到服务器 ----
echo ""
echo "=== Step 5: Upload AstrBot ==="
ssh ${SERVER} "rm -rf ${ASTRBOT_REMOTE}; mkdir -p ${ASTRBOT_REMOTE}"
rsync -avz \
  --exclude='data/' \
  --exclude='data_v4.db*' \
  --exclude='logs/' \
  --exclude='__pycache__/' \
  --exclude='*.pyc' \
  --exclude='temp/' \
  --exclude='dist/' \
  --exclude='node_modules/' \
  --exclude='site-packages/' \
  --exclude='dashboard.zip' \
  --exclude='.astrbot' \
  --exclude='astrbot.lock' \
  --exclude='cookies.json' \
  --exclude='botpy.log' \
  -e "ssh" \
  ${ASTRBOT_LOCAL}/ ${SERVER}:${ASTRBOT_REMOTE}/
echo "AstrBot uploaded"

# ---- Step 6: 创建运行时目录 ----
echo ""
echo "=== Step 6: Create runtime dirs ==="
ssh ${SERVER} "
  cd ${OS_DIR}
  mkdir -p knowledge/daily-reading knowledge/skills-registry
  mkdir -p runtime/logs/personal-os
  mkdir -p runtime/botops/{command-runs,consensus-jobs,queue,results,outbox}
  mkdir -p data/projects
  echo 'Directories created'
"

# ---- Step 7: 启动服务 ----
echo ""
echo "=== Step 7: Start services ==="
ssh ${SERVER} "
  cd ${OS_DIR}/deploy/vps
  docker compose down 2>/dev/null || true
  docker compose up -d --build
  echo 'Docker compose started'
"

echo ""
echo "=== Waiting 15s for services ==="
sleep 15

# ---- Step 8: 健康检查 ----
echo ""
echo "=== Step 8: Health check ==="
ssh ${SERVER} "
  HEALTH=\$(curl -s -o /dev/null -w '%{http_code}' http://localhost:3000/healthz 2>/dev/null || echo '000')
  echo \"AegisFlow /healthz: \${HEALTH}\"
  CADDY=\$(curl -s -o /dev/null -w '%{http_code}' http://localhost:80 2>/dev/null || echo '000')
  echo \"Caddy port 80: \${CADDY}\"
  echo ''
  echo 'Running containers:'
  docker ps --format 'table {{.Names}}\t{{.Status}}' 2>/dev/null || echo 'No containers'
"

cat << 'FINAL_MSG'

==========================================
  部署完成！
==========================================

AegisFlow:  https://easoncode.uk
AstrBot:    /home/protectfamily/astrbot-personal/

AstrBot 启动方式（在服务器上）:
  cd /home/protectfamily/astrbot-personal
  python3 main.py

Provider 配置（已部署）:
  - GLM-5       (Infini 网关)
  - GLM-5.1     (Infini 网关)
  - DeepSeek V4 Flash  (api.deepseek.com)
  - DeepSeek V4 Pro    (api.deepseek.com)

DNS 说明:
  请确保 easoncode.uk 的 A 记录指向 23.94.66.100

Domain ID: 8daa170f6d5258ae36fc1e75779e7f6c

FINAL_MSG
