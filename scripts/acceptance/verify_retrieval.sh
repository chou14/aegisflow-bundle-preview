#!/usr/bin/env bash
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
cd "$ROOT"

node <<'NODE'
const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { PersonalOsRuntime } = require('./packages/personal-os-runtime');

(async () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'aegisflow-retrieval-'));
  const runtime = new PersonalOsRuntime({ root });
  await runtime.ingestSource({
    title: 'Retrieval Acceptance',
    content: 'Hybrid retrieval should locate wiki notes, lessons, skills, agents, and project reports with traceable local evidence.',
    tags: ['retrieval', 'acceptance']
  });
  const target = runtime.importLearningTarget({ title: 'Retrieval', days: 2 });
  runtime.generateLesson({ targetId: target.id, day: 1 });
  const search = runtime.search({ query: 'hybrid retrieval traceable', scope: ['wiki', 'learning'], explain: true, limit: 5 });
  assert.ok(search.results.length > 0, 'search should return results');
  assert.ok(search.trace, 'search explain trace missing');
  const bundle = runtime.contextBundle({ query: 'retrieval', limit: 3 });
  assert.ok(bundle.searchResults.length > 0, 'context bundle search results missing');
  assert.ok(fs.existsSync(path.join(root, 'data/personal-os/index/search-index.json')), 'search index missing');
  console.log(JSON.stringify({ ok: true, root, results: search.results.length, bundle: bundle.searchResults.length }, null, 2));
})().catch((error) => {
  console.error(error);
  process.exit(1);
});
NODE

