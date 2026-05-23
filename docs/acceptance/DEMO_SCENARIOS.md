# Demo Scenarios

## Scenario 1: Full MVP Smoke

```bash
npm ci
npm run validate:personal-os
npm run personal-os:smoke
```

Expected result: the smoke script creates a temporary Personal OS root, ingests a source, generates a lesson, creates a sandbox task, writes back a project report, builds a static site, and creates a backup.

## Scenario 2: Local Web Console

```bash
PORT=4338 AEGISFLOW_BUNDLE_MODE=1 npm start
open http://127.0.0.1:4338
```

Expected result: the Forge Bundle console opens and `/api/personal-os/health` reports `ok=true`.

## Scenario 3: Acceptance Suite

```bash
bash scripts/verify_all.sh
```

Expected result: all deterministic local checks pass and a command log can be attached to `artifacts/acceptance/acceptance-report.md`.

