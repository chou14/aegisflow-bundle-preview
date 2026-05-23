// §10.2 规则1-3 — Frontmatter 校验，委托给 FeynmanPublishingEngine
const path = require('path');
const { FeynmanPublishingEngine } = require('../feynman-publishing');

function validateFrontmatter(filePath, options = {}) {
  const engine = new FeynmanPublishingEngine({ root: options.root || process.cwd() });
  const absPath = path.isAbsolute(filePath) ? filePath : path.join(engine.root, filePath);
  const result = engine.eligibleForPublish(absPath);
  return {
    valid: result.eligible,
    reason: result.reason,
    frontmatter: result.frontmatter,
    checks: {
      publishTrue: result.frontmatter?.publish === true,
      sensitivityPublic: result.frontmatter?.sensitivity === 'public',
      hasSourceRefs: Array.isArray(result.frontmatter?.source_refs) && result.frontmatter.source_refs.length > 0,
      reviewed: result.frontmatter?.status === 'reviewed' || result.frontmatter?.reviewed === true,
      sensitiveScanPassed: result.reason !== 'sensitive_scan_failed'
    },
    scan: result.scan
  };
}

module.exports = { validateFrontmatter };
