# Codex Sandbox 规则

## 概述

Codex Autopilot 使用 OpenAI Codex 的 sandbox 机制约束代码执行环境。sandbox 确保 Codex 只能在授权范围内操作，不会获得主机完全控制权。

## Sandbox 模式

Autopilot 使用 `workspace-write` 模式，不是 `full-access`。

| 模式 | 说明 | Autopilot 是否使用 |
|------|------|-------------------|
| `workspace-write` | 可写指定工作区，网络受限 | 是（默认） |
| `full-access` | 无限制 | 否 |

## 允许的命令

```yaml
allowed_commands:
  - pnpm
  - npm
  - node
  - bash
  - git
  - docker
```

未在列表中的命令需要 approval。

## 禁止访问的路径

```yaml
forbidden_paths:
  - ~/.ssh
  - ~/.aws
  - ~/.config
  - ~/Documents
  - ~/Desktop/private
```

Codex 不能读取或写入这些目录。

## 需要确认的操作

以下操作需要人工确认（approval policy = `prompt`）：

```yaml
require_prompt_for:
  - docker compose up
  - git push
  - rm -rf
  - network_access
```

Autopilot 在非交互模式下不会自动执行这些操作，而是跳过并记录。

## 网络限制

```yaml
network: restricted
```

- Codex 默认网络关闭
- 需要网络访问时必须显式请求
- Autopilot 不自动批准网络请求

## Worktree 隔离

每个 Step 在独立 git worktree 中执行：

```text
主仓库: aegisflow-personal-os-engineering/
Worktree: ../worktrees/<step_id>/
分支: autopilot/<step_id>
```

- Step 之间文件变更互不影响
- 失败的 Step 不会污染主仓库
- 成功的 Step 通过 PR 合并，不直接 push main

## Git 安全规则

```yaml
git:
  require_worktree: true
  branch_prefix: autopilot/
  commit_after_successful_step: true
  never_push_main: true
  require_review_before_merge: true
```

- 所有 Codex 产生的 commit 在 `autopilot/` 前缀分支上
- 不自动 push main
- 不自动 merge main
- 合并前需要人工 review

## Approval Policy

Codex 的 approval policy 控制何时暂停请求确认：

| 规则 | Autopilot 设置 |
|------|---------------|
| 文件写入（allowed_files 内） | 自动允许 |
| 文件写入（allowed_files 外） | 拒绝 |
| 允许的命令 | 自动允许 |
| 需确认的命令 | 跳过并记录 |
| 禁止的操作 | 拒绝 |

## 违规处理

如果 Codex 尝试执行违规操作：

1. 操作被拒绝
2. 记录到 `runtime/codex/logs/`
3. Step 标记为 FAILED
4. 生成修复 Step 或 NEEDS_HUMAN
5. 飞书通知

## 配置文件

- `policies/codex_sandbox_policy.yaml` — sandbox 权限定义
- `policies/codex_policy.yaml` — 调度与 git 规则
- `policies/codex_budget_policy.yaml` — 额度预算控制
