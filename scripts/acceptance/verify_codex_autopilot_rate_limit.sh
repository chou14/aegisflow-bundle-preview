#!/usr/bin/env bash
# verify_codex_autopilot_rate_limit.sh — 验收：rate limit 检测与处理
set -uo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
cd "$ROOT"
TEST_ROOT="$(mktemp -d)"
trap 'rm -rf "$TEST_ROOT"' EXIT

PASS=0
FAIL=0

check() {
  local label="$1"; shift
  if "$@" 2>&1; then
    echo "  PASS: $label"
    PASS=$((PASS + 1))
  else
    echo "  FAIL: $label"
    FAIL=$((FAIL + 1))
  fi
}

echo "=== Codex Autopilot Rate Limit Acceptance ==="

# 1. QuotaWindowManager 加载
check "QuotaWindowManager loads" node -e "
  const { QuotaWindowManager } = require('./apps/worker-codex-autopilot/quota-window-manager');
  const m = new QuotaWindowManager({ root: '$TEST_ROOT' });
  console.log('QuotaWindowManager OK');
" 2>&1

# 2. 默认窗口可用
check "default window is open" node -e "
  const { QuotaWindowManager } = require('./apps/worker-codex-autopilot/quota-window-manager');
  const m = new QuotaWindowManager({ root: '$TEST_ROOT' });
  if (!m.isCodexAvailable()) throw new Error('window should be open by default');
" 2>&1

# 3. 记录 rate limit 并写入文件
check "record rate limit writes .jsonl" node -e "
  const { QuotaWindowManager } = require('./apps/worker-codex-autopilot/quota-window-manager');
  const m = new QuotaWindowManager({ root: '$TEST_ROOT' });
  const event = m.recordRateLimit('test_rate_limit', 'step_test');
  const fs = require('fs');
  const exists = fs.existsSync(require('path').join('$TEST_ROOT', 'runtime', 'codex', 'rate-limit-events.jsonl'));
  if (!exists) throw new Error('events file not written');
  console.log('Event recorded:', event.at);
" 2>&1

# 4. rate limit 后窗口关闭
check "window closed after rate limit" node -e "
  const { QuotaWindowManager } = require('./apps/worker-codex-autopilot/quota-window-manager');
  const m = new QuotaWindowManager({ root: '$TEST_ROOT' });
  m.recordRateLimit('test_limit_2', 'step_test_2');
  if (m.isCodexAvailable()) throw new Error('window should be closed after rate limit');
  console.log('Window correctly closed');
" 2>&1

# 5. 可估算下一窗口
check "estimate next window returns future time" node -e "
  const { QuotaWindowManager } = require('./apps/worker-codex-autopilot/quota-window-manager');
  const m = new QuotaWindowManager({ root: '$TEST_ROOT' });
  m.recordRateLimit('test_limit_3', 'step_test_3');
  const next = m.estimateNextWindow();
  const now = new Date();
  if (next <= now) throw new Error('next window should be in the future');
  console.log('Next window:', next.toISOString());
" 2>&1

# 6. 手动标记窗口恢复
check "mark window open works" node -e "
  const { QuotaWindowManager } = require('./apps/worker-codex-autopilot/quota-window-manager');
  const m = new QuotaWindowManager({ root: '$TEST_ROOT' });
  m.recordRateLimit('test_limit_4', 'step_test_4');
  m.markWindowOpen();
  if (!m.isCodexAvailable()) throw new Error('window should be open after markWindowOpen');
  console.log('Window manually reopened');
" 2>&1

# 7. 状态含历史事件计数
check "status includes recent events count" node -e "
  const { QuotaWindowManager } = require('./apps/worker-codex-autopilot/quota-window-manager');
  const m = new QuotaWindowManager({ root: '$TEST_ROOT' });
  m.recordRateLimit('test_limit_5', 'step_test_5');
  const status = m.getStatus();
  if (typeof status.recent_events !== 'number') throw new Error('status missing recent_events');
  console.log('Status OK, recent_events:', status.recent_events);
" 2>&1

# 8. 不绕过平台限制（检查策略）
check "policy says never_bypass_platform_limits" bash -c 'grep -q "never_bypass_platform_limits: true" policies/codex_policy.yaml'

echo ""
echo "Rate limit acceptance: ${PASS}/$((PASS + FAIL)) passed"
[ "$FAIL" -gt 0 ] && exit 1
exit 0
