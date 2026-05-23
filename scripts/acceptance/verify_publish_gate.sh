#!/usr/bin/env bash
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
cd "$ROOT"

PASS=0
FAIL=0
LOG="/tmp/aegisflow-publish-gate-check.log"

check() {
  local label="$1"
  shift
  echo -n "[publish-gate] ${label} ... "
  if "$@" >"$LOG" 2>&1; then
    echo "PASS"
    PASS=$((PASS + 1))
  else
    echo "FAIL"
    cat "$LOG"
    FAIL=$((FAIL + 1))
  fi
}

mkdir -p knowledge/feynman/reviewed public-site/content/feynman
rm -f public-site/content/feynman/acceptance-gate-*.md

cat > knowledge/feynman/reviewed/acceptance-gate-public.md <<'EOF'
---
title: "Acceptance Gate Public"
type: feynman_output
status: reviewed
publish: true
sensitivity: public
source_refs:
  - "knowledge/daily-reading/README.md"
tags:
  - feynman
---

# Acceptance Gate Public

Safe public explanation.
EOF

cat > knowledge/feynman/reviewed/acceptance-gate-internal.md <<'EOF'
---
title: "Acceptance Gate Internal"
type: feynman_output
status: reviewed
publish: true
sensitivity: internal
source_refs:
  - "knowledge/daily-reading/README.md"
tags:
  - feynman
---

# Acceptance Gate Internal

This must not be copied because sensitivity is internal.
EOF

cat > knowledge/feynman/reviewed/acceptance-gate-default-private.md <<'EOF'
---
title: "Acceptance Gate Default Private"
type: feynman_output
status: draft
publish: false
sensitivity: public
source_refs:
  - "knowledge/daily-reading/README.md"
tags:
  - feynman
---

# Acceptance Gate Default Private

This must not be copied because publish is false.
EOF

check "publishing policy gated" bash -lc "grep -q 'default_publish: false' policies/publishing_policy.yaml && grep -q 'require_sensitivity_public: true' policies/publishing_policy.yaml && grep -q 'require_source_refs: true' policies/publishing_policy.yaml"
check "sync applies publish and sensitivity gate" bash -lc "node scripts/publish/sync-publishable-notes.js > /tmp/aegisflow-publish-gate-sync.json && test -f public-site/content/feynman/acceptance-gate-public.md && test ! -f public-site/content/feynman/acceptance-gate-internal.md && test ! -f public-site/content/feynman/acceptance-gate-default-private.md"
check "manifest records skipped private notes" bash -lc "grep -q 'sensitivity_not_public' public-site/sync-manifest.json && grep -q 'publish_not_true' public-site/sync-manifest.json"
check "public sync keeps source refs" bash -lc "grep -q 'source_refs:' public-site/content/feynman/acceptance-gate-public.md"

echo "verify_publish_gate: PASS=$PASS FAIL=$FAIL"
[ "$FAIL" -eq 0 ] || exit 1
