#!/usr/bin/env node
const { TeamOpsEngine } = require('../../packages/teamops');

function arg(name, fallback = '') {
  const index = process.argv.indexOf(`--${name}`);
  return index >= 0 ? process.argv[index + 1] : fallback;
}

const engine = new TeamOpsEngine({ root: process.cwd() });

try {
  if (process.argv.includes('--ensure-task') || engine.listTasks().length === 0) {
    engine.createTask({
      title: arg('title', 'Product Loop and TeamOps acceptance implementation'),
      owner: arg('owner', 'leader'),
      priority: arg('priority', 'P0'),
      status: arg('status', 'in_progress'),
      acceptance: ['product loop acceptance passed', 'teamops acceptance passed', 'verify_all includes extension checks']
    });
  }
  const result = engine.generateTaskCard({ date: arg('date'), taskId: arg('task-id') });
  console.log(JSON.stringify({ ok: true, ...result }, null, 2));
} catch (error) {
  console.error(error.stack || error.message);
  process.exit(1);
}
