#!/usr/bin/env bash
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
cd "$ROOT"

PASS=0
FAIL=0
REPORT="$ROOT/artifacts/acceptance/multica-bridge-report.md"
TRACE_ID="acceptance-multica-bridge-$(date +%s)-$$"
SERVER_PID=""

cleanup() {
  if [ -n "$SERVER_PID" ]; then
    kill "$SERVER_PID" >/dev/null 2>&1 || true
    wait "$SERVER_PID" >/dev/null 2>&1 || true
  fi
}
trap cleanup EXIT

check() {
  local label="$1"
  shift
  echo -n "[multica-bridge] ${label} ... "
  if "$@" >/tmp/aegisflow-multica-bridge.out 2>&1; then
    echo "PASS"
    PASS=$((PASS + 1))
  else
    echo "FAIL"
    cat /tmp/aegisflow-multica-bridge.out
    FAIL=$((FAIL + 1))
  fi
}

check "bridge package exposes P0-P3 status" node -e "
  const { MulticaBridge } = require('./packages/multica-bridge');
  const bridge = new MulticaBridge({ root: process.cwd() });
  const status = bridge.status();
  if (!status.ok || status.phase !== 'P0-P3') process.exit(1);
  if (!status.p0.sideBySideDeployment || !status.p1.bridgeEnabled || !status.p2.completionWritebackEnabled) process.exit(1);
  if (!status.p3.publishRequiresHumanApproval || status.p3.directMainPushAllowed) process.exit(1);
"

check "policy blocks publish/main/deploy bypass" bash -lc "
  grep -q 'no_direct_main_push: true' policies/multica_bridge_policy.yaml &&
  grep -q 'no_production_deploy_by_agent: true' policies/multica_bridge_policy.yaml &&
  grep -q 'publish_requires_human_approval: true' policies/multica_bridge_policy.yaml &&
  grep -q 'sandbox_bypass' policies/multica_bridge_policy.yaml
"

check "dry-run issue handoff writes traceable record" bash -lc "
  node scripts/multica-bridge/create-issue.js \
    --title 'Acceptance Multica Bridge Issue' \
    --trace-id '$TRACE_ID' \
    --priority medium \
    --acceptance='npm run validate:personal-os' \
    --acceptance='npm run personal-os:smoke' \
    --acceptance='bash scripts/verify_all.sh' \
    --prompt 'Verify AegisFlow and Multica bridge collaboration.' \
    > /tmp/aegisflow-multica-issue.json &&
  node -e \"
    const fs = require('fs');
    const r = JSON.parse(fs.readFileSync('/tmp/aegisflow-multica-issue.json', 'utf8'));
    if (!r.ok || !r.dryRun || r.traceId !== '$TRACE_ID') process.exit(1);
    if (!r.command.args.includes('create')) process.exit(1);
    if (!fs.existsSync(r.recordPath)) process.exit(1);
  \"
"

PORT=4338
while lsof -i ":$PORT" >/dev/null 2>&1; do
  PORT=$((PORT + 1))
done
BASE="http://127.0.0.1:$PORT"
PORT=$PORT node server.js >/tmp/aegisflow-multica-bridge-server.log 2>&1 &
SERVER_PID=$!

for _ in $(seq 1 20); do
  curl -sf "$BASE/api/personal-os/health" >/dev/null 2>&1 && break
  sleep 0.5
done

check "bridge status API returns ok" bash -lc "curl -sf '$BASE/api/personal-os/multica/bridge/status' | grep -q '\"ok\":true'"

node -e "
  const fs = require('fs');
  fs.writeFileSync('/tmp/aegisflow-multica-completion.json', JSON.stringify({
    traceId: '$TRACE_ID',
    issueId: 'MUL-acceptance',
    issueIdentifier: 'MUL-acceptance',
    status: 'done',
    summary: 'Acceptance callback proves Multica completion can write back into AegisFlow.',
    acceptance: [
      { command: 'npm run validate:personal-os', passed: true },
      { command: 'npm run personal-os:smoke', passed: true },
      { command: 'bash scripts/verify_all.sh', passed: true }
    ],
    artifacts: [
      { label: 'Bridge handoff', path: 'runtime/multica-bridge/issues/$TRACE_ID.json' }
    ]
  }));
"

check "completion endpoint writes acceptance artifact" bash -lc "
  curl -sf -X POST '$BASE/api/personal-os/multica/bridge/completion' \
    -H 'Content-Type: application/json' \
    -d @/tmp/aegisflow-multica-completion.json \
    > /tmp/aegisflow-multica-completion-response.json &&
  node -e \"
    const fs = require('fs');
    const r = JSON.parse(fs.readFileSync('/tmp/aegisflow-multica-completion-response.json', 'utf8'));
    if (!r.ok || !r.acceptanceReportPath) process.exit(1);
    if (!fs.existsSync(r.acceptanceReportPath)) process.exit(1);
    const md = fs.readFileSync(r.acceptanceReportPath, 'utf8');
    if (!md.includes('Multica Bridge Acceptance Report')) process.exit(1);
    if (!md.includes('Direct push to main: blocked')) process.exit(1);
  \"
"

check "dashboard exposes Multica bridge state" bash -lc "
  curl -sf '$BASE/api/personal-os/dashboard' > /tmp/aegisflow-dashboard-multica.json &&
  node -e \"
    const fs = require('fs');
    const d = JSON.parse(fs.readFileSync('/tmp/aegisflow-dashboard-multica.json', 'utf8'));
    if (!d.multicaBridge || !d.multicaBridge.counts) process.exit(1);
    if (!d.multicaBridge.guardrails.publishRequiresHumanApproval) process.exit(1);
    if (d.multicaBridge.guardrails.directMainPushAllowed) process.exit(1);
  \"
"

check "Personal OS UI includes Multica route and panel" bash -lc "
  grep -q '/personal-os/multica' public/personal-os.html &&
  grep -q 'multica-panel' public/personal-os.html &&
  grep -q 'renderMulticaBridge' public/personal-os.js
"

node -e "
  const fs = require('fs');
  const report = [
    '# Multica Bridge Verification',
    '',
    '- Trace ID: $TRACE_ID',
    '- Command: bash scripts/acceptance/verify_multica_bridge.sh',
    '- Result: PASS=' + $PASS + ' FAIL=' + $FAIL,
    '',
    '## Covered Acceptance',
    '',
    '- P0 side-by-side local deployment contract',
    '- P1 AegisFlow to Multica issue handoff',
    '- P2 Multica completion writeback to artifacts/acceptance and dashboard',
    '- P3 human approval gate for publish/main/deploy',
    ''
  ].join('\n');
  fs.mkdirSync('artifacts/acceptance', { recursive: true });
  fs.writeFileSync('$REPORT', report);
"

echo ""
echo "verify_multica_bridge: PASS=$PASS FAIL=$FAIL"
[ "$FAIL" -eq 0 ] || exit 1
