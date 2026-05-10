# BotOps Outbox Watchdog Acceptance — 2026-05-10

## Scope

- 微信手动 repo 队列优先处理。
- 手动 repo 使用快速模型链：`deepseek-v4-flash,glm-5.1,glm-5`。
- 批量/GitTrend 队列使用默认模型链：`glm-5.1,deepseek-v4-flash,glm-5`。
- 已完成拆解结果缺失 outbox 摘要时，由 watchdog 补发。
- Mermaid 图片发送卡死时，降级为文本链接，不阻塞后续消息。

## Validation

- `node -c apps/worker-botops/queue-worker.js`
- `node -c apps/worker-botops/outbox-pusher.js`
- `node -c packages/model-router/provider-resolver.js`
- `node -c scripts/scheduler/run-once.js`
- `node -c server.js`
- `python3 -m py_compile integrations/astrbot/personal-os-bridge/main.py /Users/easonchan/Desktop/AstrBot-master/data/plugins/personal-os-bridge/main.py`
- `bash scripts/acceptance/verify_botops_queue_worker.sh`
- `bash scripts/acceptance/verify_astrbot_bridge.sh`
- `npm run validate:personal-os`
- `npm run personal-os:smoke`
- `bash scripts/verify_all.sh` → `46/46 steps passed`

## Result

PASS. No sandbox, publish, or main-branch guardrails were bypassed.
