# Feishu Sidecar Plan

P0 keeps Feishu inside the existing Forge HTTP boundary:

- Inbound: `POST /api/feishu/events`
- Commands: `/team`, `/me`, `/learn`, `/ingest`, `/repo`
- Outbound: dry-run cards in `runtime/feishu-dryrun`
- External send: disabled unless `FEISHU_WEBHOOK_URL` is explicitly configured

The sidecar remains optional and is only for richer Feishu platform work:

- official-sdk: token refresh, card callbacks, multi-tenant auth
- card-callback: interactive button callbacks
- doc-reader: authorized Feishu Docs ingestion
- multi-group-auth: group-level allowlists and routing

No P0 workflow depends on the sidecar. Missing webhook or SDK credentials must keep dry-run successful.
