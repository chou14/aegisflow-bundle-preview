/**
 * Diagram renderer — 根据 engine 类型路由渲染。
 */
'use strict';

const { renderDiagram } = require('../../packages/visualization-core/renderer-router');

/**
 * 渲染图并返回结果。
 * @param {object} job - { engine, diagram_type, source, formats?, baseUrl? }
 */
async function render(job) {
  return renderDiagram(job);
}

module.exports = { render };
