#!/usr/bin/env bash
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
HERMES_DIR="$ROOT/vendor/hermes-source"

if [[ ! -d "$HERMES_DIR" ]]; then
  echo "hermes-source missing: $HERMES_DIR"
  exit 1
fi

if [[ ! -x "$HERMES_DIR/venv/bin/python" ]]; then
  echo "Hermes venv missing. Run: bash scripts/setup-hermes-source.sh"
  exit 1
fi

cd "$HERMES_DIR"
exec "$HERMES_DIR/venv/bin/python" "$HERMES_DIR/hermes" gateway run
