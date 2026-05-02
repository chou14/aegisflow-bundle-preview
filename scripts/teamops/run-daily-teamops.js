#!/usr/bin/env node
const { TeamOpsEngine } = require('../../packages/teamops');

function arg(name, fallback = '') {
  const index = process.argv.indexOf(`--${name}`);
  return index >= 0 ? process.argv[index + 1] : fallback;
}

const engine = new TeamOpsEngine({ root: process.cwd() });

try {
  if (engine.listTasks().length === 0) {
    engine.createTask({
      title: 'Daily TeamOps control tower bootstrap',
      owner: 'leader',
      priority: 'P0',
      status: 'in_progress',
      acceptance: ['standup card generated', 'risk card generated', 'team learning candidate generated']
    });
  }
  if (process.argv.includes('--record-standup')) {
    engine.recordStandup({ date: arg('date'), member: 'leader', today: 'Run TeamOps daily loop', blockers: '' });
  }
  const result = engine.runDaily({ date: arg('date'), retro: process.argv.includes('--retro') });
  console.log(JSON.stringify(result, null, 2));
} catch (error) {
  console.error(error.stack || error.message);
  process.exit(1);
}
