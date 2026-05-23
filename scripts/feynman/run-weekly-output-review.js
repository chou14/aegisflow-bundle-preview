#!/usr/bin/env node
const path = require('path');
const { FeynmanPublishingEngine } = require('../../packages/feynman-publishing');

const ROOT = path.resolve(__dirname, '../..');
const engine = new FeynmanPublishingEngine({ root: ROOT });
const debt = engine.outputDebt();
const scan = engine.scanSensitiveContent({ paths: ['knowledge/feynman'] });

console.log(JSON.stringify({
  ok: scan.ok,
  generatedAt: new Date().toISOString(),
  debt: debt.summary,
  scan
}, null, 2));

process.exit(scan.ok ? 0 : 1);
