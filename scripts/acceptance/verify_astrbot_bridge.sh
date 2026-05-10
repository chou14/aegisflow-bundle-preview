#!/usr/bin/env bash
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
cd "$ROOT"

PASS=0
FAIL=0

check() {
  local label="$1"
  shift
  echo -n "[astrbot] ${label} ... "
  if "$@" >/tmp/aegisflow-astrbot.out 2>&1; then
    echo "PASS"
    PASS=$((PASS + 1))
  else
    echo "FAIL"
    cat /tmp/aegisflow-astrbot.out
    FAIL=$((FAIL + 1))
  fi
}

check "plugin files exist" bash -lc "test -f integrations/astrbot/personal-os-bridge/main.py && test -f integrations/astrbot/personal-os-bridge/metadata.yaml && test -f integrations/astrbot/personal-os-bridge/config.example.yaml"
check "plugin forwards inbox and command endpoints" bash -lc "grep -q '/api/bot/inbox' integrations/astrbot/personal-os-bridge/config.example.yaml && grep -q '/api/bot/command' integrations/astrbot/personal-os-bridge/config.example.yaml"
check "wechat enabled with read_only_pending guard" bash -lc "grep -q 'enabled: true' integrations/astrbot/personal-os-bridge/config.example.yaml && grep -q 'read_only_pending' integrations/astrbot/personal-os-bridge/config.example.yaml && grep -q 'pending.*platform == \"wechat\"' integrations/astrbot/personal-os-bridge/main.py"
check "passive group GitHub links and offline retry are guarded" bash -lc "grep -q '_github_links' integrations/astrbot/personal-os-bridge/main.py && grep -q 'group_no_github_or_wake' integrations/astrbot/personal-os-bridge/main.py && grep -q 'spool.saved' integrations/astrbot/personal-os-bridge/main.py"
check "outbox poller requests wechat platform filter" bash -lc "grep -q '\"platform\": \"wechat\"' integrations/astrbot/personal-os-bridge/main.py && grep -q '\"limit\": \"10\"' integrations/astrbot/personal-os-bridge/main.py"
check "python bridge parses" python3 -m py_compile integrations/astrbot/personal-os-bridge/main.py

echo ""
echo "verify_astrbot_bridge: PASS=$PASS FAIL=$FAIL"
[ "$FAIL" -eq 0 ] || exit 1
