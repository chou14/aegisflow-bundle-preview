/**
 * BotOps Outbox 消息推送。
 *
 * 将工程拆解结果写入 runtime/botops/outbox/YYYY-MM-DD.jsonl，
 * 供 AstrBot 插件轮询并推送到微信。
 */

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const zlib = require('zlib');
const { normalizePlatform } = require('./inbox-router');

const ROOT = path.resolve(__dirname, '../..');
const OUTBOX_DIR = path.join(ROOT, 'runtime', 'botops', 'outbox');
const RESULT_DIR = path.join(ROOT, 'runtime', 'botops', 'results');

function botopsShareLog(event, details = {}) {
  const line = {
    at: nowIso(),
    event,
    ...details
  };
  console.error(`[botops.share] ${JSON.stringify(line)}`);
}

function ensureDir(dirPath) {
  fs.mkdirSync(dirPath, { recursive: true });
}

function nowIso() {
  return new Date().toISOString();
}

function todayKey() {
  return nowIso().slice(0, 10);
}

function publicBaseUrl() {
  const explicit = String(process.env.AEGISFLOW_PUBLIC_BASE_URL || '').trim();
  if (explicit) return explicit.replace(/\/+$/, '');
  const appDomain = String(process.env.APP_DOMAIN || '').trim();
  if (appDomain && !appDomain.includes('your-')) return `https://${appDomain}`.replace(/\/+$/, '');
  const baseUrl = String(process.env.BASE_URL || '').trim();
  if (baseUrl && !baseUrl.includes('your-domain')) return baseUrl.replace(/\/+$/, '');
  return 'https://easoncode.uk';
}

function cardPublicUrl(cardPath) {
  const base = publicBaseUrl();
  if (!base || !cardPath) return '';
  return `${base}/personal-os/card?path=${encodeURIComponent(cardPath)}`;
}

function readJsonl(filePath) {
  if (!fs.existsSync(filePath)) return [];
  return fs.readFileSync(filePath, 'utf8')
    .split(/\r?\n/)
    .filter(Boolean)
    .map((line) => {
      try { return JSON.parse(line); } catch (_) { return null; }
    })
    .filter(Boolean);
}

function writeJsonl(filePath, rows) {
  ensureDir(path.dirname(filePath));
  fs.writeFileSync(filePath, rows.map((row) => JSON.stringify(row)).join('\n') + (rows.length ? '\n' : ''), 'utf8');
}

function ageMinutes(entry, nowMs = Date.now()) {
  const created = Date.parse(entry.createdAt || '');
  if (Number.isNaN(created)) return 0;
  return Math.max(0, (nowMs - created) / 60000);
}

/**
 * 将消息推送到 outbox。
 *
 * @param {Object} opts
 * @param {string} opts.platform - 目标平台 wechat/feishu
 * @param {string} opts.channelId - 目标会话/用户 ID
 * @param {string} opts.text - 消息文本
 * @param {string} opts.imageUrl - 可选，Mermaid/图片 URL
 * @param {string} opts.date - 日期 YYYY-MM-DD，默认当天
 */
function pushToOutbox(opts = {}) {
  const platform = normalizePlatform(opts.platform || 'wechat');
  const channelId = String(opts.channelId || '');
  const text = String(opts.text || '').slice(0, 2000);
  const imageUrl = String(opts.imageUrl || '').slice(0, 2000);
  const dateKey = opts.date || todayKey();

  if ((!text && !imageUrl) || !channelId) return null;

  const entry = {
    id: crypto.randomUUID(),
    platform,
    channelId,
    text,
    createdAt: nowIso(),
    delivered: false
  };
  if (imageUrl) entry.imageUrl = imageUrl;
  if (opts.fallbackFor) entry.fallbackFor = String(opts.fallbackFor);

  ensureDir(OUTBOX_DIR);
  const outboxPath = path.join(OUTBOX_DIR, `${dateKey}.jsonl`);
  fs.appendFileSync(outboxPath, `${JSON.stringify(entry)}\n`);
  botopsShareLog('outbox.enqueued', {
    platform,
    channelId,
    messageId: entry.id,
    hasImage: Boolean(imageUrl),
    textChars: text.length
  });

  return entry;
}

/**
 * 根据 queue worker 摘要生成 outbox 推送消息。
 *
 * @param {Object} workerSummary - consumeQueue 返回值
 * @param {string} channelId - 目标会话 ID
 * @param {string} platform - 平台 wechat/feishu
 */
function pushWorkerResults(workerSummary, channelId, platform = 'wechat') {
  if (!workerSummary || !workerSummary.ok) return null;

  const completed = workerSummary.completed || 0;
  const failed = workerSummary.failed || 0;
  const processed = workerSummary.processed || 0;

  if (processed === 0) return null;

  const lines = [];
  lines.push(`🎯 工程拆解队列处理完成 (${workerSummary.date})`);
  lines.push(`处理: ${processed} | 成功: ${completed} | 失败: ${failed}`);

  if (workerSummary.items && workerSummary.items.length > 0) {
    lines.push('');
    for (const item of workerSummary.items) {
      const statusEmoji = item.status === 'completed' ? '✅' : item.status === 'failed' ? '❌' : '⏳';
      const repo = item.url ? item.url.replace(/^https:\/\/github\.com\//, '') : '';
      lines.push(`${statusEmoji} ${repo} [${item.status}]`);
      if (item.error) {
        lines.push(`   └ ${item.error}`);
      }
    }
  }

  return pushToOutbox({
    platform,
    channelId,
    text: lines.join('\n')
  });
}

/**
 * 从拆解结果项生成可读摘要并推送到 outbox。
 *
 * @param {Object} item - consumeQueue 返回的 summary.items 中的一项，需含 url, cardPath, analysisMode 等
 * @param {string} channelId - 目标会话 ID
 * @param {string} platform - 平台 wechat/feishu
 * @returns {Object|null} outbox entry 或 null
 */
function pushDecompositionSummary(item, channelId, platform = 'wechat') {
  if (!item || !channelId) return null;
  if (item.routing !== 'engineering_decomposition' && item.routing !== 'engineering_decomposition_deep') return null;
  if (item.status !== 'completed' && item.status !== 'cached') return null;

  const repoName = (item.url || item.repo || '')
    .replace(/^https:\/\/github\.com\//, '')
    .replace(/\/$/, '');
  if (!repoName) return null;

  const deepLabel = item.routing === 'engineering_decomposition_deep' ? '（深度）' : '';
  const cacheLabel = item.status === 'cached' ? '缓存复用' : '';
  const analysisLabel = cacheLabel || (item.analysisMode === 'llm' ? `LLM 拆解${deepLabel}` : `模板拆解${deepLabel}`);
  const compCount = item.componentsDetected != null ? item.componentsDetected : '?';
  const thoughtCount = item.thoughtsDetected != null ? item.thoughtsDetected : '?';
  const shareUrl = cardPublicUrl(item.cardPath);

  // 读取 card 文件提取一句话判断和更多信息
  let oneLiner = '';
  let realProblem = '';
  let engineeringPrinciple = '';
  let diagramCount = 0;
  if (item.cardPath) {
    try {
      const cardAbsPath = path.resolve(ROOT, item.cardPath);
      if (fs.existsSync(cardAbsPath)) {
        const cardContent = fs.readFileSync(cardAbsPath, 'utf8');
        // 解析 YAML frontmatter → 跳过
        const bodyMatch = cardContent.match(/^---[\s\S]*?---\n\n([\s\S]*)$/);
        if (bodyMatch) {
          const body = bodyMatch[1];
          // 提取 "## 一句话判断" 后的第一段非空文本
          const oneLinerMatch = body.match(/## 一句话判断\s*\n\n([^\n#]+)/);
          if (oneLinerMatch) {
            oneLiner = oneLinerMatch[1].trim().slice(0, 200);
          }
          // 提取真实工程问题
          const realProblemMatch = body.match(/### 真实工程问题\s*\n\n([^\n#]+)/);
          if (realProblemMatch) {
            realProblem = realProblemMatch[1].trim().slice(0, 200);
          }
          // 提取工程思想
          const principleMatch = body.match(/### 工程思想\s*\n\n([^\n#]+)/);
          if (principleMatch) {
            engineeringPrinciple = principleMatch[1].trim().slice(0, 200);
          }
          // 统计 mermaid 图数量
          const mermaidBlocks = body.match(/```mermaid/g);
          diagramCount = mermaidBlocks ? mermaidBlocks.length : 0;
          // 提取表面问题
          const surfaceMatch = body.match(/### 表面问题\s*\n\n([^\n#]+)/);
          if (surfaceMatch && !oneLiner) {
            oneLiner = surfaceMatch[1].trim().slice(0, 200);
          }
        }
      }
    } catch (_) {
      // 文件读取失败不影响主流程
    }
  }

  const lines = [
    `🔍 工程拆解完成：${repoName}`,
    `模式：${analysisLabel} | 组件：${compCount} | 思想：${thoughtCount} | 图：${diagramCount}`
  ];
  if (oneLiner) {
    lines.push(`📝 ${oneLiner}`);
  }
  if (realProblem) {
    lines.push(`🎯 真实问题：${realProblem}`);
  }
  if (engineeringPrinciple) {
    lines.push(`💡 工程思想：${engineeringPrinciple}`);
  }
  if (item.cardPath) {
    lines.push(`📄 ${item.cardPath}`);
  }
  if (shareUrl) {
    lines.push(`打开卡片：${shareUrl}`);
  }
  if (item.error) {
    lines.push(`⚠️ ${item.error.slice(0, 200)}`);
  }
  botopsShareLog('card.link.generated', {
    platform,
    channelId,
    repo: repoName,
    status: item.status,
    cardPath: item.cardPath || '',
    hasPublicUrl: Boolean(shareUrl)
  });

  return pushToOutbox({
    platform,
    channelId,
    text: lines.join('\n')
  });
}

/**
 * 将 Mermaid 代码编码为 mermaid.ink 图片 URL。
 *
 * mermaid.ink 编码规则：JSON {code} → deflateRaw → base64url
 *
 * @param {string} mermaidCode - Mermaid 源码
 * @param {string} format - png | svg，默认 png（微信通用）
 * @returns {string} mermaid.ink 图片 URL
 */
function mermaidImageUrl(mermaidCode, format = 'png') {
  try {
    const json = JSON.stringify({ code: mermaidCode });
    const deflated = zlib.deflateRawSync(Buffer.from(json, 'utf8'));
    const encoded = deflated.toString('base64url');
    return `https://mermaid.ink/img/${encoded}?type=${format}`;
  } catch (_) {
    return '';
  }
}

/**
 * 从工程拆解 card 文件提取所有 Mermaid 图块。
 *
 * 匹配 ```mermaid ... ``` 代码块，返回 {type, title, code} 列表。
 *
 * @param {string} cardPath - card 文件相对于项目根目录的路径
 * @returns {Array<{type: string, title: string, code: string}>}
 */
function extractDiagramsFromCard(cardPath) {
  if (!cardPath) return [];
  try {
    const cardAbsPath = path.resolve(ROOT, cardPath);
    if (!fs.existsSync(cardAbsPath)) return [];
    const content = fs.readFileSync(cardAbsPath, 'utf8');
    const diagrams = [];
    // 匹配 ```mermaid ... ``` 块
    const blockRe = /```mermaid\s*\n([\s\S]*?)\n```/g;
    let match;
    while ((match = blockRe.exec(content)) !== null) {
      const code = match[1].trim();
      if (!code) continue;

      // 向前搜索最近的标题作为图名
      const beforeBlock = content.slice(0, match.index);
      const headingLines = beforeBlock.split('\n').reverse();
      let title = '';
      for (const line of headingLines) {
        const h = line.match(/^#+\s+(.+)/);
        if (h) {
          title = h[1].trim();
          break;
        }
      }

      // 从代码首行推断类型
      let type = 'mermaid';
      if (code.startsWith('flowchart') || code.startsWith('graph ')) type = 'flowchart';
      else if (code.startsWith('sequenceDiagram')) type = 'sequence';
      else if (code.startsWith('classDiagram')) type = 'class';
      else if (code.startsWith('stateDiagram')) type = 'state';
      else if (code.startsWith('gantt')) type = 'gantt';
      else if (code.startsWith('mindmap')) type = 'mindmap';

      diagrams.push({ type, title, code });
    }
    return diagrams;
  } catch (_) {
    return [];
  }
}

/**
 * 从拆解结果项提取 Mermaid 图并推送到 outbox。
 *
 * 每个图生成一条 outbox 消息（含 imageUrl），
 * 微信/飞书收到后可渲染为图片。
 *
 * @param {Object} item - consumeQueue 返回的 summary.items 中的一项
 * @param {string} channelId - 目标会话 ID
 * @param {string} platform - 平台 wechat/feishu
 * @returns {Array<Object>} outbox entries
 */
function pushDiagramCard(item, channelId, platform = 'wechat') {
  if (!item || !channelId) return [];
  if (item.routing !== 'engineering_decomposition' && item.routing !== 'engineering_decomposition_deep') return [];
  if (item.status !== 'completed') return [];
  if (!item.cardPath) return [];

  const repoName = (item.url || '')
    .replace(/^https:\/\/github\.com\//, '')
    .replace(/\/$/, '');
  if (!repoName) return [];

  const diagrams = extractDiagramsFromCard(item.cardPath);
  if (diagrams.length === 0) return [];

  const entries = [];
  const typeLabels = {
    flowchart: 'DAG',
    sequence: '运行时序列',
    state: '状态机',
    class: '类图',
    gantt: '甘特图',
    mindmap: '思维导图'
  };

  for (const d of diagrams) {
    const imageUrl = mermaidImageUrl(d.code, 'png');
    if (!imageUrl) continue;

    // 标题优先使用 card 内的小节标题，泛型类型标签作为上下文后缀（仅当两者不同时）
    const primaryLabel = d.title || typeLabels[d.type] || 'DAG';
    const genLabel = d.title && typeLabels[d.type] && d.title !== typeLabels[d.type] ? typeLabels[d.type] : '';
    const header = `📐 ${repoName} — ${primaryLabel}`;
    const subtitle = genLabel ? `  (${genLabel})` : '';

    const entry = pushToOutbox({
      platform,
      channelId,
      text: `${header}\n${subtitle}`.trim(),
      imageUrl
    });
    if (entry) entries.push(entry);
  }

  return entries;
}

function resultToSummaryItem(result = {}) {
  const decomposition = result.decomposition || {};
  return {
    id: result.id,
    routing: result.routing,
    url: result.url,
    platform: result.platform,
    channelId: result.channelId,
    status: result.status,
    error: result.error || null,
    cardPath: decomposition.cardPath || null,
    analysisMode: decomposition.analysisMode || null,
    componentsDetected: typeof decomposition.componentsDetected === 'number' ? decomposition.componentsDetected : null,
    thoughtsDetected: typeof decomposition.thoughtsDetected === 'number' ? decomposition.thoughtsDetected : null
  };
}

function appendMissingResultSummaries(dateKey) {
  const resultPath = path.join(RESULT_DIR, `${dateKey}.jsonl`);
  const outboxPath = path.join(OUTBOX_DIR, `${dateKey}.jsonl`);
  const results = readJsonl(resultPath);
  const outbox = readJsonl(outboxPath);
  let appended = 0;

  for (const result of results) {
    if (result.status !== 'completed' || !result.channelId || !result.decomposition?.cardPath) continue;
    const cardPath = result.decomposition.cardPath;
    const alreadyQueued = outbox.some((msg) => String(msg.text || '').includes(cardPath));
    if (alreadyQueued) continue;

    const item = resultToSummaryItem(result);
    if (pushDecompositionSummary(item, result.channelId, result.platform || 'wechat')) appended += 1;
  }

  return appended;
}

function pushCachedDecomposition(item, channelId, platform = 'wechat') {
  return pushDecompositionSummary({
    ...item,
    status: 'cached',
    routing: item.routing || 'engineering_decomposition',
    cardPath: item.cardPath || item.relativeCardPath || ''
  }, channelId, platform);
}

function fallbackStaleImageMessages(dateKey, staleMinutes) {
  const outboxPath = path.join(OUTBOX_DIR, `${dateKey}.jsonl`);
  const messages = readJsonl(outboxPath);
  if (!messages.length) return { fallbackCount: 0, markedCount: 0 };

  const nowMs = Date.now();
  const fallbackIds = new Set(messages.map((msg) => msg.fallbackFor).filter(Boolean));
  let fallbackCount = 0;
  let markedCount = 0;
  const fallbackMessages = [];
  const updated = messages.map((msg) => {
    if (msg.delivered || !msg.imageUrl || fallbackIds.has(msg.id) || ageMinutes(msg, nowMs) < staleMinutes) return msg;

    fallbackMessages.push({
      id: crypto.randomUUID(),
      platform: msg.platform || 'wechat',
      channelId: msg.channelId,
      text: [
        `${msg.text || 'Mermaid 图'} 图片发送失败，先发链接兜底。`,
        String(msg.imageUrl || '').slice(0, 1500)
      ].join('\n'),
      createdAt: nowIso(),
      delivered: false,
      fallbackFor: msg.id
    });
    fallbackCount += 1;
    markedCount += 1;
    return {
      ...msg,
      delivered: true,
      deliveredAt: nowIso(),
      deliveryFallbackAt: nowIso(),
      deliveryFallbackReason: 'image_url_stale'
    };
  });

  if (markedCount > 0) writeJsonl(outboxPath, updated.concat(fallbackMessages));
  return { fallbackCount, markedCount };
}

function recoverOutboxDelivery(options = {}) {
  const dateKey = options.date || todayKey();
  const staleMinutes = Number(options.staleMinutes || 5);
  const appendedSummaries = appendMissingResultSummaries(dateKey);
  const imageFallbacks = fallbackStaleImageMessages(dateKey, staleMinutes);
  return {
    ok: true,
    date: dateKey,
    staleMinutes,
    appendedSummaries,
    ...imageFallbacks
  };
}

module.exports = {
  pushToOutbox,
  pushWorkerResults,
  pushDecompositionSummary,
  pushCachedDecomposition,
  pushDiagramCard,
  recoverOutboxDelivery,
  mermaidImageUrl,
  extractDiagramsFromCard
};
