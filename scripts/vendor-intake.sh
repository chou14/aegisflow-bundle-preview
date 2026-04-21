#!/usr/bin/env bash
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
LIB_ROOT="$(cd "$ROOT/.." && pwd)/20260419-lib"

copy_if_exists() {
  local source="$1"
  local target="$2"
  if [[ -d "$source" ]]; then
    echo "copy: $source -> $target"
    rm -rf "$target"
    mkdir -p "$(dirname "$target")"
    cp -R "$source" "$target"
  else
    echo "skip missing: $source"
  fi
}

mkdir -p "$ROOT/vendor"

copy_if_exists "$LIB_ROOT/AionUi-main" "$ROOT/vendor/aionui-source"
copy_if_exists "$LIB_ROOT/claude-mem-main" "$ROOT/vendor/claude-mem-source"
copy_if_exists "$LIB_ROOT/GenericAgent-main" "$ROOT/vendor/generic-agent-source"
copy_if_exists "$LIB_ROOT/hermes-agent-main" "$ROOT/vendor/hermes-source"

echo
echo "vendor intake finished."
echo "Next:"
echo "  1. review vendor/aionui-modkit and bridge folders"
echo "  2. run bash scripts/dev-stack-up.sh"
