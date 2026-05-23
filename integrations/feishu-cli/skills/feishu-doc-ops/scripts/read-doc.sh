#!/usr/bin/env bash
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../../../../.." && pwd)"
TOKEN="${1:-}"
ALLOWLIST=",${FEISHU_DOC_ALLOWLIST:-},"

if [ -z "$TOKEN" ]; then
  echo "usage: read-doc.sh <doc_token>" >&2
  exit 2
fi

case "$ALLOWLIST" in
  *,"$TOKEN",*) ;;
  *)
    echo "doc token is not in FEISHU_DOC_ALLOWLIST" >&2
    exit 3
    ;;
esac

OUT_DIR="$ROOT/runtime/context/feishu-cli"
mkdir -p "$OUT_DIR"
OUT_FILE="$OUT_DIR/${TOKEN}.md"

if [ "${AEGISFLOW_FEISHU_CLI_DRY_RUN:-1}" = "1" ]; then
  {
    echo "# Feishu Doc Dry Run"
    echo
    echo "- token: $TOKEN"
    echo "- mode: dry-run"
  } > "$OUT_FILE"
else
  lark-cli docs content get --token "$TOKEN" --format markdown > "$OUT_FILE"
fi

echo "$OUT_FILE"
