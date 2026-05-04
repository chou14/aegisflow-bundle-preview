const crypto = require('crypto');
const { handleInbox } = require('./inbox-router');

function nowIso() {
  return new Date().toISOString();
}

function dryRunTrendItems(source = 'trendshift') {
  return [
    {
      id: `trend_${crypto.randomUUID()}`,
      source,
      title: 'GitHub trend candidate: agent knowledge inbox',
      url: 'https://github.com/trending',
      repo: '',
      status: 'pending',
      publish: false,
      createdAt: nowIso(),
      evidence: 'dry-run fixture; real adapter must fetch external source explicitly'
    },
    {
      id: `trend_${crypto.randomUUID()}`,
      source,
      title: 'TrendShift candidate: repository decomposition queue',
      url: 'https://trendshift.io/github-trending-repositories',
      repo: '',
      status: 'pending',
      publish: false,
      createdAt: nowIso(),
      evidence: 'dry-run fixture; no network assumptions'
    }
  ];
}

function runTrend(root, options = {}) {
  const source = String(options.source || 'trendshift').toLowerCase();
  if (options.dryRun !== true) {
    const error = new Error('trend scheduler currently requires dryRun=true until source credentials/adapters are configured');
    error.code = 'TREND_SOURCE_NOT_CONFIGURED';
    throw error;
  }
  const items = dryRunTrendItems(source);
  const inboxResults = items.map((item) => handleInbox(root, {
    platform: source,
    channelId: `${source}-daily`,
    messageId: item.id,
    sender: { id: source, name: source },
    raw: {
      text: `${item.title} ${item.url}`,
      timestamp: item.createdAt
    },
    extracted: {
      links: [item.url],
      commands: [],
      mentionsBot: false
    }
  }));
  return {
    ok: true,
    source,
    dryRun: true,
    items,
    inboxResults,
    publish: false
  };
}

module.exports = {
  runTrend,
  dryRunTrendItems
};
