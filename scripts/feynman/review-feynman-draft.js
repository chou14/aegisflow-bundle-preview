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
  console.error('Usage: node scripts/feynman/review-feynman-draft.js --path knowledge/feynman/drafts/example.md');
  process.exit(2);
}

const engine = new FeynmanPublishingEngine({ root: ROOT });
const result = engine.reviewDraft({ path: draftPath });
console.log(JSON.stringify(result, null, 2));
process.exit(result.review.scan.ok ? 0 : 1);
