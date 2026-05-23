#!/usr/bin/env bash
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
cd "$ROOT"

node scripts/publish/build-public-site.js

if [ "${PUBLISH_GH_PAGES_CONFIRMED:-0}" != "1" ]; then
  echo "deploy-github-pages-mirror: build finished, mirror push requires PUBLISH_GH_PAGES_CONFIRMED=1"
  exit 0
fi

if [ -z "${PUBLISH_GH_PAGES_WORKTREE:-}" ]; then
  echo "deploy-github-pages-mirror: PUBLISH_GH_PAGES_WORKTREE is required" >&2
  exit 2
fi

mkdir -p "$PUBLISH_GH_PAGES_WORKTREE"
rsync -av --delete public-site/dist/ "$PUBLISH_GH_PAGES_WORKTREE"/
