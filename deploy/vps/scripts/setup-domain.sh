#!/usr/bin/env bash
set -euo pipefail

# AegisFlow - 域名设置脚本
# 用法: bash setup-domain.sh your-domain.com

if [[ $# -lt 1 ]]; then
  echo "用法: $0 <your-domain.com>"
  exit 1
fi

DOMAIN="$1"
CADDYFILE="/opt/aegisflow-personal-os-engineering/deploy/vps/Caddyfile"

echo "设置域名: ${DOMAIN}"

# 更新 Caddyfile
sed -i "s/your-domain.com/${DOMAIN}/g" "${CADDYFILE}"

# 更新 .env BASE_URL
sed -i "s|BASE_URL=https://your-domain.com|BASE_URL=https://${DOMAIN}|g" \
  /opt/aegisflow-personal-os-engineering/deploy/vps/.env

echo "域名设置完成。"
echo "请确保 DNS A 记录已指向本服务器 IP。"
echo "重启 Caddy: docker compose -f /opt/aegisflow-personal-os-engineering/deploy/vps/docker-compose.yml restart caddy"
