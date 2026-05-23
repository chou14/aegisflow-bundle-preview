/**
 * Diagram validator — 校验 DiagramSpec / RenderJob 的合法性。
 */
'use strict';

const { SUPPORTED_ENGINES, isTypeSupported } = require('../../packages/visualization-core/diagram-types');

function validate(job) {
  const errors = [];

  if (!job) {
    errors.push('job is null or undefined');
    return { ok: false, errors };
  }

  if (!job.engine) {
    errors.push('missing required field: engine');
  } else if (!SUPPORTED_ENGINES.includes(job.engine)) {
    errors.push(`unsupported engine: ${job.engine}. Supported: ${SUPPORTED_ENGINES.join(', ')}`);
  }

  if (!job.diagram_type) {
    errors.push('missing required field: diagram_type');
  } else if (job.engine && !isTypeSupported(job.engine, job.diagram_type)) {
    errors.push(`unsupported diagram_type for engine ${job.engine}: ${job.diagram_type}`);
  }

  if (!job.source || (typeof job.source === 'string' && !job.source.trim())) {
    errors.push('missing or empty required field: source');
  }

  return { ok: errors.length === 0, errors };
}

/**
 * 快速检查 Mermaid 源码是否有明显语法问题。
 * 不涉及完整语法分析，只做基础检查。
 */
function quickCheckMermaid(source) {
  const warnings = [];
  if (!source || typeof source !== 'string' || !source.trim()) {
    return { ok: false, warnings: ['empty source'] };
  }

  // 检查是否以已知的 Mermaid 关键字开头
  const validStarters = /^(flowchart|graph|sequenceDiagram|mindmap|stateDiagram|classDiagram|gantt|pie|erDiagram|journey|gitgraph)/;
  if (!validStarters.test(source.trimStart())) {
    warnings.push('source does not start with a known Mermaid diagram type');
  }

  return { ok: true, warnings };
}

module.exports = { validate, quickCheckMermaid };
