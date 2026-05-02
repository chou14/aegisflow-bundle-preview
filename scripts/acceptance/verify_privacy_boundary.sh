#!/usr/bin/env bash
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
cd "$ROOT"

PASS=0
FAIL=0

check() {
  local label="$1"
  shift
  echo -n "[privacy-boundary] ${label} ... "
  if "$@" >/tmp/aegisflow-privacy-check.log 2>&1; then
    echo "PASS"
    PASS=$((PASS + 1))
  else
    echo "FAIL"
    cat /tmp/aegisflow-privacy-check.log
    FAIL=$((FAIL + 1))
  fi
}

check "privacy policy exists" test -f policies/privacy_policy.yaml
check "teamops policy exists" test -f policies/teamops_policy.yaml
check "default publish false in generated engines" bash -c 'grep -rq "publish: false" knowledge/product-loop knowledge/learning-system teamops knowledge/team-learning || grep -rq "\"publish\": false" knowledge/product-loop knowledge/learning-system teamops knowledge/team-learning'
check "no committed-looking API key in generated artifacts" bash -c '! grep -rn "sk-[0-9a-fA-F]\{20,\}\|sk-[A-Za-z0-9_-]\{30,\}" artifacts knowledge teamops runtime policies schemas configs packages scripts docs'
check "risk output avoids personality labels" bash -c '! grep -rn "态度差\|不靠谱\|没责任心\|能力不行" teamops knowledge/team-learning runtime/feishu-dryrun'
check "health recommendation has boundary when diagnosis words appear" bash -c '! grep -rn "诊断\|治疗" knowledge/product-loop 2>/dev/null || grep -rn "这不是诊断或治疗建议" knowledge/product-loop'

echo "verify_privacy_boundary: PASS=$PASS FAIL=$FAIL"
[ "$FAIL" -eq 0 ] || exit 1
