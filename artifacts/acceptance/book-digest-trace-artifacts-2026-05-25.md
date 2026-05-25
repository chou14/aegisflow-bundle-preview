# Book Digest Trace And Artifacts Acceptance

Date: 2026-05-25

## Scope

- Make SpineDigest book runs traceable by `traceId`.
- Surface complete artifact paths from the result API and Personal OS book detail UI.
- Keep the simple extraction path available, while defaulting new uploads to the SpineDigest path.

## Acceptance Links

- Matrix: `docs/acceptance/ACCEPTANCE_MATRIX.md` P.BD3 and P.BD9.
- Target script: `bash scripts/acceptance/verify_book_digest.sh`.
- Required suite: `npm run validate:personal-os`, `npm run personal-os:smoke`, `bash scripts/verify_all.sh`.

## Expected Evidence

- `/api/book-digest/start` returns `traceId` and `diagnosticId`.
- `/api/personal-os/books/upload/chunk` echoes the caller trace and writes chunk diagnostics with `traceId`.
- `/api/book-digest/progress/:id` returns `phase`, `message`, `traceId`, and artifacts after completion.
- `/api/book-digest/result/:id` returns `artifacts.upload/text/sdpub/mermaid/curriculumDag/feynmanCards`.
- `/api/book-digest/artifact?path=...` dereferences upload, text, sdpub, mermaid, curriculum DAG, and feynman card paths.
- `/api/personal-os/ingest-trace?clientTraceId=...` includes Book Digest entries.
- `codex exec` independent read-only review: `artifacts/acceptance/codex-exec-book-digest-check-2026-05-25.md`.
