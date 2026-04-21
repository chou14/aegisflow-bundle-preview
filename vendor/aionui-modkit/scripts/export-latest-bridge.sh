#!/usr/bin/env bash
set -euo pipefail

PROJECT_ROOT="${1:-$(pwd)}"
BRIDGE_DIR="${PROJECT_ROOT}/.aegisflow/bridge/aionui"

if [[ ! -d "${BRIDGE_DIR}" ]]; then
  echo "missing bridge dir: ${BRIDGE_DIR}"
  exit 1
fi

LATEST="$(ls -t "${BRIDGE_DIR}"/*.session.json 2>/dev/null | head -n 1 || true)"
if [[ -z "${LATEST}" ]]; then
  echo "no aionui bridge pack found"
  exit 1
fi

echo "${LATEST}"
