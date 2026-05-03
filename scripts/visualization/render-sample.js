#!/usr/bin/env node
/**
 * render-sample.js — 渲染示例 Mermaid 图表，验证可视化管线。
 *
 * 用法:
 *   node scripts/visualization/render-sample.js
 *
 * 会渲染 flowchart、sequence、mindmap 三张示例图并保存产物到 artifacts/diagrams/。
 */
'use strict';

const path = require('path');
const fs = require('fs');
const worker = require('../../apps/worker-visualization');

const ROOT = path.resolve(__dirname, '..', '..');
worker.init({ root: ROOT });

const SAMPLES = [
  {
    engine: 'mermaid',
    diagram_type: 'flowchart',
    source: 'flowchart TD\n  A[采集] --> B[拆解]\n  B --> C[入库]\n  C --> D[知识库]'
  },
  {
    engine: 'mermaid',
    diagram_type: 'sequence',
    source: 'sequenceDiagram\n  participant U as User\n  participant S as Server\n  U->>S: 请求数据\n  S-->>U: 返回结果'
  },
  {
    engine: 'mermaid',
    diagram_type: 'mindmap',
    source: 'mindmap\n  root((可视化引擎))\n    Mermaid.js\n      前端渲染\n      Markdown嵌入\n    Kroki\n      SVG导出\n      PNG导出\n    ReactFlow\n      交互DAG'
  }
];

function generateMermaidHtmlSnippet(source, id) {
  return [
    '<div class="mermaid">',
    source,
    '</div>',
    `<!-- Diagram ID: ${id} -->`
  ].join('\n');
}

async function main() {
  console.log('=== Visualization Engine — Render Sample ===\n');

  const results = [];

  for (const sample of SAMPLES) {
    const id = `sample_${sample.diagram_type}_${Date.now()}`;
    console.log(`Rendering ${sample.engine}/${sample.diagram_type} ...`);

    try {
      const result = await worker.render({
        id,
        engine: sample.engine,
        diagram_type: sample.diagram_type,
        source: sample.source,
        formats: ['svg']
      });

      results.push(result);
      console.log(`  Status: ${result.status}`);

      if (result.status === 'rendered') {
        console.log(`  SVG: ${result.svg_path}`);
        console.log(`  Source: ${result.source_path}`);

        // 在 artifacts/diagrams/ 下生成预览 HTML
        const htmlSnippet = generateMermaidHtmlSnippet(sample.source, id);
        const htmlPath = path.join(ROOT, 'artifacts', 'diagrams', 'sources', `${id}.html`);
        fs.writeFileSync(htmlPath, htmlSnippet, 'utf8');
        console.log(`  HTML snippet: artifacts/diagrams/sources/${id}.html`);
      } else {
        console.log(`  Error: ${result.error}`);
      }
    } catch (err) {
      console.error(`  Exception: ${err.message}`);
      results.push({
        id,
        engine: sample.engine,
        diagram_type: sample.diagram_type,
        status: 'failed',
        error: err.message
      });
    }
    console.log('');
  }

  // ---- 汇总 ----
  const rendered = results.filter((r) => r.status === 'rendered');
  const failed = results.filter((r) => r.status === 'failed');

  console.log('=== Summary ===');
  console.log(`Total: ${results.length}`);
  console.log(`Rendered: ${rendered.length}`);
  console.log(`Failed: ${failed.length}`);

  // 验证 artifacts 目录产物
  const svgDir = path.join(ROOT, 'artifacts', 'diagrams', 'svg');
  const sourcesDir = path.join(ROOT, 'artifacts', 'diagrams', 'sources');

  const hasSvgDir = fs.existsSync(svgDir);
  const hasSourcesDir = fs.existsSync(sourcesDir);

  console.log('');
  console.log('=== Artifact Checks ===');
  console.log(`artifacts/diagrams/svg/ exists: ${hasSvgDir}`);
  console.log(`artifacts/diagrams/sources/ exists: ${hasSourcesDir}`);

  if (hasSvgDir) {
    const svgFiles = fs.readdirSync(svgDir).filter((f) => f.endsWith('.svg'));
    console.log(`SVG files: ${svgFiles.length}`);
    svgFiles.forEach((f) => console.log(`  - ${f}`));
  }

  if (hasSourcesDir) {
    const sourceFiles = fs.readdirSync(sourcesDir);
    console.log(`Source files: ${sourceFiles.length}`);
    sourceFiles.forEach((f) => console.log(`  - ${f}`));
  }

  if (failed.length > 0) {
    console.error('\nSome samples failed. Check Kroki service status.');
    process.exit(1);
  }

  console.log('\nAll samples rendered successfully.');
}

main().catch((err) => {
  console.error('Fatal:', err.message);
  process.exit(1);
});
