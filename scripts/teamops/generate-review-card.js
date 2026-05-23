#!/usr/bin/env node
const { TeamOpsEngine } = require('../../packages/teamops');

function arg(name, fallback = '') {
  const index = process.argv.indexOf(`--${name}`);
  return index >= 0 ? process.argv[index + 1] : fallback;
}

const engine = new TeamOpsEngine({ root: process.cwd() });

try {
  if (process.argv.includes('--ensure-review') || engine.listReviews().length === 0) {
    const task = engine.listTasks()[0] || engine.createTask({ title: 'TeamOps review acceptance task' });
    engine.createReview({
      taskId: task.id,
      title: arg('title', 'Codex acceptance review'),
      ai_summary: 'Codex 初审摘要：确认任务有验收标准、dry-run 卡片、风险事实信号和 publish:false。'
    });
  }
  const result = engine.generateReviewCard({ date: arg('date'), reviewId: arg('review-id') });
  console.log(JSON.stringify({ ok: true, ...result }, null, 2));
} catch (error) {
  console.error(error.stack || error.message);
  process.exit(1);
}
