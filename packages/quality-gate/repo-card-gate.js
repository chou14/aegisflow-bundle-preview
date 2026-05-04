const { validateDecomposition, assertQuality } = require('../ingest/quality-gate');

function rejectFallbackCard(meta = {}) {
  const mode = String(meta.analysisMode || meta.analysis_mode || '').trim();
  if (mode && mode !== 'llm') {
    const error = new Error(`fallback card rejected: analysis_mode=${mode}`);
    error.code = 'FALLBACK_CARD_REJECTED';
    throw error;
  }
  return true;
}

module.exports = {
  validateDecomposition,
  assertQuality,
  rejectFallbackCard
};
