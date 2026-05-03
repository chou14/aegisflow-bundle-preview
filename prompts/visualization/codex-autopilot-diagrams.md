# Codex Autopilot 默认图

Codex Autopilot 任务执行必须包含可视化流程表达。

## 任务执行流程

```mermaid
flowchart TD
  Task[任务队列] --> Window[Codex额度窗口]
  Window --> Run[codex exec]
  Run --> Checkpoint[Checkpoint]
  Checkpoint --> Test[验收脚本]
  Test -->|通过| Commit[自动提交]
  Test -->|失败| Fix[生成修复Step]
  Run -->|rate limit| Wait[等待下一窗口]
```

## 批量任务依赖

```mermaid
flowchart TD
  B1[代码生成Task] --> B2[单元测试Task]
  B1 --> B3[文档生成Task]
  B2 --> B4[集成Task]
  B3 --> B4
  B4 --> B5[验收Task]
  B5 --> B6[提交Task]
```

## 规则

- 必须标注 Codex 额度窗口。
- 必须标注 Checkpoint 和验收脚本关系。
- rate limit 路径必须可见。
- 失败重试路径必须可视化。
