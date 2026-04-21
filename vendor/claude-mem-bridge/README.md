# Claude-Mem Bridge

这里不是 claude-mem 源码本体，而是 Forge 对它的接入约定。

## 为什么一定接

- 你已经明确深度集成分支不商用。
- Forge 需要跨轮、跨会话、跨项目保留“讨论过什么、失败过什么、最终怎么写回项目文件”。
- 这件事单靠会话 JSON 存储不够。

## 接入点

- 把 round summary 写入 claude-mem 可检索空间。
- 在会话重开时把记忆摘要注入下一轮 prompt。
- 记录 intervention 与 provider 失败链路。
