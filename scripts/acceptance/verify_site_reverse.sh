#!/usr/bin/env bash
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
cd "$ROOT"

PASS=0
FAIL=0

check() {
  local label="$1"
  shift
  echo -n "[site-reverse] ${label} ... "
  if "$@" >/tmp/aegisflow-rev.out 2>&1; then
    echo "PASS"
    PASS=$((PASS + 1))
  else
    echo "FAIL"
    cat /tmp/aegisflow-rev.out
    FAIL=$((FAIL + 1))
  fi
}

check "adapter rejects invalid URL" bash -lc "
  node -e \"
    const { reverseSite } = require('./apps/worker-botops/site-reverse-adapter');
    reverseSite('not-a-url', { dryRun: false }).catch(e => {
      if (e.code === 'INVALID_URL') { console.log('ok'); process.exit(0); }
      process.exit(1);
    });
  \"
"

check "adapter dry-run returns report structure" bash -lc "
  node -e \"
    const { reverseSite } = require('./apps/worker-botops/site-reverse-adapter');
    reverseSite('https://example.com', { dryRun: true }).then(report => {
      if (!report.ok || !report.dryRun || !Array.isArray(report.frameworks) || !Array.isArray(report.backend) || !report.traceId) process.exit(1);
      console.log(JSON.stringify(report));
    });
  \"
"

check "adapter reverse example.com returns valid report" bash -lc "
  node -e \"
    const { reverseSite } = require('./apps/worker-botops/site-reverse-adapter');
    reverseSite('https://example.com', { timeoutMs: 10000 }).then(report => {
      if (!report.ok || typeof report.htmlSize !== 'number' || report.htmlSize < 100) process.exit(1);
      if (!report.meta || !report.meta.title) process.exit(1);
      console.log('htmlSize:', report.htmlSize, 'frameworks:', report.frameworks.length, 'backend:', report.backend.length);
    });
  \"
"

check "extractMetaTags returns object" bash -lc "
  node -e \"
    const { extractMetaTags } = require('./apps/worker-botops/site-reverse-adapter');
    const tags = extractMetaTags('<meta name=\\\"description\\\" content=\\\"test\\\"><meta property=\\\"og:title\\\" content=\\\"hello\\\">');
    if (tags['description'] !== 'test' || tags['og:title'] !== 'hello') process.exit(1);
    console.log('meta:', JSON.stringify(tags));
  \"
"

check "extractScripts finds script sources" bash -lc "
  node -e \"
    const { extractScripts } = require('./apps/worker-botops/site-reverse-adapter');
    const scripts = extractScripts('<script src=\\\"/app.js\\\"></script><script src=\\\"/vendor.js\\\"></script>');
    if (scripts.length !== 2 || scripts[0] !== '/app.js' || scripts[1] !== '/vendor.js') process.exit(1);
    console.log('scripts:', scripts);
  \"
"

check "framework fingerprint detects React" bash -lc "
  node -e \"
    const { reverseSite } = require('./apps/worker-botops/site-reverse-adapter');
    const html = '<html><head><title>Test</title></head><body><div id=\\\"root\\\" data-reactroot=\\\"\\\"><script src=\\\"/_next/static/chunks/main.js\\\"></script></div></body></html>';
    const { FRAMEWORK_FINGERPRINTS } = require('./apps/worker-botops/site-reverse-adapter');
    const found = FRAMEWORK_FINGERPRINTS.filter(fp => fp.pattern.test(html));
    const names = [...new Set(found.map(f => f.name))];
    if (!names.includes('Next.js (React)') || !names.includes('React')) process.exit(1);
    console.log('detected:', names);
  \"
"

echo ""
echo "verify_site_reverse: PASS=$PASS FAIL=$FAIL"
[ "$FAIL" -eq 0 ] || exit 1
