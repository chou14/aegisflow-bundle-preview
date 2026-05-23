#!/usr/bin/env bash
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
cd "$ROOT"

PASS=0
FAIL=0

LOG_DIR="$ROOT/runtime/logs/personal-os"
mkdir -p "$LOG_DIR"

check() {
  local label="$1"
  shift
  echo -n "[structured-log] ${label} ... "
  if "$@" >/tmp/aegisflow-log.out 2>&1; then
    echo "PASS"
    PASS=$((PASS + 1))
  else
    echo "FAIL"
    cat /tmp/aegisflow-log.out
    FAIL=$((FAIL + 1))
  fi
}

check "createLogger produces logger with traceId" bash -lc "
  node -e \"
    const { createLogger } = require('./packages/structured-logger');
    const log = createLogger({ root: '$ROOT', module: 'test', traceId: 'tr_test123' });
    if (log.traceId !== 'tr_test123') process.exit(1);
    if (typeof log.log !== 'function') process.exit(1);
    console.log('traceId:', log.traceId);
  \"
"

check "log writes JSONL line with required fields" bash -lc "
  node -e \"
    const fs = require('fs');
    const { createLogger } = require('./packages/structured-logger');
    const traceId = 'tr_write_test';
    const log = createLogger({ root: '$ROOT', module: 'verify', traceId });
    log.log({
      op: 'test_write',
      status: 'ok',
      costMs: 42,
      assumptions: ['network available'],
      decision: 'use cached data',
      reason: 'cache hit rate > 95%'
    });
    // Verify the file exists and contains the entry
    const fp = log.getFilePath();
    const content = fs.readFileSync(fp, 'utf8');
    const parsed = JSON.parse(content.trim().split('\n').pop());
    if (parsed.trace_id !== traceId) process.exit(1);
    if (parsed.op !== 'test_write') process.exit(1);
    if (parsed.cost_ms !== 42) process.exit(1);
    if (!parsed.decision || !parsed.reason) process.exit(1);
    console.log('written:', parsed.op, 'cost:', parsed.cost_ms + 'ms');
  \"
"

check "ok shortcut writes status ok" bash -lc "
  node -e \"
    const fs = require('fs');
    const { createLogger } = require('./packages/structured-logger');
    const log = createLogger({ root: '$ROOT', module: 'verify', traceId: 'tr_ok_test' });
    log.ok('fetch_tweets', { costMs: 150, extra: { count: 5 } });
    const fp = log.getFilePath();
    const content = fs.readFileSync(fp, 'utf8');
    const last = JSON.parse(content.trim().split('\n').pop());
    if (last.status !== 'ok' || last.cost_ms !== 150) process.exit(1);
    console.log('status:', last.status);
  \"
"

check "warn shortcut writes status warn" bash -lc "
  node -e \"
    const fs = require('fs');
    const { createLogger } = require('./packages/structured-logger');
    const log = createLogger({ root: '$ROOT', module: 'verify', traceId: 'tr_warn_test' });
    log.warn('api_rate_limit', { extra: { remaining: 3 } });
    const fp = log.getFilePath();
    const content = fs.readFileSync(fp, 'utf8');
    const last = JSON.parse(content.trim().split('\n').pop());
    if (last.status !== 'warn') process.exit(1);
    console.log('status:', last.status);
  \"
"

check "errorLeg shortcut logs error with stack" bash -lc "
  node -e \"
    const fs = require('fs');
    const { createLogger } = require('./packages/structured-logger');
    const log = createLogger({ root: '$ROOT', module: 'verify', traceId: 'tr_err_test' });
    const err = new Error('connection refused');
    err.code = 'ECONNREFUSED';
    log.errorLog('api_call', { error: err, extra: { url: 'https://api.example.com' } });
    const fp = log.getFilePath();
    const content = fs.readFileSync(fp, 'utf8');
    const last = JSON.parse(content.trim().split('\n').pop());
    if (last.status !== 'error') process.exit(1);
    if (!last.error || !last.error.stack) process.exit(1);
    if (last.error.code !== 'ECONNREFUSED') process.exit(1);
    if (last.extra.url !== 'https://api.example.com') process.exit(1);
    console.log('error:', last.error.message, 'code:', last.error.code);
  \"
"

check "generateTraceId produces unique IDs" bash -lc "
  node -e \"
    const { generateTraceId } = require('./packages/structured-logger');
    const ids = new Set();
    for (let i = 0; i < 100; i++) ids.add(generateTraceId());
    if (ids.size !== 100) process.exit(1);
    console.log('unique ids:', ids.size);
  \"
"

check "chain creates child logger with same traceId" bash -lc "
  node -e \"
    const { createLogger, chain } = require('./packages/structured-logger');
    const parent = createLogger({ root: '$ROOT', module: 'parent', traceId: 'tr_chain' });
    const child = chain(parent, 'child');
    if (child.traceId !== 'tr_chain') process.exit(1);
    console.log('child traceId:', child.traceId);
  \"
"

check "log auto-generates traceId when not provided" bash -lc "
  node -e \"
    const { createLogger } = require('./packages/structured-logger');
    const log = createLogger({ root: '$ROOT', module: 'auto' });
    if (!log.traceId || log.traceId.length < 8) process.exit(1);
    console.log('auto traceId:', log.traceId);
  \"
"

check "log file is valid JSONL and grepable" bash -lc "
  node -e \"
    const fs = require('fs');
    const { createLogger } = require('./packages/structured-logger');
    const modId = 'grep_' + Date.now();
    const log = createLogger({ root: '$ROOT', module: modId, traceId: 'tr_grep' });
    log.ok('signal'); log.warn('threshold'); log.errorLog('panic', { error: new Error('boom') });
    const fp = log.getFilePath();
    const lines = fs.readFileSync(fp, 'utf8').trim().split('\n');
    if (lines.length !== 3) process.exit(1);
    for (const line of lines) { JSON.parse(line); }
    console.log('valid JSONL lines:', lines.length);
  \"
"

echo ""
echo "verify_structured_log: PASS=$PASS FAIL=$FAIL"
[ "$FAIL" -eq 0 ] || exit 1
