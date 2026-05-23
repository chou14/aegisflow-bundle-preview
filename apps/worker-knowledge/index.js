/**
 * worker-knowledge: 资源采集、文本提取、Wiki 编译
 *
 * 以子进程方式运行，通过 stdin/stdout JSONL 与主进程通信。
 * 也支持直接 require() 作为库使用。
 */

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const ROOT = path.join(__dirname, '..', '..');

function nowIso() {
  return new Date().toISOString();
}

function sha256(value) {
  return crypto.createHash('sha256').update(value).digest('hex');
}

function slugify(value, fallback = 'untitled') {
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

function stripHtml(html) {
  return String(html || '')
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

function titleFromContent(content, fallback) {
  const htmlTitle = String(content || '').match(/<title[^>]*>([\s\S]*?)<\/title>/i);
  if (htmlTitle && htmlTitle[1]) return stripHtml(htmlTitle[1]).slice(0, 120);
  const firstHeading = String(content || '').match(/^#\s+(.+)$/m);
  if (firstHeading && firstHeading[1]) return firstHeading[1].trim().slice(0, 120);
  const firstLine = stripHtml(content).split(/[.!?\n]/).find(Boolean);
  return String(firstLine || fallback || 'Untitled Source').trim().slice(0, 120);
}

class KnowledgeWorker {
  constructor(options = {}) {
    this.dataRoot = options.dataRoot || path.join(ROOT, 'data', 'personal-os');
    this.rawRoot = path.join(this.dataRoot, 'raw');
    this.metaRoot = path.join(this.dataRoot, 'metadata');
    this.indexRoot = path.join(this.dataRoot, 'index');
    this.contentRoot = path.join(ROOT, 'knowledge-base', 'content');
  }

  /** 采集外部资源 */
  async ingestSource({ url, content, title, tags = [] }) {
    let rawContent = String(content || '');
    let contentType = 'text/plain';

    if (!rawContent && url) {
      const response = await fetch(url, {
        headers: { 'user-agent': 'AegisFlow-Personal-OS/0.2' }
      });
      if (!response.ok) {
        throw new Error(`source fetch failed: ${response.status}`);
      }
      contentType = response.headers.get('content-type') || contentType;
      rawContent = await response.text();
    }

    if (!rawContent) throw new Error('content or url required');

    const sourceId = `raw_${new Date().toISOString().slice(0, 10).replace(/-/g, '')}_${sha256(`${url || ''}\n${rawContent}`).slice(0, 12)}`;
    const ext = /html/i.test(contentType) || /<html|<body|<title/i.test(rawContent) ? 'html' : 'txt';

    fs.mkdirSync(this.rawRoot, { recursive: true });
    fs.writeFileSync(path.join(this.rawRoot, `${sourceId}.${ext}`), rawContent);

    const extracted = this._extract({ sourceId, content: rawContent, url, title });
    const metadata = {
      id: sourceId,
      source_type: url ? 'url' : 'note',
      uri: url || `inline:${sourceId}`,
      content_hash: sha256(rawContent),
      collected_at: nowIso(),
      content_type: contentType,
      title: extracted.title,
      excerpt: extracted.text.slice(0, 280),
      tags
    };

    fs.mkdirSync(this.metaRoot, { recursive: true });
    fs.writeFileSync(path.join(this.metaRoot, `${sourceId}.json`), JSON.stringify(metadata, null, 2));

    const wiki = this._compileWiki({ sourceId, metadata, extracted, tags });
    return { source: metadata, extracted, wiki };
  }

  /** 文本提取 + 声明提取 */
  _extract({ sourceId, content, url, title }) {
    const extractedTitle = String(title || titleFromContent(content, url || sourceId)).trim();
    const text = stripHtml(content);
    const claims = text
      .split(/(?<=[.!?。！？])\s*/)
      .map((s) => s.trim())
      .filter((s) => s.length > 30)
      .slice(0, 8)
      .map((claim, i) => ({
        id: `${sourceId}_claim_${i + 1}`,
        claim,
        confidence: 0.68
      }));

    return { title: extractedTitle, text, claims };
  }

  /** 编译为 Wiki Markdown 页 */
  _compileWiki({ sourceId, metadata, extracted, tags = [] }) {
    const slug = slugify(extracted.title, sourceId);
    const dir = path.join(this.contentRoot, 'drafts');
    fs.mkdirSync(dir, { recursive: true });

    const allTags = Array.from(new Set(['ingested', ...metadata.tags || [], ...tags.map(String)]));
    const frontmatter = [
      '---',
      `title: "${extracted.title}"`,
      `page_type: wiki`,
      `status: draft`,
      `publish: false`,
      `tags:`,
      ...allTags.map((t) => `  - ${t}`),
      `source_refs:`,
      `  - ${sourceId}`,
      `confidence: 0.68`,
      `last_verified_at: ${nowIso().slice(0, 10)}`,
      '---',
      ''
    ].join('\n');

    const body = [
      frontmatter,
      `# ${extracted.title}`,
      '',
      '## 摘要',
      '',
      extracted.text.slice(0, 600),
      '',
      '## 提取声明',
      '',
      ...(extracted.claims.length
        ? extracted.claims.map((c) => `- ${c.claim}`)
        : ['- 暂无持久化声明。']),
      '',
      `## 来源`,
      '',
      `- ${metadata.uri}`,
      ''
    ].join('\n');

    const targetPath = path.join(dir, `${slug}.md`);
    fs.writeFileSync(targetPath, body);

    return { path: path.relative(ROOT, targetPath), slug, status: 'draft' };
  }

  /** 批量采集 */
  async ingestBatch(sources) {
    const results = [];
    for (const src of sources) {
      results.push(await this.ingestSource(src).catch((e) => ({ error: e.message, url: src.url })));
    }
    return results;
  }
}

module.exports = { KnowledgeWorker };

/* 独立进程模式：stdin JSONL */
if (require.main === module) {
  const worker = new KnowledgeWorker();
  const readline = require('readline');
  const rl = readline.createInterface({ input: process.stdin });

  rl.on('line', async (line) => {
    try {
      const msg = JSON.parse(line);
      let result;
      switch (msg.type) {
        case 'ingest':
          result = await worker.ingestSource(msg.payload);
          break;
        case 'ingest_batch':
          result = await worker.ingestBatch(msg.payload);
          break;
        default:
          result = { error: `unknown message type: ${msg.type}` };
      }
      process.stdout.write(JSON.stringify({ id: msg.id, result }) + '\n');
    } catch (err) {
      process.stdout.write(JSON.stringify({ error: err.message }) + '\n');
    }
  });
}
