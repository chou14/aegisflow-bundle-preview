// §10.3 — Quartz 内容构建，委托给 FeynmanPublishingEngine
const { FeynmanPublishingEngine } = require('../feynman-publishing');

function buildQuartzContent(options = {}) {
  const engine = new FeynmanPublishingEngine({ root: options.root || process.cwd() });
  return engine.buildPublicSite();
}

module.exports = { buildQuartzContent };
