# GitTrend Queue Timeout Acceptance

- Date: 2026-05-10
- Scope: Scheduler handoff from TrendShift/GitTrend queue into BotOps queue worker.
- Result: PASS

## Change

- `BOTOPS_SCHEDULER_QUEUE_TIMEOUT_MS` default changed from 30 minutes to 60 minutes.
- `BOTOPS_SCHEDULER_QUEUE_MAX_ITEMS` remains 3.
- The regular BotOps scheduler interval remains 5 minutes, so after a run finishes the next scheduler tick can pick up more queued work.

## Evidence

| Check | Result |
|---|---|
| `node -c scripts/scheduler/run-once.js` | PASS |
| `bash scripts/acceptance/verify_scheduler.sh` | PASS |
| `npm run validate:personal-os` | PASS |
| `npm run personal-os:smoke` | PASS |
| `bash scripts/verify_all.sh` | PASS, 46/46 steps |

## Boundary Notes

- No sandbox, publish, or main-branch protection was bypassed.
- Existing runtime and TeamOps generated files were left uncommitted.
