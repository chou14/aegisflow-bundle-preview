#!/usr/bin/env node
const path = require('path');
const { FeynmanPublishingEngine } = require('../../packages/feynman-publishing');

const ROOT = path.resolve(__dirname, '../..');

function arg(name, fallback = '') {
  const index = process.argv.indexOf(name);
  return index >= 0 ? process.argv[index + 1] : fallback;
}

const engine = new FeynmanPublishingEngine({ root: ROOT });
const result = engine.generateOutputTask({
  date: arg('--date'),
  topic: arg('--topic'),
  sourceRef: arg('--source-ref') || arg('--source'),
  audience: arg('--audience'),
  dryRun: process.argv.includes('--dry-run')
});

console.log(JSON.stringify(result, null, 2));
