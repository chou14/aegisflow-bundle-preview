# AegisFlow × gbrain × gstack 核心链路全景图

> 生成时间：2026-05-10  
> 来源：`gbrain和gstack开源结合.md` 分析结论 + 5 份现有项目文档 + gbrain/gstack 源码探索  
> 原则：LLM 编码四律（先想后写 → 极简优先 → 手术式修改 → 目标驱动）  
> 约束：不改动任何代码，仅梳理核心链路。gbrain/gstack 不进 OS 主体源码，只做设计借鉴 + 插件接入。

## 0. 显式假设

1. AegisFlow Personal OS（即当前仓库）是主系统基座，gbrain 和 gstack 通过插件/适配器接入，不直接揉入核心源码。
2. 权威数据源始终是本地 Markdown + Git + VPS，gbrain 只作为可选的记忆查询增强层。
3. gstack 的角色/流程体系借鉴到 CodeBuddy/Codex/Hermes 任务流中，不替代现有 AGENTS.md 和验收体系。
4. 学习引擎（费曼学习法、Curriculum DAG、间隔复习）是知识博客/IP 的内容质量保障层。
5. 所有自动生成内容默认 `publish: false`，必须经过人工审阅 + 敏感扫描才能公开。

## 1. 五层核心链路全景图

```mermaid
flowchart TD
    %% ============================================================
    %% 层 1：AegisFlow OS 主体 — 采集、存储、调度、BotOps、Agent Runtime
    %% ============================================================
    subgraph L1[AegisFlow OS 主体 — Personal OS 基座]
        direction TB
        INGEST[采集入口<br/>Daily Reading / GitHub 拆解<br/>飞书消息 / 微信群聊<br/>手动投递链接]
        INBOX[私有 Inbox<br/>publish:false<br/>原始材料 / AI 初稿]
        KCARD[知识卡片<br/>概念 / 术语<br/>工程组件 / 案例]
        FEYNMAN[费曼草稿<br/>用自己的话讲清楚<br/>必须留证据引用]
        REPO[Markdown + Git<br/>权威知识库<br/>本地 → VPS Git 副本]
        BOTOPS[BotOps 命令路由器<br/>POST /api/bot/command<br/>11 条命令: /kb /ask /status ...]
        SCHED[Scheduler 定时调度<br/>09:00 daily-reading<br/>10:00 founder-learning<br/>23:00 backup]
        VPS[VPS 基础设施<br/>Docker Compose + Caddy<br/>Kroki / Gitea / Healthcheck]
        HERMES[Hermes Agent Runtime<br/>vendor/hermes-source<br/>embedded-preferred 策略]

        INGEST --> INBOX
        INBOX --> KCARD
        KCARD --> FEYNMAN
        FEYNMAN --> REPO
        BOTOPS --> REPO
        SCHED --> INGEST
        SCHED --> VPS
        REPO --> VPS
        HERMES -.-> BOTOPS
    end

    %% ============================================================
    %% 层 2：gbrain 记忆增强 — Compiled Truth + Timeline + Typed Links
    %% ============================================================
    subgraph L2[gbrain 记忆增强层 — P0 设计借鉴 + P1 插件接入]
        direction TB
        CT[Compiled Truth Page<br/>上半部分: 当前最佳理解<br/>随新证据更新——P0]
        ET[Evidence Timeline<br/>下半部分: 追加证据轨迹<br/>来源 / 可信度 / 关联——P0]
        TL[Typed Links<br/>uses_component / extends_concept<br/>conflicts_with / supersedes<br/>evidence_for / implements_pattern——P0]
        ISYNC[Idempotent Sync<br/>内容哈希去重<br/>syncable filter 排除 .git/ .raw/——P0]
        GPLUGIN[gbrain Plugin Adapter<br/>plugins/gbrain/<br/>sync-knowledge.sh / query.sh<br/>PGLite / hybrid search / MCP——P1]
        BCK[Backlink + Orphan 检查<br/>packages/memory-compiled/——P0]

        CT --> ET
        CT --> TL
        ISYNC --> GPLUGIN
        TL --> GPLUGIN
        GPLUGIN --> BCK
    end

    %% ============================================================
    %% 层 3：gstack 工程流程 — 虚拟工程团队 + 交付流水线
    %% ============================================================
    subgraph L3[gstack 工程流程层 — P0 流程借鉴 + P1 Skill 接入]
        direction LR
        CEO[CEO Review<br/>这个需求值不值得做——P0]
        ENG[Eng Review<br/>架构 / 数据流 / 状态机<br/>验收边界——P0]
        IMPL[Codex/DeepSeek 实现<br/>手术式修改<br/>每行追溯需求——P0]
        RV[Code Review<br/>代码审查 / 极简检查——P0]
        QA[QA 验证<br/>浏览器 / 页面 / API 测试——P0]
        SEC[Security Audit<br/>OWASP / STRIDE / 隐私——P0]
        SHIP[Ship Checklist<br/>发布说明 / 落地检查<br/>/document-release——P0]
        GSPLUGIN[gstack Plugin Adapter<br/>plugins/gstack/<br/>install-for-codex.sh<br/>install-for-hermes.sh——P1]
        CTX[Context Save/Restore<br/>长期任务上下文持久化——P1]

        CEO --> ENG
        ENG --> IMPL
        IMPL --> RV
        RV --> QA
        QA --> SEC
        SEC --> SHIP
        SHIP --> CTX
        GSPLUGIN -.-> CEO
        GSPLUGIN -.-> ENG
        GSPLUGIN -.-> RV
        GSPLUGIN -.-> QA
        GSPLUGIN -.-> SEC
        GSPLUGIN -.-> SHIP
    end

    %% ============================================================
    %% 层 4：Learning Engine 学习方法 — 费曼 + DAG + 间隔复习
    %% ============================================================
    subgraph L4[Learning Engine 学习方法层 — 费曼学习法 + AI 增强]
        direction TB
        CDAG[Curriculum DAG<br/>概念先修关系图<br/>控制论 / LLM 工程 / 分布式]
        DLESSON[Daily Lesson<br/>一个主概念 + 工程例子<br/>复述任务 + 3 个测验<br/>明日计划]
        MASTERY[Mastery Score<br/>理解度 + 复述质量<br/>测验正确率 + 连接情况<br/>0~1 量化追踪]
        SRS[间隔复习 Spaced Repetition<br/>+1d / +3d / +7d<br/>+14d / +30d<br/>概念 + 关联 + 实践式复习]
        SKILL[Skill 提炼<br/>5 次以上稳定 lesson<br/>结构稳定 → 可复用 skill<br/>例: feynman-teacher]
        TUTOR[Tutor Agent<br/>长期跟踪 mastery<br/>每日 lesson / quiz<br/>判断是否进入工程实践]
        FEEDBACK_LOOP[学习反馈闭环<br/>复述结果 → 偏差判断<br/>→ 薄弱点强化 → 进度 Mermaid 图]

        CDAG --> DLESSON
        DLESSON --> MASTERY
        MASTERY --> SRS
        SRS --> DLESSON
        MASTERY --> SKILL
        MASTERY --> TUTOR
        SKILL --> TUTOR
        DLESSON --> FEEDBACK_LOOP
        FEEDBACK_LOOP --> CDAG
    end

    %% ============================================================
    %% 层 5：知识博客/IP 输出 — Publish Gate → 公开资产
    %% ============================================================
    subgraph L5[知识博客 / IP 输出层 — 从草稿到可交易资产]
        direction TB
        GATE[Publish Gate 5 条硬约束<br/>① 默认 publish:false<br/>② reviewed:true 才发布<br/>③ source_refs 必填<br/>④ 敏感扫描拒绝 token/secret<br/>⑤ 发布报告 runtime/publish/report.md]
        SCAN[敏感内容扫描<br/>token / secret / 个人信息<br/>客户信息 / 负面评价]
        PSITE[Public Site<br/>Quartz 静态站构建<br/>VPS Caddy 托管]
        SERIES[系列专题<br/>AI 个人 OS / 工程拆解<br/>学习方法 / 控制论]
        BOOK[小册 / 书稿 / IP 资产<br/>结构化交付<br/>可交易知识产品]
        READER[读者反馈闭环<br/>评论 / Issues<br/>飞书 / 微信回流 → 选题池]

        GATE --> SCAN
        SCAN --> PSITE
        PSITE --> SERIES
        SERIES --> BOOK
        BOOK --> READER
        READER -.-> GATE
    end

    %% ============================================================
    %% 跨层核心链路
    %% ============================================================

    %% L1 → L2：OS 知识库 → gbrain 记忆增强
    REPO --> ISYNC
    FEYNMAN --> CT
    KCARD --> TL

    %% L2 → L1：gbrain 增强查询反哺 OS
    GPLUGIN -.->|hybrid search / graph query| BOTOPS

    %% L1 → L3：OS 任务流 → gstack 工程流程
    HERMES -.->|需求进入| CEO
    IMPL -.->|代码变更| REPO

    %% L3 → L1：工程交付物回流 OS
    SHIP -.->|发布报告 / 文档更新| REPO

    %% L1 → L4：知识卡 → 学习引擎
    KCARD --> CDAG
    FEYNMAN --> DLESSON

    %% L4 → L5：学习输出 → 知识博客
    MASTERY -.->|达到阈值 → 可公开| GATE
    DLESSON -.->|费曼复述成熟 → 候选文章| GATE

    %% L1 → L5：费曼草稿 → 发布审查
    FEYNMAN --> GATE
    REPO --> SCAN

    %% L5 → L1：读者反馈回流
    READER -.->|选题回流| INBOX

    %% 控制论闭环：贯穿全部 5 层
    REPO -.->|长期记忆积累| CDAG
    VPS -.->|部署状态 / 健康检查| BOTOPS
```

## 2. 五层关系一句话总结

```text
AegisFlow OS   = 主系统基座（采集、存储、调度、BotOps、部署）
    ↓ 设计借鉴
gbrain          = 记忆增强层（compiled truth + timeline + typed links）
    → 让知识越用越聪明
    ↓ 设计借鉴
gstack          = 工程流程层（CEO → Eng → Review → QA → Security → Ship）
    → 让 AI 工程团队按流程交付
    ↓ 内容消费
Learning Engine = 学习方法层（费曼 + DAG + 间隔复习 + Skill 提炼）
    → 让知识真正教会你
    ↓ 公开发布
知识博客/IP     = 输出层（Publish Gate → Quartz → 系列 → 书稿 → 读者反馈）
    → 形成可交易知识资产
```

## 3. P0/P1 优先级速查

| 层 | 能力 | 优先级 | 形态 |
|----|------|--------|------|
| gbrain | Compiled Truth + Timeline 写入格式 | **P0** | 直接改造 AegisFlow 知识卡格式 |
| gbrain | Typed Links + Backlink 检查 | **P0** | packages/memory-compiled/ |
| gbrain | Idempotent Sync + Syncable Filter | **P0** | packages/knowledge-sync/ |
| gbrain | gbrain Plugin Adapter | P1 | plugins/gbrain/ |
| gstack | CEO/Eng/Review/QA/Security/Ship 流程 | **P0** | prompts/engineering/ + 任务书 |
| gstack | gstack Skill 安装到 Codex/Hermes | P1 | plugins/gstack/ |
| gstack | Context Save/Restore | P1 | Codex Autopilot StepSpec |
| Learning | 费曼学习法 + Curriculum DAG | **P0** | Learning Engine 现有模块 |
| Learning | Tutor Agent 提炼 | P1 | 5 次稳定 lesson 后触发 |
| 输出 | Publish Gate 5 条硬约束 | **P0** | packages/publish-gate/ |
| 输出 | 系列专题 → 书稿/IP | P1 | P0 闭环跑稳后扩展 |

## 4. 严禁事项

| 禁止 | 依据 |
|------|------|
| gbrain/gstack 源码直接揉进 OS 主体 | gbrain和gstack开源结合.md §6-8 |
| gbrain 替代 Markdown/Git 权威源 | 同上 §2.3 |
| gstack 绕过 no-fallback 质量闸门 | 同上 §7 不允许条款 |
| 自动内容默认 publish:true | P0 Plan §10.2 规则1 |
| 大范围重构 | LLM 编码四律 §3 |
