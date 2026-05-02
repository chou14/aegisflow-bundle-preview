#!/usr/bin/env node
const { TeamOpsEngine } = require('../../packages/teamops');

function arg(name, fallback = '') {
  const index = process.argv.indexOf(`--${name}`);
  return index >= 0 ? process.argv[index + 1] : fallback;
}

const engine = new TeamOpsEngine({ root: process.cwd() });

try {
  if (process.argv.includes('--ensure-task') && engine.listTasks().length === 0) {
    engine.createTask({
      title: 'Risk detection acceptance task',
      owner: 'leader',
      priority: 'P0',
      status: 'blocked',
      acceptance: ['risk report exists', 'forbidden labels absent']
    });
  }
  const result = process.argv.includes('--card')
    ? engine.generateRiskCard({ date: arg('date'), forceReviewTimeout: process.argv.includes('--force-review-timeout') })
    : engine.detectRisks({ date: arg('date'), forceReviewTimeout: process.argv.includes('--force-review-timeout') });
  console.log(JSON.stringify({ ok: true, ...result }, null, 2));
} catch (error) {
  console.error(error.stack || error.message);
  process.exit(1);
}
