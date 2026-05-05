#!/usr/bin/env node
/**
 * Founder Learning - 生成实践任务
 */
const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..', '..');

function main() {
  const topic = process.argv[2] || 'practice';
  const dateStr = new Date().toISOString().slice(0, 10);
  const outputDir = path.join(ROOT, 'knowledge', 'founder-learning', 'practice-tasks');
  fs.mkdirSync(outputDir, { recursive: true });

  const slug = topic.replace(/[^a-zA-Z0-9\u4e00-\u9fff]/g, '-').substring(0, 40);
  const filename = `${dateStr}-${slug}.md`;
  const filepath = path.join(outputDir, filename);

  const content = [
    `# 实践任务: ${topic}`,
    '',
    `生成时间: ${new Date().toISOString()}`,
    '',
    '## 目标',
    '',
    '(这个实践任务要验证什么?)',
    '',
    '## 步骤',
    '',
    '1. ',
    '2. ',
    '3. ',
    '',
    '## 验收标准',
    '',
    '- [ ] 标准1',
    '- [ ] 标准2',
    '',
    '## 关联产品闭环',
    '',
    '(这个实践结果如何反馈到控制论闭环?)',
    '',
    '## 完成记录',
    '',
    `- 开始时间: ${new Date().toISOString()}`,
    '- 完成时间: ',
    '- 结论: '
  ].join('\n');

  fs.writeFileSync(filepath, content, 'utf8');
  console.log(`实践任务已生成: ${filepath}`);
}

main();
