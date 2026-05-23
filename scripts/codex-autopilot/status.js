#!/usr/bin/env node
/**
 * status.js — 查询 Autopilot 状态
 * 
 * 用法: node scripts/codex-autopilot/status.js [--json]
 */

const path = require('path');
const { AutopilotEngine } = require('../../apps/worker-codex-autopilot');

const ROOT = path.resolve(__dirname, '../..');
const JSON_OUTPUT = process.argv.includes('--json');

function formatStatus(status) {
  if (JSON_OUTPUT) {
    console.log(JSON.stringify(status, null, 2));
    return;
  }

  const { autopilot, quota, queue, handoffs, codex_report } = status;

  console.log('═══════════════════════════════════════════');
  console.log('   Codex Autopilot 状态');
  console.log('═══════════════════════════════════════════');
  console.log(`  运行状态：${autopilot.paused ? '⏸ 已暂停' : (autopilot.running ? '🔄 运行中' : '⏳ 空闲')}`);
  console.log('');
  console.log('  Codex 额度窗口');
  console.log(`  可用：${quota.available ? '✅ 是' : '❌ 否'}`);
  console.log(`  窗口模式：${quota.mode}`);
  console.log(`  窗口间隔：${quota.window_hours}h`);
  console.log(`  活跃运行数：${quota.active_runs}/${quota.max_parallel_runs}`);
  console.log(`  剩余窗口分钟：${quota.remaining_minutes}`);
  console.log(`  上次 rate limit：${quota.last_rate_limit_at || '无'}`);
  console.log(`  下个窗口预估：${quota.next_window_estimate || '当前可用'}`);
  console.log('');
  console.log('  Queue 队列');
  console.log(`  总计：${queue.total} | 运行中：${queue.active} | 等待窗口：${queue.waiting}`);
  for (const j of queue.jobs) {
    const emoji = j.status === 'CODEX_RUNNING' ? '🔄' :
                  j.status === 'WAITING_FOR_CODEX_WINDOW' ? '⏳' :
                  j.status === 'PASSED' ? '✅' :
                  j.status === 'FAILED' ? '❌' : '📋';
    console.log(`  ${emoji} ${j.priority} ${j.job_id.slice(-12)} ${j.domain}/${j.title || '(untitled)'} [${j.progress}] ${j.status}`);
  }
  console.log('');
  console.log('  Handoffs');
  console.log(`  待处理：${handoffs.pending}`);
  for (const h of handoffs.items) {
    console.log(`  📝 ${h.handoff_id} -> ${h.job_id}/${h.step_id} (${h.type})`);
  }
  console.log('═══════════════════════════════════════════');
  console.log(`  ${codex_report.status} | 剩余 ${codex_report.remaining_minutes}min`);
  console.log('');
}

function main() {
  const engine = new AutopilotEngine({ root: ROOT });
  const status = engine.getStatus();
  formatStatus(status);
}

main();
