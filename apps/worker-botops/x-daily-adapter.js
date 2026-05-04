function normalizeXDailyInput(input = {}) {
  const text = String(input.text || input.raw?.text || '').trim();
  const url = String(input.url || '').trim();
  return {
    source: 'x',
    title: String(input.title || text.slice(0, 120) || 'GitHub_Daily forwarded item').trim(),
    url,
    text,
    status: 'pending',
    publish: false
  };
}

module.exports = {
  normalizeXDailyInput
};
