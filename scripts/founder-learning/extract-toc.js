#!/usr/bin/env node
/**
 * Founder Learning - 提取目录结构
 * 用于 PDF/书籍导入后提取章节信息
 */
const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..', '..');

function main() {
  const slug = process.argv[2];
  if (!slug) {
    console.log('用法: node extract-toc.js <source-slug>');
    process.exit(1);
  }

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

  // 读取 source.yaml
  let sourceYaml = {};
  try {
    const yaml = require('yaml');
    sourceYaml = yaml.parse(fs.readFileSync(path.join(sourceDir, 'source.yaml'), 'utf8'));
  } catch (_) {}

  const title = sourceYaml.title || slug;

  // 生成占位目录
  const toc = [
    `# 目录: ${title}`,
    '',
    '## 章节列表',
    '',
    '| 序号 | 章节名 | 页数 | 状态 |',
    '|------|--------|------|------|',
    '| 1 | 前言/引言 | - | ⬜ |',
    '| 2 | 第1章 | - | ⬜ |',
    '| 3 | 第2章 | - | ⬜ |',
    '',
    '> 人工填写实际目录结构后，可运行 generate-roadmap.js 生成学习路线。',
    ''
  ].join('\n');

  fs.writeFileSync(path.join(sourceDir, 'toc.md'), toc, 'utf8');
  console.log(`目录文件已创建: ${path.join(sourceDir, 'toc.md')}`);
}

main();
