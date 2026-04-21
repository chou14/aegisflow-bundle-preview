#!/usr/bin/env bash
set -euo pipefail

PROJECT_ROOT="${1:-$(pwd)}"
BRIDGE_DIR="${PROJECT_ROOT}/.aegisflow/bridge/claude-mem"

if [[ ! -d "${BRIDGE_DIR}" ]]; then
  echo "missing bridge dir: ${BRIDGE_DIR}"
  exit 1
fi

LATEST_MD="$(ls -t "${BRIDGE_DIR}"/*.memory.md 2>/dev/null | head -n 1 || true)"
LATEST_JSON="$(ls -t "${BRIDGE_DIR}"/*.memory.json 2>/dev/null | head -n 1 || true)"

echo "latest markdown: ${LATEST_MD:-none}"
echo "latest json: ${LATEST_JSON:-none}"
