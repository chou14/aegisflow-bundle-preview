/**
 * Twitter/X API v2 采集适配器。
 *
 * 调用 X API v2 获取指定账户的近期推文，
 * 从推文文本中提取 GitHub 仓库 URL，返回结构化数据供工程拆解队列消费。
 *
 * 拉取流程：
 *   1. 通过 GET /2/users/by/username/:username 获取用户 ID
 *   2. 通过 GET /2/users/:id/tweets 获取近期推文（含 entities.urls）
 *   3. 提取 GitHub URL 并归一化
 *   4. 返回 { id, username, text, githubUrls, url, createdAt } 列表
 *
 * 使用方式：
 *   const { fetchRecentTweets, searchTechTweets } = require('./twitter-api-adapter');
 *   const items = await fetchRecentTweets({ accounts: ['alice2024'], limit: 20 });
 *
 * 认证方式：Bearer Token，从 config/book-digest/providers.example.json 读取。
 *   providers[0].twitter.BEARER_TOKEN
 *
 * Java 类比：
 *   Twitter API = Spring 的 @FeignClient 声明的远程服务
 *   adapter 自身 = Service 层的业务组装
 *   推文提取 = MyBatis 的 ResultMap 映射
 */

const crypto = require('crypto');
const path = require('path');
const fs = require('fs');

const { createLogger } = require('../../packages/structured-logger');

const GITHUB_URL_PATTERN = /https?:\/\/github\.com\/([^/\s#?"'),;]+)\/([^/\s#?.,;]+)/gi;
const TWITTER_API_BASE = 'https://api.twitter.com/2';

function nowIso() {
  return new Date().toISOString();
}

/**
 * 从 providers 配置中读取 Twitter Bearer Token。
 * 查找顺序：环境变量 → config/book-digest/providers.json → config/providers.local.json
 */
function loadBearerToken(root) {
  const envToken = process.env.TWITTER_BEARER_TOKEN || process.env.X_BEARER_TOKEN;
  if (envToken) return envToken;

  const providerPaths = [
    path.join(root, 'config', 'book-digest', 'providers.json'),
    path.join(root, 'config', 'providers.local.json')
  ];

  for (const p of providerPaths) {
    if (!fs.existsSync(p)) continue;
    try {
      const config = JSON.parse(fs.readFileSync(p, 'utf8'));
      const providers = config.providers || [];
      for (const provider of providers) {
        if (provider.twitter && provider.twitter.BEARER_TOKEN) {
          return provider.twitter.BEARER_TOKEN;
        }
      }
    } catch (_) { /* 跳过无法解析的配置 */ }
  }
  return null;
}

/**
 * 标准化 GitHub repo URL，提取 owner/repo。
 */
function parseGithubRepoUrl(url) {
  const clean = String(url || '').replace(/['"」，。！？；、,.!?:;]+$/g, '').trim();
  const match = clean.match(/^https?:\/\/github\.com\/([^/\s#?]+)\/([^/\s#?.]+)/i);
  if (!match) return null;
  const owner = match[1].replace(/\.git$/i, '');
  const repo = match[2].replace(/\.git$/i, '');
  if (!owner || !repo) return null;
  return `https://github.com/${owner}/${repo}`;
}

/**
 * 从推文文本中提取所有 GitHub 仓库 URL（去重、排序）。
 */
function extractGithubUrls(text) {
  const urls = new Set();
  let match;
  while ((match = GITHUB_URL_PATTERN.exec(String(text || ''))) !== null) {
    const normalized = parseGithubRepoUrl(match[0]);
    if (normalized) urls.add(normalized);
  }
  return [...urls].sort();
}

/**
 * X API v2 请求封装。自动附加 Authorization header。
 */
async function xApiRequest(urlPath, bearerToken, options = {}) {
  const url = `${TWITTER_API_BASE}${urlPath}`;
  const method = options.method || 'GET';
  const fetchOptions = {
    method,
    headers: {
      Authorization: `Bearer ${bearerToken}`,
      'User-Agent': 'AegisFlow-TwitterAdapter/0.1',
      Accept: 'application/json'
    }
  };
  if (options.body) {
    fetchOptions.headers['Content-Type'] = 'application/json';
    fetchOptions.body = JSON.stringify(options.body);
  }
  const response = await fetch(url, fetchOptions);
  if (!response.ok) {
    const text = await response.text().catch(() => '');
    throw Object.assign(
      new Error(`X API ${response.status} ${response.statusText}: ${text.slice(0, 200)}`),
      { status: response.status, body: text }
    );
  }
  return response.json();
}

/**
 * 通过 username 获取 X 用户 ID。
 */
async function userIdByUsername(username, bearerToken) {
  const data = await xApiRequest(
    `/users/by/username/${encodeURIComponent(username)}`,
    bearerToken
  );
  return data?.data?.id || null;
}

/**
 * 获取指定用户的近期推文。
 *
 * @param {string} userId - X 用户 ID
 * @param {string} bearerToken - API Bearer Token
 * @param {Object} options
 * @param {number} options.maxResults - 每次请求最多返回条数（5-100，默认 10）
 * @param {string} options.sinceId - 从指定推文 ID 之后开始拉取
 */
async function userTweets(userId, bearerToken, options = {}) {
  const maxResults = Math.max(5, Math.min(100, Number(options.maxResults || 10)));
  const params = new URLSearchParams({
    'tweet.fields': 'created_at,entities,text,author_id',
    max_results: String(maxResults)
  });
  if (options.sinceId) params.set('since_id', options.sinceId);
  // 排除转推和回复，只获取原创推文
  params.set('exclude', 'retweets,replies');

  const data = await xApiRequest(
    `/users/${encodeURIComponent(userId)}/tweets?${params.toString()}`,
    bearerToken
  );
  return data?.data || [];
}

/**
 * 搜索近期推文（X API v2 仅支持过去7天，仅限 Basic/Pro 计划）。
 */
async function searchRecentTweets(query, bearerToken, options = {}) {
  const maxResults = Math.max(10, Math.min(100, Number(options.maxResults || 10)));
  const params = new URLSearchParams({
    query: String(query),
    'tweet.fields': 'created_at,entities,text,author_id',
    max_results: String(maxResults)
  });
  const data = await xApiRequest(
    `/tweets/search/recent?${params.toString()}`,
    bearerToken
  );
  return data?.data || [];
}

/**
 * 主入口：从指定账户获取近期推文，提取 GitHub URL。
 *
 * @param {Object} options
 * @param {string} options.root - 项目根目录
 * @param {string[]} options.accounts - X 账户列表（username，不含 @）
 * @param {number} options.limit - 每账户最大推文数，默认 10
 * @param {boolean} options.dryRun - 仅模拟不联网，默认 false
 * @param {string} options.bearerToken - 手动传入 token（优先于配置文件）
 * @returns {Promise<Object>} { ok, items: [...], errors: [...] }
 *
 * Java 类比：
 *   类似于 Spring 的 @Scheduled 定时任务调用 FeignClient（X API），
 *   返回 DTO 列表后由 Service 层（trend-scheduler）组装成领域对象。
 */
async function fetchRecentTweets(options = {}) {
  const root = String(options.root || process.cwd());
  const accounts = (options.accounts || []).filter(Boolean).map((a) => String(a).replace(/^@/, '').trim());
  const limit = Math.max(1, Math.min(100, Number(options.limit || 10)));
  const dryRun = options.dryRun === true;
  const bearerToken = options.bearerToken || loadBearerToken(root);
  const fetchedAt = nowIso();
  const log = options.logger || createLogger({ root, module: 'twitter' });

  if (dryRun) {
    return {
      ok: true,
      dryRun: true,
      source: 'twitter_api',
      items: accounts.map((account) => ({
        id: `tw_dry_${crypto.randomUUID()}`,
        username: account,
        text: `[DRY-RUN] 模拟推文来自 @${account}`,
        githubUrls: [],
        url: null,
        fetchedAt,
        source: 'twitter_api',
        status: 'pending',
        evidence: 'dry-run fixture; no API calls made'
      })),
      errors: [],
      fetchedAt
    };
  }

  if (!bearerToken) {
    log.warn('fetch', { decision: 'skip_no_token', reason: 'BEARER_TOKEN not configured' });
    return {
      ok: false,
      dryRun: false,
      source: 'twitter_api',
      items: [],
      errors: [{ message: 'BEARER_TOKEN not configured in providers or env TWITTER_BEARER_TOKEN' }],
      fetchedAt
    };
  }

  if (accounts.length === 0) {
    log.warn('fetch', { decision: 'skip_no_accounts', reason: 'No accounts specified' });
    return {
      ok: false,
      dryRun: false,
      source: 'twitter_api',
      items: [],
      errors: [{ message: 'No accounts specified' }],
      fetchedAt
    };
  }

  log.info('fetch.start', { assumptions: ['API accessible'], extra: { accounts, limit } });
  const startMs = Date.now();

  const allItems = [];
  const allErrors = [];

  for (const account of accounts) {
    const acctStart = Date.now();
    try {
      const uid = await userIdByUsername(account, bearerToken);
      if (!uid) {
        allErrors.push({ account, message: `User not found: @${account}` });
        log.warn('fetch.user_lookup', { extra: { account }, error: { message: 'User not found' } });
        continue;
      }
      const tweets = await userTweets(uid, bearerToken, { maxResults: limit });
      log.ok('fetch.user_tweets', { costMs: Date.now() - acctStart, extra: { account, tweets: tweets.length } });

      for (const tweet of tweets) {
        const githubUrls = extractGithubUrls(tweet.text);
        const primaryUrl = githubUrls.length > 0 ? githubUrls[0] : null;
        allItems.push({
          id: `tw_${tweet.id}`,
          username: account,
          tweetId: tweet.id,
          text: tweet.text,
          githubUrls,
          url: primaryUrl,
          fetchedAt,
          createdAt: tweet.created_at || null,
          source: 'twitter_api',
          status: 'pending'
        });
      }
    } catch (error) {
      log.errorLog('fetch.error', { error, extra: { account }, costMs: Date.now() - acctStart });
      allErrors.push({
        account,
        message: String(error.message || error).slice(0, 300),
        status: error.status || null
      });
    }
  }

  log.ok('fetch.done', {
    costMs: Date.now() - startMs,
    extra: { fetched: allItems.length, withGithub: allItems.filter((i) => i.githubUrls.length > 0).length, errors: allErrors.length }
  });

  return {
    ok: allErrors.length === 0 || allItems.length > 0,
    dryRun: false,
    source: 'twitter_api',
    items: allItems,
    errors: allErrors,
    withGithubUrl: allItems.filter((i) => i.githubUrls.length > 0).length,
    fetchedAt
  };
}

module.exports = {
  fetchRecentTweets,
  searchRecentTweets,
  extractGithubUrls,
  parseGithubRepoUrl,
  loadBearerToken,
  userIdByUsername,
  userTweets
};
