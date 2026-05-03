# Codex Quota-Aware Autopilot

## 概述

Codex Quota-Aware Autopilot 是 AegisFlow 的 P0 子系统，解决用户不在电脑前时自动执行 Codex 代码任务的问题。核心能力：

- 任务队列 + 优先级调度
- Codex 额度窗口感知，rate limit 自动暂停/恢复
- 每步 checkpoint + 验收脚本
- Codex 不可用时自动分流到非代码任务
- 飞书状态推送
- daemon / launchd / systemd 后台运行

## 核心原则

1. **不绕过 Codex 频率限制**，只做等待和恢复
2. **Codex 只做高价值代码任务**，文本工作用普通模型
3. **每个 Step 可恢复**，不依赖长会话不断线
4. **不自动 merge main，不自动发布**

## 架构

```
用户提交任务
  ↓
TaskPlanner 拆分为 Step
  ↓
任务队列（优先级排序）
  ↓
QuotaWindowManager 判断 Codex 可用性
  ↓ 可用                    ↓ 不可用
CodexRunner 执行          FallbackRouter 分流
  ↓                        ↓
CheckpointManager         非代码任务执行
  ↓                        ↓
验收脚本                   更新文档/需求
  ↓                        ↓
成功 → commit            完成 → 标记
失败 → 生成修复 Step
rate limit → 暂停 + 飞书通知
```

## 模块说明

### `apps/worker-codex-autopilot/`

| 文件 | 职责 |
|------|------|
| `index.js` | 主引擎，状态机驱动 |
| `codex-runner.js` | 调用 `codex exec` 执行代码任务 |
| `quota-window-manager.js` | 额度窗口检测与恢复时间估算 |
| `task-planner.js` | 任务拆分为 StepSpec |
| `checkpoint-manager.js` | 断点保存与恢复 |
| `fallback-router.js` | Codex 不可用时的任务分流 |
| `feishu-reporter.js` | 飞书状态推送 |

### `packages/codex-contracts/`

| Schema | 用途 |
|--------|------|
| `CodexJob.schema.json` | 顶层任务定义 |
| `StepSpec.schema.json` | 单步执行规格 |
| `CodexRun.schema.json` | 单次执行记录 |
| `QuotaWindow.schema.json` | 额度窗口状态 |
| `Checkpoint.schema.json` | 断点数据 |

### `policies/`

| 文件 | 用途 |
|------|------|
| `codex_policy.yaml` | 主策略：调度、优先级、git 规则 |
| `codex_sandbox_policy.yaml` | 沙盒权限与安全边界 |
| `codex_budget_policy.yaml` | 额度预算与消耗控制 |

## 任务状态机

```
CREATED → PLANNED → QUEUED → WAITING_FOR_CODEX_WINDOW
  → SANDBOX_PREPARED → CODEX_RUNNING → CHECKPOINT_WRITTEN
  → TESTING → PASSED / FAILED / RATE_LIMITED / NEEDS_HUMAN
```

- `RATE_LIMITED` → 保存断点 → 切换非 Codex 任务 → 等待下一窗口
- `FAILED` → 生成修复 Step → 重新排队
- `NEEDS_HUMAN` → 飞书通知 → 暂停等待

## CLI 脚本

```bash
# 入队任务
node scripts/codex-autopilot/enqueue-task.js --title "xxx" --type code_implementation

# 单次执行（取队列中最高优先级任务执行一步）
node scripts/codex-autopilot/run-autopilot-once.js

# 守护进程模式（每 10 分钟轮询）
node scripts/codex-autopilot/run-autopilot-daemon.js

# 额度窗口压榨模式
node scripts/codex-autopilot/drain-window.js --hours 4.5

# 查看状态
node scripts/codex-autopilot/status.js

# 暂停/恢复
node scripts/codex-autopilot/pause.js
node scripts/codex-autopilot/resume.js

# 安装为系统服务
bash scripts/codex-autopilot/install-launchd-macos.sh
bash scripts/codex-autopilot/install-systemd-linux.sh
```

## 飞书命令

```
/codex status     — 当前状态
/codex queue      — 任务队列
/codex enqueue    — 入队任务
/codex pause      — 暂停
/codex resume     — 恢复
/codex current    — 当前执行中的任务
/codex report     — 生成报告
/codex drain-window — 压榨当前窗口
/codex next-window  — 下一个额度窗口时间
```

## StepSpec 示例

```json
{
  "job_id": "job_teamops_p0_001",
  "step_id": "step_003",
  "title": "实现 TeamOps 任务卡数据模型和文件写入",
  "repo": "aegisflow-personal-os-engineering",
  "worktree": "../worktrees/teamops-step-003",
  "branch": "autopilot/teamops-step-003",
  "allowed_files": [
    "teamops/tasks/**",
    "scripts/teamops/**"
  ],
  "acceptance": [
    "bash scripts/acceptance/verify_teamops_tasks.sh"
  ],
  "prompt_file": "runtime/codex/queue/job_teamops_p0_001/step_003.prompt.md"
}
```

## 安全边界

- Codex 只在指定 worktree 内写代码
- 不能读 `~/.ssh`、`~/.aws`、`~/.config` 等敏感目录
- 不能自动 push main
- 不能自动发布到公网
- 不能访问未经允许的网络域名
- sandbox 模式：`workspace-write` + rules allowlist

## 验收

```bash
bash scripts/acceptance/verify_codex_autopilot_queue.sh
bash scripts/acceptance/verify_codex_autopilot_checkpoint.sh
bash scripts/acceptance/verify_codex_autopilot_rate_limit.sh
bash scripts/acceptance/verify_codex_autopilot_feishu.sh
bash scripts/acceptance/verify_codex_autopilot_sandbox.sh
```
