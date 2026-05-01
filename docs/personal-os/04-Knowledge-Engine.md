# 04 Knowledge Engine

## 4.1 目标

Knowledge Engine 负责把“外部输入”稳定地变成“长期可积累知识资产”。

它解决的问题不是回答一次问题，而是持续建设自己的主权知识库。

## 4.2 输入类型

### 公开网络输入
- 官方博客
- GitHub 仓库与 API
- RSS / RSSHub
- 论坛帖子
- 公开网页

### 半结构化输入
- 你手工粘贴的笔记
- 群聊摘录
- X/Twitter 收藏链接
- 飞书导出的文档片段

### 本地输入
- Markdown 笔记目录
- PDF / EPUB / TXT
- 代码仓库
- 学习资料目录

## 4.3 核心流水线

```mermaid
flowchart TD
  A[输入 URL / 文件 / 仓库 / RSS] --> B[Source Router]
  B --> C[Raw Snapshot]
  C --> D[正文抽取 / 清洗 / 去重]
  D --> E[Wiki Compiler]
  E --> F[Wiki Page Draft]
  E --> G[Claim Draft]
  F --> H[Knowledge Writer]
  G --> H
  H --> I[content/inbox 或 content/wiki]
  I --> J[Index Update]
  I --> K[OpenViking Sync]
```

## 4.4 子模块设计

### 4.4.1 Source Router
职责：
- 判断来源类型
- 选择 API / RSS / browser / manual / local adapter
- 应用 source policy
- 限速、重试、熔断

### 4.4.2 Raw Snapshot Store

目录建议：

```text
knowledge-base/research/raw/
  html/YYYY/MM/
  json/YYYY/MM/
  text/YYYY/MM/
  pdf/YYYY/MM/
  repo/YYYY/MM/
```

每个 raw source 必须至少记录：
- source_id
- source_type
- url/path
- fetched_at
- access_mode
- content_hash
- extractor
- license_note

### 4.4.3 Extractor
职责：
- 正文提取
- DOM 噪声剔除
- 标题提取
- 元数据抽取
- 主体文本保存

### 4.4.4 Wiki Compiler
职责：
- 根据 raw source 生成 wiki draft
- 识别概念、项目、书籍、人物、技术组件
- 生成 wikilinks、summary、source refs
- 生成 claims
- 检测是否更新现有页面或新建页面

### 4.4.5 Claim Manager
claim 必须具备：
- source refs
- evidence level
- confidence
- first_seen_at
- last_verified_at
- status
- superseded_by

### 4.4.6 Knowledge Writer
系统唯一长期 Markdown 写入口。  
作用：
- 规范 frontmatter
- 决定写 draft 还是 reviewed
- 管理命名与路径
- 追加 backlinks / source refs
- 触发索引更新事件

## 4.5 页面类型

### Concept Page
讲概念，例如：反馈回路、Context DB、Hybrid Search。

### Project Page
讲某个开源项目或自有项目，例如：OpenViking、RSSHub、AegisFlow Personal OS。

### Book Page
讲一本书、章节结构、重点概念。

### Domain Page
讲一门学科或垂直领域，如控制论、AI 工程、肝肾健康研究。

### Claim Page
讲某个重要判断和证据链。

### Map Page
讲某个主题下知识地图，便于导航。

## 4.6 推荐 frontmatter

```yaml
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
  - raw_openviking_readme_20260501
confidence: 0.82
last_verified_at: 2026-05-01
supersedes: []
superseded_by: []
---
```

## 4.7 目录建议

```text
knowledge-base/content/
  inbox/
    ai-news/
    github-repos/
    blogs/
    group-notes/

  wiki/
    concepts/
    projects/
    books/
    domains/
    claims/

  notes/
    engineering/
    health/
    business/
    first-principles/

  outputs/
    essays/
    reviews/
    posts/

  maps/
```

## 4.8 GitHub 项目采集专线

### 步骤
1. 搜索符合条件的仓库
2. 读取 README、关键配置文件、目录结构
3. 初步拆解：
   - 项目定位
   - 主要模块
   - 核心执行链路
   - 工程化管理方式
   - 迁移价值
   - 不适合你的部分
4. 再决定是否 clone 深读

### 第一阶段不要做
- 一上来全量 clone 大仓库
- 一上来读所有源文件
- 一上来让 agent 自己无限深入

## 4.9 source policy

建议每个来源都建 SourceSpec：

```yaml
id: anthropic-engineering
type: rss_or_web
access_mode: public
respect_robots: true
max_items_per_run: 5
max_rps: 0.2
stop_on_403: true
stop_on_429: true
```

## 4.10 inbox 到正式知识的流程

```mermaid
flowchart LR
  A[自动采集] --> B[inbox draft]
  B --> C[controller review]
  C --> D[wiki / notes]
  D --> E[index + openviking sync]
  D --> F[quartz publish if allowed]
```

## 4.11 验收标准

### 最小验收
1. 输入一个链接
2. 保存 raw snapshot
3. 抽取正文
4. 生成 wiki draft
5. 生成 1~N 条 claims
6. 写入 Markdown
7. 同步 OpenViking
8. 建立 Meilisearch 索引
9. Quartz 可浏览
10. 搜索能搜到

### 进阶验收
1. 同一主题多个 source 能增量编译
2. 能标记旧结论被新结论 supersede
3. 能展示 source refs 和 confidence
4. 能生成 map page

## 4.12 不做的事

1. 自动把所有外部资料直接公开
2. 自动采信一切结论
3. 让 OpenViking 替代 raw snapshot 与 Markdown
4. 默认对私人信息源自动抓取
