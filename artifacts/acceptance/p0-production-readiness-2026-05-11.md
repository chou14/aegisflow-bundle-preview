# P0 Production Readiness Acceptance

- Date: 2026-05-11T15:05:15Z
- Scope: VPS deploy validation, env template, standard directories, KB/Feishu compatibility endpoints, backup guardrails
- Result: PASS

## Change Trace

- `deploy/vps/.env.production.example`
  - Adds placeholder-only production env template for domains, LLM, publish gates, Feishu, and WeChat/AstrBot.
- `deploy/vps/docker-compose.yml`
  - Makes local compose syntax validation independent of a real production secret env file.
- `deploy/vps/scripts/backup.sh`
  - Keeps production secret env out of backups while retaining `.env.production.example`.
  - Documents the expected `aegisflow-YYYYMMDD-HHmm` backup naming format.
- `server.js`
  - Adds GET-compatible `/api/kb/query` and `/api/kb/ask`.
  - Keeps `/api/kb/card/demo` deterministic for acceptance probes.
  - Adds GET-compatible `/api/feishu/send-card` discovery endpoint while POST remains the send path.
- `knowledge/index/.gitkeep`, `runtime/{errors,jobs,publish,backups}/.gitkeep`
  - Tracks required standard directories without committing runtime payloads.
- `docs/acceptance/ACCEPTANCE_MATRIX.md`
  - Adds Production Readiness P0 acceptance rows.

## Commands

| Command | Result |
|---|---|
| `docker compose -f deploy/vps/docker-compose.yml config -q` | PASS |
| `bash scripts/acceptance/verify_vps_deploy_files.sh .` | PASS |
| `bash scripts/acceptance/verify_env_example.sh` | PASS |
| `bash scripts/acceptance/verify_directory_standard.sh` | PASS |
| `bash scripts/acceptance/verify_backup_restore.sh` | PASS |
| `BASE_URL=http://localhost:4340 bash scripts/acceptance/verify_kb_query.sh` | PASS |
| `BASE_URL=http://localhost:4340 bash scripts/acceptance/verify_feishu_config.sh` | PASS |
| `BASE_URL=http://localhost:4340 npm run validate:personal-os` | PASS |
| `BASE_URL=http://localhost:4340 npm run personal-os:smoke` | PASS |
| `BASE_URL=http://localhost:4340 bash scripts/verify_all.sh` | PASS, 54/54 |

## Security Boundaries

- No production secret env file was committed.
- No publish path was relaxed.
- No main-branch push automation was added.
- Backup scope excludes production secrets and keeps restore confirmation.
