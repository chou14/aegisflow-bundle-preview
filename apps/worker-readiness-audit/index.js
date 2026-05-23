const path = require('path');
const { scanModules } = require('./scan-modules');
const { scanRoutes } = require('./scan-routes');
const { scanScripts } = require('./scan-scripts');
const { scanAcceptance } = require('./scan-acceptance');
const { computeSummary, writeReports } = require('./generate-gap-report');

function runAudit(options = {}) {
  const root = path.resolve(options.root || process.cwd());
  const modules = scanModules(root);
  const audit = {
    ok: true,
    generatedAt: new Date().toISOString(),
    root,
    summary: computeSummary(modules),
    modules,
    routes: scanRoutes(root),
    scripts: scanScripts(root),
    acceptance: scanAcceptance(root)
  };
  if (options.write !== false) {
    audit.artifacts = writeReports(root, audit);
  }
  return audit;
}

function main() {
  const args = process.argv.slice(2);
  const root = args.includes('--root') ? args[args.indexOf('--root') + 1] : path.resolve(__dirname, '../..');
  const audit = runAudit({ root, write: !args.includes('--no-write') });
  console.log(JSON.stringify({
    ok: audit.ok,
    score: audit.summary.score,
    complete: audit.summary.complete,
    partial: audit.summary.partial,
    missing: audit.summary.missing,
    artifacts: audit.artifacts || null
  }, null, 2));
  if (args.includes('--fail-on-missing') && audit.summary.missing > 0) {
    process.exit(1);
  }
}

if (require.main === module) {
  main();
}

module.exports = {
  runAudit
};
