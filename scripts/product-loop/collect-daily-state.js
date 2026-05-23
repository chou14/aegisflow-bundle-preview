#!/usr/bin/env node
const { ProductLoopEngine } = require('../../packages/product-loop');

function arg(name, fallback = '') {
  const index = process.argv.indexOf(`--${name}`);
  return index >= 0 ? process.argv[index + 1] : fallback;
}

const engine = new ProductLoopEngine({ root: process.cwd() });

try {
  let result;
  if (process.argv.includes('--manual')) {
    result = engine.recordManualState({
      date: arg('date'),
      planned: arg('planned'),
      completed: arg('completed'),
      blockers: arg('blockers'),
      notes: arg('notes'),
      energy: arg('energy', undefined),
      stress: arg('stress', undefined),
      sleepHours: arg('sleep-hours', undefined),
      focusMinutes: arg('focus-minutes', undefined)
    });
  } else {
    result = engine.collectDailyState({ date: arg('date') });
  }
  console.log(JSON.stringify({ ok: true, result }, null, 2));
} catch (error) {
  console.error(error.stack || error.message);
  process.exit(1);
}
