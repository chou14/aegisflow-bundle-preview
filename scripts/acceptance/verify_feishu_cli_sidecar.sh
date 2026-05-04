#!/usr/bin/env bash
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
cd "$ROOT"

PASS=0
FAIL=0

check() {
  local label="$1"
  shift
  echo -n "[feishu-cli] ${label} ... "
  if "$@" >/tmp/aegisflow-feishu-cli.out 2>&1; then
    echo "PASS"
    PASS=$((PASS + 1))
  else
    echo "FAIL"
    cat /tmp/aegisflow-feishu-cli.out
    FAIL=$((FAIL + 1))
  fi
}

check "sidecar skill files exist" bash -lc "test -f integrations/feishu-cli/README.md && test -f integrations/feishu-cli/skills/feishu-doc-ops/SKILL.md"
check "scripts are executable" bash -lc "test -x integrations/feishu-cli/skills/feishu-doc-ops/scripts/read-doc.sh && test -x integrations/feishu-cli/skills/feishu-doc-ops/scripts/write-doc.sh && test -x integrations/feishu-cli/skills/feishu-doc-ops/scripts/create-doc.sh"
check "read-doc enforces allowlist" bash -lc "! AEGISFLOW_FEISHU_CLI_DRY_RUN=1 integrations/feishu-cli/skills/feishu-doc-ops/scripts/read-doc.sh not-allowed-token"
check "read-doc dry-run writes runtime context" bash -lc "FEISHU_DOC_ALLOWLIST=doc_acceptance AEGISFLOW_FEISHU_CLI_DRY_RUN=1 integrations/feishu-cli/skills/feishu-doc-ops/scripts/read-doc.sh doc_acceptance | grep -q 'runtime/context/feishu-cli/doc_acceptance.md'"
check "create-doc dry-run does not call network" bash -lc "AEGISFLOW_FEISHU_CLI_DRY_RUN=1 integrations/feishu-cli/skills/feishu-doc-ops/scripts/create-doc.sh Acceptance | grep -q 'dryRun'"

echo ""
echo "verify_feishu_cli_sidecar: PASS=$PASS FAIL=$FAIL"
[ "$FAIL" -eq 0 ] || exit 1
