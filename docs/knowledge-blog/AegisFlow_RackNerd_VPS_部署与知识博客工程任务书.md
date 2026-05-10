# AegisFlow Personal OS：RackNerd VPS 部署与自托管知识博客工程任务书

> 交付对象：CodeBuddy / DeepSeek V4 实施。  
> 目标：基于当前已实现不少功能的 `aegisflow-personal-os-engineering`，完成 VPS 常驻部署、个人自托管知识博客、知识库查询、飞书/微信远程交互、公开发布门禁、备份和验收。  
> 约束：先做可用 P0，再做增强 P1。禁止大范围重构。禁止 fallback 假成功。所有改动必须能追溯到用户需求。

---

## 0. 执行铁律

### 0.1 LLM 编码四律

```text
1. 先想后写：先输出 Plan 和影响文件，再改代码。
2. 极简优先：能 50 行解决，不写 200 行。
3. 手术式修改：只改必须改的，每行改动必须追溯到需求。
4. 目标驱动：以验收脚本通过为完成标准，不以“看起来做了”为标准。
```

### 0.2 明确假设

默认假设：

```text
VPS：RackNerd / Ubuntu 24.04 LTS 或 22.04 LTS
部署方式：Docker Compose + Caddy + systemd
域名：用户已购买，DNS 可配置 A 记录
代码：当前仓库已有 AegisFlow Personal OS 多个模块雏形
公开博客：Quartz 静态站
私有知识库：Markdown + Git
机器人入口：飞书 P0，微信 P1；微信通过 AstrBot
```

如果实际环境不满足，DeepSeek 必须停止并列出差异，不得猜测继续。

### 0.3 敏感信息规则

不要把以下信息写入代码、Markdown、日志、前端页面、Git 提交：

```text
Root Password
SSH 私钥
API Key
OpenAI/DeepSeek/xAI Token
Feishu App Secret
Feishu Webhook
微信登录态
Cookie
数据库密码
```

只允许写入：

```text
.env
.env.production
服务器环境变量
Docker secret，后置
```

---

## 1. 需要用户提供的信息清单

DeepSeek 实施前向用户要这些信息。没有就使用占位符，不能自行猜。

### 1.1 VPS 与域名

```yaml
server:
  provider: RackNerd
  ip: "用户提供"
  ssh_user: "root 或 deploy"
  ssh_port: 22
  os: "Ubuntu 24.04 LTS / 22.04 LTS"
  timezone: "Asia/Shanghai 或 Asia/Tokyo"

domain:
  root_domain: "example.com"
  subdomains:
    app: "app.example.com"
    blog: "blog.example.com"
    git: "git.example.com"
    astrobot: "bot.example.com"
```

### 1.2 代码与仓库

```yaml
repo:
  source_repo_url: "GitHub/Gitea 仓库地址"
  branch: "main 或 deploy/vps"
  deploy_path: "/opt/aegisflow-personal-os-engineering"
```

### 1.3 Provider Key

```yaml
llm_providers:
  openai_api_key: "可选"
  deepseek_api_key: "可选"
  xai_api_key: "可选"
  anthropic_api_key: "可选"
  github_token: "推荐，避免 GitHub API 匿名限流"
```

### 1.4 飞书

```yaml
feishu:
  webhook_url: "飞书自定义机器人 webhook，可选但推荐"
  app_id: "企业自建应用 App ID，可选"
  app_secret: "企业自建应用 App Secret，可选"
  verification_token: "事件订阅校验 token，可选"
  encrypt_key: "事件加密 key，可选"
```

### 1.5 微信 / AstrBot

```yaml
wechat:
  enable_wechat: true|false
  mode: "read_only_pending"
  allow_groups:
    - "自己的测试群"
    - "builder 群"
  auto_reply: false
```

微信第一版只做：白名单、低频、只读 pending、手动确认。不要默认群里高频自动回复。

---

## 2. 最终目标架构

```mermaid
flowchart TD
  User[用户/团队/外部读者] --> Domain[域名]
  Domain --> Caddy[Caddy HTTPS Reverse Proxy]

  Caddy --> App[AegisFlow Web/API]
  Caddy --> Blog[Quartz Public Blog]
  Caddy --> Git[Gitea Self-host Git]
  Caddy --> Bot[AstrBot WebUI 可选]

  App --> Knowledge[Private Markdown Knowledge Base]
  App --> Runtime[Runtime Jobs/Logs]
  App --> Scheduler[Daily Scheduler]
  App --> Kroki[Kroki Local Renderer]
  App --> Search[Meilisearch P1]

  Feishu[飞书] --> App
  WeChat[微信/AstrBot] --> App
  App --> FeishuPush[飞书卡片/通知]

  Knowledge --> PublishGate[Publish Gate]
  PublishGate -->|publish:true reviewed| Blog
  Knowledge --> Git
  App --> Git
```

---

## 3. 子域名规划

推荐：

```text
app.<domain>      AegisFlow Personal OS 控制台，私有
blog.<domain>     公开知识博客，只展示 publish:true + reviewed 内容
git.<domain>      Gitea 自托管 Git，私有或半私有
bot.<domain>      AstrBot WebUI，可选，建议先仅 IP 白名单或强密码
```

安全建议：

```text
1. app 和 git 默认不要公开注册。
2. app 必须有访问 token / 登录保护。
3. bot 子域名若开放，必须强密码；更推荐只绑定内网或临时打开。
4. blog 只发布人工确认内容。
```

---

## 4. P0 工程任务总表

| 编号 | 任务 | 目标 |
|---|---|---|
| P0-1 | VPS 部署骨架 | Docker Compose + Caddy + systemd |
| P0-2 | 环境变量与安全配置 | `.env.production.example`、secret 不入库 |
| P0-3 | Healthcheck 与状态页 | `/healthz`、`/api/system/status` |
| P0-4 | 私有知识库目录标准化 | `knowledge/`、`runtime/`、`public-site/` |
| P0-5 | 公开博客核心链路 | Quartz 构建、publish gate、静态部署 |
| P0-6 | Markdown 预览与深色模式 | 默认预览、Mermaid、代码高亮、dark mode |
| P0-7 | 知识库查询 API | `/kb today`、`/kb search`、`/ask` |
| P0-8 | 飞书指令与推送 | webhook、事件入口、卡片 dry-run |
| P0-9 | 微信接入预留与傻瓜配置 | AstrBot bridge、只读 pending |
| P0-10 | 定时任务 | Daily Reading、博客构建、备份 |
| P0-11 | 备份恢复 | knowledge/runtime/gitea/public-site 备份 |
| P0-12 | 验收脚本 | 所有 P0 接入 `scripts/verify_all.sh` |

---

## 5. P1 工程任务总表

| 编号 | 任务 | 目标 |
|---|---|---|
| P1-1 | Gitea 仓库初始化自动化 | 创建工程/知识库/公开博客仓库 |
| P1-2 | Meilisearch 私有检索 | 知识库快速检索和 `/ask` 证据召回 |
| P1-3 | Memory Alignment | 新拆解内容和历史知识纵向对比 |
| P1-4 | Knowledge Integration | 多维归档、MOC、反链、组件页 |
| P1-5 | Readiness Audit | 自动查缺失模块和验收项 |
| P1-6 | BotOps 完整命令 | `/repo`、`/consensus`、`/learn`、`/team` |
| P1-7 | AstrBot 微信实际接入 | 扫码登录、白名单群、pending 队列 |
| P1-8 | Codex/CodeBuddy Autopilot | 后续自动开发队列，先 dry-run |

---

## 6. 必须新增目录

```text
deploy/
  vps/
    docker-compose.yml
    docker-compose.p1.yml
    Caddyfile
    .env.production.example
    systemd/
      aegisflow.service
      aegisflow-scheduler.service
      aegisflow-scheduler.timer
    scripts/
      install-vps.sh
      deploy.sh
      healthcheck.sh
      backup.sh
      restore.sh
      init-gitea-repos.sh

public-site/
  quartz/
  content/
  dist/

apps/
  worker-scheduler/
  worker-publish/
  worker-botops/

packages/
  publish-gate/
  knowledge-query/
  botops-contracts/
  deploy-contracts/

integrations/
  feishu/
    card-templates/
    README.md
  astrbot/
    personal-os-bridge/
      metadata.yaml
      main.py
      config.example.yaml
      README.md
  wechat/
    README.md

knowledge/
  inbox/
  daily-reading/
  feynman/
  outputs/
  index/

runtime/
  logs/
  errors/
  jobs/
  botops/
  publish/
  backups/

policies/
  publish_policy.yaml
  botops_policy.yaml
  privacy_policy.yaml
  deployment_policy.yaml
```

---

## 7. VPS 部署文件要求

### 7.1 `deploy/vps/docker-compose.yml`

P0 服务：

```yaml
services:
  aegisflow:
    image: node:20-bookworm
    container_name: aegisflow-app
    working_dir: /app
    command: bash -lc "npm ci || npm install && node server.js"
    env_file:
      - .env.production
    volumes:
      - ../../:/app
      - ../../knowledge:/app/knowledge
      - ../../runtime:/app/runtime
      - ../../public-site:/app/public-site
    expose:
      - "3000"
    restart: unless-stopped

  scheduler:
    image: node:20-bookworm
    container_name: aegisflow-scheduler
    working_dir: /app
    command: bash -lc "npm ci || npm install && node apps/worker-scheduler/index.js"
    env_file:
      - .env.production
    volumes:
      - ../../:/app
      - ../../knowledge:/app/knowledge
      - ../../runtime:/app/runtime
      - ../../public-site:/app/public-site
    restart: unless-stopped
    depends_on:
      - aegisflow

  caddy:
    image: caddy:2
    container_name: aegisflow-caddy
    ports:
      - "80:80"
      - "443:443"
    volumes:
      - ./Caddyfile:/etc/caddy/Caddyfile
      - ../../public-site/dist:/srv/blog
      - caddy_data:/data
      - caddy_config:/config
    restart: unless-stopped
    depends_on:
      - aegisflow

  kroki:
    image: yuzutech/kroki:latest
    container_name: aegisflow-kroki
    expose:
      - "8000"
    restart: unless-stopped

  gitea:
    image: docker.gitea.com/gitea:latest
    container_name: aegisflow-gitea
    environment:
      - USER_UID=1000
      - USER_GID=1000
      - GITEA__server__ROOT_URL=https://${GIT_DOMAIN}/
      - GITEA__server__SSH_DOMAIN=${GIT_DOMAIN}
      - GITEA__service__DISABLE_REGISTRATION=true
    volumes:
      - gitea_data:/data
      - /etc/timezone:/etc/timezone:ro
      - /etc/localtime:/etc/localtime:ro
    expose:
      - "3000"
      - "22"
    restart: unless-stopped

volumes:
  caddy_data:
  caddy_config:
  gitea_data:
```

说明：Gitea 官方支持 Docker Compose 安装；Caddy 支持自动 HTTPS 和反向代理，适合你的单 VPS 多子域名部署。

### 7.2 `deploy/vps/Caddyfile`

```caddyfile
{$APP_DOMAIN} {
  encode gzip zstd
  reverse_proxy aegisflow:3000
}

{$BLOG_DOMAIN} {
  encode gzip zstd
  root * /srv/blog
  file_server
}

{$GIT_DOMAIN} {
  encode gzip zstd
  reverse_proxy gitea:3000
}

# P1 可选：AstrBot WebUI，不建议第一天公开
# {$BOT_DOMAIN} {
#   encode gzip zstd
#   reverse_proxy astrobot:6180
# }
```

Caddy 会自动申请和续期 HTTPS 证书，并把 HTTP 重定向到 HTTPS。

### 7.3 `.env.production.example`

```env
# Domain
APP_DOMAIN=app.example.com
BLOG_DOMAIN=blog.example.com
GIT_DOMAIN=git.example.com
BOT_DOMAIN=bot.example.com
BASE_URL=https://app.example.com

# Runtime
NODE_ENV=production
PORT=3000
TZ=Asia/Shanghai
KNOWLEDGE_ROOT=/app/knowledge
RUNTIME_ROOT=/app/runtime
PUBLIC_SITE_ROOT=/app/public-site

# Strict mode
AEGISFLOW_STRICT_NO_FALLBACK=1
AEGISFLOW_ALLOW_DEV_FALLBACK=0

# Auth
AEGISFLOW_ADMIN_TOKEN=change-me-long-random
AEGISFLOW_BOT_TOKEN=change-me-long-random

# LLM providers
OPENAI_API_KEY=
DEEPSEEK_API_KEY=
XAI_API_KEY=
ANTHROPIC_API_KEY=
GITHUB_TOKEN=

# Visualization
KROKI_URL=http://kroki:8000

# Publish
PUBLISH_DEFAULT=false
PUBLIC_BLOG_REVIEW_REQUIRED=true

# Feishu
FEISHU_ENABLE_INBOUND=true
FEISHU_ENABLE_OUTBOUND=true
FEISHU_DRY_RUN=true
FEISHU_WEBHOOK_URL=
FEISHU_APP_ID=
FEISHU_APP_SECRET=
FEISHU_VERIFICATION_TOKEN=
FEISHU_ENCRYPT_KEY=

# WeChat / AstrBot bridge
WECHAT_ENABLE=false
WECHAT_MODE=read_only_pending
WECHAT_AUTO_REPLY=false
WECHAT_ALLOW_GROUPS=
ASTRBOT_BASE_URL=http://astrobot:6180
```

---

## 8. 服务器初始化步骤

DeepSeek 应生成 `deploy/vps/scripts/install-vps.sh`，但实施前也可以手工按以下步骤执行。

### 8.1 SSH 登录

```bash
ssh root@<VPS_IP>
```

### 8.2 基础加固

```bash
apt update && apt upgrade -y
apt install -y curl git ufw jq ca-certificates gnupg lsb-release

# 建议创建 deploy 用户
adduser deploy
usermod -aG sudo deploy

# 防火墙
ufw allow OpenSSH
ufw allow 80/tcp
ufw allow 443/tcp
ufw --force enable
```

确认 SSH key 登录可用后，再考虑禁用 root 密码登录。不要在未验证 key 前禁用。

### 8.3 安装 Docker

Docker 官方 Ubuntu 安装文档要求先清理冲突包，再安装 Docker Engine；Ubuntu 22.04/24.04 是支持的 LTS 版本。DeepSeek 应按官方文档生成安装脚本，不要使用来历不明的一键脚本。

```bash
# 具体脚本由 deploy/vps/scripts/install-vps.sh 生成
# 必须使用 Docker 官方 apt repo
```

### 8.4 拉取项目

```bash
mkdir -p /opt
cd /opt
git clone <YOUR_REPO_URL> aegisflow-personal-os-engineering
cd aegisflow-personal-os-engineering
cp deploy/vps/.env.production.example deploy/vps/.env.production
vim deploy/vps/.env.production
```

### 8.5 DNS 配置

在域名 DNS 面板添加 A 记录：

```text
app     A    <VPS_IP>
blog    A    <VPS_IP>
git     A    <VPS_IP>
bot     A    <VPS_IP>   # 可选
```

### 8.6 启动

```bash
cd /opt/aegisflow-personal-os-engineering/deploy/vps
docker compose --env-file .env.production up -d
```

### 8.7 验证

```bash
curl -fsS https://app.<domain>/healthz
curl -fsS https://blog.<domain>/
curl -fsS https://git.<domain>/
```

---

## 9. AegisFlow 必须新增接口

### 9.1 健康检查

```text
GET /healthz
GET /api/system/status
GET /api/system/deployment
GET /api/system/scheduler
```

`/healthz` 返回：

```json
{
  "status": "ok",
  "knowledgeWritable": true,
  "runtimeWritable": true,
  "strictNoFallback": true,
  "krokiReachable": true,
  "publicSiteExists": true
}
```

### 9.2 知识博客发布

```text
POST /api/publish/build
POST /api/publish/promote
POST /api/publish/scan
GET  /api/publish/status
GET  /api/publish/list
```

### 9.3 知识库查询

```text
GET  /api/kb/today
GET  /api/kb/latest
GET  /api/kb/card/:id
GET  /api/kb/failed
POST /api/kb/query
POST /api/kb/ask
```

### 9.4 BotOps

```text
POST /api/bot/inbox
POST /api/bot/command
GET  /api/bot/commands
GET  /api/bot/errors
```

### 9.5 飞书

```text
POST /api/feishu/events
POST /api/feishu/card/callback
POST /api/feishu/send-card
```

---

## 10. 公开知识博客 P0 实施方案

### 10.1 内容源

私有知识库：

```text
knowledge/
  daily-reading/
  engineering-components/
  feynman/
  outputs/
  founder-learning/
```

公开站只读取：

```yaml
publish: true
reviewed: true
sensitivity: public
```

### 10.2 Publish Gate

新增：

```text
packages/publish-gate/
  scan-sensitive-content.js
  validate-frontmatter.js
  collect-public-notes.js
  build-quartz-content.js
```

规则：

```text
1. 默认 publish:false。
2. 没有 reviewed:true 不发布。
3. 没有 source_refs 不发布。
4. 命中 token、secret、客户信息、团队负面评价、私密健康信息时拒绝发布。
5. 发布前写 runtime/publish/report.md。
```

### 10.3 Quartz 构建

Quartz 官方定位是把 Markdown 转换为完整网站；它适合作为你的公开知识博客引擎。

新增：

```text
public-site/quartz/
public-site/content/
public-site/dist/
scripts/publish/build-public-site.sh
scripts/publish/sync-public-notes.js
scripts/publish/verify-public-site.sh
```

构建命令示例：

```bash
node scripts/publish/sync-public-notes.js
cd public-site/quartz
npx quartz build --directory ../content --output ../dist
```

---

## 11. Markdown 预览与深色模式

### 11.1 新增文件

```text
public/js/markdown-preview.js
public/js/mermaid-renderer.js
public/js/theme-manager.js
public/css/markdown-preview.css
public/css/themes.css
```

### 11.2 页面要求

所有知识卡查看页默认：

```text
预览模式
深色模式可切换
Mermaid 自动渲染
源码/预览可切换
Frontmatter 折叠
代码块高亮
```

### 11.3 API

```text
GET /api/markdown/file?path=knowledge/...
```

禁止：Markdown 里的 `<script>` 被执行。

---

## 12. 飞书配置与部署

### 12.1 飞书 P0 两条链路

```text
出站：FEISHU_WEBHOOK_URL，用于推送日报、部署状态、失败状态、知识卡摘要
入站：/api/feishu/events，用于事件订阅、命令、卡片回调
```

飞书自定义机器人可以向群发送消息卡片；飞书卡片也支持交互回调。第一阶段如果 `FEISHU_DRY_RUN=true`，只写 `runtime/botops/replies/`，不真实发送。

### 12.2 飞书需要用户配置

在飞书开放平台创建企业自建应用：

```text
1. 获取 App ID / App Secret。
2. 配置事件订阅 URL：
   https://app.<domain>/api/feishu/events
3. 填 verification token / encrypt key 到 .env.production。
4. 创建自定义机器人 webhook，填 FEISHU_WEBHOOK_URL。
5. 添加机器人到指定群。
6. 先开启 FEISHU_DRY_RUN=true 测试。
7. 测试通过后改 FEISHU_DRY_RUN=false。
```

### 12.3 飞书命令

必须支持：

```text
/kb today
/kb latest
/kb search <关键词>
/ask <问题>
/repo <github_url>
/ingest <url>
/feynman today
/learn today
/team today
/codex status
/status
```

---

## 13. 微信配置与部署

### 13.1 微信策略

微信不是 P0 主通道，作为 P1 自用入口。

默认配置：

```env
WECHAT_ENABLE=false
WECHAT_MODE=read_only_pending
WECHAT_AUTO_REPLY=false
```

### 13.2 接入方式

使用 AstrBot。AstrBot 支持多个消息平台，官方列表包含 Feishu/Lark；其个人微信适配文档说明 Personal WeChat adapter 使用二维码登录和长轮询，不需要 Webhook 回调 URL。

### 13.3 AstrBot Bridge

新增：

```text
integrations/astrbot/personal-os-bridge/
  metadata.yaml
  main.py
  config.example.yaml
  README.md
```

职责：

```text
1. 监听微信/飞书消息。
2. 过滤白名单群。
3. 只处理 @机器人、slash command、GitHub URL。
4. 转发到 AegisFlow /api/bot/command 或 /api/bot/inbox。
5. 微信默认只写 pending，不自动群内回复。
```

### 13.4 傻瓜配置脚本

新增：

```text
scripts/botops/setup-wechat-astrbot.js
```

交互式流程：

```text
1. 检查 AstrBot 是否存在。
2. 生成 personal-os-bridge 配置。
3. 输入 AegisFlow baseUrl。
4. 输入 AegisFlow bot token。
5. 输入允许的微信群名。
6. 设置 auto_reply=false。
7. 提示用户在 AstrBot WebUI 扫码登录个人微信。
8. 测试 /status 命令。
```

---

## 14. 定时任务

新增：

```text
apps/worker-scheduler/index.js
```

每日任务：

```text
08:30 healthcheck
09:00 daily-reading
10:00 founder-learning today
13:30 trends ingest
18:30 knowledge integration check
21:30 feynman reminder
23:00 backup
```

调度配置：

```yaml
schedules:
  daily_reading: "0 9 * * *"
  founder_learning: "0 10 * * *"
  trends: "30 13 * * *"
  backup: "0 23 * * *"
```

---

## 15. 备份恢复

### 15.1 备份范围

```text
knowledge/
runtime/important/
public-site/content/
public-site/dist/
gitea_data volume
.env.production.example 不含 secret
```

`.env.production` 不进入备份包，除非加密。

### 15.2 备份脚本

```text
deploy/vps/scripts/backup.sh
```

输出：

```text
runtime/backups/aegisflow-YYYYMMDD-HHmm.tar.gz
runtime/backups/aegisflow-YYYYMMDD-HHmm.sha256
```

### 15.3 验收

```bash
bash scripts/acceptance/verify_backup_restore.sh
```

---

## 16. 验收脚本总表

必须新增并接入 `scripts/verify_all.sh`：

```text
scripts/acceptance/verify_vps_deploy_files.sh
scripts/acceptance/verify_healthcheck.sh
scripts/acceptance/verify_env_example.sh
scripts/acceptance/verify_public_site_build.sh
scripts/acceptance/verify_publish_gate.sh
scripts/acceptance/verify_markdown_preview.sh
scripts/acceptance/verify_dark_mode.sh
scripts/acceptance/verify_kb_query.sh
scripts/acceptance/verify_botops_command_router.sh
scripts/acceptance/verify_feishu_config.sh
scripts/acceptance/verify_wechat_astrbot_config.sh
scripts/acceptance/verify_scheduler.sh
scripts/acceptance/verify_backup_restore.sh
scripts/acceptance/verify_no_fallback_global.sh
```

验收标准：

```text
1. Docker Compose 文件存在且配置合法。
2. Caddyfile 存在且包含 app/blog/git 三个域名。
3. /healthz 返回 ok。
4. knowledge/runtime 可写。
5. public site 能 build。
6. publish:false 不进入 public site。
7. Markdown 预览可用。
8. 深色模式可用。
9. /kb today 可返回内容。
10. /ask 无证据时不编造。
11. 飞书 dry-run 可生成卡片。
12. 微信 AstrBot 配置脚本能生成配置。
13. Scheduler 能 dry-run。
14. Backup 能生成 tar.gz 和 sha256。
15. no fallback 全局生效。
```

---

## 17. DeepSeek V4 实施任务书

```markdown
# 任务：AegisFlow RackNerd VPS 部署、自托管知识博客、飞书微信远程交互完整 P0/P1 工程实施

## 背景

用户已有 AegisFlow Personal OS 项目，已经实现部分知识采集、拆解、TeamOps、BotOps、费曼输出、可视化等方向能力。现在需要把服务部署到 RackNerd VPS，使用户不在电脑前也能每天学习、查询知识库、触发拆解，并逐步打造个人完全自托管知识博客和 IP。

## 执行原则

1. 先输出 Plan 和影响文件。
2. 只做必要改动。
3. 禁止 fallback 假成功。
4. 自动内容默认 publish:false。
5. 公开博客只发布 publish:true + reviewed:true + sensitivity:public 的内容。
6. Secret 不入库。
7. 所有 P0 必须有验收脚本。
8. 不要大重构，不要把所有逻辑塞进 server.js。

## P0 目标

1. 新增 VPS 部署目录 deploy/vps。
2. 新增 Docker Compose：aegisflow、scheduler、caddy、kroki、gitea。
3. 新增 Caddyfile：app/blog/git 子域名。
4. 新增 .env.production.example。
5. 新增 /healthz 和 /api/system/status。
6. 新增公开博客构建链路 public-site + publish gate。
7. 新增 Markdown 预览和深色模式。
8. 新增知识库查询 API：/kb today、/kb search、/ask。
9. 新增 BotOps 命令路由。
10. 新增飞书配置和 dry-run 卡片。
11. 新增微信 AstrBot bridge 配置脚本。
12. 新增 scheduler。
13. 新增 backup/restore 脚本。
14. 新增验收脚本并接入 verify_all.sh。

## P1 目标

1. Gitea 仓库初始化脚本。
2. Meilisearch 私有检索。
3. Memory Alignment。
4. Knowledge Integration。
5. Readiness Audit。
6. AstrBot 微信真实接入。
7. Codex/CodeBuddy Autopilot dry-run。

## 必须新增目录

见本文第 6 节。

## 必须新增 API

见本文第 9 节。

## 必须新增验收脚本

见本文第 16 节。

## 部署要求

1. 默认 Ubuntu 24.04/22.04。
2. Docker 按官方 Ubuntu 文档安装。
3. Caddy 负责 HTTPS。
4. Gitea 禁止开放注册。
5. AegisFlow 必须有 admin token。
6. AstrBot 不作为业务状态中心。
7. 微信默认 auto_reply=false。
8. 飞书默认 dry-run=true，测试后再关闭。

## 交付物

1. 代码改动。
2. docs/DEPLOY-RACKNERD-VPS.md。
3. docs/FEISHU-WECHAT-BOTOPS.md。
4. docs/PUBLIC-KNOWLEDGE-BLOG.md。
5. deploy/vps/ 全套部署文件。
6. scripts/acceptance/ 全套验收脚本。
7. scripts/verify_all.sh 结果。
```

---

## 18. 最短部署执行清单

CodeBuddy 实施完成后，部署动作应该变成：

```bash
# 1. 登录 VPS
ssh root@<VPS_IP>

# 2. 安装基础依赖和 Docker
bash deploy/vps/scripts/install-vps.sh

# 3. 克隆项目
cd /opt
git clone <REPO_URL> aegisflow-personal-os-engineering
cd aegisflow-personal-os-engineering

# 4. 配置环境变量
cp deploy/vps/.env.production.example deploy/vps/.env.production
vim deploy/vps/.env.production

# 5. 配置 DNS 后启动
cd deploy/vps
docker compose --env-file .env.production up -d

# 6. 验收
cd /opt/aegisflow-personal-os-engineering
bash scripts/verify_all.sh
```

---

## 19. 参考依据

- Docker 官方 Ubuntu 安装文档：Docker Engine 支持 Ubuntu 22.04/24.04 LTS，并要求先清理冲突包再从官方源安装。
- Caddy 官方文档：Caddy 默认自动 HTTPS，自动获取和续期证书，并将 HTTP 重定向到 HTTPS。
- Gitea 官方 Docker 安装文档：Docker Compose 启动后通过浏览器完成安装向导，适合自托管 Git。
- Quartz 官方文档：Quartz 是把 Markdown 转换成完整网站的静态站点生成器，适合个人笔记、网站、digital garden。
- AstrBot 官方文档：支持 Feishu/Lark 平台；个人微信适配使用二维码登录和长轮询，不需要 Webhook 回调 URL。

