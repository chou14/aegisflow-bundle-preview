const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { extractMessage } = require('./message-extractor');
const { routeCommand, commandResponseHint } = require('./command-router');

function nowIso() {
  return new Date().toISOString();
}

function dateKey(value) {
  const date = value ? new Date(value) : new Date();
  if (Number.isNaN(date.getTime())) return nowIso().slice(0, 10);
  return date.toISOString().slice(0, 10);
}

function safeSegment(value, fallback = 'manual') {
  const clean = String(value || '').trim().toLowerCase().replace(/[^a-z0-9_-]/g, '-').replace(/-+/g, '-').slice(0, 80);
  return clean || fallback;
}

function normalizePlatform(platform, fallback = 'wechat') {
  if (platform && typeof platform === 'object') {
    return normalizePlatform(platform.name || platform.id || platform.platform || '', fallback);
  }
  const clean = String(platform || fallback || 'wechat').trim().toLowerCase();
  const metaMatch = clean.match(/name=['"]([a-z0-9_-]+)['"]/);
  if (metaMatch) return normalizePlatform(metaMatch[1], fallback);
  if (clean === 'tg' || clean.includes('telegram')) return 'telegram';
  if (clean.includes('feishu') || clean.includes('lark')) return 'feishu';
  if (clean.includes('wechat') || clean.includes('weixin') || clean.includes('gewechat')) return 'wechat';
  return safeSegment(clean, fallback);
}

function ensureDir(dir) {
  fs.mkdirSync(dir, { recursive: true });
}

function appendJsonl(filePath, value) {
  ensureDir(path.dirname(filePath));
  fs.appendFileSync(filePath, `${JSON.stringify(value)}\n`);
}

function readJsonl(filePath) {
  if (!fs.existsSync(filePath)) return [];
  return fs.readFileSync(filePath, 'utf8')
    .split(/\r?\n/)
    .filter(Boolean)
    .map((line) => {
      try {
        return JSON.parse(line);
      } catch (_) {
        return { raw: line };
      }
    });
}

function listJsonlRecords(dir, limit = 40) {
  if (!fs.existsSync(dir)) return [];
  const files = fs.readdirSync(dir)
    .filter((name) => name.endsWith('.jsonl'))
    .map((name) => path.join(dir, name))
    .sort()
    .reverse();
  const rows = [];
  for (const file of files) {
    rows.push(...readJsonl(file).reverse().map((entry) => ({
      ...entry,
      sourcePath: file
    })));
    if (rows.length >= limit) break;
  }
  return rows.slice(0, limit);
}

function botopsPaths(root, platform = 'manual', timestamp = nowIso()) {
  const cleanPlatform = normalizePlatform(platform, 'manual');
  const day = dateKey(timestamp);
  return {
    cleanPlatform,
    day,
    inboxPath: path.join(root, 'knowledge', 'inbox', 'channels', cleanPlatform, `${day}.jsonl`),
    pendingPath: path.join(root, 'knowledge', 'inbox', 'pending', `${day}.jsonl`),
    rejectedPath: path.join(root, 'knowledge', 'inbox', 'rejected', `${day}.jsonl`),
    queuePath: path.join(root, 'runtime', 'botops', 'queue', `${day}.jsonl`),
    commandPath: path.join(root, 'runtime', 'botops', 'command-runs', `${day}.jsonl`),
    errorPath: path.join(root, 'runtime', 'botops', 'errors', `${day}.jsonl`)
  };
}

function normalizeBotInboxEvent(payload = {}) {
  const platform = normalizePlatform(payload.platform || payload.source || 'manual');
  const extracted = extractMessage(payload);
  const timestamp = payload.raw?.timestamp || payload.timestamp || nowIso();
  const eventId = String(payload.id || payload.eventId || payload.messageId || `bot_evt_${dateKey(timestamp).replace(/-/g, '')}_${crypto.randomUUID()}`).trim();
  const pending = platform === 'wechat' || payload.pending === true;
  return {
    id: eventId,
    platform,
    channelId: String(payload.channelId || payload.channel || 'manual').trim(),
    messageId: String(payload.messageId || eventId).trim(),
    sender: {
      id: String(payload.sender?.id || payload.senderId || 'unknown').trim(),
      name: String(payload.sender?.name || payload.senderName || payload.sender?.id || 'unknown').trim()
    },
    raw: {
      ...(payload.raw || {}),
      text: extracted.text,
      timestamp
    },
    extracted: {
      links: extracted.links,
      githubRepos: extracted.githubRepos,
      commands: extracted.commands,
      mentionsBot: extracted.mentionsBot,
      question: extracted.question
    },
    status: pending ? 'pending' : 'raw',
    publish: false,
    createdAt: nowIso()
  };
}

function extractedItemsForEvent(event) {
  const items = [];
  const baseStatus = event.status === 'pending' ? 'pending' : 'queued';
  const commonFields = {
    sourceEventId: event.id,
    channelId: event.channelId || '',
    platform: event.platform || 'manual',
    status: baseStatus,
    publish: false,
    createdAt: nowIso()
  };
  // 检测是否包含 /deeprepo 命令，决定 github_repo 的 routing
  const hasDeepRepoCommand = (event.extracted.commands || []).some((cmd) => {
    const parsed = routeCommand({ raw: cmd, text: cmd });
    return parsed.command === 'deeprepo';
  });
  const repoRouting = hasDeepRepoCommand ? 'engineering_decomposition_deep' : 'engineering_decomposition';

  for (const url of event.extracted.githubRepos || []) {
    items.push({
      id: `item_${crypto.randomUUID()}`,
      ...commonFields,
      type: 'github_repo',
      url,
      priority: 'P1',
      routing: repoRouting
    });
  }
  for (const url of (event.extracted.links || []).filter((link) => !(event.extracted.githubRepos || []).includes(link))) {
    items.push({
      id: `item_${crypto.randomUUID()}`,
      ...commonFields,
      type: 'link',
      url,
      priority: 'P2',
      routing: 'save_or_digest'
    });
  }
  for (const rawCommand of event.extracted.commands || []) {
    const route = routeCommand({ raw: rawCommand, text: rawCommand });
    items.push({
      id: `item_${crypto.randomUUID()}`,
      ...commonFields,
      type: 'command',
      text: rawCommand,
      command: route.command,
      args: route.args,
      routing: route.routing
    });
  }
  if (event.extracted.question && !items.some((item) => item.type === 'command')) {
    items.push({
      id: `item_${crypto.randomUUID()}`,
      ...commonFields,
      type: 'question',
      text: event.raw.text,
      priority: 'P2',
      routing: 'ask_or_consensus'
    });
  }
  return items;
}

function recordError(root, error, context = {}) {
  const paths = botopsPaths(root, context.platform || 'manual');
  const entry = {
    id: `bot_err_${crypto.randomUUID()}`,
    createdAt: nowIso(),
    code: error?.code || 'BOTOPS_ERROR',
    error: String(error?.message || error).slice(0, 1200),
    context,
    publish: false
  };
  appendJsonl(paths.errorPath, entry);
  return entry;
}

function handleInbox(root, payload = {}) {
  try {
    const event = normalizeBotInboxEvent(payload);
    const paths = botopsPaths(root, event.platform, event.raw.timestamp);
    appendJsonl(paths.inboxPath, event);
    if (event.status === 'pending') appendJsonl(paths.pendingPath, event);

    const items = extractedItemsForEvent(event);
    // forceRouting 允许调用方覆盖默认 routing（如 /deeprepo 使用 engineering_decomposition_deep）
    const forceRouting = payload.forceRouting || '';
    if (forceRouting) {
      for (const item of items) {
        item.routing = forceRouting;
      }
    }
    for (const item of items) appendJsonl(paths.queuePath, item);

    return {
      ok: true,
      status: event.status === 'pending' ? 'pending' : 'queued',
      eventId: event.id,
      path: path.relative(root, paths.inboxPath).replace(/\\/g, '/'),
      pendingPath: event.status === 'pending' ? path.relative(root, paths.pendingPath).replace(/\\/g, '/') : null,
      extractedItems: items,
      publish: false
    };
  } catch (error) {
    const entry = recordError(root, error, { endpoint: '/api/bot/inbox', platform: payload.platform });
    throw Object.assign(error, { botopsError: entry });
  }
}

function recordCommand(root, route, payload = {}, result = {}) {
  const platform = normalizePlatform(payload.platform || payload.source || 'manual');
  const paths = botopsPaths(root, platform);
  const entry = {
    id: `cmd_${crypto.randomUUID()}`,
    createdAt: nowIso(),
    platform,
    channelId: payload.channelId || '',
    sender: payload.sender || null,
    command: route.command,
    args: route.args,
    raw: route.raw,
    routing: route.routing,
    repoUrl: route.repoUrl || null,
    status: result.status || (payload.dryRun === false ? 'queued' : 'dry_run'),
    hint: commandResponseHint(route),
    result,
    publish: false
  };
  appendJsonl(paths.commandPath, entry);
  return {
    ok: true,
    command: entry,
    path: path.relative(root, paths.commandPath).replace(/\\/g, '/')
  };
}

function handleCommand(root, payload = {}) {
  const route = routeCommand({
    command: payload.command,
    args: payload.args,
    raw: payload.raw,
    text: payload.text || payload.raw || [payload.command ? `/${payload.command}` : '', payload.args || ''].join(' ').trim(),
    dryRun: payload.dryRun !== false
  });
  const result = {
    routed: route.supported,
    routing: route.routing,
    repoUrl: route.repoUrl || null,
    dryRun: payload.dryRun !== false,
    queued: route.supported,
    publish: false
  };
  return recordCommand(root, route, payload, result);
}

function listInbox(root, options = {}) {
  const limit = Math.max(1, Math.min(200, Number(options.limit || 50)));
  const platform = normalizePlatform(options.platform || '', '');
  const base = platform
    ? path.join(root, 'knowledge', 'inbox', 'channels', platform)
    : path.join(root, 'knowledge', 'inbox', 'channels');
  if (platform) return listJsonlRecords(base, limit).map((entry) => ({ ...entry, sourcePath: path.relative(root, entry.sourcePath).replace(/\\/g, '/') }));
  if (!fs.existsSync(base)) return [];
  return fs.readdirSync(base, { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .flatMap((entry) => listJsonlRecords(path.join(base, entry.name), limit))
    .sort((a, b) => String(b.createdAt || b.raw?.timestamp || '').localeCompare(String(a.createdAt || a.raw?.timestamp || '')))
    .slice(0, limit)
    .map((entry) => ({ ...entry, sourcePath: path.relative(root, entry.sourcePath).replace(/\\/g, '/') }));
}

function listCommands(root, options = {}) {
  const limit = Math.max(1, Math.min(200, Number(options.limit || 50)));
  return listJsonlRecords(path.join(root, 'runtime', 'botops', 'command-runs'), limit)
    .map((entry) => ({ ...entry, sourcePath: path.relative(root, entry.sourcePath).replace(/\\/g, '/') }));
}

function listErrors(root, options = {}) {
  const limit = Math.max(1, Math.min(200, Number(options.limit || 50)));
  return listJsonlRecords(path.join(root, 'runtime', 'botops', 'errors'), limit)
    .map((entry) => ({ ...entry, sourcePath: path.relative(root, entry.sourcePath).replace(/\\/g, '/') }));
}

module.exports = {
  botopsPaths,
  handleInbox,
  handleCommand,
  listInbox,
  listCommands,
  listErrors,
  recordCommand,
  recordError,
  normalizeBotInboxEvent,
  normalizePlatform,
  extractedItemsForEvent
};
