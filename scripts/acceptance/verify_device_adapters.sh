#!/usr/bin/env bash
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
cd "$ROOT"

PASS=0
FAIL=0

check() {
  local label="$1"
  shift
  echo -n "[device-adapters] ${label} ... "
  if "$@" >/tmp/aegisflow-device-adapter-check.log 2>&1; then
    echo "PASS"
    PASS=$((PASS + 1))
  else
    echo "FAIL"
    cat /tmp/aegisflow-device-adapter-check.log
    FAIL=$((FAIL + 1))
  fi
}

check "package exists" test -f packages/device-adapters/index.js
for adapter in manual-log mock-wearable calendar-task health-connect apple-healthkit-bridge oura garmin fitbit harmonyos-terminal android-xr-terminal; do
  check "$adapter README exists" test -f "packages/device-adapters/$adapter/README.md"
done

node <<'NODE'
const assert = require('assert');
const { listAdapters, recordManualLog, collectNormalizedEvents } = require('./packages/device-adapters');
(async () => {
  const adapters = listAdapters({ root: process.cwd() });
  assert.ok(adapters.length >= 10, 'expected registered adapters');
  assert.ok(adapters.every((adapter) => adapter.emitsSyntheticData === false), 'adapter must not emit synthetic data');
  const event = recordManualLog({
    date: new Date().toISOString().slice(0, 10),
    energy: 3,
    sleepHours: 7,
    focusMinutes: 45,
    notes: 'device adapter acceptance input'
  }, { root: process.cwd() });
  assert.ok(event.id, 'manual event id missing');
  const collected = await collectNormalizedEvents({ root: process.cwd(), since: new Date(Date.now() - 3600000).toISOString() });
  assert.ok(collected.raw.length >= 1, 'raw manual device event missing');
  assert.ok(collected.normalized.length >= 1, 'normalized device event missing');
  console.log(JSON.stringify({ ok: true, adapters: adapters.length, normalized: collected.normalized.length }, null, 2));
})().catch((error) => {
  console.error(error);
  process.exit(1);
});
NODE
PASS=$((PASS + 1))

PORT=4338
while lsof -i :$PORT >/dev/null 2>&1; do PORT=$((PORT + 1)); done
BASE="http://127.0.0.1:$PORT"
PORT=$PORT node server.js >/tmp/aegisflow-device-server.log 2>&1 &
SERVER_PID=$!
trap 'kill $SERVER_PID >/dev/null 2>&1 || true' EXIT
for _ in $(seq 1 30); do
  curl -sf "$BASE/api/personal-os/health" >/dev/null 2>&1 && break
  sleep 0.3
done
check "device adapter API returns ok" bash -lc "curl -sf '$BASE/api/device-adapters' | grep -q '\"ok\":true'"

kill $SERVER_PID >/dev/null 2>&1 || true
wait $SERVER_PID 2>/dev/null || true
trap - EXIT

echo "verify_device_adapters: PASS=$PASS FAIL=$FAIL"
[ "$FAIL" -eq 0 ] || exit 1
