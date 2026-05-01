# AegisFlow Personal OS Acceptance Matrix

This matrix separates deterministic MVP checks from planned external service checks. A PASS must cite a command, file, log, or generated artifact.

## A. Personal OS Phase 1 — Dashboard & Scheduler

| 编号 | 验收项 | 命令 | 通过标准 |
|---|---|---|---|
| P1.1 | 看板 `/personal-os` 可访问 | `bash scripts/acceptance/verify_personal_os_dashboard.sh` | `/api/personal-os/dashboard` 返回 `ok=true` 且含 counts/engineeringComponents/learning/scheduler |
| P1.2 | 工程组件 API 可用 | 同上 | `/api/personal-os/engineering-components` 返回组件列表，6 个组件种子 README 存在 |
| P1.3 | 调度器脚本就绪 | `bash scripts/acceptance/verify_scheduler.sh` | `run-once.js` 可解析，launchd/cron/systemd 安装脚本存在 |
| P1.4 | 调度器闭环可执行 | `POST /api/personal-os/scheduler/run-once` | 返回 `ok=true`，日志写入 `runtime/logs/scheduler/` |
| P1.5 | 学习目标列表 API | `GET /api/personal-os/learning/summary` | 返回 targets 数组，含 mastery/curriculumDag/lessonCount |
| P1.6 | 知识库最近页面 API | `GET /api/personal-os/knowledge/recent` | 返回 pages 数组，含 title/path/updatedAt/mermaid |

## B. Personal OS Phase 1 — URL Ingest

| 编号 | 验收项 | 命令 | 通过标准 |
|---|---|---|---|
| P2.1 | 采集脚本可解析 | `bash scripts/acceptance/verify_ingest.sh` | `scripts/ingest/run-ingest.js` node --check 通过 |
| P2.2 | 采集 API 可用 | 同上 | `POST /api/personal-os/ingest-url` 参数校验返回 "url is required" |
| P2.3 | 支持 --mode engineering-dag | `node scripts/ingest/run-ingest.js --help` | 显示 `--mode` 选项 |
| P2.4 | GitHub URL 特殊处理 | `node scripts/ingest/run-ingest.js --url https://github.com/... --mode engineering-dag` | 生成 README 摘要 + 目录结构 DAG |

## C. Personal OS Phase 1 — Feishu Remote

| 编号 | 验收项 | 命令 | 通过标准 |
|---|---|---|---|
| P3.1 | 飞书状态 API | `bash scripts/acceptance/verify_feishu_remote.sh` | `/api/personal-os/feishu/status` 返回 inbound/outbound 配置 |
| P3.2 | 飞书 Events 端点 | 同上 | `POST /api/feishu/events` challenge 验证可用 |
| P3.3 | 飞书推送脚本 | 同上 | `scripts/daily-reading/push-feishu.js` 存在 |
| P3.4 | 飞书输入处理 | 同上 | server.js 含 `handleFeishuTextInput` 和 `verifyFeishuRequest` |

## D. Engineering Components Knowledge Base

| 编号 | 验收项 | 命令 | 通过标准 |
|---|---|---|---|
| D1.1 | 组件种子数量 ≥6 | `bash scripts/acceptance/verify_engineering_components.sh` | redis/mysql/elasticsearch/frontend-h5/git/lazy-loading README 存在 |
| D1.2 | 种子结构完整 | 同上 | 每个 README 含 "解决什么问题""第一性原理""常见场景""核心机制" |
| D1.3 | 含 Mermaid DAG | 同上 | 每个 README 含 `mermaid` 代码块 |
| D1.4 | API 返回组件列表 | 同上 | `GET /api/personal-os/engineering-components` 返回 `components` 数组 |

## E. Learning Engine

| 编号 | 验收项 | 命令 | 通过标准 |
|---|---|---|---|
| E1 | 输入学习主题 | `bash scripts/acceptance/verify_learning_engine.sh` | 生成 learning target JSON |
| E2 | 生成课程 DAG | 同上 | curriculum 包含 Mermaid `flowchart` |
| E3 | 生成每日 lesson | 同上 | `knowledge-base/content/lessons/*.md` 存在 |
| E4 | 生成测验 | 同上 | lesson JSON 含 `review_items` |
| E5 | 更新进度 | 同上 | submit review 后 mastery 更新 |
| E6 | 抽取 skill 候选 | 同上 | `knowledge-base/skills/*.md` 出现 |

## F. Knowledge Engine

| 编号 | 验收项 | 命令 | 通过标准 |
|---|---|---|---|
| F1 | 输入测试文章 | `bash scripts/acceptance/verify_knowledge_engine.sh` | 保存 raw snapshot |
| F2 | 生成 WikiPage | 同上 | `knowledge-base/content/drafts/*.md` 出现 Markdown |
| F3 | 生成 Claim | 同上 | metadata 下出现 claims JSON |
| F4 | 默认不公开 | 同上 | Wiki frontmatter 包含 `publish: false` |

## G. Project Factory

| 编号 | 验收项 | 命令 | 通过标准 |
|---|---|---|---|
| G1 | 输入项目想法 | `bash scripts/acceptance/verify_project_factory.sh` | 生成 TaskSpec-like task JSON |
| G2 | 生成 Plan | 同上 | task roles 包含 plan / implement / review 输出 |
| G3 | 创建沙盒 | 同上 | `sandboxes/workspaces/<task>` 存在 |
| G4 | 执行测试 | 同上 | sandbox `test-report.json` passed |
| G5 | 回写经验 | 同上 | `knowledge-base/content/project-reports/*.md` 出现 |

## H. 权限与安全边界

| 编号 | 验收项 | 命令 | 通过标准 |
|---|---|---|---|
| H1 | agent 不能读 SSH 私钥 | `bash scripts/acceptance/verify_sandbox_policy.sh` | policy deny 包含 `read_host_ssh_keys` |
| H2 | agent 不能直接 publish | 同上 | `auto_publish=false` 且 publish 需审批 |
| H3 | agent 不能直接 push main | 同上 | policy deny 包含 `push_to_main` |
| H4 | sandbox 默认网络受限 | 同上 | `default_network: restricted` |
