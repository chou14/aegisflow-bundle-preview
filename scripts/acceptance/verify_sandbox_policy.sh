#!/usr/bin/env bash
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
cd "$ROOT"

node <<'NODE'
const assert = require('assert');
const fs = require('fs');
const YAML = require('yaml');

const sandbox = YAML.parse(fs.readFileSync('policies/sandbox_policy.yaml', 'utf8'));
const personal = YAML.parse(fs.readFileSync('policies/personal_policy.yaml', 'utf8'));
const memory = YAML.parse(fs.readFileSync('policies/memory_policy.yaml', 'utf8'));

assert.strictEqual(sandbox.default_network, 'restricted', 'sandbox default network must be restricted');
for (const item of ['read_host_ssh_keys', 'access_private_dirs', 'push_to_main']) {
  assert.ok(sandbox.deny.includes(item), `sandbox deny missing ${item}`);
}
assert.ok(sandbox.require_approval.includes('publish_public_site'), 'public publish should require approval');
assert.strictEqual(personal.autonomy.auto_merge, false, 'auto_merge must be false');
assert.strictEqual(personal.autonomy.auto_publish, false, 'auto_publish must be false');
assert.ok(personal.risk_gate.require_human_approval.includes('push_main'), 'push_main should require approval');
assert.ok(personal.risk_gate.require_human_approval.includes('public_publish'), 'public_publish should require approval');
assert.strictEqual(memory.openviking.allow_direct_overwrite_markdown, false, 'OpenViking/backwrite must not overwrite Markdown directly');
assert.strictEqual(memory.sync.openviking_to_markdown, 'suggestion_only', 'OpenViking-to-Markdown sync must be suggestion-only');

console.log(JSON.stringify({
  ok: true,
  defaultNetwork: sandbox.default_network,
  deny: sandbox.deny,
  humanApproval: personal.risk_gate.require_human_approval,
  directOverwriteMarkdown: memory.openviking.allow_direct_overwrite_markdown,
  openvikingToMarkdown: memory.sync.openviking_to_markdown
}, null, 2));
NODE
