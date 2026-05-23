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
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'aegisflow-knowledge-'));
  const runtime = new PersonalOsRuntime({ root });
  const result = await runtime.ingestSource({
    title: 'Feedback Acceptance Note',
    content: '<html><title>Feedback Acceptance Note</title><body><p>A durable feedback loop records raw evidence, extracts claims, writes private Markdown, and indexes the result for retrieval.</p><p>The Personal OS should keep publish false until a human explicitly reviews the page.</p></body></html>',
    tags: ['acceptance', 'feedback']
  });
  const rawPath = path.join(root, result.source.storage_path);
  const wikiPath = path.join(root, result.wiki.path);
  const claimsPath = path.join(root, result.wiki.claimsPath);
  assert.ok(fs.existsSync(rawPath), 'raw snapshot missing');
  assert.ok(fs.existsSync(wikiPath), 'wiki page missing');
  assert.ok(fs.existsSync(claimsPath), 'claims file missing');
  const wiki = fs.readFileSync(wikiPath, 'utf8');
  const claims = JSON.parse(fs.readFileSync(claimsPath, 'utf8'));
  assert.match(wiki, /publish: false/, 'wiki must default to publish=false');
  assert.ok(claims.length > 0, 'claims should not be empty');
  const openviking = JSON.parse(fs.readFileSync(path.join(root, 'data/personal-os/openviking/resources.json'), 'utf8'));
  assert.ok(openviking.resources.some((item) => item.path === result.wiki.path), 'OpenViking adapter did not receive wiki resource');
  const search = runtime.search({ query: 'durable feedback', scope: ['wiki'], explain: true });
  assert.ok(search.results.length > 0, 'search did not find ingested wiki');
  console.log(JSON.stringify({ ok: true, root, raw: result.source.storage_path, wiki: result.wiki.path, claims: claims.length }, null, 2));
})().catch((error) => {
  console.error(error);
  process.exit(1);
});
NODE

