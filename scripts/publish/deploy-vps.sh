#!/usr/bin/env bash
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
cd "$ROOT"

node scripts/publish/build-public-site.js

if [ "${PUBLISH_DEPLOY_CONFIRMED:-0}" != "1" ]; then
  echo "deploy-vps: build finished, deployment requires PUBLISH_DEPLOY_CONFIRMED=1"
  echo "set PUBLISH_VPS_TARGET=user@host:/var/www/aegisflow-public before running a real rsync"
  exit 0
fi

if [ -z "${PUBLISH_VPS_TARGET:-}" ]; then
  echo "deploy-vps: PUBLISH_VPS_TARGET is required when deployment is confirmed" >&2
  exit 2
fi

rsync -av --delete public-site/dist/ "$PUBLISH_VPS_TARGET"
