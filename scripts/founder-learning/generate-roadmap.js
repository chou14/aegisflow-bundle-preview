#!/usr/bin/env node
/**
 * Founder Learning - 生成学习路线图
 */
const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..', '..');

function main() {
  const slug = process.argv[2];
  if (!slug) {
    console.log('用法: node generate-roadmap.js <source-slug>');
    process.exit(1);
  }

  // 查找 source 目录
  let sourceDir = null;
  const sourceTypes = ['books', 'courses', 'pdfs', 'official-docs', 'articles'];
  for (const t of sourceTypes) {
    const candidate = path.join(ROOT, 'knowledge', 'founder-learning', 'sources', t, slug);
    if (fs.existsSync(candidate)) { sourceDir = candidate; break; }
  }

  if (!sourceDir) {
    console.error(`未找到 source: ${slug}`);
    process.exit(1);
  }

  let sourceYaml = {};
  try {
    const yaml = require('yaml');
    sourceYaml = yaml.parse(fs.readFileSync(path.join(sourceDir, 'source.yaml'), 'utf8'));
  } catch (_) {}

  const title = sourceYaml.title || slug;

  const roadmap = [
    '# Learning Roadmap: ' + title,
    '',
    '## 学习目标',
    '',
    `- 分类: ${sourceYaml.category || 'N/A'}`,
    `- 优先级: ${sourceYaml.priority || 'N/A'}`,
    '',
    '## 学习进度',
    '',
    '```mermaid',
    'flowchart LR',
    '  A[导入] --> B[目录拆解]',
    '  B --> C[每日学习]',
    '  C --> D[知识卡]',
    '  D --> E[费曼输出]',
    '  E --> F[实践任务]',
    '  F --> G[入库]',
    '  style A fill:#e1f5fe',
    '  style G fill:#c8e6c9',
    '```',
    '',
    '## 章节规划',
    '',
    '| 章节 | 状态 | 知识卡 | 费曼 |',
    '|------|------|--------|------|',
    '| 第1章 | pending | - | - |',
    '',
    '## 实践任务',
    '',
    '- 待生成',
    '',
    '---',
    `最后更新: ${new Date().toISOString()}`
  ].join('\n');

  fs.writeFileSync(path.join(sourceDir, 'roadmap.md'), roadmap, 'utf8');
  console.log(`路线图已生成: ${path.join(sourceDir, 'roadmap.md')}`);
}

main();
