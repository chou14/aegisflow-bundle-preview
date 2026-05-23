#!/usr/bin/env bash
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
cd "$ROOT"

PASS=0
FAIL=0
PORT=4338
while lsof -i :$PORT >/dev/null 2>&1; do PORT=$((PORT + 1)); done
BASE="http://127.0.0.1:$PORT"
SERVER_PID=""

cleanup() {
  if [ -n "$SERVER_PID" ]; then
    kill "$SERVER_PID" 2>/dev/null || true
    wait "$SERVER_PID" 2>/dev/null || true
  fi
}
trap cleanup EXIT

check() {
  local label="$1"
  shift
  echo -n "[consensus] ${label} ... "
  if "$@" >/tmp/aegisflow-consensus.out 2>&1; then
    echo "PASS"
    PASS=$((PASS + 1))
  else
    echo "FAIL"
    cat /tmp/aegisflow-consensus.out
    FAIL=$((FAIL + 1))
  fi
}

check "strict missing profiles fail without fallback" bash -lc '
  TMP="$(mktemp)"
  printf "{\"agentProfiles\":{}}" > "$TMP"
  AEGISFLOW_PROVIDER_CONFIG_PATH="$TMP" node - <<'"'"'NODE'"'"'
const { runConsensus } = require("./packages/consensus-engine");
runConsensus(process.cwd(), { question: "如何做被动知识采集？" })
  .then(() => { throw new Error("strict consensus unexpectedly passed"); })
  .catch((error) => {
    if (error.code !== "CONSENSUS_PROFILE_NOT_READY") throw error;
  });
NODE
'

PORT=$PORT node server.js >/dev/null 2>&1 &
SERVER_PID=$!
for _ in $(seq 1 30); do
  curl -sf "$BASE/api/personal-os/health" >/dev/null 2>&1 && break
  sleep 0.5
done

check "mock consensus writes report" bash -lc "
  curl -sf -X POST '$BASE/api/consensus/run' -H 'Content-Type: application/json' -d '{\"question\":\"如何设计被动知识采集？\",\"mock\":true}' |
  tee /tmp/aegisflow-consensus-response.json |
  grep -q 'knowledge/outputs/consensus'
"

check "consensus job API lists jobs" bash -lc "curl -sf '$BASE/api/personal-os/botops/consensus' | grep -q '\"jobs\"'"

echo ""
echo "verify_consensus_engine: PASS=$PASS FAIL=$FAIL"
[ "$FAIL" -eq 0 ] || exit 1
