#!/usr/bin/env node
const path = require('path');
const { FeynmanPublishingEngine } = require('../../packages/feynman-publishing');

const ROOT = path.resolve(__dirname, '../..');
const engine = new FeynmanPublishingEngine({ root: ROOT });
const result = engine.syncPublishableNotes();
console.log(JSON.stringify(result, null, 2));
process.exit(result.ok ? 0 : 1);
