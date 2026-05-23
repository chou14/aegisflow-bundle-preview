#!/usr/bin/env node
/**
 * Founder Learning - 导入学习资料
 * 用法: node import-source.js --type book --title "..." --url "..." [--local "..."]
 */
const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..', '..');
const SOURCES_DIR = path.join(ROOT, 'knowledge', 'founder-learning', 'sources');

function parseArgs() {
  const args = { type: 'book', title: '', url: '', local: '', priority: 'P1', category: 'product' };
  for (let i = 2; i < process.argv.length; i++) {
    const arg = process.argv[i];
    const next = process.argv[i + 1];
    switch (arg) {
      case '--type': args.type = next; i++; break;
      case '--title': args.title = next; i++; break;
      case '--url': args.url = next; i++; break;
      case '--local': args.local = next; i++; break;
      case '--priority': args.priority = next; i++; break;
      case '--category': args.category = next; i++; break;
    }
  }
  return args;
}

function main() {
  const args = parseArgs();
  const typeDirMap = { book: 'books', course: 'courses', pdf: 'pdfs', article: 'articles', 'official-doc': 'official-docs' };
  const dirName = typeDirMap[args.type] || 'books';
  const targetDir = path.join(SOURCES_DIR, dirName);

  const slug = (args.title || 'untitled')
    .replace(/[^a-zA-Z0-9\u4e00-\u9fff]/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '')
    .toLowerCase()
    .substring(0, 60);

  const sourceDir = path.join(targetDir, slug);
  fs.mkdirSync(sourceDir, { recursive: true });

  const sourceYaml = [
    'type: ' + args.type,
    'title: "' + args.title + '"',
    'url: ' + (args.url || ''),
    'local_path: ' + (args.local || ''),
    'priority: ' + args.priority,
    'category: ' + args.category,
    'imported_at: ' + new Date().toISOString(),
    'status: imported',
    'publish: false'
  ].join('\n');

  fs.writeFileSync(path.join(sourceDir, 'source.yaml'), sourceYaml, 'utf8');
  fs.writeFileSync(path.join(sourceDir, 'toc.md'), `# TOC: ${args.title}\n\n待提取...\n`, 'utf8');
  fs.writeFileSync(path.join(sourceDir, 'roadmap.md'), `# Learning Roadmap: ${args.title}\n\n待生成...\n`, 'utf8');
  fs.writeFileSync(path.join(sourceDir, 'progress.yaml'), 'completed_lessons: 0\ntotal_lessons: 0\nmastery: 0.0\nlast_studied: null\n', 'utf8');

  // 更新 imported-index
  const indexPath = path.join(ROOT, 'knowledge', 'founder-learning', 'imported-index.json');
  let index = [];
  try { index = JSON.parse(fs.readFileSync(indexPath, 'utf8')); } catch (_) {}

  index.push({
    slug,
    type: args.type,
    title: args.title,
    category: args.category,
    priority: args.priority,
    importedAt: new Date().toISOString(),
    path: `knowledge/founder-learning/sources/${dirName}/${slug}/`
  });

  fs.writeFileSync(indexPath, JSON.stringify(index, null, 2), 'utf8');

  console.log(`导入完成: ${sourceDir}`);
  console.log(`slug: ${slug}`);
}

main();
