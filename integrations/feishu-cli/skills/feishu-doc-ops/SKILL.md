# Feishu Doc Ops

Use this skill when an agent needs to read, create, or update an allowlisted Feishu document through `lark-cli`.

Workflow:

1. Confirm the document token is in `FEISHU_DOC_ALLOWLIST`.
2. Use scripts in this skill instead of calling `lark-cli` directly.
3. Store retrieved context under `runtime/context/feishu-cli/`.
4. Do not write to `knowledge/` directly.
5. Keep `AEGISFLOW_FEISHU_CLI_DRY_RUN=1` until a human explicitly approves real writes.

Scripts:

- `scripts/read-doc.sh <doc_token>`
- `scripts/create-doc.sh <title>`
- `scripts/write-doc.sh <doc_token> <markdown_file>`
