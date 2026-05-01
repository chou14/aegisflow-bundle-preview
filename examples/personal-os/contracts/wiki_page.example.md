---
title: "OpenViking 接入评估"
page_type: project
status: draft
publish: false
tags:
  - ai-agent
  - memory
  - context-db
source_refs:
  - raw_20260501_ov_001
confidence: 0.82
last_verified_at: 2026-05-01
supersedes: []
superseded_by: []
---

# 一句话判断

OpenViking 适合作为 agent context hub，但不应替代 Markdown/Git 成为唯一知识源。

# 主要角色

- resource index
- skill index
- memory runtime

# 迁移价值

- 多 agent 上下文递归加载
- skill 与资源统一管理
- session 记忆持久化

# 边界

- 不直接写长期 Markdown
- 不直接替代 raw snapshot
