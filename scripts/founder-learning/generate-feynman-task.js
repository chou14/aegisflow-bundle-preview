#!/usr/bin/env node
/**
 * Founder Learning - 生成费曼输出任务
 */
const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..', '..');

function main() {
  const topic = process.argv[2] || 'learning';
  const dateStr = new Date().toISOString().slice(0, 10);
  const outputDir = path.join(ROOT, 'knowledge', 'founder-learning', 'feynman');
  fs.mkdirSync(outputDir, { recursive: true });

  const filename = `${dateStr}-${topic.replace(/[^a-zA-Z0-9\u4e00-\u9fff]/g, '-').substring(0, 40)}.md`;
  const filepath = path.join(outputDir, filename);

  const content = [
    `# 费曼输出: ${topic}`,
    '',
    `生成时间: ${new Date().toISOString()}`,
    '',
    '## 用简单语言解释',
    '',
    '（此处用你自己的话解释这个概念，假设在给一个非技术朋友讲）',
    '',
    '## 类比',
    '',
    '（找一个生活化的类比）',
    '',
    '## 边界和局限',
    '',
    '（这个知识能解决什么、不能解决什么）',
    '',
    '## 与你的产品的关系',
    '',
    '（这个知识如何帮助你的控制论闭环产品）',
    '',
    '## 你没搞懂的地方',
    '',
    '（诚实列出）',
    ''
  ].join('\n');

  fs.writeFileSync(filepath, content, 'utf8');
  console.log(`费曼任务已生成: ${filepath}`);
}

main();
