#!/usr/bin/env bash
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
cd "$ROOT"

PASS=0
FAIL=0
LOG="/tmp/aegisflow-feynman-engine-check.log"

check() {
  local label="$1"
  shift
  echo -n "[feynman] ${label} ... "
  if "$@" >"$LOG" 2>&1; then
    echo "PASS"
    PASS=$((PASS + 1))
  else
    echo "FAIL"
    cat "$LOG"
    FAIL=$((FAIL + 1))
  fi
}

DATE="${ACCEPTANCE_DATE:-$(date +%F)}"

check "directories exist" bash -lc "node -e \"const {FeynmanPublishingEngine}=require('./packages/feynman-publishing'); new FeynmanPublishingEngine({root:process.cwd()});\" && test -d knowledge/feynman/drafts && test -d knowledge/feynman/reviewed && test -d knowledge/feynman/published && test -d knowledge/feynman/feedback"
check "scripts exist" bash -lc "test -f scripts/feynman/generate-output-task.js && test -f scripts/feynman/create-feynman-draft.js && test -f scripts/feynman/scan-sensitive-content.js"
check "daily output task generated" bash -lc "node scripts/feynman/generate-output-task.js --date '$DATE' --topic 'Acceptance Feynman Output' --source-ref knowledge/daily-reading/README.md > /tmp/aegisflow-feynman-task.json && node -e \"const r=require('/tmp/aegisflow-feynman-task.json'); if(!r.taskPath||!r.task.source_refs.length||r.task.publish!==false) process.exit(1);\""
check "draft generated" bash -lc "node scripts/feynman/create-feynman-draft.js --date '$DATE' --topic 'Acceptance Feynman Output' --source-ref knowledge/daily-reading/README.md > /tmp/aegisflow-feynman-draft.json && node -e \"const r=require('/tmp/aegisflow-feynman-draft.json'); if(!r.draft.path||r.draft.publish!==false||r.draft.sensitivity!=='internal') process.exit(1); console.log(r.draft.path);\" > /tmp/aegisflow-feynman-draft-path.txt"
DRAFT_PATH="$(cat /tmp/aegisflow-feynman-draft-path.txt)"
check "draft has publish false mermaid source refs" bash -lc "grep -q 'publish: false' '$DRAFT_PATH' && grep -q 'source_refs:' '$DRAFT_PATH' && grep -q 'mermaid' '$DRAFT_PATH'"
check "sensitive scan passes clean draft" node scripts/feynman/scan-sensitive-content.js --path "$DRAFT_PATH"
check "output debt dashboard written" bash -lc "node scripts/feynman/run-weekly-output-review.js >/tmp/aegisflow-feynman-weekly.json && test -f knowledge/feynman/output-debt.md && grep -q 'Feynman Output Debt' knowledge/feynman/output-debt.md"

PORT=4338
while lsof -i :$PORT >/dev/null 2>&1; do PORT=$((PORT + 1)); done
BASE="http://127.0.0.1:$PORT"
PORT=$PORT node server.js >/tmp/aegisflow-feynman-server.log 2>&1 &
SERVER_PID=$!
trap 'kill "$SERVER_PID" >/dev/null 2>&1 || true' EXIT
for _ in $(seq 1 40); do
  curl -sf "$BASE/api/personal-os/health" >/dev/null 2>&1 && break
  sleep 0.3
done

check "dashboard API returns ok" bash -lc "curl -sf '$BASE/api/personal-os/feynman/dashboard' | grep -q '\"ok\":true'"
check "debt API returns candidates" bash -lc "curl -sf '$BASE/api/personal-os/feynman/debt' | grep -q '\"summary\"'"
check "feynman page served" bash -lc "curl -sf '$BASE/personal-os/feynman' | grep -q '<!doctype html'"
check "feishu /feynman command routed" bash -lc "EVENT_ID=feynman-command-acceptance-\$(date +%s%N); curl -sf -X POST '$BASE/api/feishu/events' -H 'Content-Type: application/json' -H 'X-AegisFlow-Dry-Run: true' -d \"{\\\"event\\\":{\\\"message\\\":{\\\"content\\\":\\\"{\\\\\\\"text\\\\\\\":\\\\\\\"/feynman today\\\\\\\"}\\\"}},\\\"header\\\":{\\\"event_id\\\":\\\"\$EVENT_ID\\\"}}\" | grep -q 'personal-os-command'"
check "feishu dry-run card written" bash -lc "find runtime/feishu-dryrun -name '*feynman-today.json' -print -quit | grep -q feynman"

kill "$SERVER_PID" >/dev/null 2>&1 || true
wait "$SERVER_PID" 2>/dev/null || true
trap - EXIT

echo "verify_feynman_engine: PASS=$PASS FAIL=$FAIL"
[ "$FAIL" -eq 0 ] || exit 1
