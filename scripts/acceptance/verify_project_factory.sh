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

const root = fs.mkdtempSync(path.join(os.tmpdir(), 'aegisflow-factory-'));
const runtime = new PersonalOsRuntime({ root });
const task = runtime.createTask({
  title: 'Feedback Practice MVP',
  goal: 'Create a tiny sandbox artifact that explains a feedback loop.',
  task_type: 'create_project',
  constraints: { network_allowlist: [] }
});
assert.ok(task.id, 'task id missing');
for (const roleName of ['lead', 'implementer', 'reviewer']) {
  assert.ok(task.roles.some((role) => role.role === roleName), `${roleName} role missing`);
}

const paused = runtime.taskAction(task.id, 'pause', { reason: 'acceptance human gate' });
assert.strictEqual(paused.status, 'awaiting-human', 'pause should enter awaiting-human');
runtime.taskAction(task.id, 'resume', { note: 'acceptance resume' });
const finished = runtime.runTask(task.id);
assert.strictEqual(finished.status, 'completed', 'sandbox task should complete');
assert.ok(finished.workspace, 'workspace path missing');
const workspace = path.join(root, finished.workspace);
assert.ok(fs.existsSync(workspace), 'workspace missing');
const report = JSON.parse(fs.readFileSync(path.join(workspace, 'test-report.json'), 'utf8'));
assert.strictEqual(report.passed, true, 'sandbox test should pass');
const page = runtime.writeProjectReportBack(task.id);
assert.ok(fs.existsSync(path.join(root, page.path)), 'project report writeback missing');
const site = runtime.buildStaticSite();
assert.ok(fs.existsSync(path.join(root, site.sitePath)), 'static site missing');
console.log(JSON.stringify({ ok: true, root, task: finished.id, workspace: finished.workspace, report: page.path, site: site.sitePath }, null, 2));
NODE
