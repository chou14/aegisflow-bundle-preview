/**
 * Visualization Worker — 主入口。
 * 提供 diagram 验证、渲染、批量渲染等核心能力。
 */
'use strict';

const path = require('path');
const fs = require('fs');
const crypto = require('crypto');
const diagramValidator = require('./diagram-validator');
const diagramRenderer = require('./diagram-renderer');
const artifactWriter = require('./artifact-writer');

let ROOT = process.cwd();

function init(options = {}) {
  if (options.root) ROOT = options.root;
}

function nowIso() {
  return new Date().toISOString();
}

function generateId(prefix = 'diagram') {
  const ts = nowIso().slice(0, 10).replace(/-/g, '');
  const rand = crypto.randomBytes(4).toString('hex');
  return `${prefix}_${ts}_${rand}`;
}

/**
 * 渲染单张图并保存产物。
 */
async function render(job) {
  const startAt = nowIso();
  const id = job.id || generateId('diagram');

  // 1. 校验
  const validation = diagramValidator.validate(job);
  if (!validation.ok) {
    return {
      id,
      status: 'failed',
      error: validation.errors.join('; '),
      created_at: startAt
    };
  }

  // 2. 渲染
  const renderResult = await diagramRenderer.render(job);
  if (!renderResult.ok) {
    const errorPath = artifactWriter.writeError(id, renderResult.error, job.engine);
    return {
      id,
      status: 'failed',
      error: renderResult.error,
      error_path: errorPath,
      created_at: startAt
    };
  }

  // 3. 保存产物
  const artifact = artifactWriter.writeAll(id, job.engine, job.source, renderResult.results);

  return {
    id,
    spec_id: job.spec_id || null,
    engine: job.engine,
    diagram_type: job.diagram_type,
    status: 'rendered',
    source_path: artifact.sourcePath,
    svg_path: artifact.svgPath || null,
    png_path: artifact.pngPath || null,
    pdf_path: artifact.pdfPath || null,
    created_at: startAt
  };
}

/**
 * 批量渲染。
 */
async function renderBatch(jobs) {
  if (!Array.isArray(jobs) || !jobs.length) {
    return { ok: false, error: 'jobs array required' };
  }
  const results = [];
  for (const job of jobs) {
    results.push(await render(job));
  }
  return {
    ok: true,
    total: results.length,
    rendered: results.filter((r) => r.status === 'rendered').length,
    failed: results.filter((r) => r.status === 'failed').length,
    results
  };
}

/**
 * 验证 DiagramSpec。
 */
function validate(spec) {
  return diagramValidator.validate(spec);
}

/**
 * 列出已生成的 artifacts。
 */
function listArtifacts() {
  const diagramsDir = path.join(ROOT, 'artifacts', 'diagrams');
  if (!fs.existsSync(diagramsDir)) {
    return { ok: true, artifacts: [] };
  }

  const svgDir = path.join(diagramsDir, 'svg');
  if (!fs.existsSync(svgDir)) {
    return { ok: true, artifacts: [] };
  }

  const files = fs.readdirSync(svgDir).filter((f) => f.endsWith('.svg'));
  const artifacts = files.map((f) => {
    const id = f.replace('.svg', '');
    const sourceDir = path.join(diagramsDir, 'sources');
    const sourceFiles = fs.readdirSync(sourceDir).filter((sf) => sf.startsWith(id));
    return {
      id,
      svg_path: path.relative(ROOT, path.join(svgDir, f)).replace(/\\/g, '/'),
      source_path: sourceFiles.length
        ? path.relative(ROOT, path.join(sourceDir, sourceFiles[0])).replace(/\\/g, '/')
        : null
    };
  });

  return { ok: true, artifacts };
}

/**
 * 获取单个 artifact。
 */
function getArtifact(id) {
  const safeId = String(id || '').replace(/[^a-zA-Z0-9_-]/g, '');
  const diagramsDir = path.join(ROOT, 'artifacts', 'diagrams');
  const svgPath = path.join(diagramsDir, 'svg', safeId + '.svg');

  if (!fs.existsSync(svgPath)) {
    return null;
  }

  const sourceFiles = [];
  const sourcesDir = path.join(diagramsDir, 'sources');
  if (fs.existsSync(sourcesDir)) {
    const matches = fs.readdirSync(sourcesDir).filter((f) => f.startsWith(safeId));
    sourceFiles.push(...matches);
  }

  return {
    id: safeId,
    svg_path: path.relative(ROOT, svgPath).replace(/\\/g, '/'),
    svg_content: fs.readFileSync(svgPath, 'utf8'),
    source_files: sourceFiles
  };
}

/**
 * Kroki 健康检查。
 */
async function krokiHealth(baseUrl) {
  const { healthCheck } = require('../../packages/visualization-core/kroki-client');
  return healthCheck(baseUrl);
}

module.exports = {
  init,
  render,
  renderBatch,
  validate,
  listArtifacts,
  getArtifact,
  krokiHealth
};
