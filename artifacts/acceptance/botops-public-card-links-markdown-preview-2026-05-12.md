# BotOps Public Card Links + Markdown Preview Acceptance

Date: 2026-05-12
Branch: personal-os-engineering
Scope: Telegram/Feishu/Wechat outbox shareability for engineering decomposition cards, single-card public route, and card Markdown preview toggle.

## User Traceability

- TG must receive useful decomposition card information, not only a local Markdown path.
- A single decomposition result must have an openable domain URL.
- Card body must support one-click Markdown preview/source switching.
- Add searchable INTJ-style diagnostics for share/link generation.

## Deterministic Checks

- `apps/worker-botops/outbox-pusher.js` generates `/personal-os/card?path=...` public URLs when `AEGISFLOW_PUBLIC_BASE_URL`, `APP_DOMAIN`, or `BASE_URL` is configured.
- `pushCachedDecomposition` reuses cached decomposition cards and still pushes a public card URL to outbox.
- `server.js` serves `/personal-os/card` through the Personal OS shell.
- `public/personal-os.js` opens the requested card from `path` query param and toggles card body between source and Markdown preview via `AegisFlowMarkdown.render`.
- `scripts/acceptance/verify_botops_queue_worker.sh` asserts completed and cached outbox text include the public card URL.
- `scripts/acceptance/verify_markdown_preview.sh` asserts the route and preview toggle exist.

## Expected Production Result

A Telegram `/repo ...` cached or freshly completed result should include text similar to:

```text
打开卡片：https://easoncode.uk/personal-os/card?path=knowledge%2Fdaily-reading%2Frepo-cards%2F...
```

Opening the URL loads the card page and displays the card modal with `源码` and `预览` controls for the Markdown body.
