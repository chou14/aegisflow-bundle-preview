#!/usr/bin/env node
const { TeamOpsEngine } = require('../../packages/teamops');

function arg(name, fallback = '') {
  const index = process.argv.indexOf(`--${name}`);
  return index >= 0 ? process.argv[index + 1] : fallback;
}

const engine = new TeamOpsEngine({ root: process.cwd() });

try {
  const type = arg('type', 'tasks');
  const result = type === 'standup'
    ? engine.generateStandupCard({ date: arg('date') })
    : type === 'review'
      ? engine.generateReviewCard({ date: arg('date') })
      : type === 'risk'
        ? engine.generateRiskCard({ date: arg('date') })
        : engine.generateTaskCard({ date: arg('date') });
  console.log(JSON.stringify({ ok: true, ...result }, null, 2));
} catch (error) {
  console.error(error.stack || error.message);
  process.exit(1);
}
