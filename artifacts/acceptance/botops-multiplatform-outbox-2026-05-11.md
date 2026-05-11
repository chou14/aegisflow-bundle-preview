# BotOps Multiplatform Outbox Acceptance

- Date: 2026-05-11
- Scope: AstrBot Personal OS bridge outbox delivery
- Result: PASS

## Change Trace

- `integrations/astrbot/personal-os-bridge/main.py`
  - Adds configurable `outbox_platforms`.
  - Matches `wechat/weixin`, `feishu/lark`, and `telegram/tg` adapter names.
  - Acks `/api/bot/outbox/delivered` only after a positive send result.
  - Uses the Weixin OC adapter's bool-returning `_send_to_session` path for text sends to avoid marking `ret=-2` failures as delivered.
- `integrations/astrbot/personal-os-bridge/config.example.yaml`
  - Documents `wechat`, `feishu`, and `telegram` outbox polling.
- `scripts/acceptance/verify_astrbot_bridge.sh`
  - Checks configurable platform polling, platform matching, and positive-result ack behavior.
- `docs/acceptance/ACCEPTANCE_MATRIX.md`
  - Updates B0.11 to require configurable `wechat/feishu/telegram` outbox polling.

## Commands

| Command | Result |
|---|---|
| `python3 -m py_compile integrations/astrbot/personal-os-bridge/main.py` | PASS |
| `bash scripts/acceptance/verify_astrbot_bridge.sh` | PASS, 8/8 |
| `npm run validate:personal-os` | PASS |
| `npm run personal-os:smoke` | PASS |
| `bash scripts/verify_all.sh` | PASS, 46/46 |

## Security Boundaries

- No sandbox bypass was added.
- No publish path was changed.
- No main-branch push automation was added.
- No host secret path or credential material was read or committed.
