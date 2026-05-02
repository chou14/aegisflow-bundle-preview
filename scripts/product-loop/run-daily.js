#!/usr/bin/env node
const { ProductLoopEngine } = require('../../packages/product-loop');

function arg(name, fallback = '') {
  const index = process.argv.indexOf(`--${name}`);
  return index >= 0 ? process.argv[index + 1] : fallback;
}

const engine = new ProductLoopEngine({ root: process.cwd() });

try {
  const result = engine.runDaily({ date: arg('date'), dryRun: process.argv.includes('--dry-run') });
  console.log(JSON.stringify(result, null, 2));
} catch (error) {
  console.error(error.stack || error.message);
  process.exit(1);
}
