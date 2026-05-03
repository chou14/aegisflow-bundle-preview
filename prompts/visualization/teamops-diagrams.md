# 团队管理默认图

团队管理输出必须包含图形化状态表达。

## 站会 → 风险 → 决策流

```mermaid
flowchart TD
  Standup[站会输入] --> Signals[协作信号]
  Signals --> Risk[风险识别]
  Risk --> Action[纠偏动作]
  Action --> Review[Leader确认]
  Review --> TeamOps[TeamOps记录]
```

## 任务依赖 DAG

```mermaid
flowchart TD
  T1[需求评审] --> T2[技术方案]
  T2 --> T3[后端开发]
  T2 --> T4[前端开发]
  T3 --> T5[联调测试]
  T4 --> T5
  T5 --> T6[验收上线]
```

## 风险状态图

```mermaid
flowchart LR
  Mon[监控发现] --> Detected[风险识别]
  Detected --> Assess[影响评估]
  Assess --> Mitigate[缓解措施]
  Mitigate --> Verify[效果验证]
  Verify -->|通过| Close[关闭]
  Verify -->|不通过| Mitigate
```

## 规则

- 任务依赖图必须标注阻塞项。
- 风险图必须标注负责人和处理时限。
- 站会输出必须和 TeamOps 记录关联。
