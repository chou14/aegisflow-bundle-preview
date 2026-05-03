#!/usr/bin/env node
const path = require('path');
const { FeynmanPublishingEngine } = require('../../packages/feynman-publishing');

const ROOT = path.resolve(__dirname, '../..');

function arg(name, fallback = '') {
  const index = process.argv.indexOf(name);
  return index >= 0 ? process.argv[index + 1] : fallback;
}

const engine = new FeynmanPublishingEngine({ root: ROOT });
const result = engine.createDraft({
  date: arg('--date'),
  title: arg('--title'),
  topic: arg('--topic'),
  sourceRef: arg('--source-ref') || arg('--source'),
  audience: arg('--audience')
});

console.log(JSON.stringify(result, null, 2));
