# 03 关键技术决策 ADR

---

## ADR-001：长期事实源使用 Markdown + Git

### 决策
采用 Markdown + Git 作为长期事实源。

### 原因
1. 人类可读
2. 可 diff
3. 可迁移
4. 可离线备份
5. 可恢复
6. 不依赖某个服务是否在线

### 结果
- 所有长期知识、学习记录、项目报告、skill 定义都落 Markdown。
- OpenViking / Meilisearch / Qdrant / Pagefind 都可重建。
- 原始快照单独目录保存。

---

## ADR-002：知识编译采用 LLM Wiki 范式

### 决策
采用 LLM Wiki 作为知识编译主思路。

### 原因
1. 普通 RAG 每次都重新拼上下文，长远成本高。
2. 你更需要持续积累的 topic-based wiki，而不是临时回答。
3. wiki 适合继续人工校正、互链、复盘、学习。

### 结果
- 引入 `content/wiki/`。
- 引入页面类型：concept / project / book / domain / claim / source map。
- 引入 `source_refs`、`confidence`、`supersedes`、`status`。

---

## ADR-003：OpenViking 作为 agent context hub

### 决策
把 OpenViking 作为一等运行时组件使用。

### 原因
1. 个人自用优先，许可证不是阻塞项。
2. OpenViking 天然管理 memory / resources / skills。
3. 适合多 agent 24 小时任务与上下文递归读取。

### 限制
- OpenViking 不是唯一知识库。
- OpenViking 不直接覆盖 Markdown。
- OpenViking 只写 session memory、context index、skill index。
- 长期知识写回仍通过 Knowledge Writer。

---

## ADR-004：检索层分三档

### 决策
采用三档检索：

1. Pagefind：Quartz 静态站搜索
2. Meilisearch：私有主检索
3. Qdrant：高级语义检索

### 原因
- 一种工具无法同时满足公开浏览、低维护、私有过滤、语义检索、agent 调用。
- Pagefind 静态简单。
- Meilisearch 适合第一阶段主搜索。
- Qdrant 后续增强语义与 hybrid。

### 结果
- 用户统一走 Retrieval Router。
- 不直接耦合某个检索引擎。

---

## ADR-005：多 agent 编排第一阶段采用 LangGraph

### 决策
第一阶段选择 LangGraph durable execution；第二阶段预留 Temporal。

### 原因
1. 当前目标是个人自用尽快落地。
2. LangGraph 对 agent graph、subgraph、human-in-the-loop 更直接。
3. LangGraph 内置 checkpoint persistence。
4. Temporal 更强，但上手、运维、建模成本更高。

### 何时升级 Temporal
满足以下至少两项时考虑：
- 跨天、跨周、跨月流程大量增加
- 定时器、重试、回放、历史审计要求变强
- worker 数量明显增多
- 你需要更强 SLA 和更复杂工作流语义

---

## ADR-006：Project Factory 必须运行在 sandbox 中

### 决策
默认所有项目执行、代码修改、测试都在沙盒中完成。

### 原因
1. 24 小时 agent 不能直接拥有宿主机全部权限。
2. 你需要可回滚、可销毁、可复现的执行环境。
3. 这样才方便尝试不同开源项目和不同 agent。

### 结果
- 默认 Docker sandbox。
- network / fs policy 明确。
- main 分支、生产环境、对外发送均需审批。

---

## ADR-007：系统唯一 Markdown 写入口是 Knowledge Writer

### 决策
长期 Markdown 只允许通过 Knowledge Writer 组件写入。

### 原因
避免：
- 多处写文件导致格式失控
- agent 乱写 notes/wiki
- OpenViking memory 污染长期知识
- 不同引擎各自乱建目录

### 结果
其他模块只允许提交：
- KnowledgeWriteRequest
- DraftWriteRequest
- ProgressUpdateRequest

---

## ADR-008：默认自动化只进入 draft / inbox

### 决策
自动采集、自动总结、自动生成、memory suggestion 默认只能进入 draft / inbox。

### 原因
1. 自动化结果不等于真理。
2. 需要留人工修正空间。
3. 你强调逻辑自洽和证据，因此不能让自动结果直接污染主干。

---

## ADR-009：先单仓库，后拆仓

### 决策
当前阶段先 monorepo，不急于多仓拆分。

### 原因
1. 三引擎与共享底座还在快速演化。
2. 现在拆仓会放大沟通与版本管理成本。
3. 当前主要目的是尽快跑通最小闭环。

---

## ADR-010：采集按授权边界内的对抗式可靠性测试设计

### 决策
采集层允许做“可靠性、恢复、限速、结构变化”方面的对抗性测试，但不做越权突破。

### 不做
- 绕登录
- 绕验证码
- 绕付费墙
- 绕风控
- 非授权抓私有数据

### 要做
- 403/429 熔断
- DOM 改版检测
- 抽取失败回退
- retry + cooldown
- source policy

---

## ADR-011：学习引擎与项目工厂必须互通

### 决策
Learning Engine 不是孤立模块。  
当某概念具备实践价值时，应能触发 PracticeTask 给 Project Factory。

### 结果
学习闭环：

```text
concept mastered
  ↓
practice task generated
  ↓
sandbox experiment
  ↓
project report
  ↓
回写 learning/progress 与 wiki
```

---

## ADR-012：强协议开源项目可直接进入自用版 bundle

### 决策
个人自用全家桶允许集成 AGPL / GPL 等严格许可证开源项目。

### 前提
- 记录来源
- 保留 license
- 保持插件可关闭
- 不把许可证问题当下阻塞项

### 结果
OpenViking、RSSHub 等可直接纳入主线方案
