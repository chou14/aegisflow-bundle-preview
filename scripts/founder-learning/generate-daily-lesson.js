#!/usr/bin/env node
/**
 * Founder Learning - 生成每日学习任务
 */
const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..', '..');
const LESSONS_DIR = path.join(ROOT, 'knowledge', 'founder-learning', 'lessons');

function main() {
  const dateStr = new Date().toISOString().slice(0, 10);
  const lessonFile = path.join(LESSONS_DIR, `${dateStr}.md`);

  fs.mkdirSync(LESSONS_DIR, { recursive: true });

  const content = [
    `# 每日学习: ${dateStr}`,
    '',
    '## 今日任务',
    '',
    '| # | 任务 | 分类 | 预计时长 | 状态 |',
    '|---|------|------|----------|------|',
    '| 1 | 待设定 | - | 15min | ⬜ |',
    '| 2 | 待设定 | - | 15min | ⬜ |',
    '',
    '## 知识卡',
    '',
    '- 无',
    '',
    '## 费曼输出',
    '',
    '- 无',
    '',
    '## 实践任务',
    '',
    '- 无',
    '',
    '## 关联产品问题',
    '',
    '- 无',
    '',
    '---',
    `生成时间: ${new Date().toISOString()}`,
    ''
  ].join('\n');

  fs.writeFileSync(lessonFile, content, 'utf8');
  console.log(`每日学习任务生成: ${lessonFile}`);
}

main();
