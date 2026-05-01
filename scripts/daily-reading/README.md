# Daily Reading

Phase 1 daily reading runner collects configured sources, writes Markdown knowledge cards with Mermaid DAGs, creates a daily summary, and optionally pushes a Feishu webhook card.

## Run

```bash
node scripts/daily-reading/run-daily-reading.js --dry-run-feishu
```

Use a custom source file:

```bash
node scripts/daily-reading/run-daily-reading.js --sources scripts/daily-reading/sources.example.json
```

## Feishu

The runner reuses `config/providers.local.json`:

```json
{
  "feishu": {
    "enabled": true,
    "webhookUrl": "https://open.feishu.cn/open-apis/bot/v2/hook/...",
    "inboundEnabled": true,
    "verificationToken": "...",
    "autoRun": true
  }
}
```

For acceptance or local tests, pass `--dry-run-feishu` so the payload is built but not sent.

## Scheduling

Use `cron` or `launchd` for Phase 1. Example cron:

```cron
0 9 * * * cd /path/to/aegisflow-personal-os-engineering && /usr/local/bin/node scripts/daily-reading/run-daily-reading.js
```

