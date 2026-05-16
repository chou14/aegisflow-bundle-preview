# AegisFlow Personal OS Engineering — 业务链路现状

> 仓库：`git@github.com:chou14/aegisflow-personal-os-engineering.git`
> 入口：`server.js`（Express + WebSocket，端口 4338）

---

## 1. 整体架构

```mermaid
graph TB
  subgraph 外部输入
    FE[浏览器前端<br/>public/personal-os.html]
    FEISHU[飞书事件回调]
    WECHAT[微信/Bot 渠道]
    API_USER[API 调用方]
  end

  subgraph API 层 — server.js
    ROUTE[133 条 API 路由]
    WS[WebSocket /live]
  end

  subgraph Packages — 业务引擎
    RUNTIME[personal-os-runtime]
    PRODUCT[product-loop]
    TEAMOPS[teamops]
    LEARNING[learning-roadmap]
    FEYNMAN[feynman-publishing]
    DEVICE[device-adapters]
    MODEL[model-router]
    CONSENSUS[consensus-engine]
    MEMORY[memory-alignment]
    KNOWLEDGE[knowledge-integration]
    INGEST[source-ingest]
    VIS_CORE[visualization-core]
  end

  subgraph Apps — 工作进程
    BOTOPS[worker-botops]
    VIS[worker-visualization]
    BOOK[worker-book-digest]
    CODEX[worker-codex-autopilot]
    SCHED[worker-scheduler]
    READINESS[worker-readiness-audit]
    LEARN_W[worker-learning]
    KNOW_W[worker-knowledge]
    INDEXER[worker-indexer]
    FACTORY[worker-factory]
    SANDBOX[worker-sandbox]
    OPENVIKING[worker-openviking-sync]
  end

  subgraph Services — 外部服务
    KROKI[kroki 图渲染]
    MEILI[Meilisearch]
    QDRANT[Qdrant 向量库]
    COMFYUI[ComfyUI]
    QUARTZ[Quartz 定时]
    RSS[rsshub]
    OPENVIKING_SVC[OpenViking API]
  end

  subgraph 存储层
    FS_RUNTIME[runtime/<br/>日志/队列/任务]
    FS_KNOWLEDGE[knowledge/<br/>知识卡/概念图]
    FS_DATA[data/<br/>项目/设备]
  end

  FE --> ROUTE
  FEISHU --> ROUTE
  WECHAT --> BOTOPS
  API_USER --> ROUTE

  ROUTE --> RUNTIME
  ROUTE --> PRODUCT
  ROUTE --> TEAMOPS
  ROUTE --> LEARNING
  ROUTE --> FEYNMAN
  ROUTE --> DEVICE
  ROUTE --> MODEL
  ROUTE --> CONSENSUS
  ROUTE --> MEMORY
  ROUTE --> KNOWLEDGE
  ROUTE --> INGEST
  ROUTE --> BOOK
  ROUTE --> VIS
  ROUTE --> BOTOPS

  BOTOPS --> FS_RUNTIME
  VIS --> KROKI
  BOOK --> FS_KNOWLEDGE
  MODEL --> FEYNMAN

  RUNTIME --> FS_RUNTIME
  PRODUCT --> FS_KNOWLEDGE
  FEYNMAN --> FS_KNOWLEDGE
  INGEST --> FS_KNOWLEDGE
  KNOWLEDGE --> FS_KNOWLEDGE

  VIS_CORE --> VIS
```

---

## 2. 核心业务链路

### 2.1 信息摄入链路（Source Ingest）

```mermaid
flowchart LR
  subgraph 输入源
    X[X/Twitter]
    WECHAT_ART[微信公众号]
    GH[GitHub]
    URL[URL 书签]
    BOOK_SRC[书籍 PDF/EPUB]
    LOCAL_REPO[本地仓库]
  end

  INGEST[source-ingest<br/>统一摄入] --> NORM[类型归一化<br/>x_account/x_url/<br/>wechat_article/github/book]

  NORM --> DAILY_READING[daily-reading<br/>每日阅读队列]
  NORM --> KB[knowledge/<br/>知识库索引]

  BOOK_SRC --> UPLOAD[书籍上传<br/>chunk+complete] --> BOOK_DIGEST[worker-book-digest<br/>SpineDigest+PDF Craft] --> FEYNMAN_OUT[费曼知识卡]
  BOOK_SRC --> UPLOAD --> BOOK_DIGEST --> MERMAID_OUT[Mermaid 知识图谱]
  BOOK_SRC --> UPLOAD --> BOOK_DIGEST --> DAG_OUT[Curriculum DAG]
```

**关键 API：**
- `POST /api/personal-os/sources` — 添加信息源
- `POST /api/personal-os/sources/run-once` — 立即抓取一次
- `POST /api/personal-os/ingest-url` — 摄入 URL
- `POST /api/personal-os/ingest-local-repo` — 摄入本地仓库
- `POST /api/personal-os/books/upload/chunk` — 书籍分片上传
- `POST /api/personal-os/books/upload/complete` — 上传完成合并
- `POST /api/book-digest/start` — 启动书籍拆解管道
- `GET /api/book-digest/result/:id` — 获取拆解结果

**存储位置：**
- `runtime/source-ingest/` — 摄入日志
- `runtime/book-digest/uploads/` — 书籍上传文件
- `runtime/book-digest/texts/` — 提取文本
- `knowledge/daily-reading/` — 每日阅读卡
- `knowledge/daily-reading/books/` — 书籍拆解产物
- `knowledge/daily-reading/feynman/` — 费曼卡片

---

### 2.2 每日阅读与知识沉淀链路

```mermaid
flowchart TD
  DAILY_READING_SRC[信息源<br/>X/微信/GitHub/书籍] --> SCHEDULER[Scheduler<br/>定时调度]
  SCHEDULER --> RUN_DAILY[POST /api/personal-os/daily-reading/run]
  RUN_DAILY --> FETCH[抓取 + 摘要生成]
  FETCH --> CARD[知识卡片<br/>daily-reading/*.md]
  CARD --> REVIEW[每日阅读界面]
  REVIEW --> FEYNMAN_GEN[费曼复述生成<br/>feynman-publishing]
  FEYNMAN_GEN --> DRAFT[草稿<br/>knowledge/feynman/]
  DRAFT --> REVIEW_DRAFT[审阅草稿]
  REVIEW_DRAFT --> PROMOTE[发布到知识库]
  PROMOTE --> PUBLISH[Wiki/站点发布<br/>quartz]

  CARD --> KB_INDEX[知识索引<br/>Meilisearch/Qdrant]
```

**关键 API：**
- `GET /api/personal-os/daily-reading` — 获取今日阅读
- `GET /api/personal-os/daily-reading/card` — 获取单张卡片
- `POST /api/personal-os/daily-reading/run` — 手动触发每日阅读生成
- `GET /api/personal-os/feynman/dashboard` — 费曼面板
- `POST /api/personal-os/feynman/create-draft` — 创建草稿
- `POST /api/personal-os/feynman/review-draft` — 审阅草稿
- `POST /api/personal-os/feynman/promote` — 发布
- `GET /api/personal-os/publish/status` — 发布状态

---

### 2.3 BotOps 消息处理链路

```mermaid
flowchart TD
  subgraph 输入
    INBOX[POST /api/bot/inbox<br/>外部消息]
    CMD[POST /api/bot/command<br/>指令消息]
    CHAT[POST /api/bot/chat<br/>对话消息]
  end

  INBOX --> QUEUE[runtime/botops/queue/<br/>消息队列 JSONL]
  CMD --> QUEUE
  CHAT --> QUEUE

  QUEUE --> CONSUME[BotOps 定时消费<br/>每5分钟]
  CONSUME --> PROCESS[消息处理<br/>LLM 路由 + 回复生成]
  PROCESS --> OUTBOX[runtime/botops/outbox/<br/>待发送 JSONL]
  OUTBOX --> DELIVER[POST /api/bot/outbox/delivered<br/>投递确认]

  PROCESS --> TREND[趋势分析<br/>POST /api/bot/trend/run]
  PROCESS --> CONSENSUS_FLOW[共识引擎<br/>consensus-engine]

  CONSUME --> ERROR[runtime/botops/errors/<br/>错误记录]

  OUTBOX --> WECHAT_PUSH[微信推送]
  OUTBOX --> FEISHU_PUSH[飞书推送]
```

**关键 API：**
- `POST /api/bot/inbox` — 接收消息
- `POST /api/bot/command` — 指令处理
- `POST /api/bot/chat` — 对话
- `GET /api/bot/outbox` — 待发送队列
- `POST /api/bot/outbox/delivered` — 确认投递
- `POST /api/bot/trend/run` — 趋势分析
- `GET /api/bot/commands` — 指令列表
- `GET /api/bot/errors` — 错误列表

**定时任务：**
- 启动后 30 秒首次执行，之后每 5 分钟消费 `runtime/botops/queue/` 中的 pending 项
- 同时检查 outbox 投递超时（watchdog，默认 5 分钟）

---

### 2.4 产品循环链路（Product Loop）

```mermaid
flowchart LR
  INPUT[团队数据<br/>device-adapters] --> COLLECT[事件采集<br/>collectNormalizedEvents]
  COLLECT --> DAILY[每日运行<br/>runDaily]
  DAILY --> STATE[状态快照<br/>product-loop/state/]
  DAILY --> RECOMMEND[推荐生成]
  RECOMMEND --> FEEDBACK[反馈收集]
  FEEDBACK --> WEEKLY[周报生成<br/>weekly-report]
  WEEKLY --> KNOWLEDGE_OUT[knowledge/product-loop/<br/>知识沉淀]
```

**关键 API：**
- `POST /api/product-loop/state/manual` — 手动写入状态
- `GET /api/product-loop/today` — 今日状态
- `POST /api/product-loop/recommendations/generate` — 生成推荐
- `POST /api/product-loop/recommendations/:id/feedback` — 反馈
- `GET /api/product-loop/weekly-report` — 周报
- `POST /api/product-loop/run-daily` — 手动触发每日运行

---

### 2.5 团队协作链路（TeamOps）

```mermaid
flowchart TD
  subgraph 任务管理
    TASKS_DASH[GET /api/teamops/dashboard]
    CREATE_TASK[POST /api/teamops/tasks]
    UPDATE_TASK[POST /api/teamops/tasks/:id/update]
    BLOCKER[POST /api/teamops/tasks/:id/blocker]
    COMPLETE[POST /api/teamops/tasks/:id/complete]
  end

  subgraph 站会
    STANDUP[POST /api/teamops/standup]
    STANDUP_TODAY[GET /api/teamops/standup/today]
  end

  subgraph 评审与风险
    REVIEWS[GET/POST /api/teamops/reviews]
    RISKS[GET /api/teamops/risks]
    DETECT_RISK[POST /api/teamops/risks/detect]
  end

  TASKS_DASH --> FEISHU_INTEGRATION[飞书卡片推送]
  STANDUP --> FEISHU_INTEGRATION
  DETECT_RISK --> FEISHU_INTEGRATION
```

**关键 API：**
- `GET /api/teamops/dashboard` — 仪表盘
- `POST /api/teamops/tasks` — 创建任务
- `POST /api/teamops/standup` — 提交站会
- `POST /api/teamops/risks/detect` — 风险检测

---

### 2.6 学习路线图链路（Learning Roadmap）

```mermaid
flowchart LR
  DASH[dashboard] --> GENERATE[runAll<br/>生成路线图]
  GENERATE --> PERSONAL[个人路线]
  GENERATE --> TEAM[团队路线]
  GENERATE --> CAPABILITIES[能力图谱]
  GENERATE --> SOURCES[学习来源]
  GENERATE --> PROGRESS[进度追踪]
  GENERATE --> TRAINING_CARD[团队培训卡<br/>team-training-card]
```

**关键 API：**
- `GET /api/learning-roadmap/dashboard` — 面板
- `POST /api/learning-roadmap/generate` — 生成路线图
- `POST /api/learning-roadmap/team-training-card` — 团队培训卡

---

### 2.7 会话协作链路（Forge Session）

```mermaid
flowchart TD
  IMPORT[POST /api/projects/import-zip<br/>导入项目] --> PROJECT[data/projects/]
  IMPORT_FILES[POST /api/projects/import-files] --> PROJECT

  PROJECT --> CREATE_SESSION[POST /api/sessions<br/>创建会话]
  CREATE_SESSION --> RUNNER[Runner<br/>多角色协作]

  RUNNER --> AGENTS[角色编排<br/>scopeBreaker → timeAuditor →<br/>riskExposerPlus → implementer/<br/>reviewer → lead]
  AGENTS --> LOGS[agent-logs]

  RUNNER --> INTERVENE[POST /api/sessions/:id/interventions<br/>人工介入]
  RUNNER --> CONTINUE[POST /api/sessions/:id/continue<br/>继续运行]
  RUNNER --> ACTIONS[POST /api/sessions/:id/actions<br/>执行动作]

  INTERVENE --> RUNNER
  CONTINUE --> RUNNER

  RUNNER --> BRIDGE[POST /api/sessions/:id/bridge-pack<br/>桥接输出]
  RUNNER --> EXPORT[GET /api/sessions/:id/export.zip<br/>导出]

  AGENTS --> MODEL_ROUTER[model-router<br/>Provider 路由 + 429 兜底]
  MODEL_ROUTER --> LLM[LLM Provider<br/>OpenAI/Claude/DeepSeek/...]
```

**关键 API：**
- `POST /api/projects/import-zip` — 导入项目 ZIP
- `POST /api/projects/import-files` — 导入文件
- `POST /api/sessions` — 创建会话
- `GET /api/sessions/:id` — 获取会话
- `POST /api/sessions/:id/continue` — 继续运行
- `POST /api/sessions/:id/interventions` — 人工介入
- `POST /api/sessions/:id/bridge-pack` — 桥接包
- `GET /api/sessions/:id/export.zip` — 导出

---

### 2.8 可视化链路（Visualization）

```mermaid
flowchart LR
  SPEC[Diagram Spec] --> RENDER[POST /api/visualization/render]
  SPEC --> VALIDATE[POST /api/visualization/validate]
  SPEC --> BATCH[POST /api/visualization/render-batch]

  RENDER --> KROKI_SVC[Kroki 服务<br/>services/kroki/]
  RENDER --> ARTIFACT[制品存储<br/>visualization/artifacts/]

  SPEC --> REACTFLOW[POST /api/visualization/reactflow/<br/>from-diagram-spec<br/>ReactFlow 节点转换]
  REACTFLOW --> VIS_CORE_PKG[visualization-core<br/>reactflow-transformer]
```

**关键 API：**
- `POST /api/visualization/render` — 渲染图
- `POST /api/visualization/validate` — 校验 spec
- `POST /api/visualization/render-batch` — 批量渲染
- `GET /api/visualization/artifacts/:id` — 获取制品
- `POST /api/visualization/reactflow/from-diagram-spec` — 转换为 ReactFlow

---

### 2.9 记忆对齐与知识整合链路

```mermaid
flowchart LR
  ALIGN_CARD[POST /api/memory/align-card<br/>对齐卡片] --> DELTAS[GET /api/memory/deltas<br/>差异列表]
  ALIGN_CARD --> CONFLICTS[GET /api/memory/conflicts<br/>冲突列表]

  INTEGRATE[POST /api/knowledge/integrate-card<br/>整合卡片] --> REPORTS[GET /api/knowledge/integration-reports]
  INTEGRATE --> COMPONENTS[GET /api/knowledge/components/:name]
  INTEGRATE --> CONCEPTS[GET /api/knowledge/concepts/:name]
```

---

### 2.10 飞书集成链路

```mermaid
flowchart TD
  FEISHU_EVENT[POST /api/feishu/events<br/>事件回调] --> PARSE[解析事件类型]
  PARSE --> TEXT_MSG[文本消息]
  PARSE --> CARD_ACTION[卡片交互]

  TEXT_MSG --> AUTO_SESSION[自动创建会话<br/>哨兵模式讨论到80%共识]
  TEXT_MSG --> EXISTING_SESSION[注入已有会话<br/>#session:id]

  AUTO_SESSION --> CONSENSUS[共识引擎]
  CONSENSUS --> FEISHU_CARD[POST /api/feishu/send-card<br/>推送卡片]

  FEISHU_CARD_CB[POST /api/feishu/card/callback] --> CARD_ACTION
```

---

## 3. 数据存储布局

```
aegisflow-personal-os-engineering/
├── data/                          # 持久化数据
│   ├── projects/                  # 导入的项目
│   ├── device-adapters/           # 设备适配器数据
│   ├── personal-os/               # Personal OS 运行数据
│   └── store.json                 # 全局存储
│
├── knowledge/                     # 知识库
│   ├── daily-reading/             # 每日阅读
│   │   ├── repo-cards/            # 仓库卡
│   │   ├── ingested/              # 已摄入
│   │   ├── books/                 # 书籍拆解产物
│   │   └── feynman/               # 费曼卡片
│   ├── concepts/                  # 概念索引
│   ├── engineering-components/    # 工程组件
│   ├── feynman/                   # 费曼知识
│   ├── founder-learning/          # 创始人学习
│   ├── memory/                    # 记忆存储
│   ├── product-loop/              # 产品循环知识
│   ├── skills-registry/           # 技能注册
│   ├── sources/                   # 信息源配置
│   ├── team-learning/             # 团队学习
│   └── integration-reports/       # 整合报告
│
├── runtime/                       # 运行时状态
│   ├── botops/                    # BotOps 队列/出箱/错误
│   ├── book-digest/               # 书籍拆解运行时
│   ├── codex/                     # Codex 运行时
│   ├── logs/                      # 日志
│   │   └── personal-os/           # Personal OS 日志
│   ├── publish/                   # 发布状态
│   ├── source-ingest/             # 摄入运行时
│   └── jobs/                      # 任务运行时
│
├── config/                        # 配置
│   └── providers.local.json       # Provider 配置
│
├── prompts/                       # Prompt 模板
└── templates/                     # 输出模板
```

---

## 4. Package 依赖关系

```mermaid
graph LR
  SERVER[server.js] --> RUNTIME[personal-os-runtime]
  SERVER --> PRODUCT[product-loop]
  SERVER --> TEAMOPS[teamops]
  SERVER --> LEARNING[learning-roadmap]
  SERVER --> FEYNMAN[feynman-publishing]
  SERVER --> DEVICE[device-adapters]
  SERVER --> MODEL_ROUTER[model-router]
  SERVER --> CONSENSUS[consensus-engine]
  SERVER --> MEMORY[memory-alignment]
  SERVER --> KNOWLEDGE[knowledge-integration]
  SERVER --> INGEST[source-ingest]
  SERVER --> VIS_WORKER[worker-visualization]
  SERVER --> BOTOPS[worker-botops]
  SERVER --> BOOK_DIGEST[worker-book-digest]

  VIS_WORKER --> VIS_CORE[visualization-core]
  VIS_CORE --> VIS_CONTRACTS[visualization-contracts]
  MODEL_ROUTER --> MODEL_CLIENT[model-router-client]

  RUNTIME --> CONTRACTS[contracts]
  RUNTIME --> POLICY[policy-engine]
  RUNTIME --> CONTROL_CONTRACTS[control-loop-contracts]

  FEYNMAN --> QUALITY_GATE[quality-gate]
  FEYNMAN --> PUBLISH_GATE[publish-gate]

  BOTOPS --> BOTOPS_CONTRACTS[botops-contracts]
  BOOK_DIGEST --> BOOK_CONTRACTS[book-digest-contracts]
  CODEX_APP[worker-codex-autopilot] --> CODEX_CONTRACTS[codex-contracts]
```

---

## 5. Services 外部依赖

| 服务 | 路径 | 用途 |
|------|------|------|
| Kroki | `services/kroki/` | Mermaid/GraphViz/PlantUML 图渲染 |
| Meilisearch | `services/meilisearch/` | 全文搜索索引 |
| Qdrant | `services/qdrant/` | 向量相似度搜索 |
| ComfyUI | `services/comfyui/` | AI 图像生成 |
| Quartz | `services/quartz/` | 静态站点发布 |
| RSSHub | `services/rsshub/` | RSS 源聚合 |
| OpenViking | `services/openviking/` | 外部 API 代理 |

---

## 6. 定时任务

| 任务 | 间隔 | 触发位置 | 说明 |
|------|------|----------|------|
| BotOps 队列消费 | 5 分钟 | `server.listen` 回调 | 消费 pending 队列项，推送回复 |
| BotOps Outbox Watchdog | 5 分钟（随队列消费） | `server.listen` 回调 | 检测超时未投递消息 |
| Daily Reading | 需外部触发或 scheduler | `worker-scheduler` | 每日阅读生成 |
| ScheduleRunToClose | 按需 | `server.js` | 会话超时自动关闭 |

---

## 7. API 路由汇总

共 **133 条** API 路由，按业务域分类：

| 域 | 路由前缀 | 数量 | 说明 |
|----|----------|------|------|
| 系统 | `/api/state`, `/healthz`, `/api/system/*` | 4 | 状态、部署、调度器 |
| 知识库 | `/api/kb/*` | 7 | 查询、搜索、问答 |
| 每日阅读 | `/api/personal-os/daily-reading/*` | 4 | 阅读、卡片、运行 |
| 书籍上传 | `/api/personal-os/books/*` | 3 | 分片上传、完成合并 |
| 书籍拆解 | `/api/book-digest/*` | 5 | 拆解、状态、结果、列表、重拆 |
| 信息源 | `/api/personal-os/sources*` | 3 | 添加、列表、立即抓取 |
| 摄入 | `/api/personal-os/ingest-*` | 2 | URL 摄入、仓库摄入 |
| 记忆 | `/api/memory/*` | 3 | 对齐、差异、冲突 |
| 知识整合 | `/api/knowledge/*` | 4 | 整合、报告、组件、概念 |
| BotOps | `/api/bot/*` | 8 | 收件箱、指令、对话、趋势、出箱 |
| 共识 | `/api/consensus/*` | 2 | 运行、查询 |
| BotOps 状态 | `/api/personal-os/botops/*` | 5 | 状态、收件箱、错误、指令、共识 |
| 产品循环 | `/api/product-loop/*` | 6 | 状态、推荐、反馈、周报、每日 |
| 学习路线 | `/api/learning-roadmap/*` | 3 | 面板、生成、培训卡 |
| 费曼 | `/api/personal-os/feynman/*` | 5 | 面板、债务、生成、草稿、发布 |
| 发布 | `/api/personal-os/publish/*`, `/api/publish/*` | 6 | 同步、构建、部署、扫描、状态 |
| TeamOps | `/api/teamops/*` | 9 | 任务、站会、评审、风险 |
| 设备适配 | `/api/device-adapters/*` | 3 | 列表、手动日志、采集 |
| 可视化 | `/api/visualization/*` | 6 | 渲染、校验、批量、制品、ReactFlow |
| 飞书 | `/api/feishu/*` | 4 | 事件、卡片回调、发送卡片 |
| 会话 | `/api/sessions/*` | 7 | 创建、获取、继续、介入、桥接、导出、删除 |
| 项目 | `/api/projects/*` | 3 | 导入 ZIP、导入文件、脚手架 |
| 工程 | `/api/personal-os/engineering-components*` | 2 | 组件列表、详情 |
| 技能 | `/api/personal-os/skills-registry` | 1 | 技能注册 |
| 学习摘要 | `/api/personal-os/learning/summary` | 1 | 学习概览 |
| 调度 | `/api/personal-os/scheduler/*` | 2 | 状态、手动运行 |
| 诊断 | `/api/personal-os/diagnostics` | 1 | 诊断日志 |
| 摄入追踪 | `/api/personal-os/ingest-trace` | 1 | 摄入追踪 |
| 支持代理 | `/api/personal-os/support-agent/chat` | 1 | 智能客服 |
| 仪表盘 | `/api/personal-os/dashboard` | 1 | 综合面板 |
| 知识最近 | `/api/personal-os/knowledge/recent` | 1 | 最近知识 |
| 配置 | `/api/config`, `/api/integrations` | 2 | 配置、集成 |
| Markdown | `/api/markdown/file` | 2 | 文件读取 |
| 前端页面 | `/personal-os/*` | 1 | SPA 入口 |

---

## 8. 完整数据流总览

```mermaid
flowchart TB
  subgraph 输入层
    FEISHU_IN[飞书事件]
    WECHAT_IN[微信消息]
    BROWSER[浏览器]
    API_CALL[API 调用]
    FILE_UPLOAD[文件上传<br/>ZIP/PDF/EPUB]
  end

  subgraph 处理层
    SESSION_ENGINE[会话引擎<br/>多角色协作]
    INGEST_ENGINE[摄入引擎<br/>source-ingest]
    BOOK_ENGINE[书籍拆解引擎<br/>worker-book-digest]
    BOTOPS_ENGINE[BotOps 消息引擎]
    PRODUCT_ENGINE[产品循环引擎]
    TEAM_ENGINE[团队协作引擎]
    LEARN_ENGINE[学习路线引擎]
    FEYNMAN_ENGINE[费曼发布引擎]
    VIS_ENGINE[可视化引擎]
    CONSENSUS_ENGINE[共识引擎]
    MEMORY_ENGINE[记忆对齐引擎]
    KNOWLEDGE_ENGINE[知识整合引擎]
  end

  subgraph 基础设施
    MODEL_ROUTER_INFRA[model-router<br/>LLM 路由+429兜底]
    SEARCH[Meilisearch + Qdrant]
    KROKI_SVC[Kroki 图渲染]
  end

  subgraph 输出层
    KNOWLEDGE_OUT[知识库<br/>knowledge/]
    RUNTIME_OUT[运行时状态<br/>runtime/]
    FEISHU_OUT[飞书推送]
    WECHAT_OUT[微信推送]
    PUBLISH_OUT[Quartz 站点发布]
  end

  BROWSER --> SESSION_ENGINE
  FEISHU_IN --> SESSION_ENGINE
  FEISHU_IN --> BOTOPS_ENGINE
  WECHAT_IN --> BOTOPS_ENGINE
  API_CALL --> INGEST_ENGINE
  FILE_UPLOAD --> BOOK_ENGINE

  SESSION_ENGINE --> MODEL_ROUTER_INFRA
  BOTOPS_ENGINE --> MODEL_ROUTER_INFRA
  FEYNMAN_ENGINE --> MODEL_ROUTER_INFRA
  BOOK_ENGINE --> MODEL_ROUTER_INFRA

  INGEST_ENGINE --> KNOWLEDGE_OUT
  BOOK_ENGINE --> KNOWLEDGE_OUT
  FEYNMAN_ENGINE --> KNOWLEDGE_OUT
  PRODUCT_ENGINE --> KNOWLEDGE_OUT
  KNOWLEDGE_ENGINE --> KNOWLEDGE_OUT

  SESSION_ENGINE --> RUNTIME_OUT
  BOTOPS_ENGINE --> RUNTIME_OUT

  BOTOPS_ENGINE --> WECHAT_OUT
  BOTOPS_ENGINE --> FEISHU_OUT
  FEYNMAN_ENGINE --> PUBLISH_OUT

  KNOWLEDGE_OUT --> SEARCH
  VIS_ENGINE --> KROKI_SVC
```
