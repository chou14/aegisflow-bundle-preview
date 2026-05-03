#!/usr/bin/env bash
# verify_codex_autopilot_checkpoint.sh — 验收：断点续跑
set -uo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
cd "$ROOT"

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

echo "=== Codex Autopilot Checkpoint Acceptance ==="

# 1. checkpoint 目录存在
check "checkpoint dir exists" test -d runtime/codex/checkpoints

# 2. CheckpointManager 可加载
check "CheckpointManager loads" node -e "
  const { CheckpointManager } = require('./apps/worker-codex-autopilot/checkpoint-manager');
  const m = new CheckpointManager({ root: '$ROOT' });
  console.log('CheckpointManager OK');
" 2>&1

# 3. 创建 checkpoint
check "create checkpoint" node -e "
  const { CheckpointManager } = require('./apps/worker-codex-autopilot/checkpoint-manager');
  const m = new CheckpointManager({ root: '$ROOT' });
  const c = m.create({
    jobId: 'test_job_001',
    stepId: 'step_001',
    runId: 'test_run_001',
    status: 'COMPLETED',
    gitCommit: 'abc123',
    acceptancePassed: [true, true],
    acceptanceCommands: ['echo ok', 'echo ok2'],
    handoffNotes: 'Test checkpoint'
  });
  console.log('Created:', c.checkpoint_id);
  const fetched = m.get(c.checkpoint_id);
  if (!fetched || fetched.status !== 'COMPLETED') throw new Error('fetch failed');
" 2>&1

# 4. 按 Job 列出 checkpoint
check "list checkpoints by job" node -e "
  const { CheckpointManager } = require('./apps/worker-codex-autopilot/checkpoint-manager');
  const m = new CheckpointManager({ root: '$ROOT' });
  const list = m.listByJob('test_job_001');
  if (list.length === 0) throw new Error('no checkpoints');
  console.log('Found', list.length, 'checkpoints');
" 2>&1

# 5. 获取最新 checkpoint
check "get latest checkpoint" node -e "
  const { CheckpointManager } = require('./apps/worker-codex-autopilot/checkpoint-manager');
  const m = new CheckpointManager({ root: '$ROOT' });
  const latest = m.getLatestByJob('test_job_001');
  if (!latest) throw new Error('no latest checkpoint');
  console.log('Latest:', latest.checkpoint_id);
" 2>&1

# 6. RATE_LIMITED checkpoint 含恢复信息
check "rate-limited checkpoint has resume info" node -e "
  const { CheckpointManager } = require('./apps/worker-codex-autopilot/checkpoint-manager');
  const m = new CheckpointManager({ root: '$ROOT' });
  // 先创建一个 RATE_LIMITED checkpoint
  m.create({
    jobId: 'test_job_001',
    stepId: 'step_003',
    runId: 'test_run_003',
    status: 'RATE_LIMITED',
    errorSummary: 'Rate limit hit',
    resume_from: { can_resume: true, next_step: 'step_004', next_window: new Date(Date.now() + 5*3600*1000).toISOString() }
  });
  const c = m.listByJob('test_job_001');
  const rlOnly = c.filter(x => x.status === 'RATE_LIMITED');
  if (rlOnly.length === 0) throw new Error('no rate-limited checkpoints');
  const latest = rlOnly[rlOnly.length - 1];
  if (!latest.resume_from || !latest.resume_from.can_resume) throw new Error('missing resume info');
  console.log('Resume OK');
" 2>&1

# 7. FAILED checkpoint 不可自动恢复
check "failed checkpoint cannot auto-resume" node -e "
  const { CheckpointManager } = require('./apps/worker-codex-autopilot/checkpoint-manager');
  const m = new CheckpointManager({ root: '$ROOT' });
  // 创建一个 FAILED checkpoint
  const c = m.create({
    jobId: 'test_job_001',
    stepId: 'step_002',
    runId: 'test_run_002',
    status: 'FAILED',
    errorSummary: 'Test failure',
    requiredActions: ['review_failure']
  });
  const fetched = m.get(c.checkpoint_id);
  if (fetched.resume_from && fetched.resume_from.can_resume) {
    throw new Error('FAILED checkpoint should not auto-resume');
  }
  console.log('FAILED checkpoint correctly blocks auto-resume');
" 2>&1

echo ""
echo "Checkpoint acceptance: ${PASS}/$((PASS + FAIL)) passed"
[ "$FAIL" -gt 0 ] && exit 1
exit 0
