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
| P1.7 | Daily Reading 卡片读取、删除与单卡片预览 | `bash scripts/acceptance/verify_personal_os_dashboard.sh`; `bash scripts/acceptance/verify_markdown_preview.sh` | `/api/personal-os/daily-reading` 返回 `canDeleteCards=true`，删除 API 只允许 `knowledge/daily-reading` 下 Markdown 且保护 README；`/personal-os/card?path=...` 可打开单张卡片，正文支持源码/Markdown 预览一键切换 |
| P1.8 | GLM-5.1 客服诊断 Agent | `bash scripts/acceptance/verify_personal_os_dashboard.sh` | `/personal-os/support-agent` 可访问，`/api/personal-os/diagnostics` 返回 docs/files/logs/acceptance 摘要，前端接入 `support-agent/chat` |

## B. Personal OS Phase 1 — URL Ingest

| 编号 | 验收项 | 命令 | 通过标准 |
|---|---|---|---|
| P2.1 | 采集脚本可解析 | `bash scripts/acceptance/verify_ingest.sh` | `scripts/ingest/run-ingest.js` node --check 通过 |
| P2.2 | 采集 API 可用 | 同上 | `POST /api/personal-os/ingest-url` 参数校验返回 "url is required" |
| P2.3 | 支持 --mode engineering-decomposition | `node scripts/ingest/run-ingest.js --help` | 显示 `--mode` 选项 |
| P2.4 | GitHub URL 工程拆解 | `node scripts/ingest/run-ingest.js --url https://github.com/... --mode engineering-decomposition` | 生成工程组件、思想、Mermaid DAG、可迁移价值等 |
| P2.5 | 拆解结果可视化入口与可诊断错误 | `bash scripts/acceptance/verify_ingest.sh` | 前端提供拆解弹窗入口，API 对子进程超时/退出返回明确上下文而非静默 stderr |
| P2.6 | 拆解参数与异常日志可追溯 | `bash scripts/acceptance/verify_ingest.sh` | server/API/CLI 将 url/mode/profile/timeout/退出码/stdout/stderr 摘要写入 `runtime/logs/personal-os/*.jsonl`，失败响应包含 `diagnosticId` |
| P2.7 | 拆解中过程预览 | `bash scripts/acceptance/verify_ingest.sh` | 每次拆解生成 `clientTraceId`，前端提供“拆解过程”预览按钮，`/api/personal-os/ingest-trace` 可返回本次采集、模型请求、质量门禁、写卡片和异常链路日志 |

## C. Personal OS Phase 1 — Feishu Remote

| 编号 | 验收项 | 命令 | 通过标准 |
|---|---|---|---|
| P3.1 | 飞书状态 API | `bash scripts/acceptance/verify_feishu_remote.sh` | `/api/personal-os/feishu/status` 返回 inbound/outbound 配置 |
| P3.2 | 飞书 Events 端点 | 同上 | `POST /api/feishu/events` challenge 验证可用 |
| P3.3 | 飞书推送脚本 | 同上 | `scripts/daily-reading/push-feishu.js` 存在 |
| P3.4 | 飞书输入处理 | 同上 | server.js 含 `handleFeishuTextInput` 和 `verifyFeishuRequest` |

## C1. Production Readiness P0

| 编号 | 验收项 | 命令 | 通过标准 |
|---|---|---|---|
| P0.2 | 环境变量模板 | `bash scripts/acceptance/verify_env_example.sh` | `deploy/vps/.env.production.example` 包含域名、LLM、发布门禁、飞书、微信/AstrBot 变量，敏感项只使用占位符 |
| P0.4 | 目录标准化 | `bash scripts/acceptance/verify_directory_standard.sh` | `knowledge/index` 与 `runtime/{errors,jobs,publish,backups}` 等标准目录存在 |
| P0.7 | KB 查询 API | `bash scripts/acceptance/verify_kb_query.sh` | `/api/kb/today/latest/card/failed/query/ask` GET 端点可用，`ask` 无证据时不编造 |
| P0.8 | 飞书配置与卡片端点 | `bash scripts/acceptance/verify_feishu_config.sh` | 飞书 env 模板默认 dry-run，card callback 与 send-card 端点存在 |
| P0.11 | 备份恢复脚本 | `bash scripts/acceptance/verify_backup_restore.sh` | 备份范围排除生产 secret env，输出到 `runtime/backups`，带 sha256 与确认式 restore |
| P0.12 | 远程 VPS 部署验证 | `npm run validate:personal-os`; `npm run personal-os:smoke`; `bash scripts/verify_all.sh`; remote `docker compose up -d --build`; `curl https://easoncode.uk/healthz` | 本地验收全通过，远程服务在 `personal-os-engineering` 分支最新提交运行，容器 health 为 healthy，公网健康检查返回 200 |

## C2. Passive BotOps + Consensus KnowledgeOps

| 编号 | 验收项 | 命令 | 通过标准 |
|---|---|---|---|
| B0.1 | No-Fallback 质量闸门 | `bash scripts/acceptance/verify_no_fallback_gate.sh` | `analysis_mode=fallback_template` 被拒绝，工程组件默认最低 8 个，server 强制 strict no fallback |
| B0.2 | Bot Inbox 统一入口 | `bash scripts/acceptance/verify_bot_inbox.sh` | `POST /api/bot/inbox` 写入 `knowledge/inbox/channels/*/*.jsonl`，自动内容 `publish:false`，BotOps 状态 API 可见 |
| B0.3 | AstrBot 桥接插件 | `bash scripts/acceptance/verify_astrbot_bridge.sh` | `integrations/astrbot/personal-os-bridge` 存在，包含 inbox/command/outbox 转发配置，微信已启用 + read_only_pending 保护，群 GitHub 链接可被动采集且 Personal OS 不可达时进入离线重试 |
| B0.4 | Bot 命令路由 | `bash scripts/acceptance/verify_bot_commands.sh` | `/repo` 与 Telegram `/repo@BotName` 路由到 `engineering_decomposition` 并快速 accepted，`/api/bot/chat` 返回 accepted 供 outbox 异步推送，`PlatformMetadata` 平台值会归一化为 `telegram/feishu/wechat`，`/status` 返回 BotOps 状态，命令日志可查询 |
| B0.5 | 多模型共识 | `bash scripts/acceptance/verify_consensus_engine.sh` | 缺少必需模型 profile 直接失败；mock 模式可生成 `knowledge/outputs/consensus/*.md` 报告 |
| B0.6 | 趋势源 dry-run | `bash scripts/acceptance/verify_trend_sources.sh` | `POST /api/bot/trend/run` dry-run 写入 TrendShift inbox，latest API 可见 |
| B0.7 | 微信 pending 边界 | `bash scripts/acceptance/verify_wechat_pending.sh` | `platform=wechat` 默认进入 `knowledge/inbox/pending/*.jsonl`，不自动进入正式知识库 |
| B0.8 | Feishu CLI Sidecar | `bash scripts/acceptance/verify_feishu_cli_sidecar.sh` | wrapper 脚本存在、可执行、强制 allowlist，dry-run 写入 `runtime/context/feishu-cli/` |
| B0.9 | TrendShift 真实适配器 | `bash scripts/acceptance/verify_botops_queue_worker.sh` | `apps/worker-botops/trendshift-adapter.js` 可加载，`fetchTrendingRepos` 可解析 trendshift.io 首页，调度器给后续工程拆解队列预留真实超时窗口 |
| B0.10 | BotOps 工程拆解队列 | 同上 | `apps/worker-botops/queue-worker.js` 可加载，dry-run 模式正常，`consumeQueue` 返回正确摘要 |
| B0.11 | Outbox 轮询推送 | 同上 | `apps/worker-botops/outbox-pusher.js` 可加载、写入 JSONL，AstrBot 插件含 `_poll_outbox` 方法，可按配置轮询 `wechat/feishu/telegram`，`PlatformMetadata(name='telegram', ...)` 不会被原样写入 outbox，消息发送成功后再调用 `/api/bot/outbox/delivered` 确认；watchdog 会补发已完成但未入 outbox 的摘要；completed/cached 工程拆解摘要会携带公开卡片链接 |
| B0.12 | Mermaid DAG 图片推送 | 同上 | `pushDiagramCard` 从 card 提取 Mermaid 块、编码为 mermaid.ink PNG URL、写入 outbox `imageUrl` 字段；AstrBot `_poll_outbox` 支持 `Image` 组件下发，图片发送失败降级为文本链接 |
| B0.13 | EasonLife 多 Bot 群聊圆桌 | `PYTHONPATH=. python3 -m unittest discover -s tests -p "test_commands.py"`; remote `python3 -m py_compile src/commands.py src/pipeline.py src/astrbot_plugin/easonlife_pipeline/main.py`; remote `curl -X POST /api/chat message=/discuss...`; `docker logs` | `/discuss <话题>` 使用默认圆桌专家，`/discuss @doctor @pm <话题>`、`/discuss doctor coder <话题>` 与 Telegram `/discuss@BotName ...` 均进入 discuss 管线；非 default Bot 在群聊中忽略未指定 BotName 的 slash 命令，避免多 Bot 重复回复；日志可检索 `telegram_route_decision`、`telegram_group_command_ignored`、`discuss_parsed`、`discuss_round_1/2` |
| B0.14 | EasonLife 法律/效率顾问 Skill | remote `PYTHONPATH=. python3 -m unittest discover -s tests -p "test_*.py"`; remote `python3 -m py_compile src/advisor_skills.py src/commands.py src/pipeline.py src/server.py src/agent/config.py src/astrbot_plugin/easonlife_pipeline/main.py`; remote `curl /api/skills`; remote `curl -X POST /api/skills/legal_advisor/ask`; remote `curl -X POST /api/skills/efficiency_copilot/ask`; remote `curl -X POST /api/chat` | `/法律顾问`、`/legal`、`/合同审查`、`/知识产权` 进入 `legal_advisor`，`/效率顾问`、`/efficiency`、`/复盘`、`/整理` 进入 `efficiency_copilot`；普通文本可自动识别法律/效率意图；对用户只暴露两个 Skill，内部角色仅写入 structured_data/internal_trace；法律输出含依据、风险、律师复核和免责声明，效率输出最多 3 个动作且含完成标准与 PARA 建议；Telegram 专用 bot token 只保存在远程 `.env`，不提交到 Git |
| B0.15 | EasonLife Telegram Bot-to-Bot Bridge | remote `docker run --rm -v "$PWD":/app -w /app -e PYTHONPATH=/app aegisflow-easonlife-assistant:local sh -lc "python -m pip install -q pytest pytest-asyncio && python -m unittest discover -s tests -p test_*.py"`; remote `docker exec aegisflow-easonlife-assistant python -c "... bridge import / guard / route smoke ..."`; remote `curl -sf http://localhost:8788/api/health`; `docker logs aegisflow-easonlife-assistant` | AstrBot 保持 Telegram 适配入口，新增 `plugins/easonlife_telegram_agent_bridge` 作为增强适配层；支持 `message`/`business_message`/`guest_message`/`bot_to_bot` 事件标准化；Bot-to-Bot 被 Loop Guard 去重、限速、最大深度和 stop token 保护；被动 bot 消息默认忽略，回复 bot 消息或带 BotName suffix 才路由；main/coder/reviewer/pm 等 agent registry 可配置，实际启用取决于远程 `.env` token；Guest query 使用 best-effort `answerGuestQuery`，不支持时回退普通回复；生产容器健康且插件 import smoke 通过 |
| B0.16 | EasonLife 私人多顾问与真实 Telegram 调度 | remote `docker exec aegisflow-easonlife-assistant python -c "... agent registry / peer plan / Mermaid smoke ..."`; remote `curl -sf http://localhost:8788/api/health`; remote `docker logs --tail 80 aegisflow-easonlife-assistant`; `npm run validate:personal-os`; `npm run personal-os:smoke`; `bash scripts/verify_all.sh` | 项目介绍记录“私人多顾问、分群上下文、顾问即子 Hermes、真实 Bot API 调度”原则；服务端 `TELEGRAM_PRIVATE_MODE=true`，owner 与 agent bot ID 白名单生效，未授权用户在 LLM 前被拒绝；主控 `/brainstorm@easonlifeBot` 基于注册表真实发送 `/think@真实BotUsername`，开场意见到齐后由源角色 bot 用各自 Telegram token 互相点名推进 `peer_1` 与 `peer_2`，不允许模型虚构 `@username`；自动汇总包含 Mermaid DAG 与时序图；`@EasonEmbodiedBot` 绑定具身智能顾问，医生真实 username 校验为 `@EasonLifeDocBot`；生产容器健康且 import smoke 通过 |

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

## H. Engineering Decomposition Pipeline

| 编号 | 验收项 | 命令 | 通过标准 |
|---|---|---|---|
| H1.1 | 拆解脚本存在 | `bash scripts/acceptance/verify_engineering_decomposition.sh` | run-ingest.js, fetch-repo-evidence.js, build-repo-map.js, provider-resolver.js, prompt, taxonomy 全部存在 |
| H1.2 | Dry-run 模式可用 | 同上 | `--mode engineering-decomposition --dry-run` 返回 `analysisMode: dry_run` |
| H1.3 | Fallback 模式被拒绝 | `bash scripts/acceptance/verify_no_fallback_gate.sh` | 无 API key 或 LLM 失败时直接返回失败，不生成低质量卡片 |
| H1.4 | Markdown 卡片章节完整 | 同上 | 包含：问题、工程组件、工程思想、Mermaid DAG、Personal OS 可迁移价值、不确定点 |
| H1.5 | Frontmatter 标注分析模式 | 同上 | 包含 `analysis_mode`, `analysis_quality`, `model_profile` |
| H1.6 | 模型配置复用 providers.local.json | 同上 | provider-resolver.js 可读取 providers.local.json 并按 profile 解析 |
| H1.7 | 组件分类词典存在 | 同上 | taxonomy 包含 ≥8 个类别 |
| H1.8 | 错误处理不静默 | 同上 | 无效 URL 返回 `ok=false`；LLM 调用失败返回错误、diagnosticId 和质量门禁详情，不回退为假成功 |
| H1.9 | publish 默认为 false | 同上 | 所有生成的卡片 frontmatter 包含 `publish: false` |

## I. 权限与安全边界

| 编号 | 验收项 | 命令 | 通过标准 |
|---|---|---|---|
| I1 | agent 不能读 SSH 私钥 | `bash scripts/acceptance/verify_sandbox_policy.sh` | policy deny 包含 `read_host_ssh_keys` |
| I2 | agent 不能直接 publish | 同上 | `auto_publish=false` 且 publish 需审批 |
| I3 | agent 不能直接 push main | 同上 | policy deny 包含 `push_to_main` |
| I4 | sandbox 默认网络受限 | 同上 | `default_network: restricted` |

## J. Product Loop Engine

| 编号 | 验收项 | 命令 | 通过标准 |
|---|---|---|---|
| J1 | 手动状态输入 | `bash scripts/acceptance/verify_product_loop.sh` | 写入 `knowledge/product-loop/daily-state/*.json` |
| J2 | 生成今日建议 | 同上 | 建议包含 evidence 且 `publish:false` |
| J3 | 飞书 dry-run | 同上 | `runtime/feishu-dryrun/*product-recommendations.json` 存在 |
| J4 | 用户反馈与周报 | 同上 | feedback 写入，周报包含 executionRate/effectiveRate |
| J5 | API 与页面 | 同上 | `/api/product-loop/today` 和 `/personal-os/product-loop` 可访问 |

## K. Learning Roadmap

| 编号 | 验收项 | 命令 | 通过标准 |
|---|---|---|---|
| K1 | 个人路线图 | `bash scripts/acceptance/verify_learning_roadmap.sh` | `knowledge/learning-system/personal/roadmap.md` 存在 |
| K2 | 团队培训路线图 | 同上 | `knowledge/learning-system/team/roadmap.md` 存在 |
| K3 | Mermaid 进度 | 同上 | progress markdown 包含 Mermaid |
| K4 | Skill 与 Tutor Agent | 同上 | `SKILL.md` 与 `AGENT.md` 存在 |
| K5 | 飞书培训卡 dry-run | 同上 | `runtime/feishu-dryrun/*learning-training-card.json` 存在 |

## L. TeamOps Engine

| 编号 | 验收项 | 命令 | 通过标准 |
|---|---|---|---|
| L1 | Team 页面与 API | `bash scripts/acceptance/verify_teamops_dashboard.sh` | `/api/teamops/dashboard` 与 `/personal-os/team` 可访问 |
| L2 | 任务、站会、Review | 同上 | `teamops/tasks`、`standups`、`reviews` 都有记录 |
| L3 | 风险检测 | 同上 | risk report 只输出事实信号，不含人格评价 |
| L4 | 技术分享候选与 Retro | 同上 | `knowledge/team-learning/shares` 与 retrospectives 写入 |
| L5 | 飞书命令 | `bash scripts/acceptance/verify_teamops_feishu_commands.sh` | `/team`、`/me`、`/learn` 可解析并进入命令路由 |

## M. Device Adapter 与隐私边界

| 编号 | 验收项 | 命令 | 通过标准 |
|---|---|---|---|
| M1 | Adapter 注册表 | `bash scripts/acceptance/verify_device_adapters.sh` | manual-log、local wearable、Health Connect、HealthKit、Oura、Garmin、Fitbit、HarmonyOS、Android XR 全部注册 |
| M2 | 手动日志归一化 | 同上 | manual-log 写入 raw event 并生成 normalized event |
| M3 | 不生成合成数据 | 同上 | adapter metadata `emitsSyntheticData=false` |
| M4 | 隐私边界 | `bash scripts/acceptance/verify_privacy_boundary.sh` | generated artifacts 默认 `publish:false`，无真实 API key，健康/团队风险用语不过界 |

## N. Feynman Publishing Engine 与公开博客

| 编号 | 验收项 | 命令 | 通过标准 |
|---|---|---|---|
| N1 | 输出任务生成 | `bash scripts/acceptance/verify_feynman_engine.sh` | 读取知识卡生成 `knowledge/feynman/tasks/*.json`，包含 `source_refs` 且 `publish:false` |
| N2 | 费曼草稿生成 | 同上 | `knowledge/feynman/drafts/*.md` 包含 Mermaid、`source_refs`、`publish:false`、`sensitivity: internal` |
| N3 | 输出债务看板 | 同上 | `knowledge/feynman/output-debt.md` 和 `/api/personal-os/feynman/debt` 可用 |
| N4 | Feynman 页面 | 同上 | `/personal-os/feynman` 可访问并展示真实 dashboard 数据 |
| N5 | 飞书命令 | 同上 | `/feynman today`、`/feynman draft`、`/feynman debt` 进入 dry-run 路由并写入 `runtime/feishu-dryrun` |
| N6 | 敏感扫描 | `bash scripts/acceptance/verify_sensitive_scan.sh` | key-like、团队负面评价、内网细节被阻止，安全内容通过 |
| N7 | 发布门禁 | `bash scripts/acceptance/verify_publish_gate.sh` | 只有 `publish:true` 且 `sensitivity: public` 且含 `source_refs` 的内容同步到 public-site |
| N8 | 公开站构建 | `bash scripts/acceptance/verify_public_site_build.sh` | `public-site/content` 同步后构建到 `public-site/dist`，首页/文章/项目/关于页存在 |

## O. Codex Quota-Aware Autopilot

| 编号 | 验收项 | 命令 | 通过标准 |
|---|---|---|---|
| O1 | 队列与任务拆分 | `bash scripts/acceptance/verify_codex_autopilot_queue.sh` | `enqueue-task.js` 生成 Job 与 StepSpec，队列按优先级可读取 |
| O2 | Checkpoint | `bash scripts/acceptance/verify_codex_autopilot_checkpoint.sh` | 每步写入 checkpoint，可按 job 查询和恢复 |
| O3 | Rate limit 处理 | `bash scripts/acceptance/verify_codex_autopilot_rate_limit.sh` | rate-limit 事件记录下一窗口，不绕过平台限制 |
| O4 | 飞书报告 | `bash scripts/acceptance/verify_codex_autopilot_feishu.sh` | step/progress/pause/failure dry-run 卡片写入 `runtime/feishu-dryrun` |
| O5 | Sandbox 边界 | `bash scripts/acceptance/verify_codex_autopilot_sandbox.sh` | 默认 `workspace_write`，禁止敏感路径，不自动 push main |

## O2. AegisFlow + Multica 协同 Bridge

| 编号 | 验收项 | 命令 | 通过标准 |
|---|---|---|---|
| O2.1 | P0 并排部署契约 | `bash scripts/acceptance/verify_multica_bridge.sh` | `/api/personal-os/multica/bridge/status` 返回 P0-P3 状态，标明 Multica 管 agent execution、AegisFlow 管 knowledge/acceptance/business entry |
| O2.2 | P1 Issue handoff | 同上 | `scripts/multica-bridge/create-issue.js` dry-run 生成可追溯 `runtime/multica-bridge/issues/*.json`，命令为 `multica issue create` 且携带验收命令 |
| O2.3 | P2 Completion writeback | 同上 | `POST /api/personal-os/multica/bridge/completion` 写入 `runtime/multica-bridge/completions/*.json` 和 `artifacts/acceptance/multica-bridge-*.md`，dashboard 暴露 `multicaBridge` |
| O2.4 | P3 受控发布 | 同上 | `policies/multica_bridge_policy.yaml` 禁止 agent 直接 push main、生产 deploy、绕过 sandbox，公开发布必须人工批准 |

## P. Book Digest SpineDigest Pipeline

|| 编号 | 验收项 | 命令 | 通过标准 |
|---|---|---|---|
| P.BD1 | 异步轮询模式 | `bash scripts/acceptance/verify_book_digest.sh` | `/api/book-digest/start` 返回 `status:processing`，`/api/book-digest/progress/:id` 返回含 `phase` 和 `message` 的进度对象 |
| P.BD2 | 进度回调链完整 | 同上 | spine-runner → index → server.js digestJobs → progress API 全链路 phase 字段覆盖：spine_digest / sdpub_parse / mermaid / curriculum_dag / feynman / complete |
| P.BD3 | 产物路径透明 | 同上 | `digestBook` 与 `/api/book-digest/result/:id` 返回值包含 `artifacts` 对象，含 upload / text / sdpub / mermaid / curriculumDag / feynmanCards 全部路径，且 `/api/book-digest/artifact` 可按路径读取多类产物 |
| P.BD4 | 结构类比学习法四维框架 | 同上 | prompt 包含锚定/问题同构/发展链路/边界纠偏四个维度；费曼卡片模板包含对应四维章节 |
| P.BD5 | Curriculum DAG 语义边 | 同上 | DAG 包含 concept_dependency / prerequisite / cross_reference 边类型，meta 包含 edge_types 统计 |
| P.BD6 | 前端异步轮询 | 同上 | 上传/拆解/重新拆解均使用 `pollSpineDigestProgress` 轮询，不再依赖同步返回 |
| P.BD7 | 内容非占位符 | 同上 | 费曼卡片包含锚定/问题同构/发展链路/边界纠偏实际内容而非"待补充"占位符 |
| P.BD8 | PDF 提取环境 | 同上 | pdfplumber 或 pdftotext 至少一个可用 |
| P.BD9 | 拆解链路可追踪 | 同上 | 分片上传、SpineDigest 启动、进度、完成、失败和产物读取日志携带 `traceId`，`/api/personal-os/ingest-trace` 可按该 trace 查询 book-digest 过程 |
