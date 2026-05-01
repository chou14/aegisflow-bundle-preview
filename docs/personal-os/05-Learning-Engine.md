# 05 Learning Engine

## 5.1 目标

Learning Engine 负责把知识真正“教会你”。  
它解决的问题不是资料存下来了，而是：

1. 你今天该学什么
2. 为什么先学这个
3. 怎么用通俗方式讲明白
4. 学完如何测
5. 什么时候复习
6. 什么时候应该进入工程实践
7. 哪些内容值得抽象成 skill 或 tutor agent

## 5.2 学习对象

### 书籍
- 技术书
- 方法论书
- 垂直领域研究材料集合

### 学科
- 控制论
- LLM 工程
- 分布式系统
- 产品与商业分析
- 医学资料与检测知识

### 垂直领域
- 具身智能
- 个人知识管理
- AI 开发工作流
- 肝肾健康研究

## 5.3 学习流水线

```mermaid
flowchart TD
  A[书 / 学科 / 领域导入] --> B[Concept Extractor]
  B --> C[Curriculum DAG]
  C --> D[Daily Lesson Generator]
  D --> E[Quiz / Reflection]
  E --> F[Mastery Update]
  F --> G[Review Scheduler]
  F --> H[Skill Extractor]
  F --> I[Practice Task Generator]
  I --> J[Project Factory]
```

## 5.4 Curriculum DAG

### 为什么
1. 有先修关系
2. 不同概念难度不同
3. 同一个学习对象可能适合跳读
4. 你需要按“当前可懂程度”安排顺序

### DAG 节点示例

以“控制论”为例：

```mermaid
flowchart TD
  A[系统与边界] --> B[输入与输出]
  B --> C[反馈回路]
  C --> D[负反馈]
  C --> E[正反馈]
  D --> F[稳定性]
  E --> G[失控与放大]
  F --> H[多 agent 任务治理]
  G --> I[错误扩散与幻觉放大]
```

## 5.5 Daily Lesson 生成规则

每日 lesson 必须遵守：

1. 只有一个主概念
2. 解释不能只做摘要
3. 必须有一个工程例子
4. 必须有一个复述任务
5. 必须有 3 个以内小测验
6. 必须更新 progress
7. 必须给出“明天学什么”和“为什么”

### 建议 lesson 结构

```markdown
# 今日目标
# 今日概念
# Mermaid 图
# 通俗解释
# 工程例子
# 常见误解
# 今日测验
# 今日输出
# 明日计划
```

## 5.6 掌握度模型

建议用 0~1 之间的 mastery score。

### 组成
- 理解度
- 复述质量
- 测验正确率
- 与旧知识的连接情况
- 实践任务完成情况

### 例子

```yaml
concept_id: feedback-loop
mastery_score: 0.48
evidence:
  explanation_quality: 0.5
  quiz_score: 0.67
  project_mapping: 0.3
review_due:
  - 2026-05-02
  - 2026-05-04
  - 2026-05-08
```

## 5.7 复习调度

建议 spaced repetition，但不要机械套用 Anki 式卡片模型。  
这里更适合“概念 + 关联 + 实践”复习。

### 默认复习节奏
- +1 天
- +3 天
- +7 天
- +14 天
- +30 天

### 复习内容
- 简短复述
- 一道应用题
- 一道对比题
- 与当前项目或生活实例的映射

## 5.8 Mermaid 学习进度

Learning Engine 必须自动维护 Mermaid 进度图。

### 原因
1. 你需要看到自己处于哪一层。
2. DAG 能帮助理解“为什么今天学这个”。
3. 以后可以把 progress 作为检索和项目建议的一部分。

### 进度图约定

状态：
- todo
- learning
- done
- review
- blocked

颜色：
- done：绿色
- learning：黄色
- blocked：红色
- review：蓝色
- todo：灰色

## 5.9 Skill 提炼

当某个学科已经形成稳定“拆解方法”时，提炼为 skill。

### Skill 适合
- 固定讲解框架
- 固定分析流程
- 固定输出模版
- 固定质量规则

### 例子
- cybernetics-decomposer
- book-to-curriculum
- feynman-teacher
- github-repo-reviewer

### 提炼条件
1. 至少完成 5 次以上成功 lesson
2. 结构稳定
3. 输出可以复用
4. 不依赖具体某一天上下文

## 5.10 Tutor Agent 提炼

当某个领域需要长期跟踪、动态调整时，提炼为 tutor agent。

### Tutor Agent 适合
- 持续跟踪 mastery
- 每天发 lesson
- 生成 quiz
- 判断是否进入实践
- 维护 review 队列

### 例子
- cybernetics-tutor
- llm-course-tutor
- java-architecture-coach

## 5.11 与 Knowledge Engine 的关系

Knowledge Engine 提供：
- source pages
- concept pages
- claim pages
- maps

Learning Engine 消费这些内容并生成：
- curriculum
- lessons
- progress
- quiz
- skill candidates

## 5.12 与 Project Factory 的关系

Learning Engine 不是纯学习系统。  
当掌握度达到阈值，或者概念天然适合实践时，应生成 PracticeTask。

### 例子
概念：反馈回路  
实践任务：实现一个带 checkpoint 与 retry 的多 agent demo

概念：Hybrid Search  
实践任务：实现一个 Meilisearch + Qdrant 检索路由样例

## 5.13 目录建议

```text
knowledge-base/content/learning/
  domains/
    cybernetics/
      domain-spec.yaml
      curriculum-graph.md
      lessons/
      progress/
      skill-candidates/
      agents/

  books/
    ddia/
      book-spec.yaml
      chapter-map.md
      lessons/
      progress/
      extracted-skills/
```

## 5.14 API 草案

### 导入学习目标
`POST /api/learning/targets`

### 生成今日 lesson
`POST /api/learning/targets/{id}/generate-today`

### 提交 quiz 与复述
`POST /api/learning/targets/{id}/submit-review`

### 获取进度图
`GET /api/learning/targets/{id}/progress`

### 提炼 skill
`POST /api/learning/targets/{id}/extract-skill`

### 生成 tutor agent
`POST /api/learning/targets/{id}/extract-agent`

## 5.15 验收标准

### 最小验收
1. 输入一本书或一个学科
2. 生成 curriculum DAG
3. 生成第一天 lesson
4. 记录 mastery score
5. 生成 Mermaid progress
6. 能安排下一次复习

### 进阶验收
1. 支持多个学习目标并行
2. 支持 project mapping
3. 支持提炼 skill
4. 支持 tutor agent

## 5.16 当前不做

1. 完整自适应教育理论系统
2. 复杂多人课堂协作
3. 自动视频课程生成主流程
4. 未验证就无限扩写 lesson
