#!/usr/bin/env node
/**
 * enqueue-task.js — 入队一个 Codex Autopilot 任务
 * 
 * 用法: node scripts/codex-autopilot/enqueue-task.js [--domain teamops] [--priority P0] [--title "..."] [--prompt-file ./task.prompt.md]
 *       或从 stdin 读取 prompt
 */

const path = require('path');
const fs = require('fs');
const { TaskPlanner } = require('../../apps/worker-codex-autopilot/task-planner');
const { FeishuReporter } = require('../../apps/worker-codex-autopilot/feishu-reporter');

const ROOT = path.resolve(__dirname, '../..');
const planner = new TaskPlanner({ root: ROOT });
const reporter = new FeishuReporter({ root: ROOT, dryRun: true });

function parseArgs() {
  const args = process.argv.slice(2);
  const params = {
    domain: 'other',
    priority: 'P0',
    title: '',
    prompt: '',
    repo: path.basename(ROOT),
    meta: {}
  };

  for (let i = 0; i < args.length; i++) {
    switch (args[i]) {
      case '--domain': params.domain = args[++i]; break;
      case '--priority': params.priority = args[++i]; break;
      case '--title': params.title = args[++i]; break;
      case '--prompt-file':
        const filePath = path.resolve(args[++i]);
        params.prompt = fs.readFileSync(filePath, 'utf-8');
        break;
      case '--repo': params.repo = args[++i]; break;
      case '--meta': params.meta = JSON.parse(args[++i]); break;
    }
  }

  return params;
}

function main() {
  const params = parseArgs();

  // 如果没提供 prompt，从 stdin 读取
  if (!params.prompt) {
    if (!process.stdin.isTTY) {
      params.prompt = fs.readFileSync(0, 'utf-8').trim();
    }
  }

  if (!params.prompt && !params.title) {
    console.error('Usage: enqueue-task.js --title "任务标题" --domain teamops --priority P0 [--prompt-file ./task.md]');
    console.error('  或: echo "任务描述" | enqueue-task.js --title "任务标题" --domain teamops');
    process.exit(1);
  }

  if (!params.title) {
    params.title = params.prompt.slice(0, 80).replace(/\n/g, ' ');
  }

  const job = planner.enqueue(params);
  console.log(JSON.stringify({
    ok: true,
    job_id: job.job_id,
    title: job.title,
    domain: job.domain,
    priority: job.priority,
    steps: job.steps.length,
    status: job.status
  }, null, 2));

  reporter.reportStepStatus({
    job_id: job.job_id,
    status: 'QUEUED',
    title: job.title,
    step_count: job.steps.length
  });
}

main();
