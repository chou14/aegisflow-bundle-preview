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

const ROOT = path.resolve(__dirname, '../..');
const OUTBOX_DIR = path.join(ROOT, 'runtime', 'botops', 'outbox');

function ensureDir(dirPath) {
  fs.mkdirSync(dirPath, { recursive: true });
}

function nowIso() {
  return new Date().toISOString();
}

function todayKey() {
  return nowIso().slice(0, 10);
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
  const platform = String(opts.platform || 'wechat');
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

  ensureDir(OUTBOX_DIR);
  const outboxPath = path.join(OUTBOX_DIR, `${dateKey}.jsonl`);
  fs.appendFileSync(outboxPath, `${JSON.stringify(entry)}\n`);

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
  if (item.status !== 'completed') return null;

  const repoName = (item.url || '')
    .replace(/^https:\/\/github\.com\//, '')
    .replace(/\/$/, '');
  if (!repoName) return null;

  const deepLabel = item.routing === 'engineering_decomposition_deep' ? '（深度）' : '';
  const analysisLabel = item.analysisMode === 'llm' ? `LLM 拆解${deepLabel}` : `模板拆解${deepLabel}`;
  const compCount = item.componentsDetected != null ? item.componentsDetected : '?';
  const thoughtCount = item.thoughtsDetected != null ? item.thoughtsDetected : '?';

  // 读取 card 文件提取一句话判断
  let oneLiner = '';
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
    `模式：${analysisLabel} | 工程组件：${compCount} | 工程思想：${thoughtCount}`
  ];
  if (oneLiner) {
    lines.push(`📝 ${oneLiner}`);
  }
  if (item.cardPath) {
    lines.push(`📄 ${item.cardPath}`);
  }
  if (item.error) {
    lines.push(`⚠️ ${item.error.slice(0, 200)}`);
  }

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
    flowchart: '组件 DAG',
    sequence: '运行时序列',
    state: '状态机',
    class: '类图',
    gantt: '甘特图'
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

module.exports = {
  pushToOutbox,
  pushWorkerResults,
  pushDecompositionSummary,
  pushDiagramCard,
  mermaidImageUrl,
  extractDiagramsFromCard
};
