#!/usr/bin/env node
const { ProductLoopEngine } = require('../../packages/product-loop');

function arg(name, fallback = '') {
  const index = process.argv.indexOf(`--${name}`);
  return index >= 0 ? process.argv[index + 1] : fallback;
}

const engine = new ProductLoopEngine({ root: process.cwd() });

try {
  const date = arg('date');
  if (process.argv.includes('--seed-state')) {
    engine.recordManualState({
      date,
      planned: '补齐 Product Loop 验收,生成 dry-run 飞书卡',
      completed: '补齐 Product Loop 验收',
      blockers: '',
      energy: 3,
      sleepHours: 7,
      focusMinutes: 90,
      notes: 'acceptance seed from real CLI input'
    });
  }
  const result = engine.generateRecommendations({ date, dryRun: process.argv.includes('--dry-run') });
  console.log(JSON.stringify({ ok: true, ...result }, null, 2));
} catch (error) {
  console.error(error.stack || error.message);
  process.exit(1);
}
