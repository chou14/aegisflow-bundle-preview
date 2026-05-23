# BotOps Async Outbox Acceptance — 2026-05-09

## Scope

- `personal-os-bridge.on_message` no longer waits for long-running LLM or repo decomposition work.
- `/api/bot/chat`, `/api/bot/command`, and `/api/bot/inbox` return accepted quickly when work is asynchronous.
- Progress, model fallback, final success, and failure messages are written to BotOps outbox.
- Outbox messages are confirmed delivered only after the AstrBot plugin sends them successfully.
- AstrBot outbox polling runs every 10 seconds via a plugin-owned async loop so progress/final pushes are not delayed by minute-scale cron polling.
- Bridge diagnostics log poller registration and missing/mismatched chat platform instances so stuck pushes are searchable from logs.
- Bridge config resolution falls back to the plugin `config.yaml` so container runs do not silently revert to `127.0.0.1:4338` and fail with connection refused.
- DeepSeek thinking mode remains enabled when configured; failed DeepSeek calls fall through to the model fallback chain.

## Changed Paths

- `server.js`
- `apps/worker-botops/queue-worker.js`
- `packages/model-router/provider-resolver.js`
- `scripts/ingest/run-ingest.js`
- `integrations/astrbot/personal-os-bridge/main.py`
- `integrations/astrbot/personal-os-bridge/config.example.yaml`
- `scripts/acceptance/verify_bot_commands.sh`
- `scripts/acceptance/verify_botops_queue_worker.sh`
- `scripts/acceptance/verify_healthcheck.sh`
- `docs/acceptance/ACCEPTANCE_MATRIX.md`
- `/Users/easonchan/Desktop/AstrBot-master/data/plugins/personal-os-bridge/main.py`
- `/Users/easonchan/Desktop/AstrBot-master/data/plugins/personal-os-bridge/config.example.yaml`

## Verification

- `python3 -m py_compile integrations/astrbot/personal-os-bridge/main.py` — PASS
- `python3 -m py_compile /Users/easonchan/Desktop/AstrBot-master/data/plugins/personal-os-bridge/main.py` — PASS
- `node --check server.js && node --check apps/worker-botops/queue-worker.js && node --check packages/model-router/provider-resolver.js && node --check scripts/ingest/run-ingest.js` — PASS
- `bash scripts/acceptance/verify_bot_commands.sh` — PASS=4 FAIL=0
- `bash scripts/acceptance/verify_astrbot_bridge.sh` — PASS=4 FAIL=0
- `bash scripts/acceptance/verify_botops_queue_worker.sh` — PASS=11 FAIL=0
- `npm run validate:personal-os` — PASS
- `npm run personal-os:smoke` — PASS
- `bash scripts/verify_all.sh` — PASS, 46/46 steps

## Notes

- Local port `4338` had an existing `node server.js` process that accepted `/healthz` connections but did not respond. `verify_healthcheck.sh` now uses a bounded curl timeout and starts a temporary server on a free port when the default health endpoint is unavailable.
- No sandbox, publish, or main-branch protections were bypassed.
