/**
 * TrendShift Top10 真实适配器。
 *
 * 从 https://trendshift.io/github-trending-repositories 抓取当日 Top N 开源项目，
 * 解析出实际 GitHub 仓库地址，返回结构化数据供工程拆解队列消费。
 *
 * 拉取流程：
 *   1. 抓取首页 → 提取 repo 卡片（trendshift 内部链接 + 名称）
 *   2. 逐个抓取 detail 页 → 提取实际 GitHub URL
 *   3. 返回 { repo, url, title, description, rank } 列表
 *
 * 使用方式：
 *   const { fetchTrendingRepos } = require('./trendshift-adapter');
 *   const items = await fetchTrendingRepos({ limit: 10 });
 */

const GITHUB_URL_PATTERN = /https?:\/\/github\.com\/([^/\s#?"')\]]+)\/([^/\s#?.]+)/gi;

function nowIso() {
  return new Date().toISOString();
}

/**
 * 从 trendshift.io 首页提取 repo 卡片信息。
 * 每个卡片包含 trendshift 内部链接（/repository/NNN/slug）和 h2 标题。
 */
function parseTrendshiftHomePage(html, limit = 10) {
  const items = [];

  // trendshift.io 首页结构：每个 repo 卡片由 <a> 链接 + <h2> 标题 + <p> 描述组成
  const cardPattern = /<a[^>]*href="(\/repository\/\d+[^"]*)"[^>]*>\s*[\s\S]*?<h2[^>]*>([\s\S]*?)<\/h2>/gi;
  let match;
  while ((match = cardPattern.exec(html)) !== null && items.length < limit) {
    const repoSlug = match[1];
    const title = String(match[2] || '').replace(/<[^>]+>/g, '').replace(/\s+/g, ' ').trim();
    if (!title) continue;

    // 尝试提取描述（紧跟 h2 的 p 标签）
    const descPattern = new RegExp(
      escapeRegExp(repoSlug) + `[\\s\\S]{0,2000}?<p[^>]*>([\\s\\S]*?)<\\/p>`,
      'i'
    );
    const descMatch = html.match(descPattern);
    const description = descMatch
      ? String(descMatch[1]).replace(/<[^>]+>/g, '').replace(/\s+/g, ' ').trim()
      : '';

    items.push({
      rank: items.length + 1,
      trendshiftUrl: `https://trendshift.io${repoSlug}`,
      title,
      description,
      githubUrl: null // 需要从 detail 页解析
    });
  }
  return items;
}

/**
 * 从 trendshift.io detail 页提取 GitHub 仓库地址。
 */
function extractGithubUrlFromDetail(html) {
  const match = html.match(GITHUB_URL_PATTERN);
  if (!match) return null;

  // 取第一个匹配的 GitHub repo URL（非 /trending 等非 repo 链接）
  for (const url of match) {
    const parsed = parseGithubRepoUrl(url);
    if (parsed) return parsed;
  }
  return null;
}

/**
 * 标准化 GitHub repo URL，同时提取 owner/repo。
 */
function parseGithubRepoUrl(url) {
  const clean = String(url || '').replace(/[，。！？；、,.!?:;'"]+$/g, '').trim();
  const match = clean.match(/^https?:\/\/github\.com\/([^/\s#?]+)\/([^/\s#?.]+)/i);
  if (!match) return null;
  const owner = match[1].replace(/\.git$/i, '');
  const repo = match[2].replace(/\.git$/i, '');
  if (!owner || !repo) return null;
  return `https://github.com/${owner}/${repo}`;
}

function escapeRegExp(string) {
  return String(string || '').replace(/[.*+?^${}()|[\]\\/]/g, '\\$&');
}

async function fetchText(url, headers = {}) {
  const response = await fetch(url, {
    headers: {
      'User-Agent': 'AegisFlow-TrendShift/0.1',
      Accept: 'text/html,application/json;q=0.9,*/*;q=0.8',
      ...headers
    }
  });
  if (!response.ok) {
    throw new Error(`fetch failed ${response.status} ${response.statusText} for ${url}`);
  }
  return response.text();
}

/**
 * 主入口：获取 trendshift.io 当日 Top N 项目，返回 GitHub URL 列表。
 *
 * @param {Object} options
 * @param {number} options.limit - 要获取的项目数量，默认 10
 * @param {boolean} options.resolveGithub - 是否逐个抓取 detail 页获取 GitHub URL，默认 true
 * @param {number} options.timeoutMs - 单个请求超时，默认 15000
 * @returns {Promise<Array>} [{ rank, title, description, githubUrl, trendshiftUrl, fetchedAt }]
 */
async function fetchTrendingRepos(options = {}) {
  const limit = Math.max(1, Math.min(20, Number(options.limit || 10)));
  const resolveGithub = options.resolveGithub !== false;
  const timeoutMs = Number(options.timeoutMs || 15000);
  const fetchedAt = nowIso();

  // Step 1: 抓取首页
  const homeHtml = await fetchText('https://trendshift.io/github-trending-repositories');
  const items = parseTrendshiftHomePage(homeHtml, limit);

  if (items.length === 0) {
    throw new Error('No repositories found on TrendShift homepage');
  }

  // Step 2: 逐个抓取 detail 页获取 GitHub URL
  if (resolveGithub) {
    const resolved = [];
    for (const item of items) {
      try {
        const detailHtml = await fetchText(item.trendshiftUrl);
        const githubUrl = extractGithubUrlFromDetail(detailHtml);
        resolved.push({
          ...item,
          githubUrl,
          fetchedAt
        });
      } catch (error) {
        // 单个 detail 页失败不阻塞整体流程
        resolved.push({
          ...item,
          githubUrl: null,
          fetchedAt,
          error: String(error.message || error).slice(0, 200)
        });
      }
    }
    return resolved;
  }

  return items.map((item) => ({ ...item, fetchedAt }));
}

module.exports = {
  fetchTrendingRepos,
  parseTrendshiftHomePage,
  extractGithubUrlFromDetail,
  parseGithubRepoUrl
};
