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
  echo -n "[product-loop] ${label} ... "
  if "$@" >/tmp/aegisflow-product-loop-check.log 2>&1; then
    echo "PASS"
    PASS=$((PASS + 1))
  else
    echo "FAIL"
    cat /tmp/aegisflow-product-loop-check.log
    FAIL=$((FAIL + 1))
  fi
}

check "layout exists" test -d knowledge/product-loop
check "raw event schema exists" test -f schemas/product-loop/raw_event.schema.json
check "recommendation schema exists" test -f schemas/product-loop/recommendation.schema.json

node scripts/product-loop/collect-daily-state.js \
  --manual \
  --date "$DATE" \
  --planned "写入 Product Loop 状态,生成建议,记录反馈" \
  --completed "写入 Product Loop 状态" \
  --focus-minutes 80 \
  --energy 3 \
  --sleep-hours 7 \
  --notes "acceptance product loop input" >/tmp/aegisflow-product-loop-state.json

node scripts/product-loop/generate-recommendations.js --date "$DATE" >/tmp/aegisflow-product-loop-recs.json
node scripts/product-loop/push-recommendations-feishu.js --date "$DATE" --dry-run >/tmp/aegisflow-product-loop-card.json
REC_ID="$(node -e "const fs=require('fs'); const p=JSON.parse(fs.readFileSync('knowledge/product-loop/recommendations/${DATE}.json','utf8')); console.log(p.recommendations[0].id)")"
node scripts/product-loop/record-feedback.js --date "$DATE" --id "$REC_ID" --score 0.85 --note "executed in acceptance" >/tmp/aegisflow-product-loop-feedback.json
node scripts/product-loop/generate-weekly-report.js --date "$DATE" >/tmp/aegisflow-product-loop-weekly.json
node scripts/product-loop/update-strategy.js --date "$DATE" >/tmp/aegisflow-product-loop-strategy.json

check "daily state written" test -f "knowledge/product-loop/daily-state/${DATE}.json"
check "recommendations include evidence" node -e "const p=require('./knowledge/product-loop/recommendations/${DATE}.json'); if(!p.recommendations.every(r=>Array.isArray(r.evidence)&&r.evidence.length&&r.publish===false)) process.exit(1)"
check "feishu dry-run card written" test -f "runtime/feishu-dryrun/${DATE}-product-recommendations.json"
check "feedback written" test -n "$(find knowledge/product-loop/feedback -name 'fb_*.json' -print -quit)"
check "weekly report has rates" node -e "const p=require('./knowledge/product-loop/weekly-reports/${DATE}.json'); if(typeof p.executionRate!=='number'||typeof p.effectiveRate!=='number'||p.publish!==false) process.exit(1)"
check "health wording stays bounded" bash -c '! grep -rn "诊断\|治疗" knowledge/product-loop/recommendations 2>/dev/null || grep -rn "这不是诊断或治疗建议" knowledge/product-loop/recommendations'

PORT=4338
while lsof -i :$PORT >/dev/null 2>&1; do PORT=$((PORT + 1)); done
BASE="http://127.0.0.1:$PORT"
PORT=$PORT node server.js >/tmp/aegisflow-product-loop-server.log 2>&1 &
SERVER_PID=$!
trap 'kill $SERVER_PID >/dev/null 2>&1 || true' EXIT
for _ in $(seq 1 30); do
  curl -sf "$BASE/api/personal-os/health" >/dev/null 2>&1 && break
  sleep 0.3
done
check "today API returns ok" bash -lc "curl -sf '$BASE/api/product-loop/today?date=$DATE' | grep -q '\"ok\":true'"
check "product page served" bash -lc "curl -sf '$BASE/personal-os/product-loop' | grep -q '<!doctype html'"

kill $SERVER_PID >/dev/null 2>&1 || true
wait $SERVER_PID 2>/dev/null || true
trap - EXIT

echo "verify_product_loop: PASS=$PASS FAIL=$FAIL"
[ "$FAIL" -eq 0 ] || exit 1
