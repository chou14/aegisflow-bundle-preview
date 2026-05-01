# 06 Project Factory

## 6.1 目标

Project Factory 负责把“想法、研究结论、学习结论”转成可执行项目任务，并在沙盒中让多 agent 持续跑下去。

它不是普通脚手架，而是一个**个人项目工厂**。

## 6.2 输入来源

1. 你直接输入的项目意愿
2. Knowledge Engine 检测到的 project idea
3. Learning Engine 触发的 PracticeTask
4. 某个 GitHub 项目拆解后的“值得验证点”
5. 某个失败复盘后的二次改造任务

## 6.3 输出

- TaskSpec
- Plan
- Sandbox workspace
- README / PRD / code skeleton
- 测试报告
- diff
- 预览地址
- Artifact package
- Review report
- Project log
- 回写知识页

## 6.4 默认 agent 角色

### 主控 agent
职责：
- 拆任务
- 生成计划
- 分派子任务
- 控制 checkpoint
- 触发审批

### 研究 agent
职责：
- 查文档
- 查开源项目
- 提供证据
- 生成研究摘要

### 实现 agent
职责：
- 在 sandbox 中改代码
- 执行命令
- 生成最小可运行版本

### 审查测试 agent
职责：
- 跑测试
- 审查 diff
- 标注风险
- 生成 review report

## 6.5 TaskSpec

Project Factory 的最小输入对象：

```json
{
  "task_id": "task-20260501-001",
  "task_type": "create_project",
  "title": "做一个 GitHub 项目拆解工具 MVP",
  "goal": "输入 GitHub 仓库链接，输出结构化项目拆解 Markdown",
  "constraints": {
    "autonomy_level": "L2",
    "sandbox_required": true,
    "max_budget_usd": 3,
    "allow_network_domains": [
      "github.com",
      "api.github.com"
    ]
  },
  "expected_artifacts": [
    "README.md",
    "PRD.md",
    "src/",
    "tests/",
    "report.md"
  ]
}
```

## 6.6 自主等级

### L0 只研究
- 不写代码

### L1 只规划
- 生成 PRD、技术方案、目录结构

### L2 沙盒实现
- 在临时项目或 worktree 中写代码、跑测试、出预览

### L3 分支改造
- 在指定仓库创建分支或 worktree 进行改造

### L4 受控合并
- 人工批准后合并

### L5 生产发布
- 当前默认禁用

当前建议主线做到 **L2**，再逐步逼近 L3。

## 6.7 Durable 执行模型

### 为什么需要 durable execution
因为你要的是：
- 24 小时运行
- 跨天继续
- 出错恢复
- 长任务切片
- 手动介入后继续

### 第一阶段
采用 LangGraph durable execution + checkpoint store。

### 关键状态
- task spec
- plan
- current node
- last checkpoint
- model usage
- sandbox id
- artifact paths
- approval status

## 6.8 状态机

```mermaid
flowchart TD
  A[TaskSpec created] --> B[Plan draft]
  B --> C{need approval?}
  C -->|yes| D[wait for approval]
  C -->|no| E[create sandbox]
  D --> E
  E --> F[research]
  F --> G[implementation]
  G --> H[test/review]
  H --> I{pass?}
  I -->|no| J[rollback or retry]
  J --> G
  I -->|yes| K[artifact report]
  K --> L[knowledge write request]
  L --> M[task complete]
```

## 6.9 沙盒设计

### 目录结构

```text
sandboxes/workspaces/
  task-20260501-001/
    repo/
    artifacts/
    logs/
    screenshots/
    previews/
```

### 基本规则
- 默认容器化
- 只允许特定网络域名
- 不直接读宿主机私密目录
- 只给 task workspace 的写权限
- 推主分支、发布公网默认禁用

## 6.10 Artifact 设计

每个 task 最终都要产出标准化 artifact。

### 最小 artifact
- plan.md
- final-summary.md
- report.md
- diff.patch
- test-report.xml 或 markdown
- screenshots/
- preview-url.txt
- cost-report.json

### 作用
1. 方便你自己复盘
2. 方便回写知识库
3. 方便以后搜索与比较
4. 方便丢给其他模型继续问

## 6.11 与检索系统的关系

Project Factory 不是凭空工作。  
它在启动前应调用 Retrieval Router，拿到：

- 历史项目方案
- 相关 wiki pages
- 学习记录
- 失败案例
- 相关 skills
- 相关 agent sessions

结果打包成 `ContextBundle` 再喂给主控 agent。

## 6.12 与 Learning Engine 的关系

Learning Engine 触发实践任务时，要带上：
- 来源 concept
- 当前 mastery
- 建议实践难度
- 需要复用的 skills

Project Factory 结束后，应回写：
- 做过什么
- 哪些概念被实践验证
- 哪些误解被纠正
- mastery 是否提升

## 6.13 OpenHands 的角色

OpenHands SDK 适合作为**可插拔 coding agent 执行器**，不是整个 Project Factory 本体。

### 用法
- Project Factory 生成任务
- Sandbox Runner 准备工作区
- OpenHands adapter 执行代码任务
- 结果转成统一 artifact

这样可以未来替换成其他 coding agent，而不推翻上层业务模型。

## 6.14 API 草案

### 创建任务
`POST /api/factory/tasks`

### 获取任务状态
`GET /api/factory/tasks/{id}`

### 继续任务
`POST /api/factory/tasks/{id}/resume`

### 审批任务
`POST /api/factory/tasks/{id}/approve`

### 拉取 artifacts
`GET /api/factory/tasks/{id}/artifacts`

### 回写知识
`POST /api/factory/tasks/{id}/writeback`

## 6.15 验收标准

### 最小验收
1. 输入一个项目意愿
2. 生成 TaskSpec
3. 生成 plan
4. 创建 sandbox
5. 执行一轮研究 + 实现 + 测试
6. 产出 artifact
7. 回写一篇 project log

### 进阶验收
1. 可中断后继续
2. 可 checkpoint 回滚
3. 可多 agent 分工
4. 可从学习系统触发实践
5. 可基于历史检索增强

## 6.16 当前不做

1. 默认自动合并 main
2. 默认直接上线
3. 默认对真实生产系统做破坏性改动
4. 在宿主机根目录随意写文件
