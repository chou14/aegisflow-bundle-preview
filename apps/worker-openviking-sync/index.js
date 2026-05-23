/**
 * worker-openviking-sync: Markdown 到 OpenViking 上下文同步
 *
 * 将知识库中的 Markdown 文件转为 OpenViking 兼容的 agent 上下文资源。
 */

const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..', '..');

class OpenVikingSyncWorker {
  constructor(options = {}) {
    this.openVikingRoot = options.openVikingRoot || path.join(ROOT, 'data', 'personal-os', 'openviking');
    this.contentRoot = options.contentRoot || path.join(ROOT, 'knowledge-base', 'content');
  }

  /** 扫描 Markdown 文件并生成 OpenViking 资源索引 */
  sync() {
    const markdownFiles = this._listMarkdownFiles(this.contentRoot);
    const resources = markdownFiles.map((filePath) => {
      const raw = fs.readFileSync(filePath, 'utf8');
      const text = raw.replace(/^---\n[\s\S]*?\n---\n?/, '').trim();
      const rel = path.relative(ROOT, filePath);
      return {
        id: rel.replace(/[\/\\]/g, '_').replace(/\.md$/, ''),
        type: 'markdown',
        title: path.basename(filePath, '.md'),
        path: rel,
        content: text.slice(0, 8000),
        size: Buffer.byteLength(text),
        updatedAt: new Date().toISOString()
      };
    });

    fs.mkdirSync(this.openVikingRoot, { recursive: true });
    const manifest = {
      adapter: 'markdown-fs',
      version: 1,
      generatedAt: new Date().toISOString(),
      resources
    };
    fs.writeFileSync(
      path.join(this.openVikingRoot, 'resources.json'),
      JSON.stringify(manifest, null, 2)
    );

    return {
      adapter: manifest.adapter,
      resources: manifest.resources.length,
      path: path.relative(ROOT, path.join(this.openVikingRoot, 'resources.json'))
    };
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
}

module.exports = { OpenVikingSyncWorker };

/* 独立进程模式 */
if (require.main === module) {
  const worker = new OpenVikingSyncWorker();
  const readline = require('readline');
  const rl = readline.createInterface({ input: process.stdin });

  rl.on('line', (line) => {
    try {
      const msg = JSON.parse(line);
      let result;
      if (msg.type === 'sync') {
        result = worker.sync();
      } else {
        result = { error: `unknown message type: ${msg.type}` };
      }
      process.stdout.write(JSON.stringify({ id: msg.id, result }) + '\n');
    } catch (err) {
      process.stdout.write(JSON.stringify({ error: err.message }) + '\n');
    }
  });
}
