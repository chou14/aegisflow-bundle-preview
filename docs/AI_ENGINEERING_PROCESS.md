# AI Engineering Process

> **来源**: gstack 工程流程角色体系借鉴（CEO → Eng → Review → QA → Security → Ship）  
> **适用**: AegisFlow Personal OS 的所有 P0 及以上工程任务  
> **原则**: LLM 编码四律——先想后写、极简优先、手术式修改、目标驱动

---

## 1. 流程概览

```mermaid
flowchart LR
  N[需求进入] --> CEO[1. CEO Review<br/>值不值得做?]
  CEO -->|APPROVED| ENG[2. Eng Review<br/>架构/数据流/验收]
  ENG --> IMPL[3. 实现<br/>手术式修改]
  IMPL --> RV[4. Code Review<br/>极简检查]
  RV --> QA[5. QA 验证<br/>端到端]
  QA --> SEC[6. Security Review<br/>隐私/安全]
  SEC --> SHIP[7. Ship<br/>发布+文档]
```

## 2. 各阶段职责

| 阶段 | Prompt 文件 | 决策权 | 闸门条件 |
|------|-----------|--------|---------|
| CEO Review | `prompts/engineering/ceo-review.md` | 决定做不做 | APPROVED 才进入下一阶段 |
| Eng Review | `prompts/engineering/eng-review.md` | 收敛技术边界 | 架构+数据流+验收脚本完整 |
| 实现 | — | 执行代码变更 | 遵守手术式修改纪律 |
| Code Review | `prompts/engineering/review.md` | 代码质量把关 | 红线 0 违规 |
| QA 验证 | `prompts/engineering/qa.md` | 功能验证 | 验收脚本 100% 通过 |
| Security | `prompts/engineering/security-review.md` | 安全审计 | 无 HIGH 风险 |
| Ship | `prompts/engineering/ship.md` | 发布决策 | checklist 全部打勾 |

## 3. 时间预期

| 阶段 | 轻量任务 | 中量任务 | 重量任务 |
|------|---------|---------|---------|
| CEO Review | 30s | 2min | 5min |
| Eng Review | 1min | 5min | 15min |
| Code Review | 1min | 3min | 5min |
| QA | 1min | 3min | 10min |
| Security | 30s | 2min | 5min |
| Ship | 30s | 1min | 3min |

## 4. 与 gbrain/gstack 的关系

- **gbrain**: 记忆增强——实现阶段可通过 gbrain adapter 查询历史知识
- **gstack**: 流程借鉴——本流程直接借鉴 gstack 的 CEO/Eng/Review/QA/Security/Ship 体系
- **Hermes**: Agent 执行入口——CEO Review 和 Eng Review 可通过 Hermes agent 驱动

## 5. 与现有 AGENTS.md 的关系

本流程是 `AGENTS.md` 的工程流程补充。`AGENTS.md` 定义的是「每次任务怎么做」，本流程定义的是「一个需求从提出到发布的完整路线」。两者配合使用：

- `AGENTS.md`: 单次任务执行纪律
- 本流程: 多阶段工程生命周期

## 6. 输出归档

每个 P0 任务的各阶段输出归档到：

```
artifacts/acceptance/<task-slug>/
  ceo-review.md
  eng-review.md
  review.md
  qa.md
  security-review.md
  ship.md
```
