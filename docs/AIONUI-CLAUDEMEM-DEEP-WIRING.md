# AionUi + Claude-Mem Deep Wiring

这不是“名字挂上去了”，而是 Forge 当前已经能生成两类桥接产物：

## AionUi

- 点击 Bridge Pack 后，会生成 `.aegisflow/bridge/aionui/<session>.session.json`
- 这个文件包含：
  - topic
  - currentRound
  - interventions
  - round turns
  - recommended skills

## Claude-Mem

- 同时会生成：
  - `.aegisflow/bridge/claude-mem/<session>.memory.md`
  - `.aegisflow/bridge/claude-mem/<session>.memory.json`
- 这些文件可以被注入到项目记忆和后续会话上下文。

## 当前下一步

下一轮要做的是：

1. 在 `vendor/aionui-source` 里补一个 Forge Debate Room 入口。
2. 把 AionUi 页面读 `.session.json`，直接渲染成会议室流。
3. 把 claude-mem viewer 或 worker 接到这些 memory packet，而不是只停在 README。
