#!/usr/bin/env bash
set -uo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
cd "$ROOT"

PASS=0
FAIL=0

ok() { PASS=$((PASS+1)); echo "  ✓ $1"; }
fail() { FAIL=$((FAIL+1)); echo "  ✗ $1"; }

echo "=== Codex Autopilot Sandbox 验收 ==="

# 1. codex_sandbox_policy.yaml 存在
if [ -f policies/codex_sandbox_policy.yaml ]; then
  ok "codex_sandbox_policy.yaml 存在"
else
  fail "codex_sandbox_policy.yaml 不存在"
fi

# 2. 策略中包含 forbidden_paths
if grep -q "forbidden_paths" policies/codex_sandbox_policy.yaml 2>/dev/null; then
  ok "sandbox 策略包含 forbidden_paths"
else
  fail "sandbox 策略缺少 forbidden_paths"
fi

# 3. 策略中包含 allowed_commands
if grep -q "allowed_commands" policies/codex_sandbox_policy.yaml 2>/dev/null; then
  ok "sandbox 策略包含 allowed_commands"
else
  fail "sandbox 策略缺少 allowed_commands"
fi

# 4. 策略中包含 network 限制
if grep -q "network" policies/codex_sandbox_policy.yaml 2>/dev/null; then
  ok "sandbox 策略包含 network 限制"
else
  fail "sandbox 策略缺少 network 限制"
fi

# 5. codex-runner.js 引用 sandbox 模式
if grep -q "sandbox" apps/worker-codex-autopilot/codex-runner.js 2>/dev/null; then
  ok "codex-runner.js 引用 sandbox 配置"
else
  fail "codex-runner.js 未引用 sandbox 配置"
fi

# 6. codex-runner.js 不使用 full-access 默认值
if grep -q "full-access" apps/worker-codex-autopilot/codex-runner.js 2>/dev/null; then
  fail "codex-runner.js 不应默认 full-access"
else
  ok "codex-runner.js 不使用 full-access 默认值"
fi

# 7. index.js 不自动 push main
if grep -q "push.*main\|push.*origin.*main" apps/worker-codex-autopilot/index.js 2>/dev/null; then
  fail "index.js 不应自动 push main"
else
  ok "index.js 不自动 push main"
fi

# 8. codex_policy.yaml 包含 never_push_main
if grep -q "never_push_main" policies/codex_policy.yaml 2>/dev/null; then
  ok "codex_policy.yaml 包含 never_push_main"
else
  fail "codex_policy.yaml 缺少 never_push_main"
fi

# 9. StepSpec.schema.json 包含 allowed_files
if grep -q "allowed_files" packages/codex-contracts/StepSpec.schema.json 2>/dev/null; then
  ok "StepSpec schema 包含 allowed_files"
else
  fail "StepSpec schema 缺少 allowed_files"
fi

# 10. sandbox 策略禁止访问敏感目录
SENSITIVE_PATHS=("~/.ssh" "~/.aws" "~/.config")
FOUND_ALL=true
for p in "${SENSITIVE_PATHS[@]}"; do
  if ! grep -q "$p" policies/codex_sandbox_policy.yaml 2>/dev/null; then
    FOUND_ALL=false
    break
  fi
done
if $FOUND_ALL; then
  ok "sandbox 策略禁止访问 ~/.ssh ~/.aws ~/.config"
else
  fail "sandbox 策略未完整覆盖敏感目录"
fi

echo ""
echo "=== 结果: ${PASS} passed, ${FAIL} failed ==="
[ "$FAIL" -eq 0 ]
