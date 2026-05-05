const fs = require('fs');
const path = require('path');

function ensureDir(dirPath) {
  fs.mkdirSync(dirPath, { recursive: true });
}

function statusLabel(status) {
  if (status === 'complete') return '完成';
  if (status === 'partial') return '部分完成';
  return '未完成';
}

function computeSummary(modules) {
  const complete = modules.filter((item) => item.status === 'complete').length;
  const partial = modules.filter((item) => item.status === 'partial').length;
  const missing = modules.filter((item) => item.status === 'missing').length;
  const score = modules.length ? Math.round(((complete + partial * 0.5) / modules.length) * 100) : 0;
  return {
    total: modules.length,
    complete,
    partial,
    missing,
    score
  };
}

function renderModule(module) {
  const lines = [
    `### ${module.module}`,
    '',
    '```yaml',
    `module: ${module.module}`,
    `status: ${module.status}`,
    'required_files:',
    ...module.required_files.map((file) => `  - ${file}`),
    'missing:',
    ...(module.missing.length ? module.missing.map((file) => `  - ${file}`) : ['  - none']),
    'acceptance:',
    ...module.acceptance.map((command) => `  - ${JSON.stringify(command)}`),
    'next_codex_tasks:',
    ...(module.next_codex_tasks.length ? module.next_codex_tasks.map((task) => `  - ${task}`) : ['  - none']),
    '```'
  ];
  return lines.join('\n');
}

function renderReport(audit) {
  const summary = audit.summary;
  const moduleRows = audit.modules.map((item) => (
    `| ${item.module} | ${statusLabel(item.status)} | ${item.missing.length} | ${item.acceptance.map((cmd) => '`' + cmd + '`').join('<br>')} |`
  ));
  const missingTasks = audit.modules
    .filter((item) => item.next_codex_tasks.length)
    .flatMap((item) => item.next_codex_tasks.map((task) => `- ${task}: ${item.module}`));

  return [
    '# Personal OS Readiness Report',
    '',
    `Generated at: ${audit.generatedAt}`,
    '',
    `System completeness: ${summary.score}%`,
    '',
    '| Status | Count |',
    '|---|---:|',
    `| Complete | ${summary.complete} |`,
    `| Partial | ${summary.partial} |`,
    `| Missing | ${summary.missing} |`,
    `| Total | ${summary.total} |`,
    '',
    '## Module Matrix',
    '',
    '| Module | Status | Missing Files | Acceptance |',
    '|---|---|---:|---|',
    ...moduleRows,
    '',
    '## Suggested Codex Tasks',
    '',
    ...(missingTasks.length ? missingTasks : ['- none']),
    '',
    '## Route Checks',
    '',
    '| Route | Exists |',
    '|---|---|',
    ...audit.routes.map((item) => `| \`${item.route}\` | ${item.exists ? 'yes' : 'no'} |`),
    '',
    '## Acceptance Wiring',
    '',
    '### Matrix Terms',
    '',
    ...audit.acceptance.matrix.map((item) => `- ${item.exists ? '[x]' : '[ ]'} ${item.term}`),
    '',
    '### verify_all Groups',
    '',
    ...audit.acceptance.verifyAll.map((item) => `- ${item.exists ? '[x]' : '[ ]'} ${item.term}`),
    '',
    '## Module Details',
    '',
    ...audit.modules.map(renderModule),
    ''
  ].join('\n');
}

function writeReports(root, audit) {
  const readinessDir = path.join(root, 'artifacts', 'readiness');
  ensureDir(readinessDir);
  const reportPath = path.join(readinessDir, 'PERSONAL_OS_READINESS_REPORT.md');
  const jsonPath = path.join(readinessDir, 'personal-os-readiness-report.json');
  fs.writeFileSync(reportPath, renderReport(audit), 'utf8');
  fs.writeFileSync(jsonPath, JSON.stringify(audit, null, 2), 'utf8');
  return {
    reportPath: path.relative(root, reportPath).replace(/\\/g, '/'),
    jsonPath: path.relative(root, jsonPath).replace(/\\/g, '/')
  };
}

module.exports = {
  computeSummary,
  renderReport,
  writeReports
};
