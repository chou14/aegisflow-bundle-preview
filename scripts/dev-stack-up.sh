#!/usr/bin/env bash
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
LOG_DIR="$ROOT/logs"
mkdir -p "$LOG_DIR"
cd "$ROOT"

echo "[1/4] start forge orchestrator"
AEGISFLOW_BUNDLE_MODE=1 node server.js > "$LOG_DIR/orchestrator.log" 2>&1 &
echo $! > "$LOG_DIR/orchestrator.pid"

if [[ -f "$ROOT/vendor/aionui-source/package.json" ]]; then
  echo "[2/4] AionUi source detected"
  echo "      suggested command: (cd vendor/aionui-source && npm install && npm run webui -- --remote)"
else
  echo "[2/4] AionUi source missing, run scripts/vendor-intake.sh first"
fi

if [[ -f "$ROOT/vendor/claude-mem-source/package.json" ]]; then
  echo "[3/4] claude-mem source detected"
  echo "      suggested command: (cd vendor/claude-mem-source && npm install && npx claude-mem install)"
else
  echo "[3/4] claude-mem source missing"
fi

if [[ -f "$ROOT/vendor/generic-agent-source/launch.pyw" ]]; then
  echo "[4/4] GenericAgent source detected"
  echo "      suggested command: (cd vendor/generic-agent-source && python launch.pyw --feishu)"
else
  echo "[4/4] GenericAgent source missing"
fi

if [[ -f "$ROOT/vendor/hermes-source/hermes" ]]; then
  echo "[bonus] Hermes source detected"
  echo "        setup command:   bash scripts/setup-hermes-source.sh"
  echo "        gateway command: bash scripts/start-hermes-gateway.sh"
else
  echo "[bonus] Hermes source missing"
fi

echo
echo "forge running at http://127.0.0.1:4338"
