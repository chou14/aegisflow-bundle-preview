#!/usr/bin/env bash
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/../.." && pwd)"

echo "=== Verify Public Diagrams ===\n"

node "$ROOT/scripts/publish/render-public-diagrams.js"
EXIT_CODE=$?

if [ $EXIT_CODE -eq 0 ]; then
  echo "\nAll public diagrams rendered successfully."
else
  echo "\nSome public diagrams failed to render. Check report above."
  exit 1
fi
