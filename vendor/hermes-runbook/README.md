# Hermes Runbook

这层现在按 `embedded-preferred` 思路保留 Hermes 接入位。

## 当前状态

- AionUi 源码里已经有 Hermes ACP 类型。
- Forge 的工作台结构已经为 Hermes 类终端 agent 留出位置。
- Forge / Orbit 已经有 Hermes 的嵌入式配置入口和 fallback command。
- Forge 当前仓里已经可以放置 `vendor/hermes-source` 作为 Hermes 本体目录。
- 如果 `vendor/hermes-source` 已存在，优先使用：
  - `bash scripts/setup-hermes-source.sh`
  - `bash scripts/start-hermes-gateway.sh`
  - 当前工作台默认使用 `hermes gateway run`，而不是需要系统服务的 `gateway start`

## 结论

- 可以说：当前已经接好了 Hermes 的 `embedded-preferred` 运行策略
- 只有在 `vendor/hermes-source` 存在且本地 setup 成功后，才可以说：当前仓已经具备 Hermes 本体的本地运行条件
