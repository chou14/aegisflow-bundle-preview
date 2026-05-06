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

/**
 * 使用真实 TrendShift adapter 抓取 Top N 项目并送入 inbox。
 */
async function fetchRealTrendItems(source = 'trendshift', limit = 10) {
  let fetchTrendingRepos;
  try {
    const adapter = require('./trendshift-adapter');
    fetchTrendingRepos = adapter.fetchTrendingRepos;
  } catch (_) {
    throw Object.assign(
      new Error('TrendShift adapter not available: apps/worker-botops/trendshift-adapter.js'),
      { code: 'TREND_ADAPTER_NOT_FOUND' }
    );
  }

  const repos = await fetchTrendingRepos({ limit, resolveGithub: true });
  const items = repos
    .filter((r) => r.githubUrl)
    .map((r, index) => ({
      id: `trend_${crypto.randomUUID()}`,
      source,
      title: `${r.title || `#${r.rank}`} — ${r.githubUrl}`,
      url: r.githubUrl,
      repo: r.githubUrl.replace(/^https:\/\/github\.com\//, ''),
      description: r.description || '',
      rank: r.rank,
      trendshiftUrl: r.trendshiftUrl,
      status: 'pending',
      publish: false,
      createdAt: nowIso(),
      evidence: `fetched from trendshift.io at ${r.fetchedAt}${r.error ? ` (warning: ${r.error})` : ''}`
    }));

  if (items.length === 0) {
    throw Object.assign(
      new Error('No GitHub URLs resolved from TrendShift'),
      { code: 'TREND_NO_RESULTS' }
    );
  }

  return items;
}

/**
 * @param {string} root - 项目根目录
 * @param {Object} options
 * @param {string} options.source - 来源标识，默认 trendshift
 * @param {boolean} options.dryRun - 是否 dry-run
 * @param {number} options.limit - Top N 数量，默认 10
 */
async function runTrend(root, options = {}) {
  const source = String(options.source || 'trendshift').toLowerCase();
  const dryRun = options.dryRun !== false;

  // dry-run：使用固定样例
  if (dryRun) {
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

  // 真实抓取
  let items;
  try {
    items = await fetchRealTrendItems(source, options.limit || 10);
  } catch (error) {
    throw Object.assign(
      new Error(`TrendShift fetch failed: ${error.message}`),
      { code: error.code || 'TREND_FETCH_FAILED' }
    );
  }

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
    dryRun: false,
    items,
    itemsWithGithubUrl: items.filter((i) => i.url && i.url.includes('github.com')).length,
    inboxResults,
    publish: false
  };
}

module.exports = {
  runTrend,
  fetchRealTrendItems,
  dryRunTrendItems
};
