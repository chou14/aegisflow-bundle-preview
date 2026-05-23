# Codex 额度运维手册

## 额度窗口机制

Codex 使用滚动窗口限制，每 5 小时为一个额度周期。Autopilot 不绕过此限制，而是在窗口内最大化利用。

## 窗口状态

```text
AVAILABLE    — Codex 可用，可执行代码任务
DEPLETED     — 当前窗口额度耗尽，需等待
COOLDOWN     — rate limit 触发后的冷却期
UNKNOWN      — 未检测过，需要探测
```

## 事件记录

所有 rate limit 事件写入 `runtime/codex/rate-limit-events.jsonl`，格式：

```json
{
  "timestamp": "2026-05-03T10:30:00Z",
  "event": "rate_limited",
  "job_id": "job_teamops_p0_001",
  "step_id": "step_003",
  "estimated_reset": "2026-05-03T15:30:00Z",
  "action_taken": "pause_and_checkpoint"
}
```

## 手动操作

### 查看当前额度状态

```bash
node scripts/codex-autopilot/status.js
```

输出包含：
- 当前窗口状态
- 已用时间 / 剩余时间
- 队列中任务数
- 上次 rate limit 时间
- 预计下一窗口时间

### 手动触发窗口压榨

```bash
# 在当前窗口内持续执行，直到额度耗尽或队列清空
node scripts/codex-autopilot/drain-window.js --hours 4.5
```

### 暂停与恢复

```bash
# 暂停（不丢失断点）
node scripts/codex-autopilot/pause.js

# 恢复
node scripts/codex-autopilot/resume.js
```

## 断点恢复流程

1. Autopilot 在每个 Step 执行前写入 checkpoint
2. rate limit 触发时写入 handoff 文件
3. 下次启动时读取 handoff，从断点继续
4. 已完成的 Step 不会重复执行

checkpoint 文件位置：`runtime/codex/checkpoints/<job_id>/<step_id>.json`

handoff 文件位置：`runtime/codex/handoffs/<job_id>.json`

## 额度估算逻辑

```text
1. 初始状态：UNKNOWN，尝试执行一个轻量 Step
2. 成功 → 标记 AVAILABLE，继续执行
3. 收到 rate limit → 记录时间，估算下一窗口
4. 估算公式：当前时间 + window_hours（默认 5h）
5. 保守缓冲：估算时间 + buffer_minutes（默认 15min）
6. 缓冲期结束后再次探测
```

## 预算控制

`policies/codex_budget_policy.yaml` 定义硬限制：

- 每窗口最大执行时间：270 分钟
- 每日最大调用次数：50
- 每 Step 最大执行时间：40 分钟
- 每 Step 最大文件变更：12
- 超限后强制暂停并飞书通知

## 故障处理

| 场景 | 处理 |
|------|------|
| Codex 连续 rate limit | 记录事件，延长等待时间，飞书通知 |
| Step 验收失败 2 次 | 生成修复 Step，降低优先级重新排队 |
| Step 验收失败 3 次 | 标记 NEEDS_HUMAN，飞书通知 |
| worktree 冲突 | 自动创建新 worktree，保留旧分支 |
| codex exec 非零退出 | 记录日志，标记 FAILED，生成修复 Step |
| daemon 进程崩溃 | launchd/systemd 自动重启 |

## 日常巡检

```bash
# 查看队列状态
node scripts/codex-autopilot/status.js

# 查看最近 rate limit 事件
tail -20 runtime/codex/rate-limit-events.jsonl

# 查看最近报告
ls -lt runtime/codex/reports/
```
