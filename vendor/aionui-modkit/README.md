# AionUi Modkit

这是给魔改 AionUi 用的增量层，不是 upstream 镜像本体。

## 目标

- 让 Forge 生成的 `.aegisflow/scaffolds/` 能被 AionUi 里的模型方便读取和执行。
- 把 Word / PPT / DAG 输出路径、Hermes / Lark / Slack 壳层能力、GenericAgent / claude-mem 旁路接进去。
- 保持“覆盖式改造”，尽量少直接碰 upstream 目录。

## 建议做法

1. 先把 `vendor/aionui-source/` 准备好。
2. 把这里的 `config/`、`skills/`、`runbooks/` 当成 overlay。
3. 需要落到 upstream 时，用 `scripts/apply-overlay.sh`。

## 这层准备的东西

- 角色设定样例
- Provider 路由样例
- Word / PPT / DAG skill briefs
- Hermes / Feishu / Slack 侧的工作台补位 runbook
