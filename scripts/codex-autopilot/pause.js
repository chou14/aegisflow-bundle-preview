#!/usr/bin/env node
/**
 * pause.js — 暂停 Autopilot
 * 
 * 用法: node scripts/codex-autopilot/pause.js
 */

const path = require('path');
const { AutopilotEngine } = require('../../apps/worker-codex-autopilot');

const ROOT = path.resolve(__dirname, '../..');

function main() {
  const engine = new AutopilotEngine({ root: ROOT });
  const result = engine.pause();
  console.log(JSON.stringify(result, null, 2));
  console.log('Autopilot paused.');
}

main();
