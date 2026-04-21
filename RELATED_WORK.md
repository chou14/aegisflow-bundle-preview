# Related Work and Third-Party Components

This repository includes original AegisFlow Forge Bundle material plus
third-party source trees, bridge notes, and integration runbooks.

The root `AegisFlow Internal Use License v1.1` applies only to original
material in this repository. Third-party projects remain governed by their own
licenses, notices, and upstream terms.

## Included Third-Party Source Trees

| Path | Upstream / Project | Observed license in local copy | Role in this bundle |
|---|---|---|---|
| `vendor/aionui-source` | AionUi | `Apache-2.0` in `package.json`; Apache License text in `LICENSE` | UI / Electron / workbench reference source tree |
| `vendor/claude-mem-source` | claude-mem | `AGPL-3.0` in `package.json`; AGPL-3.0 text in `LICENSE` | memory compression, corpus, knowledge-agent fallback, worker / sidecar reference |
| `vendor/generic-agent-source` | GenericAgent | MIT license text in `LICENSE` | agent scheduling and messaging reference |
| `vendor/hermes-source` | Hermes Agent | `MIT` in `package.json` and `pyproject.toml`; MIT license text in `LICENSE` | Hermes gateway, tools, skills, and agent runtime reference |

## Bridge and Runbook Directories

| Path | Status |
|---|---|
| `vendor/aionui-modkit` | AegisFlow-owned bridge and adaptation scaffold for AionUi |
| `vendor/claude-mem-bridge` | AegisFlow-owned bridge notes and scripts for claude-mem integration |
| `vendor/generic-agent-bridge` | AegisFlow-owned bridge notes for GenericAgent |
| `vendor/hermes-runbook` | AegisFlow-owned runbook for using Hermes source as a sidecar / gateway |
| `vendor/cherry-studio` | Placeholder README only; not Cherry Studio source code |

## Boundary Rules

- Keep third-party source trees in separate directories.
- Keep upstream `LICENSE`, `NOTICE`, copyright, attribution, and source
  references intact.
- Do not describe third-party source as being relicensed under the root
  AegisFlow license.
- Do not describe sidecars as a single unified proprietary codebase unless that
  conclusion has been reviewed separately.
- If third-party code is modified, add clear modification notes near the
  affected third-party tree before public release.

## AGPL Note

`vendor/claude-mem-source` is identified locally as `AGPL-3.0`.

If you distribute modified AGPL code, or run modified AGPL code as a network
service for users, AGPL obligations may require corresponding source access for
that AGPL-covered program and its derivative work. Keep claude-mem as a clearly
separate upstream source tree or sidecar unless you have reviewed the combined
work implications.

This file is only a project boundary note. It is not legal advice and does not
replace the upstream license texts.
