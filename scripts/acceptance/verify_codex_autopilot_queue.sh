#!/usr/bin/env bash
# verify_codex_autopilot_queue.sh — 验收：任务队列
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

echo "=== Codex Autopilot Queue Acceptance ==="

# 1. enqueue 测试任务
check "enqueue test task" node scripts/codex-autopilot/enqueue-task.js --title "Autopilot 队列测试" --domain other --priority P3 2>&1

# 2. 检查队列中有任务
check "queue has jobs" bash -c 'test -d runtime/codex/queue && ls runtime/codex/queue/job_*/job.json 2>/dev/null | head -1 | xargs test -f'

# 3. StepSpec 存在
check "StepSpec files exist" bash -c 'ls runtime/codex/queue/job_*/step_001.prompt.md 2>/dev/null | head -1 | xargs test -f'

# 4. enqueue-task.js 无参数报错
check "enqueue without args fails" bash -c '! node scripts/codex-autopilot/enqueue-task.js 2>/dev/null'

# 5. 用 stdin 入队
check "enqueue via stdin" bash -c 'echo "从 stdin 入队的测试任务" | node scripts/codex-autopilot/enqueue-task.js --title "stdin 测试" --domain other --priority P3 2>/dev/null'

# 6. run-autopilot-once 可执行
check "run-autopilot-once dry-run" node scripts/codex-autopilot/run-autopilot-once.js --dry-run 2>&1

# 7. status 可查询
check "status command works" node scripts/codex-autopilot/status.js --json 2>/dev/null

# 8. status 输出含 queue 信息
check "status includes queue info" bash -c 'node scripts/codex-autopilot/status.js --json 2>/dev/null | grep -q "queue"'

echo ""
echo "Queue acceptance: ${PASS}/$((PASS + FAIL)) passed"
[ "$FAIL" -gt 0 ] && exit 1
exit 0
