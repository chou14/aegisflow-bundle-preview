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
  echo -n "[teamops] ${label} ... "
  if "$@" >/tmp/aegisflow-teamops-check.log 2>&1; then
    echo "PASS"
    PASS=$((PASS + 1))
  else
    echo "FAIL"
    cat /tmp/aegisflow-teamops-check.log
    FAIL=$((FAIL + 1))
  fi
}

node scripts/teamops/generate-task-card.js --ensure-task --date "$DATE" >/tmp/aegisflow-teamops-task-card.json
node scripts/teamops/generate-standup-card.js --record --date "$DATE" >/tmp/aegisflow-teamops-standup-card.json
node scripts/teamops/generate-review-card.js --ensure-review --date "$DATE" >/tmp/aegisflow-teamops-review-card.json
node scripts/teamops/detect-team-risks.js --card --date "$DATE" >/tmp/aegisflow-teamops-risk-card.json
node scripts/teamops/generate-tech-sharing-candidates.js --date "$DATE" >/tmp/aegisflow-teamops-share.json
node scripts/teamops/generate-weekly-retro.js --date "$DATE" >/tmp/aegisflow-teamops-retro.json

check "teamops layout exists" test -d teamops
check "task files written" test -n "$(find teamops/tasks -name 'task_*.json' -print -quit)"
check "standup written" test -n "$(find teamops/standups -name 'standup_*.json' -print -quit)"
check "review has ai_summary" bash -c 'grep -rq "ai_summary" teamops/reviews || grep -rq "Codex 初审摘要" teamops/reviews'
check "risk report written" test -f "teamops/risks/${DATE}.json"
check "team learning candidates written" test -f "knowledge/team-learning/shares/${DATE}-candidates.md"
check "dry-run cards written" bash -c "test -f runtime/feishu-dryrun/${DATE}-team-task-card.json && test -f runtime/feishu-dryrun/${DATE}-team-standup-card.json && test -f runtime/feishu-dryrun/${DATE}-team-review-card.json && test -f runtime/feishu-dryrun/${DATE}-team-risk-card.json"
check "risk output avoids forbidden labels" bash -c '! grep -rn "态度差\|不靠谱\|没责任心\|能力不行" teamops knowledge/team-learning runtime/feishu-dryrun'

PORT=4338
while lsof -i :$PORT >/dev/null 2>&1; do PORT=$((PORT + 1)); done
BASE="http://127.0.0.1:$PORT"
PORT=$PORT node server.js >/tmp/aegisflow-teamops-server.log 2>&1 &
SERVER_PID=$!
trap 'kill $SERVER_PID >/dev/null 2>&1 || true' EXIT
for _ in $(seq 1 30); do
  curl -sf "$BASE/api/personal-os/health" >/dev/null 2>&1 && break
  sleep 0.3
done
check "team dashboard API returns ok" bash -lc "curl -sf '$BASE/api/teamops/dashboard' | grep -q '\"ok\":true'"
check "team page served" bash -lc "curl -sf '$BASE/personal-os/team' | grep -q '<!doctype html'"

kill $SERVER_PID >/dev/null 2>&1 || true
wait $SERVER_PID 2>/dev/null || true
trap - EXIT

echo "verify_teamops_dashboard: PASS=$PASS FAIL=$FAIL"
[ "$FAIL" -eq 0 ] || exit 1
