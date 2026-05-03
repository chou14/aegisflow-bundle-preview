/**
 * Artifact writer — 将渲染产物写入 artifacts/diagrams/ 目录。
 */
'use strict';

const path = require('path');
const fs = require('fs');

let ROOT = process.cwd();

function init(options = {}) {
  if (options.root) ROOT = options.root;
}

function ensureDir(dirPath) {
  fs.mkdirSync(dirPath, { recursive: true });
}

function getEngineExtension(engine) {
  const map = { mermaid: 'mmd', plantuml: 'puml', d2: 'd2', graphviz: 'dot' };
  return map[engine] || 'txt';
}

/**
 * 写入源码文件。
 */
function writeSource(id, engine, source) {
  const dir = path.join(ROOT, 'artifacts', 'diagrams', 'sources');
  ensureDir(dir);
  const ext = getEngineExtension(engine);
  const filePath = path.join(dir, `${id}.${ext}`);
  fs.writeFileSync(filePath, source, 'utf8');
  return path.relative(ROOT, filePath).replace(/\\/g, '/');
}

/**
 * 写入单个格式的产物。
 */
function writeFormat(id, format, data, contentType) {
  const dir = path.join(ROOT, 'artifacts', 'diagrams', format);
  ensureDir(dir);
  const filePath = path.join(dir, `${id}.${format}`);
  if (contentType && contentType.includes('text')) {
    fs.writeFileSync(filePath, data, 'utf8');
  } else {
    fs.writeFileSync(filePath, data);
  }
  return path.relative(ROOT, filePath).replace(/\\/g, '/');
}

/**
 * 写入错误信息。
 */
function writeError(id, errorMsg, engine) {
  const dir = path.join(ROOT, 'artifacts', 'diagrams', 'errors');
  ensureDir(dir);
  const filePath = path.join(dir, `${id}.error.txt`);
  const content = `Engine: ${engine || 'unknown'}\nTime: ${new Date().toISOString()}\nError: ${errorMsg}\n`;
  fs.writeFileSync(filePath, content, 'utf8');
  return path.relative(ROOT, filePath).replace(/\\/g, '/');
}

/**
 * 写入所有格式的产物。
 */
function writeAll(id, engine, source, renderResults) {
  const result = {
    sourcePath: writeSource(id, engine, source),
    svgPath: null,
    pngPath: null,
    pdfPath: null
  };

  for (const [fmt, fmtResult] of Object.entries(renderResults || {})) {
    if (fmtResult.ok && fmtResult.data) {
      const relPath = writeFormat(id, fmt, fmtResult.data, fmtResult.contentType);
      if (fmt === 'svg') result.svgPath = relPath;
      if (fmt === 'png') result.pngPath = relPath;
      if (fmt === 'pdf') result.pdfPath = relPath;
    }
  }

  return result;
}

module.exports = { init, writeSource, writeFormat, writeError, writeAll, ensureDir };
