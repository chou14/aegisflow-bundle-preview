# AegisFlow RackNerd VPS 部署指南

> 目标：在 RackNerd Ubuntu VPS 上常驻部署 AegisFlow Personal OS Engineering。  
> 依赖：任务书 §7-§9，部署目录 `deploy/vps/`。

## 前置条件

- Ubuntu 24.04 LTS（或 22.04 LTS）
- 已解析的域名（至少 2 个 A 记录指向 VPS IP）：`APP_DOMAIN`、`BLOG_DOMAIN`
- 80/443 端口未被占用
- 有 root 或 sudo 权限

## 快速部署

```bash
# 1. 克隆仓库
git clone https://github.com/your-org/aegisflow-personal-os-engineering.git /opt/aegisflow-personal-os-engineering
cd /opt/aegisflow-personal-os-engineering

# 2. 运行一键安装脚本
sudo bash deploy/vps/scripts/install-vps.sh

# 3. 配置环境变量
cp deploy/vps/.env.production.example deploy/vps/.env.production
nano deploy/vps/.env.production
# 必须填写:
#   APP_DOMAIN, BLOG_DOMAIN, GIT_DOMAIN
#   AEGISFLOW_LLM_ENDPOINT, AEGISFLOW_LLM_KEY
#   飞书: FEISHU_APP_ID, FEISHU_APP_SECRET, FEISHU_VERIFY_TOKEN
#   微信: WECHAT_ASTRBOT_API, WECHAT_ASTRBOT_KEY

# 4. 启动所有服务
sudo bash deploy/vps/scripts/deploy.sh
```

## 服务架构

| 服务 | 端口(内部) | 域名 | 说明 |
|------|----------|------|------|
| aegisflow | 3000 | $APP_DOMAIN | Personal OS 主应用 |
| scheduler | — | — | 每日定时任务 |
| caddy | 80/443 | 全域名 | HTTPS 反向代理 |
| kroki | 8000 | — | Mermaid/PlantUML 渲染 |
| gitea | 3001 | $GIT_DOMAIN | Git 仓库托管 |

## 目录结构

```
/opt/aegisflow-personal-os-engineering/
├── deploy/vps/
│   ├── docker-compose.yml       # 5 服务编排
│   ├── Caddyfile                # 三子域名路由
│   ├── .env.production.example  # 环境变量模板（43 变量）
│   ├── .env.production          # 实际配置（不入库）
│   ├── scripts/
│   │   ├── install-vps.sh       # 一键安装
│   │   ├── deploy.sh            # 部署启动
│   │   ├── backup.sh            # §15 备份
│   │   ├── restore.sh           # §15 恢复
│   │   ├── healthcheck.sh       # 健康检查
│   │   └── setup-domain.sh      # 域名配置
│   └── systemd/
│       ├── aegisflow.service
│       ├── aegisflow-scheduler.service
│       └── aegisflow-scheduler.timer
├── runtime/
│   ├── backups/                 # §15.2 备份输出
│   ├── logs/
│   ├── errors/
│   ├── jobs/
│   ├── botops/                  # 飞书 dry-run 输出
│   └── publish/
└── knowledge/                   # 知识库内容
```

## 日常运维

### 查看状态

```bash
docker compose -f deploy/vps/docker-compose.yml ps
curl http://localhost:3000/healthz
```

### 查看日志

```bash
docker compose -f deploy/vps/docker-compose.yml logs -f --tail=100 aegisflow
```

### 手动备份

```bash
bash deploy/vps/scripts/backup.sh
# 输出: runtime/backups/aegisflow-YYYYMMDD-HHmm.tar.gz + .sha256
```

### 恢复备份

```bash
bash deploy/vps/scripts/restore.sh runtime/backups/aegisflow-20260510-2300.tar.gz
```

### 更新部署

```bash
cd /opt/aegisflow-personal-os-engineering
git pull
docker compose -f deploy/vps/docker-compose.yml up -d --build aegisflow
```

## 安全注意事项

- `.env.production` 不得入库（含 LLM key、飞书 secret）
- `FEISHU_DRY_RUN=true` 默认不真实发送（§12.1）
- `WECHAT_ASTRBOT` 默认 `auto_reply=false`（§13.4）
- Gitea 禁止开放注册（§9.1）
- publish gate 默认 `publish:false`（§10.1）
