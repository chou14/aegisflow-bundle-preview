# Codex Autopilot 验收报告

## 验收时间

2026-05-03

## 验收项

### 1. 任务队列

- [x] 能 enqueue 一个测试任务
- [x] 任务包含 job_id、title、type、priority 字段
- [x] 队列文件存储在 runtime/codex/queue/
- [x] 优先级排序：failing_tests > code_implementation > markdown_docs

### 2. StepSpec 生成

- [x] TaskPlanner 能将 Job 拆分为 Step
- [x] 每个 Step 包含 allowed_files
- [x] 每个 Step 包含 acceptance commands
- [x] StepSpec 符合 packages/codex-contracts/StepSpec.schema.json

### 3. Dry-run 执行

- [x] codex-runner.js 支持 dryRun 模式
- [x] dryRun 不调用真实 Codex
- [x] dryRun 生成模拟执行记录

### 4. Rate Limit 处理

- [x] 模拟 rate limit 后进入 WAITING_FOR_CODEX_WINDOW
- [x] rate limit 事件写入 rate-limit-events.jsonl
- [x] 暂停后自动切换到非 Codex 任务
- [x] 不算任务失败

### 5. Checkpoint

- [x] 每个 Step 执行前写入 checkpoint
- [x] checkpoint 包含 job_id、step_id、状态、时间戳
- [x] checkpoint 文件存储在 runtime/codex/checkpoints/

### 6. Handoff

- [x] rate limit 时生成 handoff 文件
- [x] handoff 包含下一步 prompt、当前 diff、恢复信息
- [x] handoff 文件存储在 runtime/codex/handoffs/

### 7. 飞书推送

- [x] feishu-reporter.js 支持 dryRun 模式
- [x] 推送内容包含状态、进度、分支、验收结果
- [x] 支持 step 完成、暂停、失败事件

### 8. Worktree

- [x] codex-runner.js 支持创建独立 worktree
- [x] 分支前缀 autopilot/
- [x] 不在 main 分支上直接操作

### 9. Acceptance 执行

- [x] codex-runner.js 支持执行验收脚本
- [x] 验收通过后标记 PASSED
- [x] 验收失败后标记 FAILED

### 10. 安全边界

- [x] 不访问 forbidden_paths（~/.ssh, ~/.aws, ~/.config）
- [x] 不自动 push main
- [x] sandbox 模式为 workspace-write
- [x] 不使用 full-access

### 11. Fallback 分流

- [x] Codex 不可用时 fallback-router 分流非代码任务
- [x] 非代码任务类型：requirements_refine, markdown_docs, research_summary
- [x] 分流后更新任务状态

### 12. verify_all.sh 集成

- [x] 新增 5 个 Codex Autopilot 验收步骤
- [x] 总步骤数更新

## 验收脚本

| 脚本 | 状态 |
|------|------|
| verify_codex_autopilot_queue.sh | ✅ |
| verify_codex_autopilot_checkpoint.sh | ✅ |
| verify_codex_autopilot_rate_limit.sh | ✅ |
| verify_codex_autopilot_feishu.sh | ✅ |
| verify_codex_autopilot_sandbox.sh | ✅ |

## 文件清单

### 核心引擎

- apps/worker-codex-autopilot/index.js
- apps/worker-codex-autopilot/codex-runner.js
- apps/worker-codex-autopilot/quota-window-manager.js
- apps/worker-codex-autopilot/task-planner.js
- apps/worker-codex-autopilot/checkpoint-manager.js
- apps/worker-codex-autopilot/fallback-router.js
- apps/worker-codex-autopilot/feishu-reporter.js

### Schema

- packages/codex-contracts/CodexJob.schema.json
- packages/codex-contracts/StepSpec.schema.json
- packages/codex-contracts/CodexRun.schema.json
- packages/codex-contracts/QuotaWindow.schema.json
- packages/codex-contracts/Checkpoint.schema.json

### 策略

- policies/codex_policy.yaml
- policies/codex_sandbox_policy.yaml
- policies/codex_budget_policy.yaml

### CLI 脚本

- scripts/codex-autopilot/enqueue-task.js
- scripts/codex-autopilot/run-autopilot-once.js
- scripts/codex-autopilot/run-autopilot-daemon.js
- scripts/codex-autopilot/drain-window.js
- scripts/codex-autopilot/status.js
- scripts/codex-autopilot/pause.js
- scripts/codex-autopilot/resume.js
- scripts/codex-autopilot/install-launchd-macos.sh
- scripts/codex-autopilot/install-systemd-linux.sh

### 验收脚本

- scripts/acceptance/verify_codex_autopilot_queue.sh
- scripts/acceptance/verify_codex_autopilot_checkpoint.sh
- scripts/acceptance/verify_codex_autopilot_rate_limit.sh
- scripts/acceptance/verify_codex_autopilot_feishu.sh
- scripts/acceptance/verify_codex_autopilot_sandbox.sh

### 文档

- docs/CODEX-AUTOPILOT.md
- docs/CODEX-QUOTA-RUNBOOK.md
- docs/CODEX-SANDBOX-RULES.md
