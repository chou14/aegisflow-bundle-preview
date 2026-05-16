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

PORT=$PORT node server.js >/dev/null 2>&1 &
SERVER_PID=$!
for _ in $(seq 1 30); do
  curl -sf "$BASE/api/personal-os/health" >/dev/null 2>&1 && break
  sleep 0.5
done

check() {
  local label="$1"
  shift
  echo -n "[twitter] ${label} ... "
  if "$@" >/tmp/aegisflow-twitter.out 2>&1; then
    echo "PASS"
    PASS=$((PASS + 1))
  else
    echo "FAIL"
    cat /tmp/aegisflow-twitter.out
    FAIL=$((FAIL + 1))
  fi
}

check "adapter dry-run returns structured items" bash -lc "
  node -e \"
    const { fetchRecentTweets } = require('./apps/worker-botops/twitter-api-adapter');
    fetchRecentTweets({ root: '$ROOT', accounts: ['alice2024'], dryRun: true }).then(r => {
      if (!r.ok || !r.dryRun || !Array.isArray(r.items) || r.items.length !== 1) process.exit(1);
      const item = r.items[0];
      if (item.username !== 'alice2024' || item.source !== 'twitter_api') process.exit(1);
      console.log(JSON.stringify(r));
    });
  \"
"

check "adapter handles empty accounts gracefully" bash -lc "
  node -e \"
    const { fetchRecentTweets } = require('./apps/worker-botops/twitter-api-adapter');
    fetchRecentTweets({ root: '$ROOT', accounts: [], dryRun: true }).then(r => {
      if (!r.ok || r.items.length !== 0) process.exit(1);
      console.log('ok');
    });
  \"
"

check "extractGithubUrls finds github links in tweet text" bash -lc "
  node -e \"
    const { extractGithubUrls } = require('./apps/worker-botops/twitter-api-adapter');
    const urls = extractGithubUrls('Check out https://github.com/facebook/react and https://github.com/spring-projects/spring-boot!');
    if (urls.length !== 2) process.exit(1);
    if (!urls.includes('https://github.com/facebook/react')) process.exit(1);
    if (!urls.includes('https://github.com/spring-projects/spring-boot')) process.exit(1);
    console.log('urls:', urls);
  \"
"

check "CLI dry-run exits cleanly" bash -lc "
  node scripts/botops/run-twitter.js --dry-run | grep -q 'dryRun'
"

check "CLI --help displays usage" bash -lc "
  node scripts/botops/run-twitter.js --help | grep -q 'Twitter'
"

echo ""
echo "verify_twitter_api: PASS=$PASS FAIL=$FAIL"
[ "$FAIL" -eq 0 ] || exit 1
