#!/usr/bin/env node
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { pushFeishuSummary } = require('./push-feishu');

const ROOT = path.resolve(__dirname, '../..');
const LOCAL_SOURCES = path.join(__dirname, 'sources.local.json');
const DEFAULT_SOURCES = fs.existsSync(LOCAL_SOURCES)
  ? LOCAL_SOURCES
  : path.join(__dirname, 'sources.example.json');
const OUTPUT_ROOT = path.join(ROOT, 'knowledge', 'daily-reading');
const REPO_CARDS_ROOT = path.join(OUTPUT_ROOT, 'repo-cards');
const FEYNMAN_ROOT = path.join(OUTPUT_ROOT, 'feynman');

function nowIso() {
  return new Date().toISOString();
}

function todayKey(date = new Date()) {
  return date.toISOString().slice(0, 10);
}

function ensureDir(dirPath) {
  fs.mkdirSync(dirPath, { recursive: true });
}

function readJson(filePath, fallback) {
  try {
    return JSON.parse(fs.readFileSync(filePath, 'utf8'));
  } catch (_) {
    return fallback;
  }
}

function writeText(filePath, value) {
  ensureDir(path.dirname(filePath));
  fs.writeFileSync(filePath, value);
}

function slugify(value, fallback = 'item') {
  const cleaned = String(value || '')
    .normalize('NFKD')
    .replace(/[^\w\s.-]/g, '')
    .trim()
    .replace(/[\s_.]+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '')
    .toLowerCase();
  return cleaned || fallback;
}

function sha(value) {
  return crypto.createHash('sha256').update(String(value)).digest('hex').slice(0, 12);
}

function compact(value, limit = 520) {
  const normalized = String(value || '').replace(/\s+/g, ' ').trim();
  if (normalized.length <= limit) return normalized;
  return `${normalized.slice(0, limit - 1).trim()}...`;
}

function stripHtml(value) {
  return String(value || '')
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/\s+/g, ' ')
    .trim();
}

async function fetchText(url, headers = {}) {
  const response = await fetch(url, {
    headers: {
      'user-agent': 'AegisFlow-Daily-Reading/0.1',
      accept: 'application/json,text/html,application/rss+xml,text/xml;q=0.9,*/*;q=0.8',
      ...headers
    }
  });
  if (!response.ok) {
    throw new Error(`fetch failed ${response.status} ${response.statusText}`);
  }
  return response.text();
}

function itemsFromRss(raw, source, limit) {
  const items = [];
  const itemPattern = /<item[\s\S]*?<\/item>|<entry[\s\S]*?<\/entry>/gi;
  const matches = String(raw || '').match(itemPattern) || [];
  for (const block of matches.slice(0, limit)) {
    const title = firstXml(block, ['title']) || source.name;
    const link = firstXml(block, ['link']) || firstXmlAttr(block, 'link', 'href') || source.url || '';
    const description = firstXml(block, ['description', 'summary', 'content:encoded', 'content']) || '';
    items.push(normalizeItem({
      sourceId: source.id,
      sourceType: source.type,
      sourceName: source.name,
      title,
      url: link,
      summary: stripHtml(description),
      tags: source.tags || []
    }));
  }
  return items;
}

function firstXml(block, names) {
  for (const name of names) {
    const match = String(block || '').match(new RegExp(`<${name}[^>]*>([\\s\\S]*?)<\\/${name}>`, 'i'));
    if (match) return stripHtml(match[1].replace(/^<!\[CDATA\[|\]\]>$/g, ''));
  }
  return '';
}

function firstXmlAttr(block, tag, attr) {
  const match = String(block || '').match(new RegExp(`<${tag}[^>]*\\s${attr}=["']([^"']+)["'][^>]*>`, 'i'));
  return match ? match[1] : '';
}

function normalizeItem(input) {
  const title = String(input.title || input.url || 'Untitled reading item').trim();
  const url = String(input.url || '').trim();
  return {
    id: sha(`${input.sourceId || input.sourceName}:${title}:${url}`),
    sourceId: input.sourceId || 'manual',
    sourceType: input.sourceType || 'manual',
    sourceName: input.sourceName || input.sourceId || 'Manual',
    title,
    url,
    summary: compact(input.summary || input.description || input.content || title, 900),
    tags: Array.from(new Set([...(input.tags || []), input.sourceType || 'manual'])).filter(Boolean),
    collectedAt: nowIso()
  };
}

async function collectSource(source, options = {}) {
  const limit = Number(source.limit || options.limit || 5);
  if (source.enabled === false) return [];
  if (source.type === 'manual') {
    return (source.items || []).slice(0, limit).map((item) => normalizeItem({ ...item, sourceId: source.id, sourceType: source.type, sourceName: source.name, tags: source.tags }));
  }
  if (source.type === 'inbox') {
    const inboxDir = path.resolve(ROOT, source.path || 'knowledge/daily-reading/inbox');
    if (!fs.existsSync(inboxDir)) return [];
    return fs.readdirSync(inboxDir)
      .filter((name) => /\.(md|txt)$/i.test(name))
      .slice(0, limit)
      .map((name) => {
        const raw = fs.readFileSync(path.join(inboxDir, name), 'utf8');
        const title = raw.match(/^#\s+(.+)$/m)?.[1] || name.replace(/\.(md|txt)$/i, '');
        return normalizeItem({ sourceId: source.id, sourceType: source.type, sourceName: source.name, title, summary: raw, tags: source.tags });
      });
  }
  if (source.type === 'github') {
    return collectGithub(source, limit);
  }
  if (source.type === 'trendshift') {
    return collectTrendshift(source, limit);
  }
  if (['openai', 'claude', 'rss', 'url'].includes(source.type)) {
    if (!source.url) return [];
    const raw = await fetchText(source.url);
    const rssItems = itemsFromRss(raw, source, limit);
    if (rssItems.length) return rssItems;
    const title = stripHtml(raw.match(/<title[^>]*>([\s\S]*?)<\/title>/i)?.[1] || source.name);
    return [normalizeItem({ sourceId: source.id, sourceType: source.type, sourceName: source.name, title, url: source.url, summary: stripHtml(raw), tags: source.tags })];
  }
  return [];
}

async function collectTrendshift(source, limit) {
  const url = source.url || 'https://trendshift.io/github-trending-repositories';
  const raw = await fetchText(url);
  // trendshift.io 页面结构：repository 卡片包含 h2 标题和链接
  const items = [];
  const cardPattern = /<a[^>]*href="(\/repository\/\d+[^"]*)"[^>]*>[\s\S]*?<h2[^>]*>([\s\S]*?)<\/h2>/gi;
  let match;
  while ((match = cardPattern.exec(raw)) !== null && items.length < limit) {
    const repoPath = match[1];
    const title = stripHtml(match[2]).trim();
    if (!title) continue;
    const fullUrl = repoPath.startsWith('http') ? repoPath : `https://trendshift.io${repoPath}`;
    const descPattern = new RegExp(
      escapeRegExp(repoPath) + `[\\s\\S]{0,2000}?<p[^>]*>([\\s\\S]*?)<\\/p>`,
      'i'
    );
    const descMatch = raw.match(descPattern);
    const description = descMatch ? stripHtml(descMatch[1]).trim() : '';
    items.push(normalizeItem({
      sourceId: source.id,
      sourceType: source.type,
      sourceName: source.name,
      title,
      url: fullUrl,
      summary: description || `${title} — trending on TrendShift`,
      tags: [...(source.tags || []), 'trending'].filter(Boolean)
    }));
  }
  return items;
}

function escapeRegExp(string) {
  return string.replace(/[.*+?^${}()|[\]\\/]/g, '\\$&');
}

async function collectGithub(source, limit) {
  const headers = {};
  if (process.env.GITHUB_TOKEN) headers.authorization = `Bearer ${process.env.GITHUB_TOKEN}`;
  if (source.repo) {
    const repo = String(source.repo).replace(/^https:\/\/github\.com\//, '').replace(/\/$/, '');
    const raw = await fetchText(`https://api.github.com/repos/${repo}`, headers);
    const data = JSON.parse(raw);
    return [normalizeItem({
      sourceId: source.id,
      sourceType: source.type,
      sourceName: source.name,
      title: data.full_name || repo,
      url: data.html_url || `https://github.com/${repo}`,
      summary: data.description || `${repo} repository`,
      tags: [...(source.tags || []), data.language || 'repo'].filter(Boolean)
    })];
  }
  const query = encodeURIComponent(source.query || 'topic:ai stars:>1000');
  const raw = await fetchText(`https://api.github.com/search/repositories?q=${query}&sort=${source.sort || 'stars'}&order=desc&per_page=${limit}`, headers);
  const data = JSON.parse(raw);
  return (data.items || []).slice(0, limit).map((repo) => normalizeItem({
    sourceId: source.id,
    sourceType: source.type,
    sourceName: source.name,
    title: repo.full_name,
    url: repo.html_url,
    summary: `${repo.description || 'No description'} Stars: ${repo.stargazers_count}. Language: ${repo.language || 'unknown'}.`,
    tags: [...(source.tags || []), repo.language || 'repo'].filter(Boolean)
  }));
}

function rankAndDedupe(items, limit = 12) {
  const seen = new Set();
  const out = [];
  for (const item of items) {
    const key = `${item.url || item.title}`.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(item);
  }
  return out.slice(0, limit);
}

function cardMermaid(item) {
  const source = safeMermaidLabel(item.sourceName);
  const title = safeMermaidLabel(item.title);
  return [
    'flowchart TD',
    `  Source["${source}"] --> Item["${title}"]`,
    '  Item --> Why["为什么值得读"]',
    '  Item --> Concepts["关键概念"]',
    '  Concepts --> Action["可验证行动"]',
    '  Action --> Feynman["费曼复述"]',
    '  Feynman --> Knowledge["写入个人知识库"]'
  ].join('\n');
}

function safeMermaidLabel(value) {
  return String(value || '').replace(/["<>]/g, '').slice(0, 72);
}

function renderCard(item, dateKey) {
  const sourceLink = item.url ? `[${item.url}](${item.url})` : 'local inbox / manual';
  return [
    '---',
    `title: "${item.title.replace(/"/g, '\\"')}"`,
    'page_type: "daily_reading_card"',
    `source_type: "${item.sourceType}"`,
    `source_name: "${item.sourceName.replace(/"/g, '\\"')}"`,
    `date: "${dateKey}"`,
    'status: "draft"',
    'publish: false',
    `tags: [${item.tags.map((tag) => `"${String(tag).replace(/"/g, '\\"')}"`).join(', ')}]`,
    `source_url: "${item.url.replace(/"/g, '\\"')}"`,
    `collected_at: "${item.collectedAt}"`,
    '---',
    '',
    `# ${item.title}`,
    '',
    '## Why It Matters',
    '',
    compact(item.summary, 420) || 'This item needs manual review.',
    '',
    '## Engineering Reading DAG',
    '',
    '```mermaid',
    cardMermaid(item),
    '```',
    '',
    '## Component Lens',
    '',
    '- 数据层: 是否涉及存储、索引、缓存或同步。',
    '- 工程层: 是否体现模块边界、测试、部署、可观测性或 Git 管理。',
    '- 前端层: 是否涉及 H5、交互、懒加载、可视化或看板体验。',
    '- 自动化层: 是否能转成脚本、agent skill 或定时任务。',
    '',
    '## Feynman Prompt',
    '',
    `用 3 句话向一个没有背景的人解释：${item.title}。然后补一个你今天能验证的小动作。`,
    '',
    '## Source',
    '',
    `- ${sourceLink}`,
    ''
  ].join('\n');
}

function renderSummary(items, writtenCards, dateKey) {
  const mermaid = [
    'flowchart TD',
    '  Start[每日阅读触发] --> Sources[读取 sources]',
    '  Sources --> Collect[采集与去重]',
    '  Collect --> Cards[生成 Markdown + Mermaid 卡片]',
    '  Cards --> KB[knowledge/daily-reading]',
    '  KB --> Push[飞书摘要推送]',
    '  KB --> Review[费曼复述]'
  ].join('\n');
  return [
    '---',
    `title: "Daily Reading ${dateKey}"`,
    'page_type: "daily_reading_summary"',
    `date: "${dateKey}"`,
    'status: "draft"',
    'publish: false',
    'tags: ["daily-reading", "personal-os"]',
    `generated_at: "${nowIso()}"`,
    '---',
    '',
    `# Daily Reading ${dateKey}`,
    '',
    '## Workflow',
    '',
    '```mermaid',
    mermaid,
    '```',
    '',
    '## Today Cards',
    '',
    ...(items.length ? items.map((item, index) => `- ${index + 1}. ${item.title} (${item.sourceName})`) : ['- No cards collected.']),
    '',
    '## Written Files',
    '',
    ...(writtenCards.length ? writtenCards.map((file) => `- ${file}`) : ['- none']),
    ''
  ].join('\n');
}

function renderFeynman(items, dateKey) {
  return [
    `# Feynman Review ${dateKey}`,
    '',
    'Pick one item and answer in your own words.',
    '',
    ...items.map((item, index) => [
      `## ${index + 1}. ${item.title}`,
      '',
      '- What is the core idea?',
      '- Why does it matter for your Personal OS?',
      '- What small experiment can you run today?',
      ''
    ].join('\n'))
  ].join('\n');
}

async function runDailyReading(options = {}) {
  const dateKey = options.date || todayKey();
  const sourcePath = path.resolve(ROOT, options.sources || process.env.DAILY_READING_SOURCES || DEFAULT_SOURCES);
  const config = readJson(sourcePath, { sources: [] });
  ensureDir(OUTPUT_ROOT);
  ensureDir(REPO_CARDS_ROOT);
  ensureDir(FEYNMAN_ROOT);

  const collected = [];
  const errors = [];
  for (const source of config.sources || []) {
    try {
      collected.push(...await collectSource(source, { limit: config.limit || 12 }));
    } catch (error) {
      errors.push({ source: source.id || source.name, error: String(error.message || error) });
      if (Array.isArray(source.fallbackItems)) {
        collected.push(...source.fallbackItems.map((item) => normalizeItem({ ...item, sourceId: source.id, sourceType: source.type, sourceName: source.name, tags: source.tags })));
      }
    }
  }

  const items = rankAndDedupe(collected, Number(config.dailyLimit || 12));
  const writtenCards = [];
  for (const item of items) {
    const isRepo = item.sourceType === 'github';
    const cardDir = isRepo ? REPO_CARDS_ROOT : OUTPUT_ROOT;
    const cardPath = path.join(cardDir, `${dateKey}-${slugify(item.title, item.id)}.md`);
    writeText(cardPath, renderCard(item, dateKey));
    writtenCards.push(path.relative(ROOT, cardPath).replace(/\\/g, '/'));
  }

  const summaryPath = path.join(OUTPUT_ROOT, `${dateKey}.md`);
  writeText(summaryPath, renderSummary(items, writtenCards, dateKey));
  const feynmanPath = path.join(FEYNMAN_ROOT, `${dateKey}.md`);
  writeText(feynmanPath, renderFeynman(items, dateKey));

  const result = {
    ok: true,
    date: dateKey,
    sourcesPath: path.relative(ROOT, sourcePath).replace(/\\/g, '/'),
    collected: collected.length,
    cards: items.length,
    errors,
    summaryPath: path.relative(ROOT, summaryPath).replace(/\\/g, '/'),
    feynmanPath: path.relative(ROOT, feynmanPath).replace(/\\/g, '/'),
    cardPaths: writtenCards
  };

  if (options.push !== false && config.pushFeishu !== false) {
    result.feishu = await pushFeishuSummary(result, { dryRun: !!options.dryRunFeishu });
  }
  return result;
}

function parseArgs(argv) {
  const options = {};
  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index];
    if (arg === '--sources') options.sources = argv[++index];
    else if (arg === '--date') options.date = argv[++index];
    else if (arg === '--no-push') options.push = false;
    else if (arg === '--dry-run-feishu') options.dryRunFeishu = true;
  }
  return options;
}

if (require.main === module) {
  runDailyReading(parseArgs(process.argv.slice(2)))
    .then((result) => console.log(JSON.stringify(result, null, 2)))
    .catch((error) => {
      console.error(error);
      process.exit(1);
    });
}

module.exports = {
  runDailyReading,
  collectSource,
  renderCard
};

