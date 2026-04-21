# Forge Deep Integration Plan

这次重点不是“把 sidecar 名字写上去”，而是明确哪一层负责什么。

## AionUi

- `vendor/aionui-source/` 放本地复制进来的 AionUi 源码。
- `vendor/aionui-modkit/` 放魔改层，不直接改 upstream 主体结构。
- 模改重点：
  - 把 Forge 的多轮会话流接成工作台页签或侧栏入口。
  - 让模型能方便调用 `.aegisflow/scaffolds/` 里的 Word / PPT / DAG briefs。
  - 复用 AionUi 已有的文档、PPT、Mermaid、Lark、Slack、Hermes 相关能力。

## Claude-Mem

- 默认要接。
- 作用不是替代 Forge 的会话存储，而是做跨轮和跨会话记忆注入。
- 需要记录：
  - round summaries
  - intervention notes
  - provider 失败历史
  - 执行层写回项目文件的摘要

## GenericAgent

- 这次明确纳入深度集成路线。
- 不建议一开始把 GenericAgent 本体揉进 Forge 主进程。
- 最合理做法：
  - Forge 负责会议室编排与项目写回边界。
  - GenericAgent 负责自进化、技能沉淀、真实系统控制、飞书/钉钉等前端补位。

## Hermes / Slack / Lark

- 之前你觉得“不够 Hermes、不够 Slack”是对的，本质是之前界面没有把频道感和介入感做出来。
- 现在 Forge 至少先把：
  - 会话室列表
  - 轮次轨道
  - 多角色并列时间线
  - 人工插话
  - sidecar 状态
  合在一个控制台里。
- 真要更像 Slack/Lark，下一步就是把这套时间线映射到 AionUi 或飞书卡片。
