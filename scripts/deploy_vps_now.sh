#!/usr/bin/env bash
# 不使用 set -e，避免单步失败整体退出

# AegisFlow VPS 一键部署脚本
# 用法: bash scripts/deploy_vps_now.sh

PROJECT_DIR="/home/protectfamily/aegisflow-personal-os-engineering"
DEPLOY_DIR="${PROJECT_DIR}/deploy/vps"

echo "=== AegisFlow VPS 部署 ==="
echo ""

# 1. 停止容器
echo "[1/5] 停止容器..."
ssh prod-server "cd ${PROJECT_DIR} && docker compose -f ${DEPLOY_DIR}/docker-compose.yml down 2>/dev/null" || echo "  (容器可能已停止)"

# 2. 清理 root 锁定文件和冲突未跟踪文件
echo "[2/5] 清理文件..."
ssh prod-server "cd ${PROJECT_DIR} && rm -f runtime/botops/outbox/2026-05-10.jsonl runtime/botops/queue/2026-05-10.jsonl 2>/dev/null; rm -rf apps/worker-book-digest artifacts/acceptance/botops-* config/book-digest packages/book-digest-contracts packages/source-ingest prompts/book-digest runtime/backups runtime/jobs runtime/publish templates/book-digest 2>/dev/null" || echo "  (部分文件可能已清理)"

# 3. Git pull（清理未跟踪文件和本地修改）
echo "[3/5] 拉取最新代码..."
ssh prod-server "cd ${PROJECT_DIR} && git checkout -- . 2>/dev/null; git clean -fd 2>/dev/null; git pull origin personal-os-engineering"

# 4. Docker compose up
echo "[4/5] 启动服务..."
ssh prod-server "cd ${DEPLOY_DIR} && docker compose up -d --build"

# 5. 健康检查
echo "[5/5] 健康检查..."
sleep 8
HEALTH=$(ssh prod-server "curl -s -o /dev/null -w '%{http_code}' http://localhost:3000/healthz || echo '000'")

if [[ "$HEALTH" == "200" ]]; then
  echo ""
  echo "=== 部署成功 ==="
  echo "健康检查: 200 OK"
else
  echo ""
  echo "!!! 健康检查返回 ${HEALTH}，请检查 VPS 日志。"
  ssh prod-server "cd ${DEPLOY_DIR} && docker compose logs --tail=30 aegisflow"
  exit 1
fi
