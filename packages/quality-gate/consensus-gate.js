const REQUIRED_SECTIONS = [
  'question',
  'participantSummaries',
  'disagreements',
  'agreements',
  'objections',
  'finalJudgement',
  'personalOsMigration',
  'tasks',
  'mermaid',
  'uncertainties'
];

function textOf(value) {
  if (value == null) return '';
  if (typeof value === 'string') return value;
  try {
    return JSON.stringify(value);
  } catch (_) {
    return String(value);
  }
}

function validateConsensusReport(report = {}) {
  const errors = [];
  for (const key of REQUIRED_SECTIONS) {
    const value = report[key];
    if (Array.isArray(value)) {
      if (!value.length) errors.push(`missing required consensus section: ${key}`);
    } else if (!String(value || '').trim()) {
      errors.push(`missing required consensus section: ${key}`);
    }
  }
  const text = textOf(report);
  if (/(analysis_mode\s*=\s*fallback|fallback_template|占位|待补充|TODO\b)/i.test(text)) {
    errors.push('consensus report contains fallback or placeholder text');
  }
  if (report.publish !== false) errors.push('consensus report must keep publish:false');
  if (!Array.isArray(report.models) || report.models.length < 3) errors.push('consensus report requires at least three model participants');
  return { ok: errors.length === 0, errors };
}

function assertConsensusReport(report = {}) {
  const result = validateConsensusReport(report);
  if (!result.ok) {
    const error = new Error(`consensus quality gate failed: ${result.errors.join('; ')}`);
    error.code = 'CONSENSUS_QUALITY_GATE_FAILED';
    error.qualityGate = result;
    throw error;
  }
  return result;
}

module.exports = {
  validateConsensusReport,
  assertConsensusReport
};
