#!/usr/bin/env node
/**
 * drain-window.js — 窗口排空模式
 * 
 * 在一个额度窗口内循环执行最高优先级 step。
 * 
 * 用法: node scripts/codex-autopilot/drain-window.js [--hours 4.5] [--dry-run]
 */

const path = require('path');
const { AutopilotEngine } = require('../../apps/worker-codex-autopilot');

const ROOT = path.resolve(__dirname, '../..');

const args = process.argv.slice(2);
const hours = parseFloat(args.find((_, i) => args[i - 1] === '--hours') || '4.5');
const dryRun = !args.includes('--no-dry-run');

async function main() {
  const engine = new AutopilotEngine({ root: ROOT, paused: false });
  console.log(`Drain window: ${hours}h, dry-run: ${dryRun}`);

  const results = await engine.drainWindow({ hours, dryRun });

  const summary = {
    total_ticks: results.length,
    passed: results.filter(r => r.status === 'PASSED').length,
    failed: results.filter(r => r.status === 'FAILED').length,
    rate_limited: results.filter(r => r.status === 'RATE_LIMITED').length,
    idle: results.filter(r => r.status === 'IDLE').length,
    results
  };

  console.log(JSON.stringify(summary, null, 2));

  if (summary.failed > 0) process.exit(1);
}

main().catch(err => {
  console.error(String(err));
  process.exit(1);
});
