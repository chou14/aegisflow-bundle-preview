#!/usr/bin/env bash
set -uo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
cd "$ROOT"

PASS=0
FAIL=0

ok() { PASS=$((PASS+1)); echo "  ✓ $1"; }
fail() { FAIL=$((FAIL+1)); echo "  ✗ $1"; }

echo "=== Codex Autopilot Feishu 验收 ==="

# 1. feishu-reporter.js 存在
if [ -f apps/worker-codex-autopilot/feishu-reporter.js ]; then
  ok "feishu-reporter.js 存在"
else
  fail "feishu-reporter.js 不存在"
fi

# 2. feishu-reporter.js 导出 dryRun 函数
if grep -q "dryRun\|dry_run\|dryrun" apps/worker-codex-autopilot/feishu-reporter.js 2>/dev/null; then
  ok "feishu-reporter.js 支持 dryRun 模式"
else
  fail "feishu-reporter.js 不支持 dryRun 模式"
fi

# 3. feishu-reporter.js 包含状态推送
if grep -q "reportStep\|reportPause\|reportFailure\|sendStatus" apps/worker-codex-autopilot/feishu-reporter.js 2>/dev/null; then
  ok "feishu-reporter.js 包含状态推送方法"
else
  fail "feishu-reporter.js 缺少状态推送方法"
fi

# 4. codex_policy.yaml 包含 feishu_enabled
if grep -q "feishu_enabled" policies/codex_policy.yaml 2>/dev/null; then
  ok "codex_policy.yaml 包含 feishu_enabled"
else
  fail "codex_policy.yaml 缺少 feishu_enabled"
fi

# 5. codex_policy.yaml 包含 notify_feishu
if grep -q "notify_feishu" policies/codex_policy.yaml 2>/dev/null; then
  ok "codex_policy.yaml 包含 notify_feishu"
else
  fail "codex_policy.yaml 缺少 notify_feishu"
fi

# 6. index.js 引用 feishu-reporter
if grep -q "feishu-reporter\|FeishuReporter" apps/worker-codex-autopilot/index.js 2>/dev/null; then
  ok "index.js 引用 FeishuReporter"
else
  fail "index.js 未引用 FeishuReporter"
fi

# 7. dry-run 推送测试
DRY_RESULT=$(node -e "
  const { FeishuReporter } = require('./apps/worker-codex-autopilot/feishu-reporter.js');
  const r = new FeishuReporter({ root: '$ROOT', dryRun: true });
  const result = r.reportStepStatus({
    event: 'step_completed',
    job_id: 'test_job',
    step_id: 'test_step',
    status: 'PASSED',
    branch: 'autopilot/test'
  });
  process.stdout.write(JSON.stringify(result));
" 2>&1)
if echo "$DRY_RESULT" | grep -q "test_job\|step_completed\|PASSED\|dryRun" 2>/dev/null; then
  ok "dryRun 推送生成正确内容"
else
  fail "dryRun 推送内容不正确: $DRY_RESULT"
fi

echo ""
echo "=== 结果: ${PASS} passed, ${FAIL} failed ==="
[ "$FAIL" -eq 0 ]
