# AegisFlow P0 实施 Plan：详细任务分解

> 来源：`AegisFlow_RackNerd_VPS_部署与知识博客工程任务书.md`  
> 原则：**不改代码，只做任务分解。** 每个步骤必须可追溯到任务书条款。  
> 遵守 LLM 编码四律：先想后写 → 极简优先 → 手术式修改 → 目标驱动。

---

## 0. 前置确认（任务书 §1）

**在启动任何 P0 之前，必须先向用户确认以下信息。信息不全则停止，禁止猜测。**

| 确认项 | 任务书条款 | 占位符 | 是否必需 |
|--------|-----------|--------|---------|
| VPS IP 地址 | §1.1 server.ip | `<VPS_IP>` | **必需** |
| SSH 用户 | §1.1 server.ssh_user | `root` 或 `deploy` | 必需 |
| 根域名 | §1.1 domain.root_domain | `example.com` | **必需** |
| 代码仓库地址 | §1.2 repo.source_repo_url | GitHub/Gitea URL | **必需** |
| 分支名 | §1.2 repo.branch | `main` | 必需 |
| DeepSeek API Key | §1.3 | 可选 | 推荐 |
| GitHub Token | §1.3 | 可选 | 推荐 |
| 飞书 Webhook URL | §1.4 | 可选 | 按需 |
| 飞书 App ID/Secret | §1.4 | 可选 | 按需 |
| 微信启用标志 | §1.5 | false | 默认 false |

**闸门**：信息不全 → `STOP`，列出缺失项，等待用户补充。

---

## 1. P0 任务执行顺序（含依赖）

```
Phase 0: 前置确认 §1（信息不全即停）
    ↓
Phase 1: P0-2 环境变量模板（独立，无依赖）
    ↓
Phase 2: P0-4 知识库目录标准化（独立，可并行于 P0-2）
    ↓
Phase 3: P0-1 VPS 部署骨架（依赖 P0-2 的 .env 模板）
    ↓
Phase 4: P0-3 Healthcheck 状态页（依赖 P0-1 的服务框架）
    ↓
Phase 5: P0-7 知识库查询 API（依赖 P0-4 目录结构）
    +     P0-5 公开博客核心链路（依赖 P0-4 目录结构）
    （P0-5 和 P0-7 可并行）
    ↓
Phase 6: P0-6 Markdown 预览深色模式（依赖 P0-3 API路由）
    +     P0-8 飞书指令推送（依赖 P0-3 API路由）
    （P0-6 和 P0-8 可并行）
    ↓
Phase 7: P0-9 微信接入预留（可与 P0-8 并行）
    ↓
Phase 8: P0-10 定时任务（依赖 P0-3 + P0-5）
    ↓
Phase 9: P0-11 备份恢复（依赖 P0-1 volume 路径）
    ↓
Phase 10: P0-12 验收脚本总装（依赖全部 P0-1~P0-11）
```

---

## 2. 各 P0 详细分解

### Phase 1: P0-2 环境变量与安全配置

**追溯**：任务书 §2. 最终目标架构、§7.3 `.env.production.example`、§0.3 敏感信息规则  
**验收脚本**：`scripts/acceptance/verify_env_example.sh`

#### 任务 2.1 — 创建 `.env.production.example`

| 子任务 | 文件 | 任务书引用 |
|--------|------|-----------|
| 2.1.1 | 新建 `deploy/vps/.env.production.example` | §7.3 完整模板 |
| 2.1.2 | 包含变量：`APP_DOMAIN`, `BLOG_DOMAIN`, `GIT_DOMAIN`, `BOT_DOMAIN`, `BASE_URL` | §3 子域名规划 |
| 2.1.3 | 包含变量：`NODE_ENV=production`, `PORT=3000`, `TZ`, `KNOWLEDGE_ROOT`, `RUNTIME_ROOT`, `PUBLIC_SITE_ROOT` | §7.3 |
| 2.1.4 | 包含 strict mode：`AEGISFLOW_STRICT_NO_FALLBACK=1`, `AEGISFLOW_ALLOW_DEV_FALLBACK=0` | §7.3 |
| 2.1.5 | 包含 auth：`AEGISFLOW_ADMIN_TOKEN`, `AEGISFLOW_BOT_TOKEN`（占位符 `change-me-long-random`） | §7.3 |
| 2.1.6 | 包含 LLM provider key（占位符为空） | §1.3 |
| 2.1.7 | 包含 Kroki URL：`KROKI_URL=http://kroki:8000` | §7.1 |
| 2.1.8 | 包含 Publish 配置：默认 `PUBLISH_DEFAULT=false`, `PUBLIC_BLOG_REVIEW_REQUIRED=true` | §10.2 规则1 |
| 2.1.9 | 包含飞书配置：默认 `FEISHU_DRY_RUN=true` | §7.3, §12.1 |
| 2.1.10 | 包含微信/AstrBot 配置：默认 `WECHAT_ENABLE=false`, `WECHAT_MODE=read_only_pending`, `WECHAT_AUTO_REPLY=false` | §7.3, §13.1 |

**验收标准**：
- [ ] `deploy/vps/.env.production.example` 存在
- [ ] 不包含任何真实 secret（所有 key 必须为空字符串或占位符）
- [ ] 包含所有 §7.3 列出的变量
- [ ] `verify_env_example.sh` 通过

---

### Phase 2: P0-4 私有知识库目录标准化

**追溯**：任务书 §6. 必须新增目录、§10.1 内容源  
**验收脚本**：被 P0-5 和 P0-7 的验收脚本间接覆盖

#### 任务 4.1 — 创建 knowledge 目录结构

| 子任务 | 目录 | 任务书引用 |
|--------|------|-----------|
| 4.1.1 | `knowledge/inbox/` | §6 knowledge/inbox |
| 4.1.2 | `knowledge/daily-reading/` | §6, §10.1 |
| 4.1.3 | `knowledge/feynman/` | §6, §10.1 |
| 4.1.4 | `knowledge/outputs/` | §6, §10.1 |
| 4.1.5 | `knowledge/index/` | §6 |
| 4.1.6 | `knowledge/engineering-components/` | §10.1 |
| 4.1.7 | `knowledge/founder-learning/` | §10.1 |

#### 任务 4.2 — 创建 runtime 目录结构

| 子任务 | 目录 | 任务书引用 |
|--------|------|-----------|
| 4.2.1 | `runtime/logs/` | §6 |
| 4.2.2 | `runtime/errors/` | §6 |
| 4.2.3 | `runtime/jobs/` | §6 |
| 4.2.4 | `runtime/botops/` | §6, §12.1 dry-run 输出 |
| 4.2.5 | `runtime/publish/` | §6, §10.2 规则5 |
| 4.2.6 | `runtime/backups/` | §6, §15.2 备份输出 |

#### 任务 4.3 — 创建 public-site 目录结构

| 子任务 | 目录/文件 | 任务书引用 |
|--------|----------|-----------|
| 4.3.1 | `public-site/content/` | §6, §10.3 |
| 4.3.2 | `public-site/dist/` | §6, §10.3 |
| 4.3.3 | `public-site/quartz/` | §6, §10.3（Quartz 安装后生成） |

**验收标准**：
- [ ] 所有目录存在且可写
- [ ] `knowledge/runtime` 有写权限（任务书 §16 验收标准 4）

---

### Phase 3: P0-1 VPS 部署骨架

**追溯**：任务书 §2 最终目标架构、§7.1 docker-compose.yml、§7.2 Caddyfile、§8 服务器初始化  
**验收脚本**：`scripts/acceptance/verify_vps_deploy_files.sh`

#### 任务 1.1 — 创建 `deploy/vps/docker-compose.yml`

| 子任务 | 内容 | 任务书引用 |
|--------|------|-----------|
| 1.1.1 | 定义 `aegisflow` 服务（node:20-bookworm, port 3000, volumes 挂载） | §7.1 |
| 1.1.2 | 定义 `scheduler` 服务（依赖 aegisflow, 运行 worker-scheduler） | §7.1, §14 |
| 1.1.3 | 定义 `caddy` 服务（caddy:2, ports 80+443, 挂载 Caddyfile + public-site/dist） | §7.1 |
| 1.1.4 | 定义 `kroki` 服务（yuzutech/kroki, port 8000） | §7.1 |
| 1.1.5 | 定义 `gitea` 服务（禁用公开注册, 挂载 gitea_data volume） | §7.1 |
| 1.1.6 | 声明 volumes：`caddy_data`, `caddy_config`, `gitea_data` | §7.1 |
| 1.1.7 | 所有服务 env_file 指向 `.env.production` | §7.1 |

#### 任务 1.2 — 创建 `deploy/vps/Caddyfile`

| 子任务 | 内容 | 任务书引用 |
|--------|------|-----------|
| 1.2.1 | `{$APP_DOMAIN}` → reverse_proxy aegisflow:3000 | §7.2 |
| 1.2.2 | `{$BLOG_DOMAIN}` → root /srv/blog, file_server | §7.2 |
| 1.2.3 | `{$GIT_DOMAIN}` → reverse_proxy gitea:3000 | §7.2 |
| 1.2.4 | P1 bot 域名注释（`{$BOT_DOMAIN}` 默认注释） | §7.2 |

#### 任务 1.3 — 创建 VPS 初始化脚本 `deploy/vps/scripts/install-vps.sh`

| 子任务 | 内容 | 任务书引用 |
|--------|------|-----------|
| 1.3.1 | apt update + upgrade | §8.2 |
| 1.3.2 | 安装基础依赖（curl, git, ufw, jq, ca-certificates, gnupg, lsb-release） | §8.2 |
| 1.3.3 | 创建 deploy 用户 + sudo 权限 | §8.2 |
| 1.3.4 | 防火墙开放 22, 80, 443 | §8.2 |
| 1.3.5 | **按 Docker 官方文档安装 Docker Engine**（清理冲突包→添加官方源→安装 docker-ce） | §8.3 |
| 1.3.6 | 安装 docker compose plugin | Docker 官方要求 |

#### 任务 1.4 — 创建 systemd 服务

| 子任务 | 文件 | 任务书引用 |
|--------|------|-----------|
| 1.4.1 | `deploy/vps/systemd/aegisflow.service` | §6 |
| 1.4.2 | `deploy/vps/systemd/aegisflow-scheduler.service` | §6 |
| 1.4.3 | `deploy/vps/systemd/aegisflow-scheduler.timer` | §6 |

#### 任务 1.5 — 创建快捷部署脚本

| 子任务 | 文件 | 任务书引用 |
|--------|------|-----------|
| 1.5.1 | `deploy/vps/scripts/deploy.sh` | §6 |
| 1.5.2 | 功能：docker compose --env-file .env.production up -d | §8.6 |

**关键约束**：
- **禁止**使用来历不明的一键安装脚本（§8.3）
- Docker 必须从官方 apt repo 安装（§8.3）
- deploy 脚本不得包含任何 secret（§0.3）

**验收标准**：
- [ ] `docker-compose.yml` 存在且配置合法（docker compose config 通过）
- [ ] `Caddyfile` 存在且包含 app/blog/git 三个域名
- [ ] `install-vps.sh` 使用 Docker 官方源
- [ ] systemd 服务文件存在
- [ ] `verify_vps_deploy_files.sh` 通过

---

### Phase 4: P0-3 Healthcheck 与状态页

**追溯**：任务书 §9.1 健康检查接口  
**验收脚本**：`scripts/acceptance/verify_healthcheck.sh`

#### 任务 3.1 — 实现 `/healthz` 端点

| 子任务 | 内容 | 任务书引用 |
|--------|------|-----------|
| 3.1.1 | `GET /healthz` 返回 JSON | §9.1 |
| 3.1.2 | 返回字段：`status: "ok"`, `knowledgeWritable`, `runtimeWritable`, `strictNoFallback`, `krokiReachable`, `publicSiteExists` | §9.1 |
| 3.1.3 | `knowledgeWritable`：检查 `KNOWLEDGE_ROOT` 可写 | §9.1 |
| 3.1.4 | `runtimeWritable`：检查 `RUNTIME_ROOT` 可写 | §9.1 |
| 3.1.5 | `strictNoFallback`：必须返回 `true`（与 `AEGISFLOW_STRICT_NO_FALLBACK` 一致） | §9.1 |

#### 任务 3.2 — 实现 `/api/system/status` 端点

| 子任务 | 内容 | 任务书引用 |
|--------|------|-----------|
| 3.2.1 | `GET /api/system/status` 返回系统状态摘要 | §9.1 |
| 3.2.2 | `GET /api/system/deployment` 返回部署信息 | §9.1 |
| 3.2.3 | `GET /api/system/scheduler` 返回调度器状态 | §9.1 |

**关键约束**：
- healthcheck 是其他所有 API 模块的基础
- 返回 JSON 不得包含任何 secret
- `strictNoFallback` 在 production 环境必须为 `true`

**验收标准**：
- [ ] `curl -fsS http://localhost:3000/healthz` 返回 `{"status":"ok",...}`
- [ ] `knowledgeWritable: true`
- [ ] `runtimeWritable: true`
- [ ] `strictNoFallback: true`
- [ ] `/api/system/status` 返回有效 JSON
- [ ] `verify_healthcheck.sh` 通过

---

### Phase 5A: P0-7 知识库查询 API

**追溯**：任务书 §9.3 知识库查询  
**验收脚本**：`scripts/acceptance/verify_kb_query.sh`

#### 任务 7.1 — 实现知识库查询端点

| 子任务 | 端点 | 任务书引用 |
|--------|------|-----------|
| 7.1.1 | `GET /api/kb/today` — 返回今日知识卡列表 | §9.3 |
| 7.1.2 | `GET /api/kb/latest` — 返回最新知识卡 | §9.3 |
| 7.1.3 | `GET /api/kb/card/:id` — 返回指定知识卡详情 | §9.3 |
| 7.1.4 | `GET /api/kb/failed` — 返回失败/未完成的知识卡 | §9.3 |
| 7.1.5 | `POST /api/kb/query` — 关键词搜索 | §9.3 |

**核心约束**：`/ask` 无证据时不得编造（任务书 §16 验收标准 10）

#### 任务 7.2 — 实现 `/api/kb/ask` 端点

| 子任务 | 内容 | 任务书引用 |
|--------|------|-----------|
| 7.2.1 | `POST /api/kb/ask` 接收问题 + 上下文 | §9.3 |
| 7.2.2 | 在 knowledge/ 目录下搜索相关证据 | §9.3 |
| 7.2.3 | **无证据时返回 `{answer: null, evidence: []}` 而非编造** | §16 验收标准 10 |

**验收标准**：
- [ ] `/kb today` 可返回内容
- [ ] `/ask` 无证据时不编造（发送无关联问题，确认返回 null）
- [ ] `verify_kb_query.sh` 通过

---

### Phase 5B: P0-5 公开博客核心链路

**追溯**：任务书 §10 公开知识博客 P0 实施方案  
**验收脚本**：`scripts/acceptance/verify_public_site_build.sh`, `scripts/acceptance/verify_publish_gate.sh`

#### 任务 5.1 — 实现 Publish Gate

| 子任务 | 文件/模块 | 任务书引用 |
|--------|----------|-----------|
| 5.1.1 | `packages/publish-gate/` 目录 | §10.2 |
| 5.1.2 | `scan-sensitive-content.js` — 扫描 token/secret/个人信息 | §10.2 规则4 |
| 5.1.3 | `validate-frontmatter.js` — 校验 frontmatter（publish/reviewed/sensitivity/source_refs） | §10.2 规则1-3 |
| 5.1.4 | `collect-public-notes.js` — 收集 publish:true + reviewed:true + sensitivity:public 的内容 | §10.2, §10.1 |
| 5.1.5 | `build-quartz-content.js` — 将收集的内容写入 public-site/content/ | §10.3 |

**Publish Gate 5 条硬约束**（§10.2）：

| # | 规则 | 实施方式 |
|---|------|---------|
| 1 | 默认 `publish:false` | 新建内容默认不发布 |
| 2 | 没有 `reviewed:true` 不发布 | validate-frontmatter 拒绝 |
| 3 | 没有 `source_refs` 不发布 | validate-frontmatter 拒绝 |
| 4 | 命中敏感内容（token/secret/客户信息/负面评价/健康信息）→ 拒绝发布 | scan-sensitive-content 拦截 |
| 5 | 发布前写 `runtime/publish/report.md` | collect-public-notes 的副作用 |

#### 任务 5.2 — 实现 Quartz 构建链路

| 子任务 | 文件 | 任务书引用 |
|--------|------|-----------|
| 5.2.1 | `scripts/publish/sync-public-notes.js` — 同步公开笔记到 content/ | §10.3 |
| 5.2.2 | `scripts/publish/build-public-site.sh` — 调用 quartz build | §10.3 |
| 5.2.3 | `scripts/publish/verify-public-site.sh` — 验证构建成功 | §10.3 |

#### 任务 5.3 — 实现发布 API 端点

| 子任务 | 端点 | 任务书引用 |
|--------|------|-----------|
| 5.3.1 | `POST /api/publish/scan` — 扫描待发布内容 | §9.2 |
| 5.3.2 | `POST /api/publish/build` — 触发 Quartz 构建 | §9.2 |
| 5.3.3 | `POST /api/publish/promote` — 提升内容为 publish:true | §9.2 |
| 5.3.4 | `GET /api/publish/status` — 查看发布状态 | §9.2 |
| 5.3.5 | `GET /api/publish/list` — 列出待发布/已发布 | §9.2 |

**关键约束**：
- `publish:false` 的内容不得进入 public site（§16 验收标准 6）
- 自动生成内容默认 `publish:false`（§17 执行原则 4）

**验收标准**：
- [ ] publish gate 5 条规则全部生效
- [ ] `publish:false` 内容不进入 public site
- [ ] public site 能成功 build
- [ ] `verify_public_site_build.sh` 通过
- [ ] `verify_publish_gate.sh` 通过

---

### Phase 6A: P0-6 Markdown 预览与深色模式

**追溯**：任务书 §11 Markdown 预览与深色模式  
**验收脚本**：`scripts/acceptance/verify_markdown_preview.sh`, `scripts/acceptance/verify_dark_mode.sh`

#### 任务 6.1 — 前端 Markdown 预览

| 子任务 | 文件 | 任务书引用 |
|--------|------|-----------|
| 6.1.1 | `public/js/markdown-preview.js` — Markdown 渲染 | §11.1 |
| 6.1.2 | `public/js/mermaid-renderer.js` — Mermaid 图表渲染 | §11.1, §11.2 |
| 6.1.3 | 支持：预览模式、源码/预览切换、Frontmatter 折叠、代码块高亮 | §11.2 |

#### 任务 6.2 — 深色模式

| 子任务 | 文件 | 任务书引用 |
|--------|------|-----------|
| 6.2.1 | `public/js/theme-manager.js` — 主题切换逻辑 | §11.1 |
| 6.2.2 | `public/css/themes.css` — 深色/浅色主题样式 | §11.1 |
| 6.2.3 | `public/css/markdown-preview.css` — 预览样式 | §11.1 |

#### 任务 6.3 — Markdown API 端点

| 子任务 | 内容 | 任务书引用 |
|--------|------|-----------|
| 6.3.1 | `GET /api/markdown/file?path=knowledge/...` | §11.3 |

**关键约束**：
- 知识卡查看页默认：预览模式 + 深色模式可切换（§11.2）
- **禁止** Markdown 里的 `<script>` 被执行（§11.3）

**验收标准**：
- [ ] Markdown 预览可用
- [ ] Mermaid 图渲染正常
- [ ] 深色模式可切换
- [ ] `<script>` 标签不被执行（XSS 防护）
- [ ] `verify_markdown_preview.sh` 通过
- [ ] `verify_dark_mode.sh` 通过

---

### Phase 6B: P0-8 飞书指令与推送

**追溯**：任务书 §12 飞书配置与部署  
**验收脚本**：`scripts/acceptance/verify_feishu_config.sh`, `scripts/acceptance/verify_botops_command_router.sh`

#### 任务 8.1 — 飞书出站链路

| 子任务 | 内容 | 任务书引用 |
|--------|------|-----------|
| 8.1.1 | 使用 `FEISHU_WEBHOOK_URL` 发送消息卡片 | §12.1 |
| 8.1.2 | 发送内容：日报摘要、部署状态、失败状态、知识卡摘要 | §12.1 |
| 8.1.3 | 默认 `FEISHU_DRY_RUN=true`，只写 `runtime/botops/replies/` 不真实发送 | §12.1 |

#### 任务 8.2 — 飞书入站链路

| 子任务 | 端点 | 任务书引用 |
|--------|------|-----------|
| 8.2.1 | `POST /api/feishu/events` — 事件订阅入口 | §9.5, §12.1 |
| 8.2.2 | `POST /api/feishu/card/callback` — 卡片交互回调 | §9.5 |
| 8.2.3 | `POST /api/feishu/send-card` — 主动发送卡片 | §9.5 |

#### 任务 8.3 — BotOps 命令路由器

| 子任务 | 内容 | 任务书引用 |
|--------|------|-----------|
| 8.3.1 | `POST /api/bot/inbox` — 接收消息（飞书/微信统一入口） | §9.4 |
| 8.3.2 | `POST /api/bot/command` — 命令路由分发 | §9.4 |
| 8.3.3 | `GET /api/bot/commands` — 可用命令列表 | §9.4 |
| 8.3.4 | `GET /api/bot/errors` — 错误日志查询 | §9.4 |
| 8.3.5 | 支持 11 条命令：`/kb today`, `/kb latest`, `/kb search`, `/ask`, `/repo`, `/ingest`, `/feynman today`, `/learn today`, `/team today`, `/codex status`, `/status` | §12.3 |
| 8.3.6 | 新增 `apps/worker-botops/` 目录 | §6 |

#### 任务 8.4 — 飞书平台配置指南

| 子任务 | 内容 | 任务书引用 |
|--------|------|-----------|
| 8.4.1 | `integrations/feishu/card-templates/` 目录 | §6 |
| 8.4.2 | `integrations/feishu/README.md` — 飞书配置指南 | §6 |
| 8.4.3 | 创建 `docs/FEISHU-WECHAT-BOTOPS.md` | §17 交付物 3 |

**7 步配置流程**（任务书 §12.2）：
1. 获取 App ID / App Secret
2. 配置事件订阅 URL → `https://app.<domain>/api/feishu/events`
3. 填 verification token / encrypt key 到 .env.production
4. 创建自定义机器人 webhook → 填 `FEISHU_WEBHOOK_URL`
5. 添加机器人到指定群
6. 先 `FEISHU_DRY_RUN=true` 测试
7. 测试通过后改 `FEISHU_DRY_RUN=false`

**验收标准**：
- [ ] 飞书 dry-run 可生成卡片（写入 runtime/botops/replies/）
- [ ] 11 条命令全部可路由
- [ ] BotOps command router 正常工作
- [ ] `verify_feishu_config.sh` 通过
- [ ] `verify_botops_command_router.sh` 通过

---

### Phase 7: P0-9 微信接入预留与傻瓜配置

**追溯**：任务书 §13 微信配置与部署  
**验收脚本**：`scripts/acceptance/verify_wechat_astrbot_config.sh`

#### 任务 9.1 — 创建 AstrBot Bridge 结构

| 子任务 | 文件 | 任务书引用 |
|--------|------|-----------|
| 9.1.1 | `integrations/astrbot/personal-os-bridge/metadata.yaml` | §13.3 |
| 9.1.2 | `integrations/astrbot/personal-os-bridge/main.py` | §13.3 |
| 9.1.3 | `integrations/astrbot/personal-os-bridge/config.example.yaml` | §13.3 |
| 9.1.4 | `integrations/astrbot/personal-os-bridge/README.md` | §13.3 |

**Bridge 职责**（§13.3）：
1. 监听微信/飞书消息
2. 过滤白名单群
3. 只处理 @机器人、slash command、GitHub URL
4. 转发到 AegisFlow `/api/bot/command` 或 `/api/bot/inbox`
5. 微信默认只写 pending，不自动群内回复

#### 任务 9.2 — 创建傻瓜配置脚本

| 子任务 | 文件 | 任务书引用 |
|--------|------|-----------|
| 9.2.1 | `scripts/botops/setup-wechat-astrbot.js` | §13.4 |

**8 步交互流程**（§13.4）：
1. 检查 AstrBot 是否存在
2. 生成 personal-os-bridge 配置
3. 输入 AegisFlow baseUrl
4. 输入 AegisFlow bot token
5. 输入允许的微信群名
6. 设置 `auto_reply=false`
7. 提示用户在 AstrBot WebUI 扫码登录个人微信
8. 测试 `/status` 命令

#### 任务 9.3 — 微信安全策略

| 配置项 | 默认值 | 任务书引用 |
|--------|--------|-----------|
| `WECHAT_ENABLE` | `false` | §13.1 |
| `WECHAT_MODE` | `read_only_pending` | §13.1 |
| `WECHAT_AUTO_REPLY` | `false` | §13.1 |

**验收标准**：
- [ ] AstrBot bridge 4 个文件存在
- [ ] 配置脚本可生成配置
- [ ] `verify_wechat_astrbot_config.sh` 通过
- [ ] 微信默认 auto_reply=false, enable=false

---

### Phase 8: P0-10 定时任务

**追溯**：任务书 §14 定时任务  
**验收脚本**：`scripts/acceptance/verify_scheduler.sh`

#### 任务 10.1 — 创建 Scheduler Worker

| 子任务 | 文件 | 任务书引用 |
|--------|------|-----------|
| 10.1.1 | `apps/worker-scheduler/index.js` | §14 |

#### 任务 10.2 — 每日任务调度表（§14）

| 时间 | 任务 | cron | 任务书引用 |
|------|------|------|-----------|
| 08:30 | healthcheck | — | §14 任务1 |
| 09:00 | daily-reading | `0 9 * * *` | §14 任务2, 调度配置 |
| 10:00 | founder-learning today | `0 10 * * *` | §14 任务3, 调度配置 |
| 13:30 | trends ingest | `30 13 * * *` | §14 任务4, 调度配置 |
| 18:30 | knowledge integration check | — | §14 任务5 |
| 21:30 | feynman reminder | — | §14 任务6 |
| 23:00 | backup | `0 23 * * *` | §14 任务7, 调度配置 |

#### 任务 10.3 — 调度器配置

| 配置文件 | 内容 | 任务书引用 |
|---------|------|-----------|
| `configs/scheduler.json` | 4 个 cron 配置（如上表） | §14 调度配置 |

**验收标准**：
- [ ] Scheduler 能 dry-run（不执行实际操作但输出计划）
- [ ] 7 个任务全部注册
- [ ] cron 配置合法
- [ ] `verify_scheduler.sh` 通过

---

### Phase 9: P0-11 备份恢复

**追溯**：任务书 §15 备份恢复  
**验收脚本**：`scripts/acceptance/verify_backup_restore.sh`

#### 任务 11.1 — 创建备份脚本

| 子任务 | 文件 | 任务书引用 |
|--------|------|-----------|
| 11.1.1 | `deploy/vps/scripts/backup.sh` | §15.2 |

#### 任务 11.2 — 备份范围（§15.1）

| 数据 | 路径 | 备注 |
|------|------|------|
| 知识库 | `knowledge/` | — |
| 重要运行时数据 | `runtime/important/` | — |
| 公开博客内容 | `public-site/content/` | — |
| 公开博客构建产物 | `public-site/dist/` | — |
| Gitea 数据 | `gitea_data` volume | — |
| 环境变量模板 | `.env.production.example` | **不含 secret** |

**禁止**：`.env.production` 不得进入备份包，除非加密（§15.1）

#### 任务 11.3 — 备份输出格式

| 输出文件 | 格式 | 任务书引用 |
|---------|------|-----------|
| `runtime/backups/aegisflow-YYYYMMDD-HHmm.tar.gz` | 压缩包 | §15.2 |
| `runtime/backups/aegisflow-YYYYMMDD-HHmm.sha256` | 校验文件 | §15.2 |

#### 任务 11.4 — 创建恢复脚本

| 子任务 | 文件 | 任务书引用 |
|--------|------|-----------|
| 11.4.1 | `deploy/vps/scripts/restore.sh` | §6, §15 |

**关键约束**：
- restore 脚本不得自动覆盖现有数据，必须先确认
- `.env.production` 不在备份中，恢复时需手动重建

**验收标准**：
- [ ] Backup 能生成 tar.gz 和 sha256
- [ ] `.env.production` 不在备份包中
- [ ] 备份包可恢复
- [ ] `verify_backup_restore.sh` 通过

---

### Phase 10: P0-12 验收脚本总装

**追溯**：任务书 §16 验收脚本总表  
**验收脚本**：全部 14 个验收脚本 + `scripts/verify_all.sh`

#### 任务 12.1 — 创建 14 个验收脚本

| # | 脚本 | 覆盖 P0 |
|---|------|---------|
| 1 | `scripts/acceptance/verify_vps_deploy_files.sh` | P0-1, P0-2 |
| 2 | `scripts/acceptance/verify_healthcheck.sh` | P0-3 |
| 3 | `scripts/acceptance/verify_env_example.sh` | P0-2 |
| 4 | `scripts/acceptance/verify_public_site_build.sh` | P0-5 |
| 5 | `scripts/acceptance/verify_publish_gate.sh` | P0-5 |
| 6 | `scripts/acceptance/verify_markdown_preview.sh` | P0-6 |
| 7 | `scripts/acceptance/verify_dark_mode.sh` | P0-6 |
| 8 | `scripts/acceptance/verify_kb_query.sh` | P0-7 |
| 9 | `scripts/acceptance/verify_botops_command_router.sh` | P0-8 |
| 10 | `scripts/acceptance/verify_feishu_config.sh` | P0-8 |
| 11 | `scripts/acceptance/verify_wechat_astrbot_config.sh` | P0-9 |
| 12 | `scripts/acceptance/verify_scheduler.sh` | P0-10 |
| 13 | `scripts/acceptance/verify_backup_restore.sh` | P0-11 |
| 14 | `scripts/acceptance/verify_no_fallback_global.sh` | 全量 |

#### 任务 12.2 — 更新 `scripts/verify_all.sh`

| 子任务 | 内容 |
|--------|------|
| 12.2.1 | 确保 `verify_all.sh` 依次调用 14 个验收脚本 |
| 12.2.2 | 任一脚本失败时 `verify_all.sh` 返回非零退出码 |
| 12.2.3 | 每个脚本输出清晰的 PASS/FAIL 结果 |

#### 任务 12.3 — 创建部署文档

| 交付物 | 任务书引用 |
|--------|-----------|
| `docs/DEPLOY-RACKNERD-VPS.md` | §17 交付物 2 |
| `docs/FEISHU-WECHAT-BOTOPS.md` | §17 交付物 3 |
| `docs/PUBLIC-KNOWLEDGE-BLOG.md` | §17 交付物 4 |

**验收标准**（§16）：
1. Docker Compose 文件存在且配置合法
2. Caddyfile 存在且包含 app/blog/git 三个域名
3. `/healthz` 返回 ok
4. `knowledge/runtime` 可写
5. public site 能 build
6. `publish:false` 不进入 public site
7. Markdown 预览可用
8. 深色模式可用
9. `/kb today` 可返回内容
10. `/ask` 无证据时不编造
11. 飞书 dry-run 可生成卡片
12. 微信 AstrBot 配置脚本能生成配置
13. Scheduler 能 dry-run
14. Backup 能生成 tar.gz 和 sha256
15. no fallback 全局生效

---

## 3. 每条 P0 的"假设停止点"

遵循任务书 §0.2：**假设必须显式声明，模糊即停**。每个 P0 开始时必须确认以下假设，不满足即停止。

### 3.1 全局假设（自始至终）

| 假设 | 若不满足 |
|------|---------|
| VPS 是 Ubuntu 24.04 或 22.04 LTS | STOP，列出实际 OS |
| 用户有 root/sudo 权限 | STOP，要求用户提供 |
| 域名 DNS 可配置 A 记录 | STOP，等待 DNS 就绪 |
| 项目代码仓库可访问 | STOP，给出仓库地址格式 |

### 3.2 P0-1 专属假设

| 假设 | 若不满足 |
|------|---------|
| Docker 官方源可访问 | 检查网络/VPN |
| 80/443 端口未被占用 | 停止已占用服务或使用其他端口 |
| Docker Compose v2 可用 | 重新安装 |

### 3.3 P0-3 专属假设

| 假设 | 若不满足 |
|------|---------|
| `KNOWLEDGE_ROOT` 和 `RUNTIME_ROOT` 已创建且有写权限 | 先完成 P0-4 |
| `KROKI_URL` 可访问 | 检查 Docker 网络 |

### 3.4 P0-5 专属假设

| 假设 | 若不满足 |
|------|---------|
| knowledge/ 目录存在且有内容 | 先创建示例内容 |
| Quartz npm 包可安装 | 检查 npm 源 |

### 3.5 P0-8 专属假设

| 假设 | 若不满足 |
|------|---------|
| 飞书开放平台已创建应用 | 提供配置指南 |
| 用户已完成飞书 App 创建 | STOP，等待用户完成 |

---

## 4. 执行纪律（LLM 编码四律映射）

| 编码四律 | 在 Plan 中的映射 |
|---------|----------------|
| 1. 先想后写 | 每个 P0 开始时，先确认"假设停止点"全部通过，再输出该阶段的 Plan 和影响文件列表，最后才改代码 |
| 2. 极简优先 | 每个模块在写代码前问一句"能不能少于 50 行"，能则精简；不做"以后可能用到"的预留 |
| 3. 手术式修改 | 每个新增文件/修改行必须注明对应的任务书条款号（如 `// §7.1 - aegisflow service definition`） |
| 4. 目标驱动 | 每个 P0 的完成标志是该 P0 对应的验收脚本 100% 通过，不允许"看起来做了" |

---

## 5. 严禁事项

| 禁止行为 | 依据 |
|---------|------|
| 大范围重构 | §0.1 约束 |
| fallback 假成功（非严格模式回落） | §0.1 约束、§16 验收 15 |
| 所有逻辑塞进 server.js | §17 执行原则 8 |
| 自动内容默认 publish:true | §17 执行原则 4 |
| secret 写入 Git | §0.3 |
| 来历不明的安装脚本 | §8.3 |
| Markdown `<script>` 被执行 | §11.3 |
| `/ask` 无证据时编造答案 | §16 验收 10 |
| 微信默认自动回复 | §13.1 |
| Gitea 开放注册 | §17 部署要求 4 |
| `.env.production` 进入备份包 | §15.1 |

---

## 6. 最小部署清单（最终效果）

任务书 §18 — 所有 P0 完成后，部署流程应该是 6 行命令：

```bash
ssh root@<VPS_IP>                                                         # 1
bash deploy/vps/scripts/install-vps.sh                                     # 2
cd /opt && git clone <REPO_URL> aegisflow-personal-os-engineering          # 3
cp deploy/vps/.env.production.example deploy/vps/.env.production           # 4
cd deploy/vps && docker compose --env-file .env.production up -d           # 5
bash scripts/verify_all.sh                                                 # 6
```

**Plan 的目标就是让这 6 行命令成为现实且 `verify_all.sh` 全部通过。**
