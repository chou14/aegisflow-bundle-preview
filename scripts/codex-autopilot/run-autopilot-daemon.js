#!/usr/bin/env node
/**
 * run-autopilot-daemon.js — 守护进程模式
 * 
 * 每 10 分钟巡检一次。支持 SIGTERM/SIGINT 优雅退出。
 * 
 * 用法: node scripts/codex-autopilot/run-autopilot-daemon.js [--interval 600] [--once]
 */

const path = require('path');
const { AutopilotEngine } = require('../../apps/worker-codex-autopilot');

const ROOT = path.resolve(__dirname, '../..');
const INTERVAL = parseInt(process.argv.find((_, i) => process.argv[i - 1] === '--interval') || '600', 10);
const ONCE = process.argv.includes('--once');

let running = true;

async function tick(engine) {
  const startTime = Date.now();
  try {
    const result = await engine.runOnce({ dryRun: true });
    const elapsed = ((Date.now() - startTime) / 1000).toFixed(1);
    const status = engine.getStatus();
    console.log(`[${new Date().toISOString()}] tick: ${result.status} (${elapsed}s) | codex:${status.autopilot.paused ? 'paused' : 'ok'} | queue:${status.queue.total} | next:${status.codex_report.next_window || 'now'}`);
  } catch (err) {
    console.error(`[${new Date().toISOString()}] tick error: ${String(err.message || err)}`);
  }
}

async function main() {
  const engine = new AutopilotEngine({ root: ROOT, paused: false });

  process.on('SIGTERM', () => { console.log('SIGTERM received, stopping...'); running = false; });
  process.on('SIGINT', () => { console.log('SIGINT received, stopping...'); running = false; });

  console.log(`Codex Autopilot Daemon started. Interval: ${INTERVAL}s. Dry-run: true`);
  console.log(`Status: ${JSON.stringify(engine.getStatus().autopilot)}`);

  if (ONCE) {
    await tick(engine);
    return;
  }

  // 立即执行一次
  await tick(engine);

  // 定时巡检
  const timer = setInterval(async () => {
    if (!running) {
      clearInterval(timer);
      console.log('Daemon stopped.');
      process.exit(0);
    }
    await tick(engine);
  }, INTERVAL * 1000);
}

main().catch(err => {
  console.error(String(err));
  process.exit(1);
});
