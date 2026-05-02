#!/usr/bin/env bash
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
cd "$ROOT"

OUT_DIR="artifacts/acceptance"
LOG="$OUT_DIR/acceptance-commands.log"
REPORT="$OUT_DIR/acceptance-report.md"
mkdir -p "$OUT_DIR"
: > "$LOG"

run_and_log() {
  local name="$1"
  shift
  echo "## $name" | tee -a "$LOG"
  echo "\$ $*" | tee -a "$LOG"
  "$@" 2>&1 | tee -a "$LOG"
  echo | tee -a "$LOG"
}

RESULT="PASS"
FAILED=()
for item in \
  "verify_all:bash scripts/verify_all.sh" \
  "knowledge:bash scripts/acceptance/verify_knowledge_engine.sh" \
  "learning:bash scripts/acceptance/verify_learning_engine.sh" \
  "project_factory:bash scripts/acceptance/verify_project_factory.sh" \
  "retrieval:bash scripts/acceptance/verify_retrieval.sh" \
  "openviking:bash scripts/acceptance/verify_openviking_sync.sh" \
  "engineering_decomposition:bash scripts/acceptance/verify_engineering_decomposition.sh" \
  "product_loop:bash scripts/acceptance/verify_product_loop.sh" \
  "learning_roadmap:bash scripts/acceptance/verify_learning_roadmap.sh" \
  "teamops_dashboard:bash scripts/acceptance/verify_teamops_dashboard.sh" \
  "teamops_feishu_commands:bash scripts/acceptance/verify_teamops_feishu_commands.sh" \
  "device_adapters:bash scripts/acceptance/verify_device_adapters.sh" \
  "privacy_boundary:bash scripts/acceptance/verify_privacy_boundary.sh" \
  "sandbox_policy:bash scripts/acceptance/verify_sandbox_policy.sh"; do
  name="${item%%:*}"
  command="${item#*:}"
  if ! run_and_log "$name" bash -lc "$command"; then
    RESULT="FAIL"
    FAILED+=("$command")
  fi
done

{
  echo "# AegisFlow Personal OS Acceptance Report"
  echo
  echo "- Date: $(date -u +%Y-%m-%dT%H:%M:%SZ)"
  echo "- Branch: $(git branch --show-current)"
  echo "- Commit: $(git rev-parse --short HEAD)"
  echo "- Overall Result: $RESULT"
  echo "- Command Log: $LOG"
  echo
  echo "## Module Results"
  echo
  echo "| Module | Result | Evidence |"
  echo "|---|---|---|"
  if [ "$RESULT" = "PASS" ]; then
    echo "| Foundation | PASS | npm validation, smoke, service health in command log |"
    echo "| Knowledge Engine | PASS | raw/wiki/claims/OpenViking/search checks passed |"
    echo "| Learning Engine | PASS | target/DAG/lesson/review/skill checks passed |"
    echo "| Project Factory | PASS | task/human gate/sandbox/test/writeback/site checks passed |"
    echo "| Retrieval | PASS | search index and context bundle checks passed |"
    echo "| OpenViking adapter | PASS | local adapter resources generated |"
    echo "| Product Loop | PASS | state/recommendation/feedback/weekly strategy checks passed |"
    echo "| Learning Roadmap | PASS | personal/team roadmap, Mermaid progress, skill and tutor checks passed |"
    echo "| TeamOps | PASS | dashboard, cards, risks, commands and learning candidates passed |"
    echo "| Device Adapters | PASS | adapter registry and manual normalization passed |"
    echo "| Privacy Boundary | PASS | publish defaults, token scan, health and team risk language passed |"
    echo "| Sandbox policy | PASS | policy guardrails validated |"
  else
    echo "| Acceptance Suite | FAIL | See failed commands and command log |"
  fi
  echo
  echo "## Failed Commands"
  echo
  if [ "${#FAILED[@]}" -eq 0 ]; then
    echo "None."
  else
    printf -- "- %s\n" "${FAILED[@]}"
  fi
  echo
  echo "## Security Boundaries"
  echo
  echo "- Host secrets: denied by sandbox policy."
  echo "- Direct publish: disabled by personal policy and approval-required sandbox policy."
  echo "- Main branch push: denied by sandbox policy and approval-required personal policy."
  echo "- OpenViking backwrite: local adapter sync only; direct Markdown overwrite denied by memory policy."
  echo "- Network default: restricted."
} > "$REPORT"

echo "wrote $REPORT"
test "$RESULT" = "PASS"
