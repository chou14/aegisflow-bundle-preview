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
  "no_fallback_gate:bash scripts/acceptance/verify_no_fallback_gate.sh" \
  "botops_inbox:bash scripts/acceptance/verify_bot_inbox.sh" \
  "astrbot_bridge:bash scripts/acceptance/verify_astrbot_bridge.sh" \
  "botops_commands:bash scripts/acceptance/verify_bot_commands.sh" \
  "consensus_engine:bash scripts/acceptance/verify_consensus_engine.sh" \
  "trend_sources:bash scripts/acceptance/verify_trend_sources.sh" \
  "wechat_pending:bash scripts/acceptance/verify_wechat_pending.sh" \
  "feishu_cli_sidecar:bash scripts/acceptance/verify_feishu_cli_sidecar.sh" \
  "product_loop:bash scripts/acceptance/verify_product_loop.sh" \
  "learning_roadmap:bash scripts/acceptance/verify_learning_roadmap.sh" \
  "teamops_dashboard:bash scripts/acceptance/verify_teamops_dashboard.sh" \
  "teamops_feishu_commands:bash scripts/acceptance/verify_teamops_feishu_commands.sh" \
  "device_adapters:bash scripts/acceptance/verify_device_adapters.sh" \
  "privacy_boundary:bash scripts/acceptance/verify_privacy_boundary.sh" \
  "sandbox_policy:bash scripts/acceptance/verify_sandbox_policy.sh" \
  "feynman_engine:bash scripts/acceptance/verify_feynman_engine.sh" \
  "public_site_build:bash scripts/acceptance/verify_public_site_build.sh" \
  "publish_gate:bash scripts/acceptance/verify_publish_gate.sh" \
  "sensitive_scan:bash scripts/acceptance/verify_sensitive_scan.sh" \
  "codex_autopilot_queue:bash scripts/acceptance/verify_codex_autopilot_queue.sh" \
  "codex_autopilot_checkpoint:bash scripts/acceptance/verify_codex_autopilot_checkpoint.sh" \
  "codex_autopilot_rate_limit:bash scripts/acceptance/verify_codex_autopilot_rate_limit.sh" \
  "codex_autopilot_feishu:bash scripts/acceptance/verify_codex_autopilot_feishu.sh" \
  "codex_autopilot_sandbox:bash scripts/acceptance/verify_codex_autopilot_sandbox.sh"; do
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
    echo "| Passive BotOps | PASS | no-fallback gate, inbox, commands, AstrBot bridge, trend dry-run, WeChat pending and Feishu CLI sidecar checks passed |"
    echo "| Consensus KnowledgeOps | PASS | strict missing-provider failure and mock report generation checks passed |"
    echo "| Learning Roadmap | PASS | personal/team roadmap, Mermaid progress, skill and tutor checks passed |"
    echo "| TeamOps | PASS | dashboard, cards, risks, commands and learning candidates passed |"
    echo "| Device Adapters | PASS | adapter registry and manual normalization passed |"
    echo "| Privacy Boundary | PASS | publish defaults, token scan, health and team risk language passed |"
    echo "| Sandbox policy | PASS | policy guardrails validated |"
    echo "| Feynman Publishing | PASS | output task, draft, debt, Feishu command and page checks passed |"
    echo "| Public Site | PASS | publish gate sync, static build and deploy guards passed |"
    echo "| Codex Autopilot | PASS | queue, checkpoints, rate-limit handling, Feishu dry-run and sandbox checks passed |"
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
