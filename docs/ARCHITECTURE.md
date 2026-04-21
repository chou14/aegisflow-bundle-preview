# Forge Bundle Architecture

## 当前定位

Forge Bundle 是内部工作台线，不是单轮 demo。
它的目标是把导入项目、多轮协作、人工介入、知识路由、sidecar 状态和桥接输出放进同一个工作台。

当前版本仍未经过充分生产验证。
使用前请先备份代码，并优先在独立副本中试运行。

## 核心模块

- `server.js`
  负责 API、WebSocket、项目导入、讨论引擎、限流路由、knowledge 状态与 sidecar 状态。
- `public/`
  负责会议室式前端、时间线、轮次轨道、人工介入、集成面板。
- `config/providers.local.json`
  负责 provider、agent profile、orchestration、knowledge、sidecar 配置。
- `data/`
  负责项目文件和运行态数据。

## 当前讨论引擎

每次启动或继续，只推进一轮。

当前默认固定顺序：

`scopeBreaker -> timeAuditor -> riskExposerPlus -> implementer/reviewer -> 其他启用角色 -> lead`

其中：
- `scopeBreaker` 先理解现状与拆任务
- `timeAuditor` 比较改动和测试时间成本
- `riskExposerPlus` 暴露 DDL 风险和 A/B/C 冗余路线
- `implementer` 和 `reviewer` 再进入执行与门禁
- `lead` 最后收口

## 导入项目修改原则

当系统讨论“导入进来的项目该怎么改”时，只要方案仍然有效，就默认优先：
- 最小改动
- 最低复杂度
- 最少依赖
- 最少回归面

测试方案也必须比较时间成本，不默认扩大覆盖面。

## Knowledge Plane

当前知识路由是两级：

1. `Hermes` 作为 `embedded-preferred` 入口
2. `claude-mem corpus / knowledge-agent` 作为 fallback

当前默认 knowledge roots 覆盖：
- Forge Bundle
- Orbit Clean
- AegisFlow Kernel Harness

## Hermes 当前真实状态

- Forge 已经接好了 Hermes 的嵌入式配置入口
- 状态面板也会暴露 Hermes readiness
- 当前本地仓已经存在 `vendor/hermes-source`，包含 Hermes Agent 本体源码、gateway、skills、cron 等目录
- `vendor/hermes-runbook` 只保留为说明与 overlay，不再代表“本体缺失”

因此可以说：
- 已接好 `embedded-preferred` 策略
- 已有 Hermes source 落位，可按 `scripts/setup-hermes-source.sh` 和 `scripts/start-hermes-gateway.sh` 走真实本体路线

不能说：
- 已经过生产验证
- 已经完成所有 provider / gateway / API key 配置
- Hermes 可以替代 Forge 主状态机或 reviewer / implementer

## 429 与 Provider Guardrails

- 先按 endpoint 共享桶
- 再按 model override
- 优先读 `Retry-After`
- 连续 429 达到阈值后熔断并广播事件
- chain 中优先配置不同 URL 的备援 provider

## Human Override

人工可以在右侧面板向下一轮插入 intervention。
系统会按 target agent 过滤，只让对应角色吃到干预内容。

## Bridge / Output

当前支持输出：
- scaffolds
- AionUi bridge pack
- claude-mem ingest / memory packet

## AI 协作风格

lead / reviewer 不应只做打击式反馈。
当前规则已经改成：
- 先确认执行层的有效进展
- 再指出阻塞项
- 再给出下一步
