#!/usr/bin/env bash
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
LOG_DIR="$ROOT/logs"

if [[ -f "$LOG_DIR/orchestrator.pid" ]]; then
  kill "$(cat "$LOG_DIR/orchestrator.pid")" || true
  rm -f "$LOG_DIR/orchestrator.pid"
fi

echo "forge orchestrator stopped"
