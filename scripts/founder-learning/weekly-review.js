#!/usr/bin/env node
/**
 * Founder Learning - 周复盘
 */
const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..', '..');
const REVIEW_DIR = path.join(ROOT, 'knowledge', 'founder-learning', 'progress');

function main() {
  const dateStr = new Date().toISOString().slice(0, 10);
  const reviewFile = path.join(REVIEW_DIR, `weekly-review-${dateStr}.md`);

  fs.mkdirSync(REVIEW_DIR, { recursive: true });

  const content = [
    `# 周复盘: ${dateStr}`,
    '',
    `生成时间: ${new Date().toISOString()}`,
    '',
    '## 本周学习统计',
    '',
    '| 分类 | 学习天数 | 知识卡 | 费曼 | 实践任务 |',
    '|------|----------|--------|------|----------|',
    '| 产品 | 0 | 0 | 0 | 0 |',
    '| 数据工程 | 0 | 0 | 0 | 0 |',
    '| 设备 API | 0 | 0 | 0 | 0 |',
    '| AI 检索 | 0 | 0 | 0 | 0 |',
    '| 隐私法律 | 0 | 0 | 0 | 0 |',
    '',
    '## 产品闭环进展',
    '',
    '- 无',
    '',
    '## 阻塞点',
    '',
    '- 无',
    '',
    '## 下周调整',
    '',
    '- 无',
    ''
  ].join('\n');

  fs.writeFileSync(reviewFile, content, 'utf8');
  console.log(`周复盘已生成: ${reviewFile}`);
}

main();
