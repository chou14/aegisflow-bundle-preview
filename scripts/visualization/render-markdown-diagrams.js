#!/usr/bin/env node
/**
 * render-markdown-diagrams.js — 扫描 knowledge/ 下的 .md 文件，
 * 提取 ```mermaid 代码块，通过 Kroki 渲染 SVG 并保存。
 *
 * 用法:
 *   node scripts/visualization/render-markdown-diagrams.js
 */
'use strict';

const path = require('path');
const fs = require('fs');
const crypto = require('crypto');
const worker = require('../../apps/worker-visualization');

const ROOT = path.resolve(__dirname, '..', '..');
worker.init({ root: ROOT });

function scanMarkdownFiles(dir, depth = 0) {
  if (depth > 5) return [];
  if (!fs.existsSync(dir)) return[];
  const results = [];
  for (const name of fs.readdirSync(dir)) {
    const full = path.join(dir, name);
    const stat = fs.statSync(full);
    if (stat.isDirectory() && !name.startsWith('.') && !name.startsWith('_')) {
      results.push(...scanMarkdownFiles(full, depth + 1));
    } else if (name.endsWith('.md')) {
      results.push(full);
    }
  }
  return results;
}

function extractMermaidBlocks(filePath) {
  const content = fs.readFileSync(filePath, 'utf8');
  const blocks = [];
  const regex = /```mermaid\n([\s\S]*?)```/g;
  let match;
  while ((match = regex.exec(content)) !== null) {
    blocks.push(match[1].trim());
  }
  return blocks;
}

async function main() {
  console.log('=== Render Markdown Diagrams ===\n');

  const knowledgeDir = path.join(ROOT, 'knowledge');
  const files = scanMarkdownFiles(knowledgeDir);
  console.log(`Found ${files.length} markdown files in knowledge/`);

  let totalBlocks = 0;
  let rendered = 0;
  let failed = 0;

  for (const filePath of files) {
    const blocks = extractMermaidBlocks(filePath);
    if (!blocks.length) continue;

    const relPath = path.relative(ROOT, filePath);
    console.log(`\n${relPath} — ${blocks.length} mermaid block(s)`);

    for (let i = 0; i < blocks.length; i++) {
      totalBlocks++;
      const hash = crypto.createHash('md5').update(filePath + ':' + i).digest('hex').slice(0, 12);
      const id = `md_${hash}`;

      try {
        const result = await worker.render({
          id,
          engine: 'mermaid',
          diagram_type: 'flowchart',
          source: blocks[i],
          formats: ['svg']
        });

        if (result.status === 'rendered') {
          rendered++;
          console.log(`  [${i + 1}] ✅ ${result.svg_path}`);
        } else {
          failed++;
          console.log(`  [${i + 1}] ❌ ${result.error}`);
        }
      } catch (err) {
        failed++;
        console.log(`  [${i + 1}] ❌ ${err.message}`);
      }
    }
  }

  console.log(`\n=== Summary ===`);
  console.log(`Total mermaid blocks: ${totalBlocks}`);
  console.log(`Rendered: ${rendered}`);
  console.log(`Failed: ${failed}`);

  if (failed > 0) process.exit(1);
}

main().catch((err) => {
  console.error('Fatal:', err.message);
  process.exit(1);
});
