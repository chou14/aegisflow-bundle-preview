#!/usr/bin/env bash
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
cd "$ROOT"

PASS=0
FAIL=0
LOG="/tmp/aegisflow-sensitive-scan-check.log"
TMP_DIR="$(mktemp -d)"
trap 'rm -rf "$TMP_DIR"' EXIT

check() {
  local label="$1"
  shift
  echo -n "[sensitive-scan] ${label} ... "
  if "$@" >"$LOG" 2>&1; then
    echo "PASS"
    PASS=$((PASS + 1))
  else
    echo "FAIL"
    cat "$LOG"
    FAIL=$((FAIL + 1))
  fi
}

SAFE_FILE="$TMP_DIR/safe.md"
KEY_FILE="$TMP_DIR/key.md"
TEAM_FILE="$TMP_DIR/team.md"
INTRANET_FILE="$TMP_DIR/intranet.md"

printf '# Safe\n\nThis note explains a generic feedback loop.\n' > "$SAFE_FILE"
{
  printf '# Unsafe\n\napi_key: '
  printf 'sk-%s\n' "$(printf 'a%.0s' $(seq 1 32))"
} > "$KEY_FILE"
printf '# Unsafe\n\n这段话包含不允许公开的团队人格评价：不靠谱。\n' > "$TEAM_FILE"
printf '# Unsafe\n\nInternal service lives at 192.168.1.10.\n' > "$INTRANET_FILE"

check "safe file passes" node scripts/feynman/scan-sensitive-content.js --path "$SAFE_FILE"
check "key-like file blocked" bash -lc "! node scripts/feynman/scan-sensitive-content.js --path '$KEY_FILE'"
check "team negative wording blocked" bash -lc "! node scripts/feynman/scan-sensitive-content.js --path '$TEAM_FILE'"
check "intranet detail blocked" bash -lc "! node scripts/feynman/scan-sensitive-content.js --path '$INTRANET_FILE'"
check "publish scan script exists" test -f scripts/publish/scan-before-publish.js

echo "verify_sensitive_scan: PASS=$PASS FAIL=$FAIL"
[ "$FAIL" -eq 0 ] || exit 1
