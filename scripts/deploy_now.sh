#!/usr/bin/env bash
set -euo pipefail

SERVER="prod-server"
REPO_DIR="/home/protectfamily/aegisflow-personal-os-engineering"
DEPLOY_DIR="${REPO_DIR}/deploy/vps"
DOMAIN="easoncode.uk"

echo "=========================================="
echo " AegisFlow Full Deploy"
echo "=========================================="

# Step 1: Update OS code from GitHub
echo ""
echo "[1/6] Updating OS code from GitHub..."
ssh ${SERVER} "cd ${REPO_DIR} && git fetch origin && git reset --hard origin/personal-os-engineering"

# Step 2: Copy providers config
echo ""
echo "[2/6] Copying providers.local.json..."
scp /Users/easonchan/Desktop/aegisflow-personal-os-engineering/config/providers.local.json ${SERVER}:${REPO_DIR}/config/providers.local.json

# Step 3: Create runtime directories
echo ""
echo "[3/6] Creating runtime directories..."
ssh ${SERVER} "cd ${REPO_DIR} && mkdir -p knowledge/daily-reading runtime/logs/personal-os runtime/botops/command-runs runtime/botops/consensus-jobs runtime/botops/queue runtime/botops/results runtime/botops/outbox data/projects"

# Step 4: Configure Caddyfile with domain
echo ""
echo "[4/6] Configuring Caddyfile for ${DOMAIN}..."
ssh ${SERVER} "cd ${DEPLOY_DIR} && sed -i 's/your-domain.com/${DOMAIN}/g' Caddyfile && cat Caddyfile"

# Step 5: Configure .env
echo ""
echo "[5/6] Configuring .env..."
ssh ${SERVER} "cd ${DEPLOY_DIR} && test -f .env || cp .env.example .env && sed -i 's|BASE_URL=https://your-domain.com|BASE_URL=https://${DOMAIN}|g' .env && grep BASE_URL .env"

# Step 6: Start services
echo ""
echo "[6/6] Starting services with docker compose..."
ssh ${SERVER} "cd ${DEPLOY_DIR} && docker compose down 2>/dev/null || true && docker compose up -d --build"

echo ""
echo "Waiting 15s for services to start..."
sleep 15

# Health check
echo ""
HEALTH=$(ssh ${SERVER} "curl -s -o /dev/null -w '%{http_code}' http://localhost:3000/healthz 2>/dev/null || echo '000'")
echo "AegisFlow health: ${HEALTH}"

# Caddy check
CADDY=$(ssh ${SERVER} "curl -s -o /dev/null -w '%{http_code}' http://localhost:80 2>/dev/null || echo '000'")
echo "Caddy port 80: ${CADDY}"

# Docker status
echo ""
echo "Running containers:"
ssh ${SERVER} "docker ps --format 'table {{.Names}}\t{{.Status}}'"

echo ""
echo "=========================================="
echo " Deploy Complete"
echo " Domain: https://${DOMAIN}"
echo "=========================================="
