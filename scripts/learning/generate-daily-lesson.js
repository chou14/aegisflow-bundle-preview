#!/usr/bin/env node
/**
 * generate-daily-lesson.js — 为学习目标生成指定日期的课程。
 * 用法:
 *   node scripts/learning/generate-daily-lesson.js --target <targetId> --day 2
 */
const { PersonalOsRuntime } = require('../../packages/personal-os-runtime');
const path = require('path');

const ROOT = path.resolve(__dirname, '../..');

function main() {
  const args = process.argv.slice(2);
  const targetIdx = args.indexOf('--target');
  const dayIdx = args.indexOf('--day');
  const targetId = targetIdx >= 0 ? args[targetIdx + 1] : '';
  const day = dayIdx >= 0 ? Number(args[dayIdx + 1]) : 1;

  if (!targetId) {
    console.error('用法: node scripts/learning/generate-daily-lesson.js --target <targetId> [--day N]');
    process.exit(1);
  }

  const runtime = new PersonalOsRuntime({ root: ROOT });
  const lesson = runtime.generateLesson({ targetId, day });

  console.log(JSON.stringify({
    ok: true,
    lesson,
    path: lesson.content_markdown
  }, null, 2));
}

main();
