# Daily Reading Assistant Plan

## 推荐分支

优先使用 `20260419-Forge-Bundle`。

原因：
- Forge 已经有多 agent 讨论、定时任务可接入点、Hermes 本体源码、claude-mem fallback、knowledge corpus 和飞书 webhook 配置。
- 这个需求不是干净产品骨架优先，而是个人学习工作台优先，更适合 Forge 的深度集成路线。
- Orbit Clean 更适合后续产品化重写；AegisFlow Kernel Harness 更适合作为 agent profile / Codex 开发脚手架。

## 目标

每天被动提醒你完成阅读和费曼输出，不要求你先打开很多来源。

助手需要完成：
- 抓取 Claude Engineering / OpenAI Blog / LinuxDo / builder 群 / GitHub 热榜与关注仓库信息
- 交给 Grok、ChatGPT 或其他已配置模型解读
- 对 star 高或增长快的仓库，至少生成一次代码目录、核心实现方式、主逻辑 DAG
- 把每日阅读安排、摘要、DAG 知识卡片推送到飞书或微信
- 接收你的费曼学习法输出，再沉淀到 Hermes / claude-mem / Forge knowledge corpus

## 最小可行版本

第一阶段不要先碰微信自动化，先用飞书 webhook。

```mermaid
flowchart TD
  cron[本机 cron / launchd 定时] --> ingest[reading-ingest 收集来源]
  ingest --> rank[ranker 去重与优先级排序]
  rank --> discuss[Forge 多 agent 解读]
  discuss --> cards[生成 Markdown + Mermaid DAG 卡片]
  cards --> kb[写入 knowledge/daily-reading]
  cards --> feishu[飞书 webhook 被动提醒]
  user[用户费曼输出] --> feynman[费曼复述入口]
  feynman --> kb
  kb --> hermes[Hermes skills / memory]
  kb --> claudeMem[claude-mem corpus fallback]
```

## 来源策略

### 1. Claude Engineering / OpenAI Blog

建议作为最高优先级技术源。

采集方式：
- 如果 RSS 可用，优先 RSS。
- 如果没有稳定 RSS，使用 URL 列表 + 页面抓取摘要。
- 只保存标题、URL、发布日期、摘要、关键概念，不长期保存整篇版权内容。

默认规则：
- Claude Engineering：每天检查新增工程博客。
- OpenAI Blog：每天检查新增工程、模型、API、产品博客。
- 新文章必须输出 `为什么值得读 / 和你项目的关系 / 可复用实践 / DAG`。

### 2. LinuxDo 论坛

建议先做半自动：
- 你手动提供关注板块、帖子 URL 或关键词。
- 助手做摘要、去重和每日提醒。

原因：
- 论坛登录态、反爬、内容质量波动较大。
- 第一阶段不建议让自动爬虫重度抓取，避免维护成本和账号风险。

### 3. builder 群

建议先使用手动转发或飞书/微信收藏入口。

最小路径：
- 你把群里值得看的内容转发给飞书机器人或保存到本地 inbox。
- 助手每天把 inbox 内容归类成 `观点 / 工具 / 项目 / 可验证行动`。

不建议第一阶段直接自动读微信群：
- 微信个人号自动化容易脆弱。
- GenericAgent 有微信前端能力参考，但应作为第二阶段，并且先限定只读或手动确认发送。

### 4. GitHub 信息与热榜

优先用 GitHub API 和 Trending/RSS 镜像，避免浏览器自动化。

筛选建议：
- star 总数高：例如 `stars >= 1000`
- star 增长快：例如日增 / 周增明显
- 与当前方向相关：agent、coding agent、memory、workflow、browser automation、knowledge graph、LLM infra

对高价值仓库必须输出：
- 目录树摘要
- 入口文件
- 核心模块
- 实现方式
- 与 Forge / Hermes / claude-mem / GenericAgent 的关系
- Mermaid DAG

示例输出：

```mermaid
flowchart TD
  repo[GitHub Repo] --> tree[目录树扫描]
  tree --> entry[入口文件定位]
  entry --> core[核心模块识别]
  core --> logic[主逻辑解释]
  logic --> compare[和现有项目比较]
  compare --> action[是否值得试用/沉淀]
```

## Agent 设计

新增逻辑角色建议叫 `daily-reading-curator`。

职责：
- 制定当天阅读安排
- 收集来源并去重
- 判断哪些内容值得交给 Grok / ChatGPT 深读
- 把高价值内容转成 DAG 知识卡
- 生成费曼学习法提示
- 推送每日提醒
- 把你的复述结果写入知识库

协作顺序：

```mermaid
sequenceDiagram
  participant Cron as 定时任务
  participant Curator as daily-reading-curator
  participant Research as researcher
  participant Code as repo-analyzer
  participant KB as knowledge-writer
  participant Push as Feishu/WeChat
  participant User as 用户

  Cron->>Curator: 触发每日阅读
  Curator->>Research: 解读博客/论坛/群信息
  Curator->>Code: 分析高 star 仓库
  Research->>KB: 写入文章卡片
  Code->>KB: 写入代码学习卡片
  KB->>Push: 推送 DAG 摘要与阅读安排
  User->>Curator: 费曼复述
  Curator->>KB: 沉淀复述与纠错
```

## 页面与上下文读取

当前 Forge agent 在讨论前会拿到：
- 导入项目的文件树
- 部分文件片段
- 历史发言
- 人工介入
- knowledge roots 状态
- runtime 日志证据

但它不是 Codex 这种“同一个会话里始终带着完整工作区上下文”的执行方式。

风险：
- 每个 agent 是独立 API 调用，天然只看到 prompt 里塞进去的摘要和片段。
- 如果项目很大，文件片段会被截断。
- 不同 agent 之间依赖历史发言传递，可能出现上下文压缩损失。
- 如果没有明确要求读取哪些文件，agent 可能只基于摘要讨论。

缓解策略：
- `scope-breaker` 第一轮必须先提出需要读取的文件清单。
- `runtime-triage` 只给最小错误包，避免日志污染上下文。
- `daily-reading-curator` 对每篇文章 / 仓库生成结构化卡片，而不是让后续 agent 重读原文。
- 每轮结束都写入 `latest-summary.md` / `round-N.json`，下一轮优先吃结构化摘要。
- 对重要仓库分析，强制生成 `repo-map.md`、`implementation-dag.md` 和 `questions-for-gpt.md`。

后续建议补一个 `context-request` 协议：
- agent 如果发现信息不足，只能输出需要读取的文件路径、关键词或 URL
- 服务端读取这些文件后追加到下一轮 prompt
- 页面显示“本轮缺上下文 / 已补上下文”
- 这样比让每个 agent 无限扩大 prompt 更稳定，也更省 token

## 和 Codex 原生上下文的取舍

Forge 辩论室优点：
- 多角色可视化，适合你不想自己理解现状时让 agent 先拆解。
- 能按角色暴露时间成本、风险、冗余方案。
- 适合做每日阅读、知识卡、推送、费曼复述这种工作流。

Codex 单会话优点：
- 工作区上下文更连续。
- 工具调用和真实文件读取更强。
- 更适合直接改代码、跑测试、验证。

推荐组合：
- Forge 负责“每日阅读安排、讨论、摘要、推送、知识沉淀”。
- Codex 负责“需要实际改代码、跑测试、深入审查仓库实现”的阶段。
- 当 Forge 发现一个高价值 GitHub 仓库时，生成 `questions-for-codex.md`，再交给 Codex 做深读和实验。

## 推送选择

优先级：
1. 飞书 webhook：最稳、最简单、已有配置位。
2. 企业微信 webhook：如果你办公流在企业微信，可以作为同级替代。
3. 微信个人号：仅作为第二阶段，使用 GenericAgent 前端能力参考，先只读或人工确认发送。

## 定时任务

macOS 本地推荐：
- MVP 用 `launchd` 或 `cron` 每天固定时间跑脚本。
- 后续再接 Hermes cron 或 GenericAgent scheduler。

建议时间：
- 09:00 推送今日阅读安排
- 13:30 推送 GitHub 热榜和代码学习候选
- 21:30 提醒你做费曼复述

## 目录建议

```text
scripts/daily-reading/
  run-daily-reading.js
  sources.json
  push-feishu.js
knowledge/daily-reading/
  2026-04-21.md
  repo-cards/
  feynman/
.aegisflow/sessions/<session-id>/
  reading-summary.md
  implementation-dag.md
  questions-for-codex.md
```

## 第一阶段落地清单

1. 新增 `daily-reading-curator` agent profile。
2. 新增 `scripts/daily-reading/sources.example.json`。
3. 新增本地 runner：读取来源、生成待办、调用 Forge 会话或模型 API。
4. 新增飞书 webhook 推送。
5. 新增知识输出目录 `knowledge/daily-reading/`。
6. 新增费曼复述入口：先用文本文件或页面输入，后续再做微信/飞书 bot 回复。

## 最低复杂度原则

不建议第一版做：
- 自动登录 LinuxDo。
- 自动读取微信群全量消息。
- 自建完整 RSS 服务。
- 自建向量库。
- 把 Hermes、claude-mem、GenericAgent 全部串成强依赖。

第一版只需要：
- 定时任务
- 来源清单
- GPT/Grok 解读
- Markdown + Mermaid 知识卡
- 飞书提醒
- 本地文件沉淀
