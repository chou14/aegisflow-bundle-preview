#!/usr/bin/env bash
set -euo pipefail

TITLE="${1:-AegisFlow Agent Note}"

if [ "${AEGISFLOW_FEISHU_CLI_DRY_RUN:-1}" = "1" ]; then
  echo "{\"ok\":true,\"dryRun\":true,\"title\":\"$TITLE\"}"
  exit 0
fi

lark-cli docs create --title "$TITLE"
