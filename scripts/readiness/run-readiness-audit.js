#!/usr/bin/env node
const path = require('path');
const { runAudit } = require('../../apps/worker-readiness-audit');

const ROOT = path.resolve(__dirname, '../..');

const audit = runAudit({ root: ROOT, write: true });
console.log(JSON.stringify({
  ok: true,
  score: audit.summary.score,
  report: audit.artifacts.reportPath,
  json: audit.artifacts.jsonPath
}, null, 2));
