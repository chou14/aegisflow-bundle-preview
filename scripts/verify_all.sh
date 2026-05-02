#!/usr/bin/env bash
set -uo pipefail
# verify_all.sh — Phase 1 Personal OS 全量验收（收集所有结果，不在中途退出）

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT"

PASS_STEPS=0
FAIL_STEPS=0
TOTAL_STEPS=18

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
run_step 9 "Knowledge Engine" bash scripts/acceptance/verify_knowledge_engine.sh

# Step 10
run_step 10 "Learning Engine" bash scripts/acceptance/verify_learning_engine.sh

# Step 11
run_step 11 "Project Factory" bash scripts/acceptance/verify_project_factory.sh

# Step 12
run_step 12 "Product Loop" bash scripts/acceptance/verify_product_loop.sh

# Step 13
run_step 13 "Learning Roadmap" bash scripts/acceptance/verify_learning_roadmap.sh

# Step 14
run_step 14 "TeamOps Dashboard" bash scripts/acceptance/verify_teamops_dashboard.sh

# Step 15
run_step 15 "TeamOps Feishu Commands" bash scripts/acceptance/verify_teamops_feishu_commands.sh

# Step 16
run_step 16 "Device Adapters" bash scripts/acceptance/verify_device_adapters.sh

# Step 17
run_step 17 "Privacy Boundary" bash scripts/acceptance/verify_privacy_boundary.sh

# Step 18
run_step 18 "Sandbox Policy" bash scripts/acceptance/verify_sandbox_policy.sh

echo ""
echo "========================================"
echo "verify_all: ${PASS_STEPS}/${TOTAL_STEPS} steps passed"
if [ "$FAIL_STEPS" -gt 0 ]; then
  echo "verify_all: ${FAIL_STEPS} step(s) FAILED"
  exit 1
else
  echo "verify_all: all steps PASSED"
fi
