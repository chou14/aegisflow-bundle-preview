#!/usr/bin/env bash
set -euo pipefail

TOKEN="${1:-}"
MARKDOWN_FILE="${2:-}"
ALLOWLIST=",${FEISHU_DOC_ALLOWLIST:-},"

if [ -z "$TOKEN" ] || [ -z "$MARKDOWN_FILE" ]; then
  echo "usage: write-doc.sh <doc_token> <markdown_file>" >&2
  exit 2
fi

case "$ALLOWLIST" in
  *,"$TOKEN",*) ;;
  *)
    echo "doc token is not in FEISHU_DOC_ALLOWLIST" >&2
    exit 3
    ;;
esac

if [ ! -f "$MARKDOWN_FILE" ]; then
  echo "markdown file not found: $MARKDOWN_FILE" >&2
  exit 4
fi

if [ "${AEGISFLOW_FEISHU_CLI_DRY_RUN:-1}" = "1" ]; then
  echo "{\"ok\":true,\"dryRun\":true,\"token\":\"$TOKEN\",\"source\":\"$MARKDOWN_FILE\"}"
  exit 0
fi

lark-cli docs content update --token "$TOKEN" --format markdown --file "$MARKDOWN_FILE"
