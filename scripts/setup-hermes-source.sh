#!/usr/bin/env bash
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
HERMES_DIR="$ROOT/vendor/hermes-source"

if [[ ! -d "$HERMES_DIR" ]]; then
  echo "hermes-source missing: $HERMES_DIR"
  exit 1
fi

cd "$HERMES_DIR"

if [[ -x "$HERMES_DIR/venv/bin/python" ]]; then
  echo "Hermes venv already exists: $HERMES_DIR/venv"
  exit 0
fi

if [[ ! -x "$HERMES_DIR/setup-hermes.sh" ]]; then
  echo "setup-hermes.sh missing in hermes-source"
  exit 1
fi

echo "Setting up Hermes source in $HERMES_DIR"
bash "$HERMES_DIR/setup-hermes.sh"

