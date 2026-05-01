#!/usr/bin/env node
/**
 * run-ingest.js — 手动输入链接，自动拆解为 Markdown 知识卡 + Mermaid DAG。
 * 用法:
 *   node scripts/ingest/run-ingest.js --url https://github.com/xxx/yyy --mode engineering-dag
 *   node scripts/ingest/run-ingest.js --url https://example.com/article --mode wiki
 */
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const ROOT = path.resolve(__dirname, '../..');
const INGEST_DIR = path.join(ROOT, 'knowledge', 'daily-reading', 'ingested');
const COMPONENT_DIR = path.join(ROOT, 'knowledge', 'engineering-components');

function nowIso() {
  return new Date().toISOString();
}

function todayKey() {
  return nowIso().slice(0, 10);
}

function ensureDir(dirPath) {
  fs.mkdirSync(dirPath, { recursive: true });
}

function sha(value) {
  return crypto.createHash('sha256').update(String(value)).digest('hex').slice(0, 12);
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

function safeMermaid(value) {
  return String(value || '').replace(/["<>[\]]/g, '').slice(0, 60);
}

async function fetchGithubRepo(url) {
  const repo = String(url).replace(/^https:\/\/github\.com\//, '').replace(/\/$/, '');
  const apiUrl = `https://api.github.com/repos/${repo}`;
  const headers = { 'user-agent': 'AegisFlow-Ingest/0.2' };
  if (process.env.GITHUB_TOKEN) headers.authorization = `Bearer ${process.env.GITHUB_TOKEN}`;

  const repoRes = await fetch(apiUrl, { headers });
  const repoData = repoRes.ok ? await repoRes.json() : null;
  const readmeRes = await fetch(`${apiUrl}/readme`, { headers });
  const readmeData = readmeRes.ok ? await readmeRes.json() : null;
  const contentsRes = await fetch(`${apiUrl}/contents`, { headers });
  const contentsData = contentsRes.ok ? await contentsRes.json() : [];

  return {
    repo: repoData,
    readme: readmeData ? Buffer.from(readmeData.content, 'base64').toString('utf8') : null,
    contents: contentsData
  };
}

async function fetchUrlContent(url) {
  const res = await fetch(url, {
    headers: { 'user-agent': 'AegisFlow-Ingest/0.2' }
  });
  if (!res.ok) throw new Error(`fetch failed ${res.status}`);
  return res.text();
}

function stripHtml(html) {
  return String(html || '')
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/\s+/g, ' ')
    .trim();
}

function generateGithubDag(repoData, readmeText, contents) {
  const files = (contents || []).map((item) => item.name);
  const entries = files.filter((f) => /^(index|main|app|server)\.\w+$/i.test(f));
  const dirs = (contents || []).filter((item) => item.type === 'dir').map((item) => item.name);

  return [
    'flowchart TD',
    `  Repo["${safeMermaid(repoData?.full_name || 'unknown')}"] --> Readme["README 摘要"]`,
    ...(entries.length ? entries.map((e) => `  Readme --> Entry["入口: ${safeMermaid(e)}"]`) : ['  Readme --> Entry["入口判断"]']),
    ...(dirs.slice(0, 5).map((d, i) => `  Entry --> D${i}["${safeMermaid(d)}"]`)),
    ...dirs.slice(0, 4).map((d, i) => `  D${i} --> R${i}["可迁移经验"]`),
    `  Entry --> Analysis["工程组件归类"]`
  ].join('\n');
}

function generateWikiDag(title) {
  return [
    'flowchart TD',
    `  Source["来源"] --> Extract["${safeMermaid(title)}"]`,
    '  Extract --> KeyPoint["核心观点"]',
    '  KeyPoint --> Component["工程组件视角"]',
    '  Component --> Action["可验证行动"]',
    '  Action --> Review["费曼复述"]'
  ].join('\n');
}

function renderIngestCard(item, dateKey) {
  const frontmatter = [
    '---',
    `title: "${String(item.title).replace(/"/g, '\\"')}"`,
    'page_type: "ingested_card"',
    `source_type: "${item.sourceType}"`,
    `source_url: "${String(item.sourceUrl).replace(/"/g, '\\"')}"`,
    `date: "${dateKey}"`,
    'status: "draft"',
    'publish: false',
    `ingested_at: "${nowIso()}"`,
    '---',
    ''
  ].join('\n');

  return [
    frontmatter,
    `# ${item.title}`,
    '',
    '## Source',
    '',
    `- ${item.sourceUrl}`,
    '',
    '## Summary',
    '',
    item.summary || '等待人工审阅。',
    '',
    '## Engineering DAG',
    '',
    '```mermaid',
    item.mermaid,
    '```',
    '',
    '## Component Analysis',
    '',
    '- 数据层: 涉及存储、缓存、索引或同步机制。',
    '- 工程层: 体现模块边界、测试、部署或可观测性。',
    '- 前端层: H5、交互、懒加载或可视化。',
    '- 自动化层: 可转为脚本、skill 或定时任务。',
    '',
    '## Feynman Prompt',
    '',
    `用 3 句话解释 ${item.title}，然后补一个今天能验证的小动作。`,
    ''
  ].join('\n');
}

async function ingestGithub(url, options = {}) {
  const data = await fetchGithubRepo(url);

  const readmeSummary = data.readme
    ? data.readme.slice(0, 800).replace(/\n/g, ' ')
    : (data.repo?.description || '');

  const title = data.repo?.full_name || url.split('/').pop() || 'unknown';
  const summary = [
    `Description: ${data.repo?.description || 'N/A'}`,
    `Language: ${data.repo?.language || 'unknown'}`,
    `Stars: ${data.repo?.stargazers_count || 0}`,
    `Topics: ${(data.repo?.topics || []).slice(0, 5).join(', ')}`,
    `README: ${readmeSummary}`
  ].join('\n');

  const mermaid = generateGithubDag(data.repo, data.readme, data.contents);

  return {
    title,
    sourceType: 'github',
    sourceUrl: url,
    summary,
    mermaid,
    repoMeta: {
      language: data.repo?.language,
      stars: data.repo?.stargazers_count,
      topics: (data.repo?.topics || []).slice(0, 5),
      dirs: (data.contents || []).filter((item) => item.type === 'dir').map((item) => item.name).slice(0, 8)
    }
  };
}

async function ingestUrl(url, options = {}) {
  const content = await fetchUrlContent(url);
  const isHtml = /<html|<body|<title/i.test(content.slice(0, 500));
  const text = isHtml ? stripHtml(content) : content;
  const titleMatch = isHtml
    ? content.match(/<title[^>]*>([\s\S]*?)<\/title>/i)
    : content.match(/^#\s+(.+)$/m);
  const title = titleMatch?.[1]?.trim() || url.split('/').pop() || 'untitled';

  return {
    title,
    sourceType: 'url',
    sourceUrl: url,
    summary: text.slice(0, 900).replace(/\s+/g, ' ').trim(),
    mermaid: generateWikiDag(title),
    contentType: isHtml ? 'html' : 'plain'
  };
}

async function main() {
  const args = process.argv.slice(2);
  const url = args.includes('--url') ? args[args.indexOf('--url') + 1] : '';
  const mode = args.includes('--mode') ? args[args.indexOf('--mode') + 1] : 'wiki';
  const dateKey = args.includes('--date') ? args[args.indexOf('--date') + 1] : todayKey();

  if (args.includes('--help') || args.includes('-h')) {
    console.log('用法: node scripts/ingest/run-ingest.js --url <URL> [--mode engineering-dag|wiki] [--date YYYY-MM-DD]');
    console.log('');
    console.log('模式:');
    console.log('  engineering-dag  GitHub 仓库拆解为工程组件 DAG');
    console.log('  wiki             通用 URL 拆解为知识卡 + Mermaid DAG（默认）');
    process.exit(0);
  }

  if (!url) {
    console.error('用法: node scripts/ingest/run-ingest.js --url <URL> [--mode engineering-dag|wiki]');
    process.exit(1);
  }

  ensureDir(INGEST_DIR);

  let item;
  try {
    if (url.includes('github.com')) {
      item = await ingestGithub(url, { mode });
    } else {
      item = await ingestUrl(url, { mode });
    }
  } catch (error) {
    console.error(JSON.stringify({ ok: false, error: String(error.message || error).slice(0, 400) }, null, 2));
    process.exit(1);
  }

  const slug = slugify(item.title, sha(url));
  const cardPath = path.join(INGEST_DIR, `${dateKey}-${slug}.md`);
  fs.writeFileSync(cardPath, renderIngestCard(item, dateKey));

  const result = {
    ok: true,
    date: dateKey,
    title: item.title,
    sourceType: item.sourceType,
    sourceUrl: item.sourceUrl,
    cardPath: path.relative(ROOT, cardPath),
    mermaid: item.mermaid,
    summary: item.summary.slice(0, 200)
  };

  console.log(JSON.stringify(result, null, 2));
}

main().catch((error) => {
  console.error(JSON.stringify({ ok: false, error: String(error.message || error).slice(0, 400) }, null, 2));
  process.exit(1);
});

module.exports = { ingestGithub, ingestUrl };
