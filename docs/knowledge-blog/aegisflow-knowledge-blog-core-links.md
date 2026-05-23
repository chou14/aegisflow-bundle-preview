# AegisFlow 个人自托管知识博客/IP 基础设施核心链路

> 生成时间：2026-05-10  
> 范围：只梳理目标链路与当前项目能力，不改动项目代码。  
> 核心约束：自动化只进 inbox，AI 只做候选分析，公开发布必须经过人工审阅与敏感扫描。

## 0. 显式假设

1. 主权数据源以本地 Markdown/Git 与 VPS Git 副本为主，GitHub 只作为镜像或协作渠道。
2. 所有自动采集、AI 拆解、群聊摘录、GitHub 分析默认 `publish: false`。
3. AI 生成内容只能作为半成品，必须经过费曼复述、人工审阅、敏感扫描后才能公开。
4. 第一阶段目标不是一次性做完整平台，而是先打通“采集 -> 拆解 -> 学习 -> 输出 -> 反馈”的最小闭环。
5. 面向外部用户的分级知识学习机制，应从公开文章/系列专题开始，后续再演进成小册、课程、团队训练营。

## 1. 总体目标链路

```mermaid
flowchart TD
    A0[个人长期目标\n自托管知识博客 + 个人IP + 分级学习机制] --> A1[主权知识库\nMarkdown/Git/VPS]
    A0 --> A2[自动采集与AI拆解\nDaily Reading/GitHub/群消息/公开资料]
    A0 --> A3[公开输出系统\n博客/公众号/社区/书稿]
    A0 --> A4[团队与读者反馈\nTeamOps/评论/群反馈/Issues]

    A1 --> B1[私有 inbox\n原始材料/AI初稿/未验证观点]
    A2 --> B1
    B1 --> B2[知识卡片\n概念/术语/工程组件/案例]
    B2 --> B3[费曼草稿\n用自己的话讲清楚]
    B3 --> B4[审阅与敏感扫描\n证据/边界/隐私/publish gate]
    B4 --> B5[公开文章\nVPS主站/公众号排版/社区帖]
    B5 --> B6[系列专题\nAI个人OS/工程拆解/学习方法]
    B6 --> B7[小册/书稿/IP资产]

    A4 --> C1[反馈入库]
    C1 --> B1
    C1 --> C2[选题池/改稿池/团队学习任务]
    C2 --> B2
```

## 2. 当前项目能力现状图

> 只基于本地项目只读扫描得到的目录与文件名判断，细节行为未在本次执行中验证。

```mermaid
flowchart LR
    subgraph Existing[当前项目已具备的骨架]
        E1[Daily Reading\nknowledge/daily-reading\nscripts/daily-reading]
        E2[GitHub/Repo拆解线索\nrepo cards/engineering components]
        E3[Feynman Publishing\npackages/feynman-publishing\nscripts/feynman]
        E4[Public Site\npublic-site/content\nscripts/publish]
        E5[TeamOps Engine\nscripts/teamops\nknowledge/team-learning]
        E6[Product Loop\nscripts/product-loop\nknowledge/product-loop]
        E7[BotOps/异步推送\napps/worker-botops\noutbox/inbox/router]
        E8[Scheduler/Ingest\nscripts/scheduler\nscripts/ingest]
        E9[Device/Founder Learning\npackages/device-adapters\nknowledge/founder-learning]
        E10[多组件插件目录\nplugins/rsshub/kroki/qdrant/meilisearch/openviking]
    end

    subgraph Target[目标态还需要沉淀/强化]
        T1[Book & Personal IP Engine\n书稿/系列/读者反馈]
        T2[分级学习机制\n自用/团队/公开/付费/训练营]
        T3[更稳的信息源连接器\nRSSHub/论坛/群摘录/论文/市场案例]
        T4[发布审批工作流\npublish:false -> reviewed -> publish:true]
        T5[多模型对照与证据链\nGLM/DeepSeek/GPT/Grok候选结论]
        T6[恢复演练与备份报告\nVPS/Git bundle/离线加密备份]
        T7[读者/团队反馈闭环\n评论/Issues/飞书/微信回流]
    end

    E1 --> T3
    E2 --> T5
    E3 --> T1
    E4 --> T4
    E5 --> T2
    E6 --> T2
    E7 --> T7
    E8 --> T3
    E10 --> T6
```

## 3. 内容生命周期：从链接到公开资产

```mermaid
stateDiagram-v2
    [*] --> RawSource: 链接/群消息/论文/博客/GitHub仓库
    RawSource --> Inbox: 自动采集或手动投递
    Inbox --> AIDraft: AI摘要/拆解/目录分析
    AIDraft --> EvidenceCheck: 引用、证据、代码、截图、原文核对
    EvidenceCheck --> FeynmanDraft: 用自己的话重建
    EvidenceCheck --> Archive: 证据不足/低价值/重复
    FeynmanDraft --> Review: 人工审阅
    Review --> SensitiveScan: 隐私/团队/家庭/公司/密钥扫描
    SensitiveScan --> PublicPost: publish:true 公开文章
    SensitiveScan --> PrivateNote: 仅自用长期笔记
    PublicPost --> Series: 系列专题
    Series --> BookChapter: 小册/书稿章节
    BookChapter --> ReaderFeedback: 读者反馈/团队讨论
    ReaderFeedback --> Inbox: 反哺选题与修订
```

## 4. 分级知识学习机制

```mermaid
flowchart TD
    K0[同一份知识原料\n官方文档/论文/源码/案例/群讨论] --> K1[Level 0 私密自学层]
    K0 --> K2[Level 1 团队训练层]
    K0 --> K3[Level 2 公开入门层]
    K0 --> K4[Level 3 深度实践层]
    K0 --> K5[Level 4 产品化/书稿层]

    K1 --> L1[个人 inbox/每日阅读/费曼草稿\n允许粗糙但必须留证据]
    K2 --> L2[TeamOps学习任务/技术分享/Review复盘\n强调协作和交付]
    K3 --> L3[博客/公众号/社区短文\n讲清楚一个问题]
    K4 --> L4[专题长文/项目模板/实战案例\n给出可运行证据]
    K5 --> L5[小册/课程/训练营/咨询素材\n结构化交付]

    L1 --> G1[目标：自己真懂]
    L2 --> G2[目标：团队会做]
    L3 --> G3[目标：新人能入门]
    L4 --> G4[目标：读者能复现]
    L5 --> G5[目标：形成可交易资产]
```

## 5. 自托管数据主权与发布边界

```mermaid
flowchart LR
    Local[本地 Markdown/Git\n权威编辑副本] --> VPSGit[VPS Git副本\n主权远程]
    VPSGit --> Build[Quartz/静态站构建]
    Build --> VPSWeb[VPS主站\nNginx/Caddy]
    Build --> GitHubMirror[GitHub Pages/仓库镜像\n可选/可抛弃]

    Local --> Backup1[每周 git bundle]
    Local --> Backup2[离线加密备份]
    Local --> Backup3[远程加密备份\nrestic/Kopia/Borg]

    Inbox[自动化 inbox\npublish:false] --> Gate[人工审阅 + 敏感扫描]
    Gate --> Public[publish:true\n公开内容]
    Gate --> Private[publish:false\n私有长期知识]

    Public --> Build
    Private --> Local
```

## 6. 控制论闭环：学习、产品、团队、IP 统一模型

```mermaid
flowchart TD
    Goal[目标状态\n更强的学习力/工程力/团队力/IP资产] --> Observe[观测\n阅读记录/任务进度/代码结果/读者反馈/身体状态]
    Observe --> Error[偏差判断\n哪里没懂/哪里没交付/哪里没人看/哪里风险高]
    Error --> Controller[控制器\nAI拆解 + 人工判断 + TeamOps + Product Loop]
    Controller --> Action[行动\n学习任务/代码改动/文章输出/团队纠偏/产品实验]
    Action --> Feedback[反馈\n验收脚本/费曼复述/评论/执行率/复盘]
    Feedback --> Memory[长期记忆\nMarkdown知识库/经验卡/案例库]
    Memory --> Goal
    Feedback --> Observe
```

## 7. 最小落地顺序

```mermaid
flowchart TD
    P0[第1阶段：输出闭环\nDaily Reading -> inbox -> 费曼草稿 -> reviewed post] --> P1[第2阶段：主站闭环\npublic-site/VPS/发布审批/敏感扫描]
    P1 --> P2[第3阶段：分级学习\n团队学习卡/公开入门文/深度专题]
    P2 --> P3[第4阶段：反馈闭环\n读者反馈/TeamOps/Issues 回流选题]
    P3 --> P4[第5阶段：Book & IP Engine\n系列专题 -> 章节 -> 小册]
    P4 --> P5[第6阶段：商业化实验\n模板包/训练营/咨询/团队方法论]
```

## 8. 当前判断

当前项目已经不是从零开始，已经具备“个人知识基础设施”的多个骨架：采集、调度、异步 BotOps、Daily Reading、Feynman、Public Site、TeamOps、Product Loop、设备适配与若干插件目录。下一步不宜大改，而应把这些能力收束到一个最小闭环：

```text
输入链接/资料
-> 写入 inbox
-> AI 拆解为知识卡
-> 费曼草稿
-> 人工审阅与敏感扫描
-> 发布到 VPS 主站
-> 读者/团队反馈回流
```

这条闭环跑稳后，再扩展 Book/IP、分级学习、团队训练和商业化交付。
