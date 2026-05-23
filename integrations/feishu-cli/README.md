# Feishu CLI Sidecar

This sidecar is for Codex/Claude/Cursor style agents that need controlled Feishu document operations.

Rules:

- Use allowlisted document tokens only.
- Write downloaded context to `runtime/context/feishu-cli/`.
- Do not write formal knowledge base files directly.
- Keep outbound operations in dry-run unless the operator explicitly enables them.
