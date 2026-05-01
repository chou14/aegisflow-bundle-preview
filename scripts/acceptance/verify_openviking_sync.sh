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
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'aegisflow-openviking-'));
  const runtime = new PersonalOsRuntime({ root });
  await runtime.ingestSource({
    title: 'OpenViking Adapter Acceptance',
    content: 'The local OpenViking adapter should expose Markdown resources without overwriting the Markdown source of truth.'
  });
  const payload = runtime.syncOpenViking();
  assert.strictEqual(payload.adapter, 'openviking-local-json', 'unexpected OpenViking adapter');
  assert.ok(payload.resources.length > 0, 'OpenViking resources missing');
  const resourcesPath = path.join(root, 'data/personal-os/openviking/resources.json');
  assert.ok(fs.existsSync(resourcesPath), 'OpenViking resources file missing');
  console.log(JSON.stringify({ ok: true, root, adapter: payload.adapter, resources: payload.resources.length }, null, 2));
})().catch((error) => {
  console.error(error);
  process.exit(1);
});
NODE
