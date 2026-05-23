#!/usr/bin/env bash
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
cd "$ROOT"

DATE="$(date +%F)"
PASS=0
FAIL=0

check() {
  local label="$1"
  shift
  echo -n "[learning-roadmap] ${label} ... "
  if "$@" >/tmp/aegisflow-learning-roadmap-check.log 2>&1; then
    echo "PASS"
    PASS=$((PASS + 1))
  else
    echo "FAIL"
    cat /tmp/aegisflow-learning-roadmap-check.log
    FAIL=$((FAIL + 1))
  fi
}

node scripts/learning-roadmap/run-learning-roadmap.js --date "$DATE" >/tmp/aegisflow-learning-roadmap-run.json

check "layout exists" test -d knowledge/learning-system
check "personal roadmap written" test -f knowledge/learning-system/personal/roadmap.md
check "team roadmap written" test -f knowledge/learning-system/team/roadmap.md
check "progress has mermaid" grep -q '```mermaid' knowledge/learning-system/progress/personal-progress.md
check "team training dry-run card written" test -f "runtime/feishu-dryrun/${DATE}-learning-training-card.json"
check "skill extracted" test -f knowledge/learning-system/skills/control-loop-product/SKILL.md
check "tutor agent built" test -f knowledge/learning-system/agents/control-loop-product/AGENT.md
check "topics include sources and practice" node -e "const p=require('./knowledge/learning-system/personal/roadmap.json'); if(!p.topics.every(t=>t.sources?.length&&t.goal&&t.practice&&t.outputs?.length)) process.exit(1)"

PORT=4338
while lsof -i :$PORT >/dev/null 2>&1; do PORT=$((PORT + 1)); done
BASE="http://127.0.0.1:$PORT"
PORT=$PORT node server.js >/tmp/aegisflow-learning-roadmap-server.log 2>&1 &
SERVER_PID=$!
trap 'kill $SERVER_PID >/dev/null 2>&1 || true' EXIT
for _ in $(seq 1 30); do
  curl -sf "$BASE/api/personal-os/health" >/dev/null 2>&1 && break
  sleep 0.3
done
check "dashboard API returns ok" bash -lc "curl -sf '$BASE/api/learning-roadmap/dashboard' | grep -q '\"ok\":true'"
check "learning roadmap page served" bash -lc "curl -sf '$BASE/personal-os/learning-roadmap' | grep -q '<!doctype html'"

kill $SERVER_PID >/dev/null 2>&1 || true
wait $SERVER_PID 2>/dev/null || true
trap - EXIT

echo "verify_learning_roadmap: PASS=$PASS FAIL=$FAIL"
[ "$FAIL" -eq 0 ] || exit 1
