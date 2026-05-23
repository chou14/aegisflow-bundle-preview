/**
 * Kroki client wrapper for worker-visualization。
 * 复用 visualization-core 的 kroki-client。
 */
'use strict';

const { render, healthCheck, isHostAllowed } = require('../../packages/visualization-core/kroki-client');

module.exports = { render, healthCheck, isHostAllowed };
