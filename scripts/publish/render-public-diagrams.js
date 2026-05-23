#!/usr/bin/env node
/**
 * render-public-diagrams.js — 构建公开站点前，预渲染 publish:true 的图。
 * 确保 public build 中引用的 SVG 路径有效。
 *
 * 用法:
 *   node scripts/publish/render-public-diagrams.js
 */
'use strict';

const path = require('path');
const fs = require('fs');
const worker = require('../../apps/worker-visualization');

const ROOT = path.resolve(__dirname, '..', '..');
worker.init({ root: ROOT });

function scanPublicDiagrams() {
  const contentDir = path.join(ROOT, 'public-site', 'content');
  if (!fs.existsSync(contentDir)) {
    console.log('No public-site/content directory.');
    return [];
  }

  const diagrams = [];
  function scan(dir) {
    if (!fs.existsSync(dir)) return;
    for (const name of fs.readdirSync(dir)) {
      const full = path.join(dir, name);
      if (fs.statSync(full).isDirectory() && !name.startsWith('.')) {
        scan(full);
      } else if (name.endsWith('.md')) {
        const content = fs.readFileSync(full, 'utf8');
        // 检查 frontmatter 中是否 publish: true
        const fmMatch = content.match(/^---\n([\s\S]*?)\n---/);
        if (fmMatch) {
          const fm = fmMatch[1];
          const publish = /publish:\s*true/i.test(fm);
          const sensitivity = /sensitivity:\s*public/i.test(fm);
          if (publish && sensitivity) {
            // 提取 mermaid 代码块
            const blocks = content.matchAll(/```mermaid\n([\s\S]*?)```/g);
            let index = 0;
            for (const block of blocks) {
              diagrams.push({
                source: block[1].trim(),
                file: path.relative(ROOT, full),
                index: index++
              });
            }
          }
        }
      }
    }
  }
  scan(contentDir);
  return diagrams;
}

async function main() {
  const diagrams = scanPublicDiagrams();

  if (!diagrams.length) {
    console.log('No publish:true diagrams found.');
    return;
  }

  console.log(`Found ${diagrams.length} public diagram(s) to render.\n`);

  let rendered = 0;
  let failed = 0;

  for (const d of diagrams) {
    const id = 'pub_' + path.basename(d.file, '.md') + '_' + d.index;
    try {
      const result = await worker.render({
        id,
        engine: 'mermaid',
        diagram_type: 'flowchart',
        source: d.source,
        formats: ['svg']
      });

      if (result.status === 'rendered') {
        rendered++;
        console.log(`✅ ${d.file}#${d.index} → ${result.svg_path}`);
      } else {
        failed++;
        console.log(`❌ ${d.file}#${d.index}: ${result.error}`);
      }
    } catch (err) {
      failed++;
      console.log(`❌ ${d.file}#${d.index}: ${err.message}`);
    }
  }

  console.log(`\nPublic diagrams: ${rendered} rendered, ${failed} failed.`);
  if (failed > 0) process.exit(1);
}

main().catch((err) => {
  console.error('Fatal:', err.message);
  process.exit(1);
});
