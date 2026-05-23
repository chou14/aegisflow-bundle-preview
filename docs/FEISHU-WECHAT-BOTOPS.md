# AegisFlow 飞书 × 微信 BotOps 远程交互指南

> 目标：通过飞书/微信远程操作 AegisFlow Personal OS，实现知识查询、状态报告、卡片推送、命令路由。  
> 依赖：任务书 §12-§13，`server.js` BotOps API，`runtime/botops/` dry-run 输出。

## 飞书接入

### 1. 飞书开放平台配置

1. 登录 [飞书开放平台](https://open.feishu.cn/)
2. 创建企业自建应用
3. 获取 `App ID`、`App Secret`、`Verification Token`
4. 配置事件订阅回调 URL：`https://${APP_DOMAIN}/api/feishu/card/callback`
5. 添加机器人能力

### 2. 环境变量

```bash
# deploy/vps/.env.production
FEISHU_APP_ID=cli_xxxxxxxx
FEISHU_APP_SECRET=xxxxxxxx
FEISHU_VERIFY_TOKEN=xxxxxxxx
FEISHU_WEBHOOK_URL=https://open.feishu.cn/open-apis/bot/v2/hook/xxxxxxxx
FEISHU_DRY_RUN=true    # 测试阶段必须为 true
```

### 3. 飞书命令

| 命令 | 说明 | dry-run 行为 |
|------|------|-------------|
| `/status` | 系统状态 | 生成状态卡片 → `runtime/botops/` |
| `/kb today` | 今日知识 | 生成卡片 |
| `/kb search <q>` | 搜索知识库 | 生成搜索结果卡片 |
| `/ask <q>` | 提问 | 返回答案卡片 |
| `/backup` | 触发备份 | 记录请求 |
| `/help` | 帮助 | 返回命令列表 |

**dry-run 模式**（默认）：所有卡片写入 `runtime/botops/` 而不真实发送。确认内容正确后设置 `FEISHU_DRY_RUN=false`。

### 4. 卡片交互

飞书卡片支持：
- 按钮交互（详情、翻页、确认）
- Markdown 富文本
- 回调验证（url_verification）

卡片回调端点：`POST /api/feishu/card/callback`

## 微信接入

### 1. AstrBot Bridge

使用 AstrBot 作为微信消息桥接，AegisFlow 通过 HTTP API 与 AstrBot 通信。

### 2. 配置向导

```bash
node scripts/botops/setup-wechat-astrbot.js
```

交互式 8 步向导会引导你配置：
1. AstrBot API 地址
2. AstrBot API Key
3. 消息路由模式
4. 命令白名单
5. 速率限制
6. 错误通知
7. 确认 `auto_reply=false`
8. 生成配置并测试连接

### 3. 环境变量

```bash
# deploy/vps/.env.production
WECHAT_ASTRBOT_API=http://localhost:6180
WECHAT_ASTRBOT_KEY=your_astrbot_key
```

### 4. 安全约束

- **`auto_reply=false`**：AstrBot 只作为消息通道，不做自动回复（§13.4）
- 命令白名单：只有明确配置的命令可通过微信触发
- 速率限制：每分钟最多 N 次请求

## BotOps 命令路由

### API 端点

| 端点 | 方法 | 说明 |
|------|------|------|
| `/api/bot/commands` | GET | 列出支持的命令 |
| `/api/bot/errors` | GET | 查看 Bot 错误日志 |
| `/api/feishu/card/callback` | POST | 飞书卡片事件回调 |
| `/api/feishu/send-card` | POST | 发送飞书卡片 |
| `/api/markdown/file` | GET | Markdown 文件预览 |

### 命令处理流程

```
用户发送消息（飞书/微信）
    ↓
BotOps 命令路由器（server.js）
    ↓
解析命令 → 路由到对应 handler
    ↓
FEISHU_DRY_RUN? ──true──→ 写入 runtime/botops/
    │
    └──false──→ 通过飞书 SDK 真实发送
```

## 故障排查

### 飞书收不到消息

1. 检查 `FEISHU_DRY_RUN` 是否为 `true`
2. 查看 `runtime/botops/` 是否有 dry-run 输出
3. 检查回调 URL 是否可通过 HTTPS 访问
4. 查看日志 `docker compose logs aegisflow`

### 微信无响应

1. 检查 AstrBot 是否运行
2. 检查 `WECHAT_ASTRBOT_API` 地址是否正确
3. 确认 `auto_reply=false`（不做自动回复）
4. 检查命令是否在白名单内

### 卡片生成失败

1. 检查 `FEISHU_APP_ID` / `FEISHU_APP_SECRET` 是否正确
2. 确认飞书应用已发布并启用机器人能力
3. 查看 server 日志中的飞书 API 错误
