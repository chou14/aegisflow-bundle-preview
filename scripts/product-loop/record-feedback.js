#!/usr/bin/env node
const { ProductLoopEngine } = require('../../packages/product-loop');

function arg(name, fallback = '') {
  const index = process.argv.indexOf(`--${name}`);
  return index >= 0 ? process.argv[index + 1] : fallback;
}

const engine = new ProductLoopEngine({ root: process.cwd() });

try {
  let id = arg('id');
  if (!id) {
    const recs = engine.generateRecommendations({ date: arg('date') }).recommendations;
    id = recs[0]?.id;
  }
  const result = engine.recordFeedback(id, {
    date: arg('date'),
    executed: !process.argv.includes('--not-executed'),
    effectiveScore: arg('score', '0.8'),
    note: arg('note', 'CLI feedback recorded')
  });
  console.log(JSON.stringify({ ok: true, ...result }, null, 2));
} catch (error) {
  console.error(error.stack || error.message);
  process.exit(1);
}
