# BotOps Telegram Platform Normalization Acceptance

- Date: 2026-05-11T14:49:15Z
- Scope: Telegram inbound routing, command parsing, and outbox platform normalization
- Result: PASS

## Change Trace

- `integrations/astrbot/personal-os-bridge/main.py`
  - Normalizes AstrBot `PlatformMetadata(name='telegram', ...)` values to `telegram` before routing.
  - Routes Telegram plain chat messages without links to `/api/bot/chat` instead of inbox fallback.
  - Canonicalizes `/repo@BotName <url>` to `/repo <url>` before forwarding commands.
- `apps/worker-botops/message-extractor.js`
  - Accepts Telegram bot username command suffixes and stores canonical slash command text.
- `server.js`
  - Normalizes bot platform input before writing inbox-triggered outbox messages and chat replies.
  - Prevents `platformmetadata(...)` strings from being persisted as outbox platform keys.
- `scripts/acceptance/verify_astrbot_bridge.sh`
  - Checks Telegram platform metadata normalization and bot-suffixed slash command parsing.
- `scripts/acceptance/verify_bot_commands.sh`
  - Checks `/repo@KnowledgeShareBot` routing and Telegram metadata-style chat acceptance.
- `docs/acceptance/ACCEPTANCE_MATRIX.md`
  - Updates B0.4 and B0.11 to make this behavior part of acceptance.

## Commands

| Command | Result |
|---|---|
| `python3 -m py_compile integrations/astrbot/personal-os-bridge/main.py` | PASS |
| `bash scripts/acceptance/verify_astrbot_bridge.sh` | PASS, 10/10 |
| `bash scripts/acceptance/verify_bot_commands.sh` | PASS, 5/5 |
| `npm run validate:personal-os` | PASS |
| `npm run personal-os:smoke` | PASS |
| `bash scripts/verify_all.sh` | PASS, 46/46 |

## Remote Verification

- Deployed the updated AstrBot bridge to the remote plugin path.
- Deployed the updated command extractor to the remote AegisFlow workspace.
- Restarted remote `astrbot` and `aegisflow` containers.
- Confirmed AstrBot registered `outbox_platforms=wechat,feishu,telegram`.
- Confirmed `/api/bot/outbox?platform=telegram` is reachable and has no pending undelivered messages after cleanup.

## Security Boundaries

- No sandbox bypass was added.
- No publish path was changed.
- No main-branch push automation was added.
- No host secret path or credential material was committed.
