# 工程拆解默认图

每次 GitHub URL 工程拆解必须输出以下 4 张图：

1. `problem_to_components_dag` — 从问题到组件的映射
2. `runtime_sequence` — 核心运行时序列
3. `integration_mapping_dag` — 集成关系图
4. `verification_dag` — 验证步骤依赖图

## 示例：问题 → 组件 → 知识 DAG

```mermaid
flowchart TD
  P[真实问题] --> C1[工程组件1]
  P --> C2[工程组件2]
  C1 --> F[核心流程]
  C2 --> F
  F --> V[可验证结果]
  V --> K[知识库沉淀]
```

## 示例：运行时序列

```mermaid
sequenceDiagram
  participant U as User
  participant A as Auth模块
  participant D as Data层
  U->>A: 认证请求
  A->>D: 查询凭证
  D-->>A: 返回凭证
  A-->>U: 返回Token
```

## 示例：验证步骤 DAG

```mermaid
flowchart TD
  S1[编译通过] --> S2[单元测试]
  S2 --> S3[集成测试]
  S2 --> S4[静态分析]
  S3 --> S5[验收测试]
  S4 --> S5
  S5 --> S6[部署检查]
```

每张图必须附 `## 图说明` 章节，说明图所表达的关系和可迁移价值。
