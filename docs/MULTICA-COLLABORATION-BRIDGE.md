# AegisFlow + Multica Collaboration Bridge

This bridge implements the phased collaboration model from `docs/团队协作ide.md` and the current product decision:

- P0: run AegisFlow and Multica side by side. Multica owns agent execution; AegisFlow owns knowledge, acceptance, and the business entry.
- P1: create Multica issues from AegisFlow with traceable handoff records.
- P2: write Multica completion evidence back to `artifacts/acceptance` and the Personal OS dashboard.
- P3: keep publish and production deploy under human approval. Agents must not push `main` or deploy production directly.

## Local Status

```bash
node scripts/multica-bridge/status.js
```

The bridge defaults to dry-run mode unless `AEGISFLOW_MULTICA_DRY_RUN=0` is set. This lets local acceptance prove the contract without requiring an authenticated Multica workspace.

For the local two-repo setup, point the bridge at the sibling repos explicitly:

```bash
export MULTICA_REPO_PATH=/Users/easonchan/Desktop/multica
export AEGISFLOW_PERSONAL_OS_PATH=/Users/easonchan/Desktop/aegisflow-personal-os-engineering
```

## Create A Multica Issue

```bash
node scripts/multica-bridge/create-issue.js \
  --title "Implement Personal OS task" \
  --prompt-file docs/团队协作ide.md \
  --acceptance="npm run validate:personal-os" \
  --acceptance="npm run personal-os:smoke" \
  --acceptance="bash scripts/verify_all.sh"
```

Live mode uses the local Multica CLI:

```bash
AEGISFLOW_MULTICA_DRY_RUN=0 node scripts/multica-bridge/create-issue.js --live --title "..." --prompt "..."
```

## Record Completion

```bash
node scripts/multica-bridge/record-completion.js <<'JSON'
{
  "traceId": "af-multica-example",
  "issueId": "MUL-123",
  "status": "done",
  "summary": "Agent finished the implementation and attached evidence.",
  "acceptance": [
    { "command": "npm run validate:personal-os", "passed": true }
  ],
  "artifacts": [
    { "label": "Acceptance report", "path": "artifacts/acceptance/example.md" }
  ]
}
JSON
```

The same writeback is available at:

```text
POST /api/personal-os/multica/bridge/completion
```
