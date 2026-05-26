#!/usr/bin/env bash
set -uo pipefail
# verify_all.sh — Phase 1 Personal OS 全量验收（收集所有结果，不在中途退出）

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT"

PASS_STEPS=0
FAIL_STEPS=0
TOTAL_STEPS=57

run_step() {
  local step_num="$1" label="$2"
  shift 2
  echo ""
  echo "[${step_num}/${TOTAL_STEPS}] ${label}"
  if "$@" 2>&1; then
    PASS_STEPS=$((PASS_STEPS + 1))
    return 0
  else
    FAIL_STEPS=$((FAIL_STEPS + 1))
    return 1
  fi
}

run_optional_npm_script() {
  local script_name="$1"
  if node -e "const p=require('./package.json'); process.exit(p.scripts && p.scripts['$script_name'] ? 0 : 1)"; then
    npm run "$script_name"
  else
    echo "skip npm script: $script_name"
  fi
}

# Step 1
run_step 1 "install/check dependencies" bash -c '
  if [ -d node_modules ]; then
    npm ls --depth=0 >/dev/null 2>&1 || true
  else
    npm ci
  fi
'

# Step 2
run_step 2 "contract/policy validation" npm run validate:personal-os

# Step 3
run_step 3 "product smoke" npm run personal-os:smoke

# Step 4
run_step 4 "Personal OS Dashboard" bash scripts/acceptance/verify_personal_os_dashboard.sh

# Step 5
run_step 5 "Scheduler" bash scripts/acceptance/verify_scheduler.sh

# Step 6
run_step 6 "URL Ingest" bash scripts/acceptance/verify_ingest.sh

# Step 7
run_step 7 "Engineering Components" bash scripts/acceptance/verify_engineering_components.sh

# Step 8
run_step 8 "Feishu Remote" bash scripts/acceptance/verify_feishu_remote.sh

# Step 9
run_step 9 "No-Fallback Quality Gate" bash scripts/acceptance/verify_no_fallback_gate.sh

# Step 10
run_step 10 "BotOps Inbox" bash scripts/acceptance/verify_bot_inbox.sh

# Step 11
run_step 11 "AstrBot Bridge" bash scripts/acceptance/verify_astrbot_bridge.sh

# Step 12
run_step 12 "BotOps Commands" bash scripts/acceptance/verify_bot_commands.sh

# Step 13
run_step 13 "Consensus Engine" bash scripts/acceptance/verify_consensus_engine.sh

# Step 14
run_step 14 "Trend Sources" bash scripts/acceptance/verify_trend_sources.sh

# Step 15
run_step 15 "WeChat Pending" bash scripts/acceptance/verify_wechat_pending.sh

# Step 16
run_step 16 "Feishu CLI Sidecar" bash scripts/acceptance/verify_feishu_cli_sidecar.sh

# Step 17
run_step 17 "Knowledge Engine" bash scripts/acceptance/verify_knowledge_engine.sh

# Step 18
run_step 18 "Learning Engine" bash scripts/acceptance/verify_learning_engine.sh

# Step 19
run_step 19 "Project Factory" bash scripts/acceptance/verify_project_factory.sh

# Step 20
run_step 20 "Product Loop" bash scripts/acceptance/verify_product_loop.sh

# Step 21
run_step 21 "Learning Roadmap" bash scripts/acceptance/verify_learning_roadmap.sh

# Step 22
run_step 22 "TeamOps Dashboard" bash scripts/acceptance/verify_teamops_dashboard.sh

# Step 23
run_step 23 "TeamOps Feishu Commands" bash scripts/acceptance/verify_teamops_feishu_commands.sh

# Step 24
run_step 24 "Device Adapters" bash scripts/acceptance/verify_device_adapters.sh

# Step 25
run_step 25 "Privacy Boundary" bash scripts/acceptance/verify_privacy_boundary.sh

# Step 26
run_step 26 "Sandbox Policy" bash scripts/acceptance/verify_sandbox_policy.sh

# Step 27
run_step 27 "Feynman Publishing Engine" bash scripts/acceptance/verify_feynman_engine.sh

# Step 28
run_step 28 "Public Site Build" bash scripts/acceptance/verify_public_site_build.sh

# Step 29
run_step 29 "Publish Gate" bash scripts/acceptance/verify_publish_gate.sh

# Step 30
run_step 30 "Sensitive Scan" bash scripts/acceptance/verify_sensitive_scan.sh

# Step 31
run_step 31 "Codex Autopilot Queue" bash scripts/acceptance/verify_codex_autopilot_queue.sh

# Step 32
run_step 32 "Codex Autopilot Checkpoint" bash scripts/acceptance/verify_codex_autopilot_checkpoint.sh

# Step 33
run_step 33 "Codex Autopilot Rate Limit" bash scripts/acceptance/verify_codex_autopilot_rate_limit.sh

# Step 34
run_step 34 "Codex Autopilot Feishu" bash scripts/acceptance/verify_codex_autopilot_feishu.sh

# Step 35
run_step 35 "Codex Autopilot Sandbox" bash scripts/acceptance/verify_codex_autopilot_sandbox.sh

# Step 36
run_step 36 "Multica Bridge" bash scripts/acceptance/verify_multica_bridge.sh

# Step 37
run_step 37 "VPS Deployment Files" bash scripts/acceptance/verify_vps_deploy_files.sh "$ROOT"

# Step 38
run_step 38 "Healthcheck API" bash scripts/acceptance/verify_healthcheck.sh

# Step 39
run_step 39 "Memory Alignment Engine" bash scripts/acceptance/verify_memory_alignment.sh "$ROOT"

# Step 40
run_step 40 "Knowledge Integration Engine" bash scripts/acceptance/verify_knowledge_integration.sh "$ROOT"

# Step 41
run_step 41 "Markdown Preview" bash scripts/acceptance/verify_markdown_preview.sh "$ROOT"

# Step 42
run_step 42 "Dark Mode" bash scripts/acceptance/verify_dark_mode.sh "$ROOT"

# Step 43
run_step 43 "Founder Learning Structure" bash scripts/acceptance/verify_founder_learning_structure.sh "$ROOT"

# Step 44
run_step 44 "Founder Learning Import" bash scripts/acceptance/verify_founder_learning_import.sh "$ROOT"

# Step 45
run_step 45 "Founder Learning Roadmap" bash scripts/acceptance/verify_founder_learning_roadmap.sh "$ROOT"

# Step 46
run_step 46 "Founder Learning Today" bash scripts/acceptance/verify_founder_learning_today.sh "$ROOT"

# Step 47
run_step 47 "Founder Learning Privacy" bash scripts/acceptance/verify_founder_learning_privacy.sh "$ROOT"

# Step 48 — P0-2 环境变量模板
run_step 48 "Env Template (P0-2)" bash scripts/acceptance/verify_env_example.sh "$ROOT"

# Step 49 — P0-4 目录标准化
run_step 49 "Directory Standard (P0-4)" bash scripts/acceptance/verify_directory_standard.sh "$ROOT"

# Step 50 — P0-7 知识库查询
run_step 50 "KB Query API (P0-7)" bash scripts/acceptance/verify_kb_query.sh

# Step 51 — P0-8 BotOps 命令路由
run_step 51 "BotOps Command Router (P0-8)" bash scripts/acceptance/verify_botops_command_router.sh

# Step 52 — P0-8 飞书配置
run_step 52 "Feishu Config (P0-8)" bash scripts/acceptance/verify_feishu_config.sh "$ROOT"

# Step 53 — P0-9 微信 AstrBot
run_step 53 "WeChat AstrBot Config (P0-9)" bash scripts/acceptance/verify_wechat_astrbot_config.sh "$ROOT"

# Step 54 — P0-11 备份恢复
run_step 54 "Backup Restore (P0-11)" bash scripts/acceptance/verify_backup_restore.sh "$ROOT"

# Step 55 — 全量 no-fallback
run_step 55 "No-Fallback Global" bash scripts/acceptance/verify_no_fallback_global.sh "$ROOT"

# Step 56 — PDF 书籍拆解
run_step 56 "Book Digest" bash scripts/acceptance/verify_book_digest.sh

# Step 57 — Source Ingest
run_step 57 "Source Ingest" bash scripts/acceptance/verify_source_ingest.sh

echo ""
echo "========================================"
echo "verify_all: ${PASS_STEPS}/${TOTAL_STEPS} steps passed"
if [ "$FAIL_STEPS" -gt 0 ]; then
  echo "verify_all: ${FAIL_STEPS} step(s) FAILED"
  exit 1
else
  echo "verify_all: all steps PASSED"
fi
