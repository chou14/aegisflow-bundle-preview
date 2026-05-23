// §10.1, §10.2 规则5 — 收集公开笔记并写 report
const { FeynmanPublishingEngine } = require('../feynman-publishing');

function collectPublicNotes(options = {}) {
  const engine = new FeynmanPublishingEngine({ root: options.root || process.cwd() });
  const manifest = engine.syncPublishableNotes();
  // 规则5: 发布前写 runtime/publish/report.md
  const reportDir = require('path').join(engine.root, 'runtime', 'publish');
  require('fs').mkdirSync(reportDir, { recursive: true });
  const reportLines = [
    `# Publish Collection Report`,
    `Generated: ${manifest.generatedAt}`,
    '',
    `## Copied (${manifest.copied.length})`,
    ...manifest.copied.map(item => `- ${item.title} → ${item.target}`),
    '',
    `## Skipped (${manifest.skipped.length})`,
    ...manifest.skipped.map(item => `- ${item.path}: ${item.reason}`),
    ''
  ];
  require('fs').writeFileSync(require('path').join(reportDir, 'report.md'), reportLines.join('\n'));
  return manifest;
}

module.exports = { collectPublicNotes };
