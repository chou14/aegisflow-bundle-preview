// §10.2 规则4 — 敏感内容扫描，委托给 FeynmanPublishingEngine
const { FeynmanPublishingEngine } = require('../feynman-publishing');

function scanSensitiveContent(options = {}) {
  const engine = new FeynmanPublishingEngine({ root: options.root || process.cwd() });
  return engine.scanSensitiveContent({
    content: options.content,
    paths: options.paths || [],
    label: options.label
  });
}

module.exports = { scanSensitiveContent };
