const fs = require('fs');
const path = require('path');

function readText(filePath) {
  try {
    return fs.readFileSync(filePath, 'utf8');
  } catch (_) {
    return '';
  }
}

function scanAcceptance(root) {
  const matrix = readText(path.join(root, 'docs', 'acceptance', 'ACCEPTANCE_MATRIX.md'));
  const verifyAll = readText(path.join(root, 'scripts', 'verify_all.sh'));
  const requiredMatrixTerms = [
    'Self-Hosted Autonomous AegisFlow',
    'Readiness Audit',
    'Self-hosted Git',
    'Plugin Registry',
    'Source Collectors',
    'Multi-Agent Workflow'
  ];
  const requiredVerifyGroups = [
    '[SelfHost]',
    '[KnowledgeOps]',
    '[BotOps]',
    '[CodexAutopilot]',
    '[Plugins]',
    '[Readiness]'
  ];

  return {
    matrix: requiredMatrixTerms.map((term) => ({ term, exists: matrix.includes(term) })),
    verifyAll: requiredVerifyGroups.map((term) => ({ term, exists: verifyAll.includes(term) }))
  };
}

module.exports = {
  scanAcceptance
};
