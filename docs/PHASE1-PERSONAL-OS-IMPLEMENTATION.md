# Personal OS Phase 1 实现文档

## 概览

Phase 1 目标：**远程被动全自动 Personal OS**。

### 闭环流程

```
定时采集 → 飞书远程触发 → 链接拆解 → Markdown + Mermaid 入库 → 飞书推送 → 看板展示
```

## 10 项硬性验收指标对应实现

| # | 验收项 | 实现位置 | 验证命令 |
|---|--------|----------|----------|
| 1 | 页面有 Personal OS 看板 | `public/personal-os.html` + `public/personal-os.js` | `bash scripts/acceptance/verify_personal_os_dashboard.sh` |
| 2 | 定时/daemon 能运行 | `scripts/scheduler/run-once.js` + `install-launchd-macos.sh` + `install-cron.sh` + `install-systemd.sh` | `bash scripts/acceptance/verify_scheduler.sh` |
| 3 | 飞书能远程触发 | `server.js` `POST /api/feishu/events` + `handleFeishuTextInput` | `bash scripts/acceptance/verify_feishu_remote.sh` |
| 4 | 链接能一键拆解 | `scripts/ingest/run-ingest.js` + `POST /api/personal-os/ingest-url` | `bash scripts/acceptance/verify_ingest.sh` |
| 5 | 每日阅读能自动生成 | `scripts/daily-reading/run-daily-reading.js` + `POST /api/personal-os/daily-reading/run` | 看板按钮触发 + 调度器每日执行 |
| 6 | 工程组件库有种子结构和内容 | `knowledge/engineering-components/` 下 6 个组件 | `bash scripts/acceptance/verify_engineering_components.sh` |
| 7 | 学习目标能生成 Mermaid 进度 | `scripts/learning/create-learning-target.js` + `generate-daily-lesson.js` + `update-progress.js` | `bash scripts/acceptance/verify_learning_engine.sh` |
| 8 | Markdown 知识库能自动写入 | `packages/personal-os-runtime/index.js` `writeKnowledgePage` + `ingestSource` | `bash scripts/acceptance/verify_knowledge_engine.sh` |
| 9 | 飞书能推送 | `scripts/daily-reading/push-feishu.js` + `server.js` Feishu config | `bash scripts/acceptance/verify_feishu_remote.sh` |
| 10 | verify_all.sh 能证明以上能力 | `scripts/verify_all.sh` 集成 12 步检查 | `bash scripts/verify_all.sh` |

## 新增文件清单

### 调度器
- `scripts/scheduler/run-once.js` — 一次性闭环执行
- `scripts/scheduler/install-launchd-macos.sh` — macOS 定时安装
- `scripts/scheduler/install-cron.sh` — Linux cron 安装
- `scripts/scheduler/install-systemd.sh` — Linux systemd timer 安装

### 采集
- `scripts/ingest/run-ingest.js` — URL 一键拆解（GitHub 特殊处理 + 通用 URL）

### 学习
- `scripts/learning/create-learning-target.js` — 创建学习目标 + curriculum DAG
- `scripts/learning/generate-daily-lesson.js` — 生成每日课程
- `scripts/learning/update-progress.js` — 提交学习回顾 + 更新掌握度

### 工程组件知识库
- `knowledge/engineering-components/redis/README.md`
- `knowledge/engineering-components/mysql/README.md`
- `knowledge/engineering-components/elasticsearch/README.md`
- `knowledge/engineering-components/frontend-h5/README.md`
- `knowledge/engineering-components/git/README.md`
- `knowledge/engineering-components/lazy-loading/README.md`

### 验收脚本
- `scripts/acceptance/verify_personal_os_dashboard.sh`
- `scripts/acceptance/verify_scheduler.sh`
- `scripts/acceptance/verify_ingest.sh`
- `scripts/acceptance/verify_engineering_components.sh`
- `scripts/acceptance/verify_feishu_remote.sh`

### 前端
- `public/personal-os.html` — 完整看板（概览卡片、URL 拆解入口、每日阅读、工程组件、飞书、学习进度、调度器、知识库）
- `public/personal-os.js` — 完整看板 JS（多 API 调用、所有面板渲染、交互处理）
- `public/styles.css` — 新增 `.mini-row`、`.mini-item`、`.wide-2`、`.overview-card` accent 变体、`#ingest-band` 样式

### 后端
- `server.js` — 新增路由：`/api/personal-os/engineering-components`、`/api/personal-os/ingest-url`、`/api/personal-os/learning/summary`、`/api/personal-os/scheduler/status`、`/api/personal-os/scheduler/run-once`、`/api/personal-os/knowledge/recent`，增强 `/api/personal-os/dashboard`

### 文档
- `docs/acceptance/ACCEPTANCE_MATRIX.md` — 更新 Phase 1 验收矩阵
- `docs/PHASE1-PERSONAL-OS-IMPLEMENTATION.md` — 本文档
- `scripts/verify_all.sh` — 集成 12 步全量验证

## 使用方式

### 启动服务
```bash
npm start
# 访问 http://127.0.0.1:4338/personal-os
```

### 推荐上手路径

1. 打开 `/personal-os/support-agent`，先点“刷新诊断”，确认验收、日志和模型 profile 状态。
2. 回到 `/personal-os`，在“URL 一键拆解”粘贴 GitHub 仓库地址。
3. 模式选“工程拆解”，profile 默认用 `glm-5.1`；点“拆解”。
4. 成功后点“查看拆解”，卡片会写到 `knowledge/daily-reading/repo-cards/`。
5. 失败时复制页面里的 `diagnosticId`，或直接回 `/personal-os/support-agent` 点“排查拆解”；原始诊断在 `runtime/logs/personal-os/*.jsonl`。

### 手动运行闭环
```bash
node scripts/scheduler/run-once.js
# 或在看板中点击"执行一次闭环"
```

### 安装定时任务
```bash
# macOS
bash scripts/scheduler/install-launchd-macos.sh

# Linux cron
bash scripts/scheduler/install-cron.sh
```

### URL 一键拆解
```bash
node scripts/ingest/run-ingest.js --url https://github.com/redis/redis --mode engineering-decomposition --profile glm-5.1
# 或在看板 URL 拆解区域输入链接
```

可选排障参数：

```bash
AEGISFLOW_INGEST_LLM_TIMEOUT_MS=60000 AEGISFLOW_INGEST_LLM_MAX_RETRIES=0 \
  node scripts/ingest/run-ingest.js --url https://github.com/redis/redis --mode engineering-decomposition --profile glm-5.1
```

### 全量验证
```bash
bash scripts/verify_all.sh
```
