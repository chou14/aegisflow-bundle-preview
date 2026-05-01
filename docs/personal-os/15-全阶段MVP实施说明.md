# 15 全阶段 MVP 实施说明

本仓库已经把路线图各阶段收敛成一个可运行的本地 MVP。重型外部组件先通过本地 JSON adapter 接口跑通，后续可以逐步替换为真实 OpenViking、Meilisearch、Qdrant、Quartz 和 LangGraph 部署。

## 15.1 API 前缀

所有 Personal OS 运行时接口挂在：

```text
/api/personal-os
```

健康检查：

```bash
curl http://127.0.0.1:4338/api/personal-os/health
```

## 15.2 Phase 覆盖

### Phase 0：边界与契约

- `contracts/schemas/`
- `policies/`
- `infra/docker/docker-compose.personal-os.yml`
- `npm run validate:personal-os`

### Phase 1：Knowledge Base + Wiki

接口：

```text
POST /api/personal-os/sources/ingest
POST /api/personal-os/knowledge/write
```

行为：

- 保存 raw snapshot 到 `data/personal-os/raw/`
- 保存 metadata 到 `data/personal-os/metadata/`
- 抽取 title/text/claims
- 写入 Markdown draft 到 `knowledge-base/content/drafts/`

### Phase 2：OpenViking + 搜索

接口：

```text
POST /api/personal-os/index/rebuild
POST /api/personal-os/openviking/sync
GET  /api/personal-os/openviking/health
GET  /api/personal-os/search?q=feedback
POST /api/personal-os/context-bundle
```

行为：

- 本地搜索索引：`data/personal-os/index/search-index.json`
- Pagefind adapter：`data/personal-os/index/pagefind-index.json`
- OpenViking adapter：`data/personal-os/openviking/resources.json`

### Phase 3：Learning Engine

接口：

```text
POST /api/personal-os/learning/targets
POST /api/personal-os/learning/targets/:id/lessons
POST /api/personal-os/learning/lessons/:id/review
POST /api/personal-os/learning/targets/:id/extract-skill
```

行为：

- 生成 curriculum DAG
- 生成 daily lesson Markdown
- 记录 mastery / review / nextReviewAt
- 输出 skill 草稿和 tutor agent 草稿

### Phase 4：Project Factory

接口：

```text
POST /api/personal-os/tasks
POST /api/personal-os/tasks/:id/run
```

行为：

- 生成 TaskSpec 状态文件
- 创建 sandbox workspace
- 生成 README / PRD / src / test / report
- 执行 `npm test`
- 收集 artifact 列表

### Phase 5：Durable Orchestration

接口：

```text
GET  /api/personal-os/orchestration/graph
POST /api/personal-os/tasks/:id/actions
GET  /api/personal-os/tasks/:id/checkpoints
```

支持动作：

```text
pause
resume
retry
rollback
```

checkpoint 写入：

```text
data/personal-os/checkpoints/
```

### Phase 6：闭环增强

接口：

```text
POST /api/personal-os/closed-loop/ideas
POST /api/personal-os/closed-loop/lesson-to-task
POST /api/personal-os/closed-loop/project-report-writeback
```

行为：

- Knowledge/Learning -> project idea
- lesson -> practice task
- project report -> Markdown wiki writeback
- learning target -> skill / tutor agent

### Phase 7：Quartz + Pagefind adapter

接口：

```text
POST /api/personal-os/site/build
```

输出：

```text
services/quartz/dist/index.html
services/quartz/dist/pagefind-index.json
```

### Phase 8：备份与恢复

脚本：

```bash
npm run personal-os:backup
npm run personal-os:restore -- <backup.zip>
npm run personal-os:restore -- <backup.zip> --apply
```

默认 restore 是 dry-run，只有带 `--apply` 才会写回。

## 15.3 全链路验收

```bash
npm run personal-os:smoke
```

烟测使用临时目录，不污染仓库。它会覆盖：

```text
ingest -> wiki -> search -> learning -> review -> skill -> task -> human gate -> sandbox -> writeback -> site -> backup dry-run
```
