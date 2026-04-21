#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "$0")/../../.." && pwd)"
SOURCE_DIR="${ROOT_DIR}/vendor/aionui-source"
OVERLAY_DIR="${ROOT_DIR}/vendor/aionui-modkit"

if [[ ! -d "${SOURCE_DIR}" ]]; then
  echo "missing ${SOURCE_DIR}"
  exit 1
fi

echo "Overlay dir: ${OVERLAY_DIR}"
echo "AionUi source: ${SOURCE_DIR}"
echo "This script is intentionally conservative."
echo "Copy config/skills/runbooks into your target AionUi fork manually or adapt for your fork layout."
