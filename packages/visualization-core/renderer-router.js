/**
 * Renderer router — 根据引擎类型路由到正确的渲染方法。
 */
'use strict';

const kroki = require('./kroki-client');
const mermaidNormalizer = require('./mermaid-normalizer');
const sanitizeLib = require('./sanitize-diagram-source');
const { isTypeSupported } = require('./diagram-types');

/**
 * 渲染单张图。
 * @param {object} job - { engine, diagram_type, source, formats?, baseUrl? }
 * @returns {Promise<object>}
 */
async function renderDiagram(job) {
  const { engine, diagram_type: diagramType, source, formats, baseUrl } = job;

  if (!engine || !source) {
    return { ok: false, error: 'Missing required fields: engine, source' };
  }

  if (!isTypeSupported(engine, diagramType)) {
    return { ok: false, error: `Unsupported engine/type: ${engine}/${diagramType}` };
  }

  const cleaned = sanitizeLib.sanitize(source, engine);
  if (!cleaned) {
    return { ok: false, error: 'Empty diagram source after sanitization' };
  }

  const targetFormats = Array.isArray(formats) && formats.length ? formats : ['svg'];
  const results = {};

  // Mermaid 源码规范化
  let normalized = cleaned;
  if (engine === 'mermaid') {
    const normalized = mermaidNormalizer.normalize(cleaned);
  }

  for (const fmt of targetFormats) {
    const krokiResult = await kroki.render(engine, cleaned, fmt, baseUrl);
    if (krokiResult.ok) {
      results[fmt] = {
        ok: true,
        contentType: krokiResult.contentType,
        size: krokiResult.data ? krokiResult.data.length : 0
      };
    } else {
      results[fmt] = { ok: false, error: krokiResult.error };
    }
  }

  const allOk = targetFormats.every((f) => results[f]?.ok);
  const errors = [];
  for (const [fmt, r] of Object.entries(results)) {
    if (!r.ok) errors.push(`${fmt}: ${r.error}`);
  }

  return {
    ok: allOk,
    engine,
    diagram_type: diagramType,
    source_cleaned: cleaned,
    error: allOk ? null : errors.join('; '),
    results
  };
}

/**
 * 仅验证 DiagramSpec 是否合法（不渲染）。
 */
function validateSpec(spec) {
  const errors = [];
  if (!spec) {
    errors.push('spec is null or undefined');
    return { ok: false, errors };
  }
  if (!spec.id) errors.push('missing required field: id');
  if (!spec.title) errors.push('missing required field: title');
  if (!spec.intent) errors.push('missing required field: intent');
  if (!spec.engine) errors.push('missing required field: engine');
  if (!spec.diagram_type) errors.push('missing required field: diagram_type');
  if (!spec.source) errors.push('missing required field: source');

  if (spec.engine && spec.diagram_type && !isTypeSupported(spec.engine, spec.diagram_type)) {
    errors.push(`unsupported engine/type: ${spec.engine}/${spec.diagram_type}`);
  }

  return { ok: errors.length === 0, errors };
}

module.exports = { renderDiagram, validateSpec };
