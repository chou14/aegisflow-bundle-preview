# Chain And Business Analysis

## 思维链路 DAG

```mermaid
flowchart TD
  Goal[用户目标: 个人 OS 闭环] --> Scope[确认边界: 本地 MVP 优先]
  Scope --> Evidence[确定性验收脚本]
  Evidence --> Knowledge[Knowledge Engine: raw -> wiki -> claims -> index]
  Evidence --> Learning[Learning Engine: target -> DAG -> lesson -> review -> skill]
  Evidence --> Factory[Project Factory: task -> sandbox -> test -> report]
  Knowledge --> Retrieval[统一检索和上下文包]
  Learning --> Retrieval
  Factory --> Writeback[项目经验回写]
  Retrieval --> Factory
  Writeback --> Knowledge
  Evidence --> Security[安全边界: policy + human gate]
  Security --> Decision{验收结论}
  Decision -->|PASS| Demo[启动本地演示]
  Decision -->|PARTIAL/FAIL| Fix[按失败证据排序修复]
```

## 业务链路时序图

```mermaid
sequenceDiagram
  participant User as User
  participant Console as Forge Console
  participant API as Personal OS Runtime
  participant KB as Knowledge Base
  participant Search as Local Retrieval
  participant Sandbox as Project Sandbox
  participant Policy as Policy Gate

  User->>Console: 输入文章/学习目标/项目想法
  Console->>API: 调用 /api/personal-os/*
  API->>KB: 写 raw、wiki、lesson、skill、report
  API->>Search: rebuild index + OpenViking adapter sync
  API->>Policy: 检查 publish/main/secrets/network 边界
  API->>Sandbox: 创建任务工作区并运行 smoke test
  Sandbox-->>API: 返回 test-report 和 artifacts
  API->>KB: 回写项目报告和经验
  API-->>Console: 返回状态、图谱、检索结果
  Console-->>User: 展示闭环结果
```

## 工程思想思维导图

```mermaid
mindmap
  root((AegisFlow Personal OS))
    Evidence First
      验收脚本优先
      命令输出可追溯
      报告沉淀 artifacts
    Local First
      Markdown 纯文本
      Git 可恢复
      本地 runtime MVP
    Closed Loop
      Knowledge Engine
      Learning Engine
      Project Factory
      Writeback
    Safety
      Human Gate
      Sandbox Policy
      No auto publish
      No push main
    Adapter Boundary
      OpenViking adapter
      Search index
      Quartz/Pagefind adapter
      外部服务可替换
    Minimal Engineering
      小步验证
      避免过度抽象
      规划项与已实现项分层
```

