#!/usr/bin/env bash
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
cd "$ROOT"

PORT="${PORT:-49338}"
LOG_DIR="artifacts/acceptance"
LOG_FILE="$LOG_DIR/services-health.log"
mkdir -p "$LOG_DIR"
: > "$LOG_FILE"

PORT="$PORT" AEGISFLOW_BUNDLE_MODE=1 node server.js >>"$LOG_FILE" 2>&1 &
SERVER_PID=$!
cleanup() {
  kill "$SERVER_PID" >/dev/null 2>&1 || true
}
trap cleanup EXIT

for _ in $(seq 1 40); do
  if curl -fsS "http://127.0.0.1:$PORT/api/personal-os/health" >/tmp/aegisflow-health.json 2>>"$LOG_FILE"; then
    break
  fi
  sleep 0.25
done

curl -fsS "http://127.0.0.1:$PORT/" >/dev/null
node -e "const h=require('/tmp/aegisflow-health.json'); if(!h.ok) process.exit(1); console.log(JSON.stringify({ok:true, port:$PORT, documentsIndexed:h.documentsIndexed, roots:h.roots}, null, 2));"
curl -fsS "http://127.0.0.1:$PORT/api/personal-os/openviking/health" >/tmp/aegisflow-openviking-health.json
node -e "const h=require('/tmp/aegisflow-openviking-health.json'); if(!h.ok) process.exit(1); console.log(JSON.stringify({openviking:true, adapter:h.adapter, resources:h.resources}, null, 2));"

