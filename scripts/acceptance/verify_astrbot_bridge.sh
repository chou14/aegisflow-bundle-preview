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
check "outbox poller requests configured platform filters" bash -lc "grep -q 'outbox_platforms' integrations/astrbot/personal-os-bridge/config.example.yaml && grep -q 'cfg\\[\"outbox_platforms\"\\]' integrations/astrbot/personal-os-bridge/main.py && grep -q '\"limit\": \"10\"' integrations/astrbot/personal-os-bridge/main.py"
check "outbox supports wechat feishu telegram matching" bash -lc "grep -q '_platform_matches' integrations/astrbot/personal-os-bridge/main.py && grep -q 'telegram' integrations/astrbot/personal-os-bridge/main.py && grep -q 'feishu' integrations/astrbot/personal-os-bridge/main.py"
check "outbox only acks positive send results" bash -lc "grep -q '_send_chain_by_session' integrations/astrbot/personal-os-bridge/main.py && grep -q 'return bool(await plat._send_to_session' integrations/astrbot/personal-os-bridge/main.py && grep -q 'if sent and msg.get(\"id\")' integrations/astrbot/personal-os-bridge/main.py"
check "telegram platformmetadata normalizes before inbox" bash -lc "grep -q 'meta_match' integrations/astrbot/personal-os-bridge/main.py && grep -q 'return \"telegram\"' integrations/astrbot/personal-os-bridge/main.py"
check "telegram slash commands allow bot username suffix" bash -lc "grep -q '@\\[A-Za-z0-9_\\]' integrations/astrbot/personal-os-bridge/main.py && python3 - <<'PY'
from pathlib import Path
ns = {}
src = Path('integrations/astrbot/personal-os-bridge/main.py').read_text()
exec(compile(src, 'main.py', 'exec'), ns)
assert ns['_slash_command']('/repo@KnowledgeShareBot https://github.com/a/b') == '/repo https://github.com/a/b'
PY"
check "python bridge parses" python3 -m py_compile integrations/astrbot/personal-os-bridge/main.py

echo ""
echo "verify_astrbot_bridge: PASS=$PASS FAIL=$FAIL"
[ "$FAIL" -eq 0 ] || exit 1
