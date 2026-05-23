#!/usr/bin/env node
const path = require('path');
const { FeynmanPublishingEngine } = require('../../packages/feynman-publishing');

const ROOT = path.resolve(__dirname, '../..');

function arg(name, fallback = '') {
  const index = process.argv.indexOf(name);
  return index >= 0 ? process.argv[index + 1] : fallback;
}

const draftPath = arg('--path') || arg('--draft');
if (!draftPath) {
  console.error('Usage: node scripts/feynman/promote-to-public.js --path knowledge/feynman/drafts/example.md [--public]');
  process.exit(2);
}

const engine = new FeynmanPublishingEngine({ root: ROOT });
const result = engine.promoteToPublic({
  path: draftPath,
  approvePublic: process.argv.includes('--public'),
  publish: process.argv.includes('--public'),
  sensitivity: process.argv.includes('--public') ? 'public' : undefined
});
console.log(JSON.stringify(result, null, 2));
process.exit(result.ok ? 0 : 1);
