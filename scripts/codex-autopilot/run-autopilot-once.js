#!/usr/bin/env node
/**
 * run-autopilot-once.js — 单次巡检执行
 * 
 * 用法: node scripts/codex-autopilot/run-autopilot-once.js [--dry-run] [--force]
 */

const path = require('path');
const { AutopilotEngine } = require('../../apps/worker-codex-autopilot');

const ROOT = path.resolve(__dirname, '../..');

const args = process.argv.slice(2);
const dryRun = !args.includes('--no-dry-run');
const force = args.includes('--force');

async function main() {
  const engine = new AutopilotEngine({ root: ROOT, paused: false });
  const result = await engine.runOnce({ dryRun, force });
  console.log(JSON.stringify(result, null, 2));
}

main().catch(err => {
  console.error(String(err));
  process.exit(1);
});
