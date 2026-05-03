/**
 * Mermaid renderer wrapper.
 * 当前主要依赖 Kroki 做服务端渲染，前端使用 mermaid.js CDN。
 */
'use strict';

const { normalize, detectMermaidType } = require('../../packages/visualization-core/mermaid-normalizer');
const kroki = require('./kroki-client');

/**
 * 通过 Kroki 渲染 Mermaid 为 SVG/PNG/PDF。
 */
async function render(source, format = 'svg', baseUrl) {
  const normalized = normalize(source);
  if (!normalized.source) {
    return { ok: false, error: 'Empty mermaid source after normalization' };
  }
  return kroki.render('mermaid', normalized.source, format, baseUrl);
}

module.exports = { render, normalize, detectMermaidType };
