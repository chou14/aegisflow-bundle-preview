const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const botopsWorker = require('../../apps/worker-botops');

function nowIso() {
  return new Date().toISOString();
}

function ensureDir(dir) {
  fs.mkdirSync(dir, { recursive: true });
}

function readJsonl(filePath) {
  if (!fs.existsSync(filePath)) return [];
  return fs.readFileSync(filePath, 'utf8').split(/\r?\n/).filter(Boolean).map((line) => {
    try { return JSON.parse(line); } catch (_) { return null; }
  }).filter(Boolean);
}

function appendJsonl(filePath, row) {
  ensureDir(path.dirname(filePath));
  fs.appendFileSync(filePath, `${JSON.stringify(row)}\n`, 'utf8');
}

function sourcePaths(root) {
  return {
    registry: path.join(root, 'knowledge', 'sources', 'source-registry.jsonl'),
    events: path.join(root, 'runtime', 'source-ingest', 'events', `${nowIso().slice(0, 10)}.jsonl`),
    candidates: path.join(root, 'runtime', 'source-ingest', 'candidates', `${nowIso().slice(0, 10)}.jsonl`)
  };
}

function normalizeType(value) {
  const clean = String(value || '').trim();
  if (['x_account', 'x_url', 'wechat_public_account', 'wechat_article', 'github', 'book'].includes(clean)) return clean;
  if (/^https?:\/\/(x|twitter)\.com\//i.test(clean)) return 'x_url';
  if (/^https?:\/\/github\.com\//i.test(clean)) return 'github';
  return 'x_account';
}

function githubUrls(value) {
  return Array.from(new Set((String(value || '').match(/https?:\/\/github\.com\/[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+/g) || [])));
}

function addSource(root, input = {}) {
  const paths = sourcePaths(root);
  const value = String(input.value || input.url || input.account || '').trim();
  if (!value) throw new Error('source value is required');
  const type = normalizeType(input.type || value);
  const entry = {
    id: `src_${crypto.randomUUID()}`,
    type,
    value,
    collector: String(input.collector || 'manual').trim() || 'manual',
    adapter: String(input.adapter || (type.startsWith('x_') ? 'manual_now_official_api_ready' : 'manual')).trim(),
    enabled: input.enabled !== false,
    notes: String(input.notes || '').slice(0, 1000),
    tags: Array.isArray(input.tags) ? input.tags.slice(0, 12).map(String) : [],
    createdAt: nowIso(),
    updatedAt: nowIso()
  };
  appendJsonl(paths.registry, entry);
  appendJsonl(paths.events, { at: nowIso(), event: 'source.added', sourceId: entry.id, type, collector: entry.collector });
  return entry;
}

function listSources(root) {
  return readJsonl(sourcePaths(root).registry).reverse();
}

function runOnce(root, options = {}) {
  const paths = sourcePaths(root);
  const traceId = String(options.traceId || `source-${crypto.randomUUID()}`);
  const sources = listSources(root).filter((item) => item.enabled !== false);
  const candidates = [];
  let queuedGithub = 0;
  for (const source of sources) {
    const urls = githubUrls(`${source.value}\n${source.notes}`);
    const candidate = {
      id: `cand_${crypto.randomUUID()}`,
      traceId,
      sourceId: source.id,
      type: source.type,
      value: source.value,
      collector: source.collector,
      adapter: source.adapter,
      status: urls.length ? 'github_detected' : 'awaiting_manual_collection',
      githubUrls: urls,
      createdAt: nowIso()
    };
    candidates.push(candidate);
    appendJsonl(paths.candidates, candidate);
    appendJsonl(paths.events, {
      at: nowIso(),
      event: 'source.candidate.accepted',
      traceId,
      sourceId: source.id,
      type: source.type,
      githubCount: urls.length,
      status: candidate.status
    });
    for (const url of urls) {
      const result = botopsWorker.handleInbox(root, {
        platform: 'source-watch',
        channelId: options.channelId || 'source-watch',
        senderId: 'source-watch',
        senderName: 'Source Watcher',
        text: url,
        raw: { text: url, timestamp: nowIso(), sourceId: source.id },
        forceRouting: 'engineering_decomposition'
      });
      queuedGithub += result.extractedItems?.filter((item) => item.type === 'github_repo').length || 0;
    }
  }
  return { ok: true, traceId, checked: sources.length, candidates: candidates.length, queuedGithub };
}

module.exports = {
  addSource,
  listSources,
  runOnce,
  sourcePaths
};
