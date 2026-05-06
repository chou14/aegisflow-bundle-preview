#!/usr/bin/env bash
set -euo pipefail

echo "=========================================="
echo " AegisFlow Full Deploy Script"
echo " Date: $(date)"
echo "=========================================="

PROJECT_DIR="/home/protectfamily/aegisflow-personal-os-engineering"
DEPLOY_DIR="${PROJECT_DIR}/deploy/vps"
ASTRBOT_DIR="/home/protectfamily/astrbot-personal"
REPO_URL="git@github.com:chou14/aegisflow-personal-os-engineering.git"
DOMAIN="easoncode.uk"

# ---- Phase 1: Stop and remove gmgn-bot ----
echo ""
echo "=== Phase 1: Stopping gmgn-bot ==="
if [ -d "/home/protectfamily/gmgn-trade-bot" ]; then
  cd /home/protectfamily/gmgn-trade-bot
  docker compose -f docker-compose.prod.yml down --volumes --remove-orphans 2>/dev/null || true
  docker compose -f docker-compose.yml down --volumes --remove-orphans 2>/dev/null || true
  cd /
  echo "Removing gmgn containers and images..."
  docker rm -f gmgn-bot-prod gmgn-feishu-prod gmgn-redis-prod gmgn-mysql-prod 2>/dev/null || true
  docker rmi gmgn-trade-bot-bot:latest gmgn-trade-bot-feishu:latest 2>/dev/null || true
  docker volume rm gmgn-trade-bot_mysql-data gmgn-trade-bot_redis-data 2>/dev/null || true
  echo "Deleting gmgn-trade-bot code and logs..."
  # Handle root-owned log files from Docker
  find /home/protectfamily/gmgn-trade-bot -user root -exec chmod 777 {} \; 2>/dev/null || true
  find /home/protectfamily/gmgn-trade-bot -type d -user root -exec chmod 777 {} \; 2>/dev/null || true
  rm -rf /home/protectfamily/gmgn-trade-bot 2>/dev/null || true
  # If still fails due to root ownership, try with docker
  if [ -d /home/protectfamily/gmgn-trade-bot ]; then
    docker run --rm -v /home/protectfamily/gmgn-trade-bot:/target alpine:latest rm -rf /target 2>/dev/null || true
  fi
  echo "gmgn-bot fully removed."
else
  echo "gmgn-trade-bot directory not found, skipping."
fi

# ---- Phase 2: Clone/Update AegisFlow OS code ----
echo ""
echo "=== Phase 2: Cloning AegisFlow OS code ==="
if [ -d "${PROJECT_DIR}/.git" ]; then
  echo "Updating existing repo..."
  cd "${PROJECT_DIR}"
  git fetch origin
  git reset --hard origin/personal-os-engineering
else
  echo "Cloning fresh repo..."
  # Remove stale directory if it exists without .git
  rm -rf "${PROJECT_DIR}" 2>/dev/null || true
  mkdir -p /home/protectfamily
  git clone "${REPO_URL}" "${PROJECT_DIR}"
  cd "${PROJECT_DIR}"
fi

# ---- Phase 3: Setup AstrBot on server ----
echo ""
echo "=== Phase 3: Setting up AstrBot ==="
if [ ! -d "${ASTRBOT_DIR}" ]; then
  echo "AstrBot directory not found on server."
  echo "Please SCP AstrBot-master from local machine first:"
  echo "  rsync -avz --exclude='data' --exclude='logs' --exclude='.git' \\"
  echo "    ~/Desktop/AstrBot-master/ prod-server:${ASTRBOT_DIR}/"
fi

# ---- Phase 4: Configure domain and DNS ----
echo ""
echo "=== Phase 4: Configuring domain: ${DOMAIN} ==="
cd "${DEPLOY_DIR}"

# Setup Caddyfile
if [ -f Caddyfile ]; then
  sed -i "s/your-domain.com/${DOMAIN}/g" Caddyfile
  echo "Caddyfile updated with domain: ${DOMAIN}"
fi

# Setup .env
if [ ! -f .env ]; then
  if [ -f .env.example ]; then
    cp .env.example .env
  fi
fi
sed -i "s|BASE_URL=https://your-domain.com|BASE_URL=https://${DOMAIN}|g" .env 2>/dev/null || true
echo "BASE_URL set to https://${DOMAIN}"

# ---- Phase 5: Create runtime directories ----
echo ""
echo "=== Phase 5: Creating runtime directories ==="
cd "${PROJECT_DIR}"
mkdir -p knowledge/daily-reading
mkdir -p knowledge/skills-registry
mkdir -p runtime/logs/personal-os
mkdir -p runtime/botops/command-runs
mkdir -p runtime/botops/consensus-jobs
mkdir -p runtime/botops/queue
mkdir -p runtime/botops/results
mkdir -p runtime/botops/outbox
mkdir -p data/projects
echo "Directories created."

# ---- Phase 6: Verify providers.local.json exists ----
echo ""
echo "=== Phase 6: Verifying provider config ==="
if [ -f config/providers.local.json ]; then
  echo "providers.local.json found."
else
  echo "WARNING: providers.local.json missing. Copy it from local machine."
fi

# ---- Phase 7: Start services ----
echo ""
echo "=== Phase 7: Starting services ==="
cd "${DEPLOY_DIR}"
docker compose down 2>/dev/null || true
docker compose up -d --build

echo ""
echo "Waiting for services to start..."
sleep 10

# Health check
HEALTH=$(curl -s -o /dev/null -w '%{http_code}' http://localhost:3000/healthz 2>/dev/null || echo "000")
if [[ "$HEALTH" == "200" ]]; then
  echo "✓ AegisFlow health check PASSED (200)"
else
  echo "⚠ Health check returned ${HEALTH}, checking logs..."
  docker compose logs --tail=30 aegisflow
fi

# Check Caddy
CADDY_OK=$(curl -s -o /dev/null -w '%{http_code}' http://localhost:80 2>/dev/null || echo "000")
echo "Caddy port 80: ${CADDY_OK}"

echo ""
echo "=========================================="
echo " Deploy Complete!"
echo " Domain: https://${DOMAIN}"
echo "=========================================="
echo ""
echo "Next steps if AstrBot was SCP'd:"
echo "  cd ${ASTRBOT_DIR} && python main.py"
