#!/usr/bin/env bash
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
cd "$ROOT"

PASS=0
FAIL=0
LOG="/tmp/aegisflow-public-site-check.log"

check() {
  local label="$1"
  shift
  echo -n "[public-site] ${label} ... "
  if "$@" >"$LOG" 2>&1; then
    echo "PASS"
    PASS=$((PASS + 1))
  else
    echo "FAIL"
    cat "$LOG"
    FAIL=$((FAIL + 1))
  fi
}

mkdir -p knowledge/feynman/reviewed
cat > knowledge/feynman/reviewed/acceptance-public-feynman.md <<'EOF'
---
title: "Acceptance Public Feynman Note"
type: feynman_output
status: reviewed
publish: true
sensitivity: public
source_refs:
  - "knowledge/daily-reading/README.md"
tags:
  - feynman
---

# Acceptance Public Feynman Note

This public note is intentionally generic and contains no private operational details.

```mermaid
flowchart TD
  A[Source] --> B[Explanation]
  B --> C[Practice]
```
EOF

check "base public pages exist" bash -lc "node -e \"const {FeynmanPublishingEngine}=require('./packages/feynman-publishing'); new FeynmanPublishingEngine({root:process.cwd()});\" && test -f public-site/content/index.md && test -f public-site/content/about.md && test -f public-site/content/projects.md && test -f public-site/content/maps.md"
check "sync publishable notes" bash -lc "node scripts/publish/sync-publishable-notes.js > /tmp/aegisflow-public-sync.json && grep -q 'Acceptance Public Feynman Note' public-site/content/feynman/acceptance-public-feynman-note.md"
check "build public site" bash -lc "node scripts/publish/build-public-site.js > /tmp/aegisflow-public-build.json && test -f public-site/dist/index.html && test -f public-site/dist/site.css && test -f public-site/dist/build-manifest.json"
check "article page built" bash -lc "test -f public-site/dist/feynman/acceptance-public-feynman-note.html && grep -q 'Acceptance Public Feynman Note' public-site/dist/feynman/acceptance-public-feynman-note.html"
check "public site excludes private roots" bash -lc "! grep -R 'knowledge/feynman/drafts\\|teamops/risks\\|knowledge/product-loop/raw-events' public-site/dist"
check "deploy scripts exist and are gated" bash -lc "test -f scripts/publish/deploy-vps.sh && test -f scripts/publish/deploy-github-pages-mirror.sh && grep -q 'PUBLISH_DEPLOY_CONFIRMED' scripts/publish/deploy-vps.sh && grep -q 'PUBLISH_GH_PAGES_CONFIRMED' scripts/publish/deploy-github-pages-mirror.sh"

echo "verify_public_site_build: PASS=$PASS FAIL=$FAIL"
[ "$FAIL" -eq 0 ] || exit 1
