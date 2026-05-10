# Outbox Platform Filter Acceptance

- Date: 2026-05-10
- Scope: Keep WeChat outbox delivery from being blocked by undeliverable non-WeChat messages.
- Result: PASS

## Change

- `/api/bot/outbox` now accepts `platform` and `limit` query parameters.
- AstrBot `personal-os-bridge` polls `/api/bot/outbox?platform=wechat&limit=10`.
- Filtering happens before paging, so old `feishu` or `trendshift` messages no longer occupy the first page seen by the WeChat poller.

## Evidence

| Check | Result |
|---|---|
| `node -c server.js` | PASS |
| `python3 -m py_compile integrations/astrbot/personal-os-bridge/main.py` | PASS |
| `python3 -m py_compile /Users/easonchan/Desktop/AstrBot-master/data/plugins/personal-os-bridge/main.py` | PASS |
| `bash scripts/acceptance/verify_astrbot_bridge.sh` | PASS |
| `bash scripts/acceptance/verify_botops_queue_worker.sh` | PASS |
| `npm run validate:personal-os` | PASS |
| `npm run personal-os:smoke` | PASS |
| `bash scripts/verify_all.sh` | PASS, 46/46 steps |

## Boundary Notes

- No sandbox, publish, or main-branch protection was bypassed.
- Existing runtime and TeamOps generated files were left uncommitted.
