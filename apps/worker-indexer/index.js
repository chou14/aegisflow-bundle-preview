/**
 * worker-indexer: 全文检索引擎同步
 *
 * 管理 Meilisearch / Pagefind / Qdrant 索引更新。
 * 目前实现本地 Pagefind JSON 索引和 Meilisearch HTTP 提交。
 */

const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..', '..');

class IndexerWorker {
  constructor(options = {}) {
    this.indexRoot = options.indexRoot || path.join(ROOT, 'data', 'personal-os', 'index');
    this.contentRoot = options.contentRoot || path.join(ROOT, 'knowledge-base', 'content');
    this.meilisearchUrl = options.meilisearchUrl || process.env.MEILISEARCH_URL || 'http://localhost:7700';
    this.meilisearchKey = options.meilisearchKey || process.env.MEILISEARCH_API_KEY || '';
  }

  /** 从 Markdown 文件构建本地索引 */
  buildPagefindIndex() {
    const markdownFiles = this._listMarkdownFiles(this.contentRoot);
    const documents = markdownFiles.map((filePath) => {
      const raw = fs.readFileSync(filePath, 'utf8');
      const text = raw.replace(/^---\n[\s\S]*?\n---\n?/, '').trim();
      return {
        id: path.relative(ROOT, filePath).replace(/\//g, '_').replace(/\.md$/, ''),
        title: path.basename(filePath, '.md'),
        path: path.relative(ROOT, filePath),
        excerpt: text.slice(0, 300),
        text
      };
    });

    fs.mkdirSync(this.indexRoot, { recursive: true });
    const index = {
      version: 2,
      generatedAt: new Date().toISOString(),
      documents
    };
    fs.writeFileSync(path.join(this.indexRoot, 'pagefind-index.json'), JSON.stringify(index, null, 2));
    return { documents: documents.length, path: path.relative(ROOT, path.join(this.indexRoot, 'pagefind-index.json')) };
  }

  /** 构建通用搜索索引（同时包含技能和 Agent 定义） */
  buildSearchIndex() {
    const docSources = [
      { dir: this.contentRoot, label: 'knowledge' },
      { dir: path.join(ROOT, 'knowledge-base', 'skills'), label: 'skill' },
      { dir: path.join(ROOT, 'knowledge-base', 'agents'), label: 'agent' }
    ];

    const allDocs = [];
    for (const source of docSources) {
      if (!fs.existsSync(source.dir)) continue;
      const files = this._listMarkdownFiles(source.dir);
      for (const filePath of files) {
        const raw = fs.readFileSync(filePath, 'utf8');
        const text = raw.replace(/^---\n[\s\S]*?\n---\n?/, '').trim();
        allDocs.push({
          id: path.relative(ROOT, filePath),
          type: source.label,
          title: path.basename(filePath, '.md'),
          path: path.relative(ROOT, filePath),
          excerpt: text.slice(0, 220),
          text,
          updatedAt: new Date().toISOString()
        });
      }
    }

    fs.mkdirSync(this.indexRoot, { recursive: true });
    fs.writeFileSync(
      path.join(this.indexRoot, 'search-index.json'),
      JSON.stringify({ version: 2, generatedAt: new Date().toISOString(), documents: allDocs }, null, 2)
    );

    return { documents: allDocs.length, path: path.relative(ROOT, path.join(this.indexRoot, 'search-index.json')) };
  }

  /** 同步文档到 Meilisearch */
  async syncMeilisearch() {
    if (!this.meilisearchKey) {
      return { synced: 0, warning: 'MEILISEARCH_API_KEY not configured' };
    }
    const contentFiles = this._listMarkdownFiles(this.contentRoot);
    const documents = contentFiles.map((filePath) => {
      const raw = fs.readFileSync(filePath, 'utf8');
      const text = raw.replace(/^---\n[\s\S]*?\n---\n?/, '').trim();
      return {
        id: path.relative(ROOT, filePath),
        title: path.basename(filePath, '.md'),
        body: text.slice(0, 10000)
      };
    });

    try {
      const response = await fetch(`${this.meilisearchUrl}/indexes/knowledge/documents`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${this.meilisearchKey}`
        },
        body: JSON.stringify(documents)
      });

      if (!response.ok) {
        return { synced: 0, error: `Meilisearch returned ${response.status}: ${await response.text().then((t) => t.slice(0, 200))}` };
      }
      return { synced: documents.length };
    } catch (err) {
      return { synced: 0, error: err.message };
    }
  }

  /** 重建所有索引 */
  async rebuildAll() {
    const pagefind = this.buildPagefindIndex();
    const search = this.buildSearchIndex();
    const meili = await this.syncMeilisearch();
    return { pagefind, search, meilisearch: meili };
  }

  _listMarkdownFiles(dir) {
    if (!fs.existsSync(dir)) return [];
    const results = [];
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name);
      if (entry.name.startsWith('.')) continue;
      if (entry.isDirectory()) {
        results.push(...this._listMarkdownFiles(full));
      } else if (entry.name.endsWith('.md')) {
        results.push(full);
      }
    }
    return results;
  }

  status() {
    const searchIndex = path.join(this.indexRoot, 'search-index.json');
    const pagefindIndex = path.join(this.indexRoot, 'pagefind-index.json');
    return {
      searchIndexReady: fs.existsSync(searchIndex),
      pagefindIndexReady: fs.existsSync(pagefindIndex),
      meilisearchConfigured: !!this.meilisearchKey
    };
  }
}

module.exports = { IndexerWorker };

/* 独立进程模式：stdin JSONL */
if (require.main === module) {
  const worker = new IndexerWorker();
  const readline = require('readline');
  const rl = readline.createInterface({ input: process.stdin });

  rl.on('line', async (line) => {
    try {
      const msg = JSON.parse(line);
      let result;
      switch (msg.type) {
        case 'rebuild':
          result = await worker.rebuildAll();
          break;
        case 'pagefind':
          result = worker.buildPagefindIndex();
          break;
        case 'search':
          result = worker.buildSearchIndex();
          break;
        case 'meilisearch':
          result = await worker.syncMeilisearch();
          break;
        case 'status':
          result = worker.status();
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
