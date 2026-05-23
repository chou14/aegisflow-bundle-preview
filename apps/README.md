# Apps

AegisFlow Personal OS 运行时入口。Phase 0 → Phase 1：骨架已填充为实际可运行的 worker。

| 目录 | 状态 | 说明 |
|------|------|------|
| `api` | ✅ | 统一 API 表面，管理 worker 生命周期并暴露 REST 路由 |
| `worker-knowledge` | ✅ | 资源采集、文本提取、Wiki 编译 |
| `worker-learning` | ✅ | 课程生成、掌握度追踪、复习管理 |
| `worker-factory` | ✅ | 任务规划与编排，管理检查点和人工闸门 |
| `worker-sandbox` | ✅ | 隔离命令执行，管理沙箱工作区 |
| `worker-indexer` | ✅ | 全文检索引擎同步（Pagefind/Meilisearch） |
| `worker-openviking-sync` | ✅ | Markdown → OpenViking 上下文同步 |
| `console` | ⏳ | 操作员 UI（待移植） |

每个 worker 目录包含：
- `index.js` — 入口，支持直接 require() 和独立子进程两种模式
- `manifest.json` — 描述 worker 的元数据、能力和依赖关系
