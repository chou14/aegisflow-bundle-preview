#!/usr/bin/env node
const path = require('path');
const { FeynmanPublishingEngine } = require('../../packages/feynman-publishing');

const ROOT = path.resolve(__dirname, '../..');
const engine = new FeynmanPublishingEngine({ root: ROOT });
const sync = process.argv.includes('--skip-sync') ? null : engine.syncPublishableNotes();
const build = engine.buildPublicSite();
console.log(JSON.stringify({ ok: build.ok, sync, build }, null, 2));
process.exit(build.ok ? 0 : 1);
