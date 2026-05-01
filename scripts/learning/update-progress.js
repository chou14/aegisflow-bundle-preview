#!/usr/bin/env node
/**
 * update-progress.js — 提交学习回顾，更新掌握度。
 * 用法:
 *   node scripts/learning/update-progress.js --lesson <lessonId> --score 0.85 --answer "反馈循环..."
 */
const { PersonalOsRuntime } = require('../../packages/personal-os-runtime');
const path = require('path');

const ROOT = path.resolve(__dirname, '../..');

function main() {
  const args = process.argv.slice(2);
  const lessonIdx = args.indexOf('--lesson');
  const scoreIdx = args.indexOf('--score');
  const answerIdx = args.indexOf('--answer');

  const lessonId = lessonIdx >= 0 ? args[lessonIdx + 1] : '';
  const score = scoreIdx >= 0 ? Number(args[scoreIdx + 1]) : 0;
  const answer = answerIdx >= 0 ? args[answerIdx + 1] : '';

  if (!lessonId) {
    console.error('用法: node scripts/learning/update-progress.js --lesson <lessonId> --score 0.85 --answer "..."');
    process.exit(1);
  }

  const runtime = new PersonalOsRuntime({ root: ROOT });
  const review = runtime.submitReview({ lessonId, score, answer });

  console.log(JSON.stringify({
    ok: true,
    review,
    nextReview: review.nextReviewAt
  }, null, 2));
}

main();
