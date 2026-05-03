#!/usr/bin/env node
const path = require('path');
const { FeynmanPublishingEngine } = require('../../packages/feynman-publishing');

const ROOT = path.resolve(__dirname, '../..');

function valuesAfter(flag) {
  const values = [];
  for (let i = 0; i < process.argv.length; i += 1) {
    if (process.argv[i] === flag && process.argv[i + 1]) values.push(process.argv[i + 1]);
  }
  return values;
}

const paths = valuesAfter('--path');
const engine = new FeynmanPublishingEngine({ root: ROOT });
const result = engine.scanSensitiveContent({ paths });
console.log(JSON.stringify(result, null, 2));
process.exit(result.ok ? 0 : 1);
