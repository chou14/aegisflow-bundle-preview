#!/usr/bin/env node
/**
 * resume.js — 恢复 Autopilot
 * 
 * 用法: node scripts/codex-autopilot/resume.js
 */

const path = require('path');
const { AutopilotEngine } = require('../../apps/worker-codex-autopilot');

const ROOT = path.resolve(__dirname, '../..');

function main() {
  const engine = new AutopilotEngine({ root: ROOT });
  const result = engine.resume();
  console.log(JSON.stringify(result, null, 2));
  console.log('Autopilot resumed.');
}

main();
