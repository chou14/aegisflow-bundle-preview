# 飞书输入驱动持续辩论

Forge Bundle 现在支持飞书事件回调作为输入入口：

```text
POST /api/feishu/events
```

当前实现没有使用 AstrBot，也没有把官方飞书 CLI 作为常驻运行依赖。
它是 Forge 自带的 HTTP 入口，按飞书开放平台事件回调格式接收消息，并用已有的飞书机器人 webhook 做出站通知。

它会把飞书消息转成工作台输入，并默认用哨兵模式持续推进，直到满足：

- 80% 非 lead agent 同意
- lead 也同意
- 当前需求被判断为高度完善、无需继续修改

## 配置

在 `config/providers.local.json` 里打开：

```json
{
  "feishu": {
    "inboundEnabled": true,
    "verificationToken": "飞书事件订阅里的 Verification Token",
    "autoRun": true,
    "defaultConsensusThreshold": 4.2,
    "defaultTargetAgent": "all"
  }
}
```

## AstrBot / 官方 CLI / 外接壳

当前路线：

- 入站：Forge 原生 `POST /api/feishu/events`
- 出站：飞书自定义机器人 webhook
- 运行：Node/Express 内置状态机，复用现有 sentinel 多 agent 流程

可选外接壳路线：

- 官方飞书 SDK / CLI 负责鉴权、订阅事件、收发复杂卡片
- AstrBot 作为单独机器人壳负责群聊入口
- 外部壳统一转发到 Forge 的 `/api/feishu/events`

推荐先保持 Forge 原生 HTTP 入口，因为它依赖最少、部署链路最短；当需要复杂卡片、文件读取、飞书云文档读取或多租户鉴权时，再把官方飞书 SDK / CLI 作为 sidecar 接入。

```mermaid
flowchart LR
  Feishu[飞书开放平台] --> Native[Forge /api/feishu/events]
  Feishu -.可选.-> Cli[官方 SDK/CLI sidecar]
  AstrBot[AstrBot 可选机器人壳] -.可选.-> Native
  Cli -.转发标准事件.-> Native
  Native --> Debate[Sentinel 多 agent 辩论]
```

如果需要把 Forge 事件发回飞书群，也可以继续使用已有出站机器人：

```json
{
  "feishu": {
    "enabled": true,
    "webhookUrl": "https://open.feishu.cn/open-apis/bot/v2/hook/..."
  }
}
```

## 飞书事件订阅

本地开发通常需要先把服务暴露成公网 HTTPS，例如用反向代理或内网穿透：

```text
https://你的域名/api/feishu/events
```

飞书 URL verification 会发送 `challenge`，服务端会直接返回：

```json
{
  "challenge": "..."
}
```

## 消息行为

### 新建持续辩论

飞书发送任意 PRD 文本：

```text
做一个每日阅读助手：每天抓取 Claude/OpenAI/LinuxDo/GitHub 热点，生成 DAG 知识卡，并提醒我费曼复述。
```

Forge 会：

- 创建一个 `sourceType=feishu` 的项目
- 把原文写入 `prd.md`
- 创建哨兵模式会话
- 自动跑到 80% agent + lead 共识收口

### 追加到已有会话

消息里带上会话 id：

```text
#session:xxxxxxxx-xxxx-xxxx-xxxx-xxxxxxxxxxxx
补充：PRD 里必须加入飞书卡片推送和失败重试策略。
```

Forge 会把这段内容作为下一轮 intervention 注入，并继续自动辩论到收口。

## 运行链路

```mermaid
sequenceDiagram
  participant F as 飞书消息
  participant API as /api/feishu/events
  participant P as Feishu Project
  participant S as Sentinel Session
  participant A as Agents
  F->>API: PRD 文本或 #session 补充
  API->>P: 写入 prd.md 和 meta
  API->>S: 创建/更新哨兵会话
  S->>A: 自动多轮辩论
  A-->>S: 共识分、分歧分、收口票
  S-->>F: 出站 webhook 通知关键事件
```
