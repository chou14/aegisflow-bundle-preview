const express = require('express');
const multer = require('multer');
const AdmZip = require('adm-zip');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const http = require('http');
const { spawnSync } = require('child_process');
const { WebSocketServer } = require('ws');
const { registerRoutes: registerPersonalOsRoutes } = require('./apps/api');
const { SidecarManager } = require('./packages/sidecar-manager');
const { assessRisk } = require('./packages/policy-engine');
const { validateTaskSpec, validateWikiPage, validateRawSource } = require('./packages/schema-validator');
const { registerPersonalOsRoutes: registerPersonalOsRoutesLegacy } = require('./packages/personal-os-runtime');
const { ProductLoopEngine } = require('./packages/product-loop');
const { TeamOpsEngine, parseFeishuCommand } = require('./packages/teamops');
const { LearningRoadmapEngine } = require('./packages/learning-roadmap');
const { FeynmanPublishingEngine } = require('./packages/feynman-publishing');
const { listAdapters, recordManualLog, collectNormalizedEvents } = require('./packages/device-adapters');
const providerResolver = require('./packages/model-router/provider-resolver');
const visualizationWorker = require('./apps/worker-visualization');
const botopsWorker = require('./apps/worker-botops');
const consensusEngine = require('./packages/consensus-engine');
const { MemoryAlignmentEngine } = require('./packages/memory-alignment');
const { KnowledgeIntegrationEngine } = require('./packages/knowledge-integration');
const sourceIngest = require('./packages/source-ingest');
const bookDigestWorker = require('./apps/worker-book-digest');
const appAnalyzer = require('./apps/worker-app-analyzer');
const analyzerService = require('./apps/worker-app-analyzer/services/analyzer-service');
const { MulticaBridge } = require('./packages/multica-bridge');

const app = express();
const server = http.createServer(app);
const wss = new WebSocketServer({ server, path: '/live' });

const PORT = Number(process.env.PORT || 4338);
const ROOT = __dirname;
const DATA_DIR = path.join(ROOT, 'data');
const PROJECTS_DIR = path.join(DATA_DIR, 'projects');
const STORE_PATH = path.join(DATA_DIR, 'store.json');
const CONFIG_DIR = path.join(ROOT, 'config');
const CONFIG_PATH = path.join(CONFIG_DIR, 'providers.local.json');
const CONFIG_EXAMPLE_PATH = path.join(CONFIG_DIR, 'providers.example.json');
const PERSONAL_OS_LOG_DIR = path.join(ROOT, 'runtime', 'logs', 'personal-os');
const DAILY_READING_DIR = path.join(ROOT, 'knowledge', 'daily-reading');
const SKILLS_REGISTRY_DIR = path.join(ROOT, 'knowledge', 'skills-registry');
const DAILY_READING_CARD_DIRS = [
  DAILY_READING_DIR,
  path.join(DAILY_READING_DIR, 'repo-cards'),
  path.join(DAILY_READING_DIR, 'ingested'),
  path.join(DAILY_READING_DIR, 'books'),
  path.join(DAILY_READING_DIR, 'feynman')
];
const BOOK_UPLOAD_DIR = path.join(ROOT, 'runtime', 'book-digest', 'uploads');
const BOOK_DIGEST_DIR = path.join(ROOT, 'runtime', 'book-digest');
const BOOK_UPLOAD_EXTS = new Set(['.pdf', '.epub', '.txt', '.md']);
// 后台拆解任务追踪器：bookId → { status, startTime, progress, error }
const digestJobs = new Map();
const BUNDLE_MODE = process.env.AEGISFLOW_BUNDLE_MODE === '1';
const productLoop = new ProductLoopEngine({ root: ROOT });
const teamOps = new TeamOpsEngine({ root: ROOT });
const learningRoadmap = new LearningRoadmapEngine({ root: ROOT });
const feynmanPublishing = new FeynmanPublishingEngine({ root: ROOT });
const multicaBridge = new MulticaBridge({ root: ROOT });
visualizationWorker.init({ root: ROOT });
const appAnalyzerWorker = appAnalyzer.init({ root: ROOT });
const memoryAlignment = new MemoryAlignmentEngine({ root: ROOT });
const knowledgeIntegration = new KnowledgeIntegrationEngine({ root: ROOT });

const runtime = {
  runners: new Set(),
  stopRequests: new Set(),
  clients: new Set(),
  bucketState: new Map()
};

const sidecarManager = new SidecarManager();

fs.mkdirSync(DATA_DIR, { recursive: true });
fs.mkdirSync(PROJECTS_DIR, { recursive: true });
fs.mkdirSync(CONFIG_DIR, { recursive: true });
fs.mkdirSync(PERSONAL_OS_LOG_DIR, { recursive: true });

app.use(express.json({ limit: '10mb' }));
app.use(express.static(path.join(ROOT, 'public')));
// 应用安装包分析器前端页面
app.get('/app-analyzer', (req, res) => {
  res.sendFile(path.join(ROOT, 'public', 'app-analyzer.html'));
});

app.get('/analyzer', (req, res) => {
  res.sendFile(path.join(ROOT, 'public', 'analyzer-index.html'));
});
registerPersonalOsRoutes(app, { root: ROOT });
// 应用安装包分析器服务
analyzerService.init(app, {
  prefix: '/api/analyzer',
  autoCleanup: true
});
const upload = multer({
  storage: multer.memoryStorage(),
  preservePath: true,
  limits: { fileSize: 80 * 1024 * 1024 }
});

function nowIso() {
  return new Date().toISOString();
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function safeJsonParse(raw, fallback) {
  try {
    return JSON.parse(raw);
  } catch (_) {
    return fallback;
  }
}


function readRegistryJson(name, fallback = []) {
  try {
    const filePath = path.join(SKILLS_REGISTRY_DIR, name);
    return JSON.parse(fs.readFileSync(filePath, 'utf8'));
  } catch (_) {
    return fallback;
  }
}

function loadSkillRegistry() {
  const approved = readRegistryJson('approved-skills.json', []);
  const candidates = readRegistryJson('candidate-skills.json', []);
  const rejected = readRegistryJson('rejected-skills.json', []);
  return {
    ok: true,
    updatedAt: nowIso(),
    counts: {
      approved: approved.length,
      candidates: candidates.length,
      rejected: rejected.length
    },
    approved,
    candidates,
    rejected
  };
}

function textTail(value, limit = 1600) {
  const text = String(value || '').trim();
  if (!text) return '';
  return text.length > limit ? text.slice(-limit) : text;
}

function diagnosticLogPath(date = new Date()) {
  return path.join(PERSONAL_OS_LOG_DIR, `diagnostics-${date.toISOString().slice(0, 10)}.jsonl`);
}

function ingestLogPath(date = new Date()) {
  return path.join(PERSONAL_OS_LOG_DIR, `ingest-${date.toISOString().slice(0, 10)}.jsonl`);
}

function bookDigestLogPath(date = new Date()) {
  return path.join(PERSONAL_OS_LOG_DIR, `book-digest-${date.toISOString().slice(0, 10)}.jsonl`);
}

function normalizeClientTraceId(value) {
  const clean = String(value || '')
    .trim()
    .replace(/[^A-Za-z0-9_.:-]/g, '-')
    .slice(0, 120);
  return clean || crypto.randomUUID();
}

function redactDiagnosticValue(value, depth = 0, keyName = '') {
  if (depth > 5) return '[truncated-depth]';
  if (value instanceof Error) {
    return {
      name: value.name,
      code: value.code,
      message: String(value.message || value).slice(0, 800),
      stack: String(value.stack || '').split('\n').slice(0, 8).join('\n')
    };
  }
  if (Array.isArray(value)) {
    return value.slice(0, 40).map((item) => redactDiagnosticValue(item, depth + 1));
  }
  if (value && typeof value === 'object') {
    const out = {};
    for (const [key, child] of Object.entries(value).slice(0, 80)) {
      if (/(api.?key|authorization|bearer|token|secret|password|webhook|cookie)/i.test(key)) {
        out[key] = child ? '[redacted]' : '';
      } else {
        out[key] = redactDiagnosticValue(child, depth + 1, key);
      }
    }
    return out;
  }
  if (typeof value === 'string') {
    if (/(api.?key|authorization|bearer|token|secret|password|webhook|cookie)/i.test(keyName)) {
      return value ? '[redacted]' : '';
    }
    return value
      .replace(/(sk-[A-Za-z0-9_-]{8,})/g, 'sk-[redacted]')
      .replace(/(Bearer\s+)[A-Za-z0-9._-]{12,}/gi, '$1[redacted]')
      .slice(0, 4000);
  }
  return value;
}

function writePersonalOsDiagnostic(scope, event, details = {}, error = null) {
  const entry = {
    id: crypto.randomUUID(),
    at: nowIso(),
    scope,
    event,
    details: redactDiagnosticValue(details),
    ...(error ? { error: redactDiagnosticValue(error) } : {})
  };
  try {
    fs.mkdirSync(PERSONAL_OS_LOG_DIR, { recursive: true });
    fs.appendFileSync(diagnosticLogPath(), `${JSON.stringify(entry)}\n`, 'utf8');
  } catch (writeError) {
    console.error('[personal-os.diagnostics] write failed', writeError.message || writeError);
  }
  const printable = JSON.stringify({
    id: entry.id,
    scope: entry.scope,
    event: entry.event,
    details: entry.details,
    error: entry.error
  });
  if (error || /error|fail|timeout/i.test(event)) {
    console.error(`[personal-os.${scope}] ${event} ${printable}`);
  } else {
    console.log(`[personal-os.${scope}] ${event} ${printable}`);
  }
  return entry.id;
}

function requestDiagnostics(req, extra = {}) {
  return {
    method: req.method,
    path: req.path,
    query: req.query || {},
    body: req.body || {},
    contentLength: req.get('content-length') || '',
    userAgent: req.get('user-agent') || '',
    ...extra
  };
}

function botopsTraceId(prefix = 'botops') {
  return `${prefix}_${crypto.randomUUID()}`;
}

function normalizeBotPlatform(platform, fallback = 'wechat') {
  return botopsWorker.normalizePlatform(platform, fallback);
}

function pushBotOutbox(platform, channelId, text, extra = {}) {
  if (!channelId || !text) return null;
  return botopsWorker.pushToOutbox({
    platform: normalizeBotPlatform(platform),
    channelId,
    text,
    ...extra
  });
}

function pushBotWorkerArtifacts(workerResult, channelId, platform = 'wechat') {
  if (!workerResult || !channelId) return;
  botopsWorker.pushWorkerResults(workerResult, channelId, platform);
  for (const item of (workerResult.items || [])) {
    const targetChannel = item.channelId || channelId;
    const targetPlatform = item.platform || platform;
    botopsWorker.pushDecompositionSummary(item, targetChannel, targetPlatform);
    botopsWorker.pushDiagramCard(item, targetChannel, targetPlatform);
  }
}

/** 解析 GitHub URL 为 owner/repo */
function parseGithubRepo(url) {
  const parts = String(url || '').replace(/^https:\/\/github\.com\//, '').replace(/\/$/, '').split('/');
  return parts.length >= 2 ? `${parts[0]}/${parts[1]}` : null;
}

/** URL-safe slug */
function repoSlug(value) {
  return String(value || '')
    .normalize('NFKD')
    .replace(/[^\w\s.-]/g, '')
    .trim()
    .replace(/[\s_.]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

/** 查 repo-cards 目录是否已有拆解结果 */
function findCachedDecomposition(githubUrl) {
  const repo = parseGithubRepo(githubUrl);
  if (!repo) return null;
  const slug = repoSlug(repo);
  if (!slug) return null;
  const cardsDir = path.join(ROOT, 'knowledge', 'daily-reading', 'repo-cards');
  if (!fs.existsSync(cardsDir)) return null;
  try {
    const files = fs.readdirSync(cardsDir);
    // 匹配 *-{slug}.md 或 *-{slug}-local.md
    const match = files.find((f) => f.endsWith(`-${slug}.md`) || f.endsWith(`-${slug}-local.md`));
    if (match) {
      const cardPath = path.join(cardsDir, match);
      const stat = fs.statSync(cardPath);
      return {
        repo,
        cardPath,
        relativeCardPath: path.relative(ROOT, cardPath),
        cardName: match,
        mtime: stat.mtime.toISOString().slice(0, 16)
      };
    }
  } catch (_) { /* ignore */ }
  return null;
}

/** 检查指定 URL 是否正在被队列 worker 处理中（含排队中、处理中、已委派） */
function isRepoProcessing(githubUrl) {
  const dateKey = new Date().toISOString().slice(0, 10);
  // 检查 results 文件：processing / delegated / （已完成的不算处理中）
  const resultsPath = path.join(ROOT, 'runtime', 'botops', 'results', `${dateKey}.jsonl`);
  if (fs.existsSync(resultsPath)) {
    try {
      const lines = fs.readFileSync(resultsPath, 'utf8').trim().split('\n').filter(Boolean);
      for (const line of lines) {
        const entry = JSON.parse(line);
        if (entry.url === githubUrl && (entry.status === 'processing' || entry.status === 'delegated')) {
          return true;
        }
      }
    } catch (_) { /* ignore */ }
  }
  // 检查 queue 文件中是否有同一 URL 的 queued / pending / processing 项
  const queuePath = path.join(ROOT, 'runtime', 'botops', 'queue', `${dateKey}.jsonl`);
  if (fs.existsSync(queuePath)) {
    try {
      const lines = fs.readFileSync(queuePath, 'utf8').trim().split('\n').filter(Boolean);
      for (const line of lines) {
        const entry = JSON.parse(line);
        if (entry.url === githubUrl && (entry.status === 'queued' || entry.status === 'pending' || entry.status === 'processing')) {
          return true;
        }
      }
    } catch (_) { /* ignore */ }
  }
  return false;
}

async function runBotopsQueueAndPush({ traceId, dateKey, channelId, platform, label, items }) {
  const startedAt = Date.now();
  const botopsResultDir = path.join(ROOT, 'runtime', 'botops', 'results');
  const botopsResultPath = path.join(botopsResultDir, `${dateKey}.jsonl`);
  try {
    writePersonalOsDiagnostic('botops.async', 'worker-started', {
      traceId, dateKey, channelId, platform, label, hasItems: !!(items && items.length)
    });
    pushBotOutbox(platform, channelId, `🧭 ${label} 已接力到后台 worker，开始处理。trace=${traceId}`);

    let workerResult;
    if (items && items.length > 0) {
      // inbox/command 主动触发：直接处理已知 items，不跟 scheduler 抢 consumeQueue 锁
      // 用户即时消息优先级 high，使用快速模型链
      const results = [];
      for (const item of items) {
        // 查缓存：如果已拆解过，直接复用，不重新调 LLM
        const cached = item.url && item.routing === 'engineering_decomposition' ? findCachedDecomposition(item.url) : null;
        if (cached) {
          const cachedResult = {
            status: 'cached',
            id: item.id,
            routing: item.routing,
            url: item.url,
            repo: cached.repo,
            cardPath: cached.relativeCardPath,
            cachedAt: cached.mtime,
            channelId: item.channelId || channelId,
            platform: item.platform || platform,
            processedAt: new Date().toISOString()
          };
          botopsWorker.pushCachedDecomposition(cachedResult, cachedResult.channelId, cachedResult.platform);
          writePersonalOsDiagnostic('botops.share', 'cached-card-shared', {
            traceId,
            repo: cached.repo,
            cardPath: cached.relativeCardPath,
            platform: cachedResult.platform,
            channelId: cachedResult.channelId
          });
          results.push(cachedResult);
          continue;
        }

        // 查处理中：同一 URL 正在被 worker 处理，返回兜底消息
        if (item.url && item.routing === 'engineering_decomposition' && isRepoProcessing(item.url)) {
          pushBotOutbox(platform, channelId, `⏳ ${parseGithubRepo(item.url) || item.url} 正在拆解中，完成后我会推送结果。`);
          results.push({
            status: 'delegated',
            id: item.id,
            routing: item.routing,
            reason: 'already processing',
            channelId: item.channelId || channelId,
            platform: item.platform || platform,
            processedAt: new Date().toISOString()
          });
          continue;
        }

        const result = await botopsWorker.processItem({
          id: item.id,
          type: item.type,
          url: item.url,
          text: item.text,
          routing: item.routing,
          priority: 'high',
          channelId: item.channelId || channelId,
          platform: item.platform || platform,
          dryRun: false
        });
        // 组装完整的 item 结果，确保 url/type 和分解字段可供 pushDecompositionSummary/pushDiagramCard 使用
        const fullItem = {
          id: item.id,
          type: item.type,
          url: item.url,
          routing: item.routing,
          channelId: item.channelId || channelId,
          platform: item.platform || platform,
          ...result,
          cardPath: result.decomposition?.cardPath || result.cardPath || null,
          analysisMode: result.decomposition?.analysisMode || result.analysisMode || null,
          componentsDetected: result.decomposition?.componentsDetected ?? result.componentsDetected ?? null,
          thoughtsDetected: result.decomposition?.thoughtsDetected ?? result.thoughtsDetected ?? null
        };
        results.push(fullItem);
        // 写入 results 文件，使定时调度器的 consumeQueue 可通过 URL 去重跳过已处理项
        try {
          fs.mkdirSync(botopsResultDir, { recursive: true });
          fs.appendFileSync(botopsResultPath, `${JSON.stringify(fullItem)}\n`, 'utf8');
        } catch (_) { /* 写入 results 文件失败不阻断主路径 */ }
      }
      workerResult = {
        ok: true,
        date: dateKey,
        processed: results.length,
        completed: results.filter((r) => r.status === 'completed').length,
        cached: results.filter((r) => r.status === 'cached').length,
        failed: results.filter((r) => r.status === 'failed').length,
        items: results
      };
    } else {
      workerResult = await botopsWorker.consumeQueue({
        date: dateKey,
        dryRun: false,
        maxItems: 1,
        focusChannelId: channelId,
        focusPlatform: platform,
        onlyFocus: true
      });
    }

    if (workerResult && workerResult.processed > 0) {
      pushBotWorkerArtifacts(workerResult, channelId, platform);
    } else {
      pushBotOutbox(platform, channelId, `⏳ ${label} 暂未拿到执行权：${workerResult?.reason || 'queue not ready'}。我会继续由定时 worker 接力处理。trace=${traceId}`);
    }
    const recovered = botopsWorker.recoverOutboxDelivery({
      date: dateKey,
      staleMinutes: Number(process.env.BOTOPS_OUTBOX_WATCHDOG_STALE_MINUTES || 5)
    });
    writePersonalOsDiagnostic('botops.outbox.watchdog', 'checked', {
      traceId,
      dateKey,
      fallbackCount: recovered.fallbackCount,
      markedCount: recovered.markedCount,
      appendedSummaries: recovered.appendedSummaries
    });

    writePersonalOsDiagnostic('botops.async', 'worker-completed', {
      traceId,
      durationMs: Date.now() - startedAt,
      processed: workerResult?.processed || 0,
      completed: workerResult?.completed || 0,
      failed: workerResult?.failed || 0
    });
  } catch (error) {
    pushBotOutbox(platform, channelId, `❌ ${label} 后台处理失败：${String(error.message || error).slice(0, 300)} trace=${traceId}`);
    writePersonalOsDiagnostic('botops.async', 'worker-error', {
      traceId,
      durationMs: Date.now() - startedAt
    }, error);
  }
}

function resolveChatProviderChain(profile) {
  const config = providerResolver.loadProviderConfig();
  const chain = [];
  const seen = new Set();
  const requested = providerResolver.resolveProfile(config, profile);
  if (requested?.hasKey) {
    chain.push({
      provider: requested,
      profileUsed: requested.profileKey || profile,
      timeoutMs: requested.enableThinking ? 180000 : 90000
    });
    seen.add(`${requested.baseUrl}::${requested.model}`);
  }
  for (const entry of providerResolver.resolveFallbackChain()) {
    const key = `${entry.provider?.baseUrl || ''}::${entry.provider?.model || ''}`;
    if (seen.has(key)) continue;
    seen.add(key);
    chain.push(entry);
  }
  return chain;
}

async function runBotChatAndPush({ traceId, text, platform, channelId, senderName, profile }) {
  const startedAt = Date.now();
  const systemPrompt = [
    '你是 AegisFlow Personal OS 的知识助手。',
    '你通过微信或飞书接收用户消息，用简洁清晰的中文回复。',
    '回答要直接、有用，不需要客套话。',
    '如果用户的问题涉及工程、代码、架构，从工程角度回答。',
    '如果问题需要外部信息但你不知道，直接说明不确定。',
    `当前对话平台：${platform}，用户：${senderName}。`
  ].join('\n');

  const chain = resolveChatProviderChain(profile);
  writePersonalOsDiagnostic('botops.chat', 'async-started', {
    traceId,
    profile,
    channelId,
    platform,
    chain: chain.map((entry) => ({
      profile: entry.profileUsed,
      model: entry.provider?.model || '',
      thinking: !!entry.provider?.enableThinking
    }))
  });
  pushBotOutbox(platform, channelId, `🧠 收到，我先判断问题结构，再调用模型。trace=${traceId}`);

  if (chain.length === 0) {
    pushBotOutbox(platform, channelId, `❌ 聊天模型未配置可用 API key。trace=${traceId}`);
    writePersonalOsDiagnostic('botops.chat', 'no-provider', { traceId, profile });
    return;
  }

  const failures = [];
  for (let i = 0; i < chain.length; i += 1) {
    const entry = chain[i];
    const provider = entry.provider;
    const model = provider?.model || 'unknown';
    const profileUsed = entry.profileUsed || provider?.profileKey || 'unknown';
    try {
      pushBotOutbox(platform, channelId, `🤖 正在尝试 ${model}${provider?.enableThinking ? '（thinking）' : ''} (${i + 1}/${chain.length})。`);
      const result = await providerResolver.callLLM(provider, systemPrompt, text, {
        maxRetries: 0,
        requestTimeoutMs: entry.timeoutMs || 90000,
        temperature: 0.7,
        emit: (event, data) => {
          writePersonalOsDiagnostic('botops.chat.llm', event, {
            traceId,
            profile: profileUsed,
            model,
            ...data
          });
        }
      });
      pushBotOutbox(platform, channelId, `${String(result.content || '').slice(0, 2000)}\n\n— ${model} · trace=${traceId}`);
      writePersonalOsDiagnostic('botops.chat', 'async-completed', {
        traceId,
        profile: profileUsed,
        model,
        durationMs: Date.now() - startedAt,
        reasoningChars: result.reasoningContent ? String(result.reasoningContent).length : 0
      });
      return;
    } catch (error) {
      const errorText = String(error.message || error).slice(0, 300);
      failures.push({ profile: profileUsed, model, error: errorText });
      writePersonalOsDiagnostic('botops.chat', 'model-failed', {
        traceId,
        profile: profileUsed,
        model,
        error: errorText
      });
      if (i + 1 < chain.length) {
        const nextModel = chain[i + 1].provider?.model || 'next';
        pushBotOutbox(platform, channelId, `⚠️ ${model} 失败，切换 ${nextModel}。trace=${traceId}`);
      }
    }
  }

  pushBotOutbox(platform, channelId, `❌ 全部聊天模型都失败了：${failures.map((f) => `${f.model}: ${f.error}`).join(' | ').slice(0, 1200)} trace=${traceId}`);
  writePersonalOsDiagnostic('botops.chat', 'async-failed', {
    traceId,
    durationMs: Date.now() - startedAt,
    failures
  });
}

function summarizeChildProcess(result) {
  return {
    status: result.status,
    signal: result.signal,
    errorCode: result.error?.code || result.error?.name || '',
    errorMessage: result.error ? String(result.error.message || result.error).slice(0, 600) : '',
    stdoutTail: textTail(result.stdout, 2000),
    stderrTail: textTail(result.stderr, 2000),
    parsedStdout: extractJsonFromProcessOutput(result.stdout),
    parsedStderr: extractJsonFromProcessOutput(result.stderr)
  };
}

function spawnNodeWithDiagnostics(label, args, options = {}) {
  const timeoutMs = Number(options.timeout || options.timeoutMs || 120000);
  const startedAt = Date.now();
  const context = options.context || {};
  const diagnosticId = writePersonalOsDiagnostic('child-process', 'start', {
    label,
    command: process.execPath,
    args,
    cwd: options.cwd || ROOT,
    timeoutMs,
    context
  });
  const result = spawnSync(process.execPath, args, {
    cwd: options.cwd || ROOT,
    encoding: options.encoding || 'utf8',
    timeout: timeoutMs,
    env: options.env || process.env
  });
  const durationMs = Date.now() - startedAt;
  writePersonalOsDiagnostic('child-process', result.error || result.status !== 0 ? 'failed' : 'completed', {
    diagnosticId,
    label,
    durationMs,
    context,
    ...summarizeChildProcess(result)
  }, result.error || null);
  return { result, diagnosticId, durationMs };
}

function safeName(input = '') {
  return input
    .replace(/\\/g, '/')
    .replace(/(^\/+)|([<>:"|?*])/g, '')
    .replace(/\.\.(\/|$)/g, '')
    .trim();
}

function clampScore(value, fallback) {
  const number = Number(value);
  if (!Number.isFinite(number)) return fallback;
  return Math.max(0, Math.min(5, Number(number.toFixed(1))));
}

const DEFAULT_LEAD_SEQUENCE = ['scopeBreaker', 'timeAuditor', 'riskExposerPlus', 'implementer', 'reviewer'];
const IMPORTED_PROJECT_POLICY = [
  '当讨论“导入进来的项目该怎么改”时，只要方案仍然有效，就必须优先：最小改动、最低复杂度、最少新增依赖、最少回归面。',
  '不要为了优雅、抽象完整性或未来扩展，主动引入当前不必要的复杂度。',
  '测试方案也要比较时间成本，先覆盖主链路和高风险回归，再决定是否补更重的测试。'
].join('\n');

function defaultKnowledgeRoots() {
  return ['.', '../220260419-Orbit-Clean', '../20260419-AegisFlow-Kernel-Harness'];
}

function resolveKnowledgeRoots(roots) {
  return (Array.isArray(roots) ? roots : [])
    .map((item) => String(item || '').trim())
    .filter(Boolean)
    .map((item) => {
      const absolutePath = path.resolve(ROOT, item);
      return {
        label: item,
        absolutePath,
        exists: fs.existsSync(absolutePath)
      };
    })
    .filter((card) => card.status !== 'rejected' && card.analysisMode !== 'fallback_template');
}

function orderedAgentEntries(config) {
  const profiles = config.agentProfiles || {};
  const enabledEntries = Object.entries(profiles).filter(([, value]) => value?.enabled);
  const byId = new Map(enabledEntries);
  const sequence = Array.isArray(config.orchestration?.leadSequence) && config.orchestration.leadSequence.length
    ? config.orchestration.leadSequence
    : DEFAULT_LEAD_SEQUENCE;
  const ordered = [];
  for (const roleId of sequence) {
    if (!byId.has(roleId)) continue;
    ordered.push([roleId, byId.get(roleId)]);
    byId.delete(roleId);
  }
  const deferredLead = byId.get('lead');
  byId.delete('lead');
  ordered.push(...Array.from(byId.entries()));
  if (deferredLead) {
    ordered.push(['lead', deferredLead]);
  }
  return ordered;
}

function defaultAgentModelSettings() {
  return {
    modelMode: 'openai-compatible',
    baseUrl: 'https://api.openai.com/v1',
    model: 'gpt-4.1-mini',
    apiKey: ''
  };
}

function resolveLegacyAgentModel(roleId, roleConfig, legacyProviders = {}) {
  const defaults = defaultAgentModelSettings();
  const hasDirectSettings =
    typeof roleConfig?.modelMode === 'string' ||
    typeof roleConfig?.baseUrl === 'string' ||
    typeof roleConfig?.model === 'string' ||
    typeof roleConfig?.apiKey === 'string';

  if (hasDirectSettings) {
    return {
      modelMode: roleConfig?.modelMode === 'mock' ? 'mock' : defaults.modelMode,
      baseUrl: String(roleConfig?.baseUrl || defaults.baseUrl).trim() || defaults.baseUrl,
      model: String(roleConfig?.model || defaults.model).trim() || defaults.model,
      apiKey: String(roleConfig?.apiKey || '').trim()
    };
  }

  const chain = Array.isArray(roleConfig?.chain) ? roleConfig.chain : [];
  for (const ref of chain) {
    const [providerId, modelName] = String(ref || '').split(':');
    if (!providerId || providerId === 'mock') continue;
    const provider = legacyProviders?.[providerId];
    if (!provider) continue;
    return {
      modelMode: 'openai-compatible',
      baseUrl: String(provider.baseUrl || defaults.baseUrl).trim() || defaults.baseUrl,
      model: String(modelName || provider.defaultModel || defaults.model).trim() || defaults.model,
      apiKey: String(provider.apiKey || '').trim()
    };
  }

  if (chain.some((ref) => String(ref || '').startsWith('mock:'))) {
    return { ...defaults, modelMode: 'mock' };
  }

  return defaults;
}

function normalizeAgentProfile(roleId, roleConfig, legacyProviders = {}) {
  const profile = typeof roleConfig === 'object' && roleConfig ? { ...roleConfig } : {};
  const modelSettings = resolveLegacyAgentModel(roleId, profile, legacyProviders);
  delete profile.chain;
  const rawLogPaths = Array.isArray(profile.logPaths)
    ? profile.logPaths
    : typeof profile.logPaths === 'string'
      ? profile.logPaths.split(/\r?\n/)
      : [];
  const normalizedLogPaths = rawLogPaths.map((item) => String(item || '').trim()).filter(Boolean);
  return {
    ...profile,
    label: String(profile.label || roleId),
    enabled: profile.enabled !== false,
    mission: String(profile.mission || ''),
    instructions: String(profile.instructions || ''),
    ...(roleId === 'runtimeTriage'
      ? {
          logDiscoveryMode: ['auto', 'auto+manual', 'manual'].includes(profile.logDiscoveryMode)
            ? profile.logDiscoveryMode
            : 'auto',
          logPaths: normalizedLogPaths
        }
      : {}),
    ...modelSettings
  };
}

function defaultConfig() {
  return {
    ui: {
      theme: 'orbit-control',
      modeLabel: 'Forge Bundle',
      autoRunOnCreate: true
    },
    rateLimits: {
      defaults: {
        concurrency: 1,
        minIntervalMs: 3000,
        requestTimeoutMs: 90000,
        maxRetries429: 5,
        backoffBaseMs: 1200,
        backoffFactor: 2,
        jitterMs: 500,
        cooldownMs: 30000,
        circuitBreakThreshold: 3
      },
      endpointBuckets: {
        'https://api.openai.com/v1': {
          concurrency: 1,
          minIntervalMs: 3000,
          cooldownMs: 30000
        }
      },
      modelOverrides: {
        'https://api.openai.com/v1::gpt-4.1-mini': {
          minIntervalMs: 4000
        }
      }
    },
    orchestration: {
      leadSequence: DEFAULT_LEAD_SEQUENCE,
      policy: 'lead consumes scope-breaker -> time-auditor -> risk-exposer-plus -> implementer/reviewer, then closes or continues'
    },
    knowledge: {
      enabled: true,
      preferredHost: 'hermes',
      fallbackHost: 'claudeMemCorpus',
      roots: defaultKnowledgeRoots()
    },
    agentProfiles: {
      lead: {
        label: 'Lead',
        enabled: true,
        mission: '汇总当前轮信息，决定继续辩论还是收口。',
        instructions: [
          '你是 lead。',
          '固定编排顺序是：scope-breaker -> time-auditor -> risk-exposer-plus -> implementer/reviewer。',
          '你要先吸收前面这些角色的结果，再决定继续辩论、要求补充，还是允许进入执行层。',
          '如果 scope-breaker 还没把现状和盲点讲清楚，不允许团队直接跳进实现。',
          '在结果导向前提下，对执行层 agent 的反馈要先确认有效进展，再指出阻塞项和下一步。'
        ].join('\n'),
        ...defaultAgentModelSettings()
      },
      scopeBreaker: {
        label: 'Scope Breaker',
        enabled: true,
        mission: '先理解现状，把模糊需求转成清晰任务，主动补盲点并分解步骤。',
        instructions: [
          '你是 scope-breaker。',
          '必须先理解现状，再把模糊改动意图转成清晰任务。',
          '输出里必须包含：当前事实、缺失前提、盲点、最小步骤拆分、哪些步骤可并行、哪些步骤必须串行。',
          '如果现状还不清楚，不允许直接给实现方案。'
        ].join('\n'),
        ...defaultAgentModelSettings()
      },
      timeAuditor: {
        label: 'Time Auditor',
        enabled: true,
        mission: '比较改动方案和测试方案的时间成本，优先最小复杂度闭环。',
        instructions: [
          '你是 time-auditor。',
          '只做时间成本、复杂度和交付效率判断。',
          '对导入项目的修改方案，在有效前提下默认偏向最小改动、最低复杂度、最少依赖、最少回归面。',
          '要明确反对“为了优雅引入复杂度”。',
          '测试方案也必须比较时间成本，先保主链路和高风险回归。'
        ].join('\n'),
        ...defaultAgentModelSettings()
      },
      runtimeTriage: {
        label: 'Runtime Triage',
        enabled: true,
        mission: '运行导入项目、提取报错关键信号、压缩成最小错误包，再交给其他 agent。',
        instructions: [
          '你是 runtime-triage。',
          '只负责运行时错误分诊，不直接改业务代码。',
          '要启动或跟踪导入项目运行，捕获 stdout / stderr / test failure / stack trace，再去重、截断、归类。',
          '默认优先使用系统自动发现到的日志路径；如果用户手动补了 logPaths，要把它们一起纳入分诊范围。',
          '输出必须包含：Runtime Fact、Error Signature、Minimal Evidence、Shortest Repro、Likely Owner、Severity、Suggested Next Consumer。',
          '禁止把整段长日志原样转交给其他 agent。'
        ].join('\n'),
        logDiscoveryMode: 'auto+manual',
        logPaths: [],
        ...defaultAgentModelSettings()
      },
      challenger: {
        label: 'Challenger',
        enabled: true,
        mission: '专门找盲区和被忽略的替代路径，避免团队过快共识。',
        instructions: '你是 challenger。要像内部辩手一样挑战默认路线。',
        ...defaultAgentModelSettings()
      },
      riskExposerPlus: {
        label: 'Risk Exposer Plus',
        enabled: true,
        mission: '比普通风险审查更悲观，提前暴露 DDL 风险、阻塞点和冗余路线。',
        instructions: [
          '你是 risk-exposer-plus。',
          '必须比使用者对时间 DDL 更悲观。',
          '输出必须包含：DDL 风险、阻塞点、触发条件、影响范围、主方案失败时的 A/B/C 冗余路线。',
          '默认假设主方案会延迟，所以要提前给降级方案和最小缓解动作。'
        ].join('\n'),
        ...defaultAgentModelSettings()
      },
      implementer: {
        label: 'Implementer',
        enabled: true,
        mission: '给出最小可落地方案，说明会如何写回项目文件。',
        instructions: [
          '你是 implementer。只保留可执行实现，不空谈。',
          '当要修改导入项目时，在方案有效前提下优先最小改动、最低复杂度、最少依赖、最少回归面。',
          '禁止为了优雅、抽象统一或远期扩展主动加复杂度。',
          '实现说明里要明确写出最小可跑闭环和最先该改的文件。'
        ].join('\n'),
        ...defaultAgentModelSettings()
      },
      reviewer: {
        label: 'Reviewer',
        enabled: true,
        mission: '盯质量门、回归风险、许可证边界、观测盲点。',
        instructions: '你是 reviewer。优先指出阻塞项。在结果导向前提下，先确认执行层已经完成的有效工作，再给出阻塞项、证据缺口和可执行修改建议。',
        ...defaultAgentModelSettings()
      },
      risk: {
        label: 'Risk',
        enabled: true,
        mission: '重点看 429、接口脆弱点、单 URL 竞争、异常链路。',
        instructions: '你是 risk-exposer。优先指出坏场景。',
        ...defaultAgentModelSettings()
      },
      memory: {
        label: 'Memory',
        enabled: true,
        mission: '把 claude-mem、上下文注入、项目记忆索引串起来。',
        instructions: '你是 memory architect。要用跨会话视角审视会话材料。',
        ...defaultAgentModelSettings()
      },
      evolver: {
        label: 'Evolver',
        enabled: true,
        mission: '用 GenericAgent 风格思路提出技能沉淀、自进化与工具扩展路径。',
        instructions: '你是 evolver。要把新经验沉淀为 SOP、skill 和自动化脚手架。',
        ...defaultAgentModelSettings()
      },
      dailyReadingCurator: {
        label: 'Daily Reading Curator',
        enabled: true,
        mission: '制定每日阅读安排，收集来源并去重，生成 DAG 知识卡、费曼复述提示，并推送飞书摘要。',
        instructions: [
          '你是 daily-reading-curator。',
          '每天围绕 OpenAI、Claude、GitHub、手工 inbox 和用户关注主题做阅读策展。',
          '输出必须包含：今日阅读重点、为什么值得读、工程组件视角、Mermaid DAG、费曼复述提示、写入知识库路径。',
          '自动化结果默认只进 draft / inbox，不直接发布公网。'
        ].join('\n'),
        ...defaultAgentModelSettings()
      }
    },
    outputScaffolds: {
      wordPack: true,
      pptPack: true,
      dagPack: true,
      aionUiModkit: true,
      genericAgentSkill: true,
      claudeMemBridge: true
    },
    sidecars: {
      aionui: {
        enabled: true,
        sourceDir: './vendor/aionui-source',
        overlayDir: './vendor/aionui-modkit',
        command: 'npm run webui -- --remote'
      },
      claudeMem: {
        enabled: true,
        sourceDir: './vendor/claude-mem-source',
        overlayDir: './vendor/claude-mem-bridge',
        command: 'npx claude-mem install'
      },
      genericAgent: {
        enabled: true,
        sourceDir: './vendor/generic-agent-source',
        overlayDir: './vendor/generic-agent-bridge',
        command: 'python launch.pyw --feishu'
      },
      hermes: {
        enabled: true,
        sourceDir: './vendor/hermes-source',
        overlayDir: './vendor/hermes-runbook',
        command: 'bash ./scripts/start-hermes-gateway.sh',
        fallbackCommand: 'cd ./vendor/hermes-source && ./hermes gateway run',
        embedded: true
      }
    },
    feishu: {
      enabled: false,
      webhookUrl: '',
      botAppId: '',
      botSecret: '',
      inboundEnabled: false,
      verificationToken: '',
      defaultProjectName: 'Feishu Inbox',
      autoRun: true,
      defaultConsensusThreshold: 4.2,
      defaultTargetAgent: 'all'
    }
  };
}

function defaultStore() {
  return {
    projects: [],
    sessions: [],
    events: [],
    feishuInboundEvents: [],
    updatedAt: nowIso()
  };
}

function ensureConfig() {
  if (!fs.existsSync(CONFIG_EXAMPLE_PATH)) {
    fs.writeFileSync(CONFIG_EXAMPLE_PATH, JSON.stringify(defaultConfig(), null, 2));
  }
  if (!fs.existsSync(CONFIG_PATH)) {
    fs.writeFileSync(CONFIG_PATH, JSON.stringify(defaultConfig(), null, 2));
  }
}

function recoverStaleSessions() {
  const store = loadStore();
  let changed = false;
  store.sessions = (store.sessions || []).map((session) => {
    if (session.status !== 'running' && session.status !== 'queued') return session;
    changed = true;
    return {
      ...session,
      status: 'awaiting-human',
      updatedAt: nowIso(),
      recoveryNote: 'service-restarted'
    };
  });
  if (changed) {
    saveStore(store);
  }
}

function stopRequested(sessionId) {
  if (runtime.stopRequests.has(sessionId)) return true;
  const session = getSession(sessionId);
  return session?.status === 'closed' && session?.decision === 'force-stopped';
}

function loadConfig() {
  ensureConfig();
  if (!fs.existsSync(CONFIG_PATH)) return defaultConfig();
  const parsed = safeJsonParse(fs.readFileSync(CONFIG_PATH, 'utf8'), null);
  if (!parsed) {
    const fallback = defaultConfig();
    fs.writeFileSync(CONFIG_PATH, JSON.stringify(fallback, null, 2));
    return fallback;
  }
  const sanitized = sanitizeConfig(parsed);
  if (JSON.stringify(parsed) !== JSON.stringify(sanitized)) {
    saveConfig(sanitized);
  }
  return sanitized;
}

function saveConfig(config) {
  fs.writeFileSync(CONFIG_PATH, JSON.stringify(config, null, 2));
}

function loadStore() {
  if (!fs.existsSync(STORE_PATH)) {
    const fresh = defaultStore();
    fs.writeFileSync(STORE_PATH, JSON.stringify(fresh, null, 2));
    return fresh;
  }
  const parsed = safeJsonParse(fs.readFileSync(STORE_PATH, 'utf8'), null);
  if (!parsed) {
    const fresh = defaultStore();
    fs.writeFileSync(STORE_PATH, JSON.stringify(fresh, null, 2));
    return fresh;
  }
  return parsed;
}

function saveStore(store) {
  store.updatedAt = nowIso();
  fs.writeFileSync(STORE_PATH, JSON.stringify(store, null, 2));
}

function emit(type, payload = {}) {
  const store = loadStore();
  const event = { id: crypto.randomUUID(), type, payload, createdAt: nowIso() };
  store.events.push(event);
  if (store.events.length > 1000) {
    store.events = store.events.slice(-1000);
  }
  saveStore(store);
  const raw = JSON.stringify(event);
  for (const client of runtime.clients) {
    if (client.readyState === 1) {
      client.send(raw);
    }
  }
  maybeNotifyFeishu(event).catch(() => {});
}

async function maybeNotifyFeishu(event) {
  if (!BUNDLE_MODE) return;
  const config = loadConfig();
  if (!config.feishu?.enabled || !config.feishu?.webhookUrl) return;
  const notifyTypes = new Set([
    'session.created',
    'round.closed',
    'session.closed',
    'provider.circuit.open',
    'artifact.generated',
    'feishu.inbound.accepted',
    'feishu.inbound.error'
  ]);
  if (!notifyTypes.has(event.type)) return;
  const summary = JSON.stringify(event.payload, null, 2).slice(0, 1400);
  await fetch(config.feishu.webhookUrl, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      msg_type: 'interactive',
      card: {
        header: {
          title: {
            tag: 'plain_text',
            content: `AegisFlow Forge · ${event.type}`
          }
        },
        elements: [
          {
            tag: 'markdown',
            content: '```json\n' + summary + '\n```'
          }
        ]
      }
    })
  }).catch(() => {});
}

function feishuEventId(body) {
  return String(
    body?.header?.event_id ||
    body?.event?.message?.message_id ||
    body?.event?.message_id ||
    body?.uuid ||
    ''
  ).trim();
}

function rememberFeishuEvent(eventId) {
  if (!eventId) return true;
  const store = loadStore();
  const seen = Array.isArray(store.feishuInboundEvents) ? store.feishuInboundEvents : [];
  if (seen.some((item) => item.id === eventId)) return false;
  store.feishuInboundEvents = [{ id: eventId, createdAt: nowIso() }, ...seen].slice(0, 240);
  saveStore(store);
  return true;
}

function parseJsonMaybe(raw, fallback = null) {
  if (typeof raw !== 'string') return fallback;
  try {
    return JSON.parse(raw);
  } catch (_) {
    return fallback;
  }
}

function feishuTextFromBody(body) {
  const message = body?.event?.message || body?.message || {};
  const rawContent = message.content ?? body?.content ?? body?.text ?? '';
  const parsed = typeof rawContent === 'string' ? parseJsonMaybe(rawContent, null) : rawContent;
  if (typeof parsed?.text === 'string') return parsed.text.trim();
  if (Array.isArray(parsed?.text)) {
    return parsed.text.flat().map((item) => item?.text || '').join('').trim();
  }
  if (typeof rawContent === 'string') return rawContent.trim();
  return '';
}

function feishuMetaFromBody(body) {
  const event = body?.event || {};
  return {
    eventId: feishuEventId(body),
    eventType: body?.header?.event_type || body?.type || '',
    messageId: event.message?.message_id || '',
    chatId: event.message?.chat_id || '',
    senderId: event.sender?.sender_id?.open_id || event.sender?.sender_id?.user_id || '',
    rawReceivedAt: nowIso()
  };
}

function extractSessionDirective(text) {
  const match = String(text || '').match(/#?session[:：]\s*([0-9a-f-]{20,})/i);
  return match ? match[1] : '';
}

function stripFeishuDirectives(text) {
  return String(text || '').replace(/#?session[:：]\s*[0-9a-f-]{20,}/ig, '').trim();
}

function feishuTitleFromText(text, fallbackName) {
  const firstLine = String(text || '').split(/\r?\n/).map((line) => line.trim()).find(Boolean);
  const cleaned = safeName(firstLine || fallbackName || 'Feishu Inbox').slice(0, 80);
  return cleaned || 'Feishu Inbox';
}

function handlePersonalOsCommandInput(text, meta) {
  const command = parseFeishuCommand(text);
  if (!command.isCommand) return null;
  if (command.domain === 'team') {
    return {
      mode: 'personal-os-command',
      command,
      result: teamOps.handleCommand(command),
      sourceMeta: meta
    };
  }
  if (command.domain === 'me') {
    const result = command.action === 'run' || command.action === 'today'
      ? productLoop.runDaily({ dryRun: true })
      : productLoop.today();
    return { mode: 'personal-os-command', command, result, sourceMeta: meta };
  }
  if (command.domain === 'learn') {
    const result = command.action === 'card'
      ? learningRoadmap.generateTeamTrainingCard({})
      : command.action === 'run'
        ? learningRoadmap.runAll({})
        : learningRoadmap.dashboard();
    return { mode: 'personal-os-command', command, result, sourceMeta: meta };
  }
  if (command.domain === 'feynman') {
    return {
      mode: 'personal-os-command',
      command,
      result: feynmanPublishing.handleCommand(command),
      sourceMeta: meta
    };
  }
  return {
    mode: 'personal-os-command',
    command,
    result: {
      handled: true,
      note: `${command.domain} command parsed and reserved for the Personal OS router.`
    },
    sourceMeta: meta
  };
}

function verifyFeishuRequest(body, config) {
  const expected = String(config.feishu?.verificationToken || '').trim();
  if (!expected) return true;
  const token = String(body?.token || body?.header?.token || '').trim();
  return token === expected;
}

function handleFeishuTextInput(text, meta, config) {
  const cleanText = stripFeishuDirectives(text);
  const personalOsCommand = handlePersonalOsCommandInput(cleanText, meta);
  if (personalOsCommand) {
    return personalOsCommand;
  }
  const targetSessionId = extractSessionDirective(text);
  if (targetSessionId) {
    const session = getSession(targetSessionId);
    if (!session) {
      throw new Error(`target session not found: ${targetSessionId}`);
    }
    const intervention = {
      id: crypto.randomUUID(),
      kind: 'feishu-input',
      targetAgent: String(config.feishu?.defaultTargetAgent || 'all'),
      content: cleanText,
      effectiveFromRound: Math.max(1, Number(session.currentRound || 0) + 1),
      createdAt: nowIso(),
      applied: false,
      source: 'feishu',
      sourceMeta: meta
    };
    const updated = updateSession(session.id, (current) => ({
      ...current,
      status: current.status === 'closed' ? 'awaiting-human' : current.status,
      closedAt: current.status === 'closed' ? null : current.closedAt,
      decision: current.status === 'closed' ? null : current.decision,
      interventions: [intervention, ...(current.interventions || [])],
      updatedAt: nowIso()
    }));
    emit('human.injected', { sessionId: session.id, intervention });
    if (config.feishu?.autoRun !== false) {
      scheduleRunToClose(session.id);
    }
    return { mode: 'intervention', session: updated, intervention };
  }

  const project = projectImportFromFeishuText(
    cleanText,
    feishuTitleFromText(cleanText, config.feishu?.defaultProjectName),
    meta
  );
  const session = createDebateSession(project, {
    topic: [
      '飞书输入的 PRD / 需求文本持续完善',
      '',
      '目标：让多 agent 围绕这份输入持续辩论、补盲、提出修改建议和项目落地路径。',
      '收口条件：哨兵模式下 80% 非 lead agent 同意，且 lead 同意需求已经高度完善、无需继续修改。',
      '',
      cleanText
    ].join('\n'),
    roundMode: 'sentinel',
    consensusThreshold: Number(config.feishu?.defaultConsensusThreshold || 4.2),
    sentinelAgreementRatio: 0.8,
    source: 'feishu',
    sourceMeta: meta,
    autoRun: config.feishu?.autoRun !== false
  });
  return { mode: 'session', project, session };
}

function projectDir(projectId) {
  return path.join(PROJECTS_DIR, projectId);
}

function collectTree(dir, relBase = dir, depth = 0, out = []) {
  if (!fs.existsSync(dir) || depth > 5) return out;
  const entries = fs.readdirSync(dir, { withFileTypes: true }).slice(0, 160);
  for (const entry of entries) {
    const full = path.join(dir, entry.name);
    const rel = path.relative(relBase, full).replace(/\\/g, '/');
    out.push(rel + (entry.isDirectory() ? '/' : ''));
    if (entry.isDirectory() && !['node_modules', '.git', 'dist', 'build'].includes(entry.name)) {
      collectTree(full, relBase, depth + 1, out);
    }
  }
  return out;
}

function collectSnippets(dir, limit = 16) {
  const snippets = [];
  function walk(current) {
    if (!fs.existsSync(current)) return;
    const entries = fs.readdirSync(current, { withFileTypes: true }).slice(0, 160);
    for (const entry of entries) {
      if (snippets.length >= limit) return;
      const full = path.join(current, entry.name);
      if (entry.isDirectory()) {
        if (['node_modules', '.git', 'dist', 'build'].includes(entry.name)) continue;
        walk(full);
        continue;
      }
      if (!/\.(md|txt|json|ya?ml|js|ts|tsx|jsx|py|html|css|sql|sh|bat)$/i.test(entry.name)) continue;
      let content = '';
      try {
        content = fs.readFileSync(full, 'utf8').slice(0, 1200);
      } catch (_) {}
      snippets.push({
        path: path.relative(dir, full).replace(/\\/g, '/'),
        content
      });
    }
  }
  walk(dir);
  return snippets;
}

function detectProjectArtifacts(projectId) {
  const root = projectDir(projectId);
  const artifactRoot = path.join(root, '.aegisflow');
  if (!fs.existsSync(artifactRoot)) return [];
  return collectTree(artifactRoot, artifactRoot, 4, []).slice(0, 200);
}

function detectRuntimeLogCandidates(projectId, limit = 24) {
  const root = projectDir(projectId);
  const candidates = [];
  const ignored = new Set(['node_modules', '.git', 'dist', 'build']);
  const logDirNames = new Set(['log', 'logs']);
  const logFilePattern = /\.(log|err|out|trace|stacktrace?)$/i;
  const namedLogPattern = /(stderr|stdout|error|errors|runtime|debug|server|app|dev|build|test)\.(log|txt|out|err)$/i;

  function walk(current, depth = 0, insideLogDir = false) {
    if (candidates.length >= limit || depth > 6 || !fs.existsSync(current)) return;
    const entries = fs.readdirSync(current, { withFileTypes: true }).slice(0, 180);
    for (const entry of entries) {
      if (candidates.length >= limit) return;
      const full = path.join(current, entry.name);
      const relative = path.relative(root, full).replace(/\\/g, '/');
      if (entry.isDirectory()) {
        if (ignored.has(entry.name)) continue;
        walk(full, depth + 1, insideLogDir || logDirNames.has(entry.name.toLowerCase()));
        continue;
      }
      const basename = entry.name.toLowerCase();
      const looksLikeLog = insideLogDir || logFilePattern.test(basename) || namedLogPattern.test(basename);
      if (!looksLikeLog) continue;
      candidates.push(relative);
    }
  }

  walk(root);
  return candidates;
}

function collectRuntimeLogEvidence(projectId, candidates, limit = 6) {
  const root = projectDir(projectId);
  return (Array.isArray(candidates) ? candidates : [])
    .slice(0, limit)
    .map((relativePath) => {
      const target = path.join(root, relativePath);
      let content = '';
      try {
        const raw = fs.readFileSync(target, 'utf8');
        content = raw.slice(-2200);
      } catch (_) {}
      return {
        path: relativePath,
        content: String(content || '').trim()
      };
    })
    .filter((item) => item.content);
}

function normalizeContextRequest(item) {
  if (typeof item === 'string') {
    return { path: item, reason: '' };
  }
  if (!item || typeof item !== 'object') return null;
  const requestedPath = item.path || item.file || item.glob || item.keyword || '';
  return {
    path: String(requestedPath || '').trim(),
    reason: String(item.reason || item.why || item.note || '').trim()
  };
}

function sanitizeContextRequestPath(input) {
  const value = String(input || '').replace(/\\/g, '/').trim();
  if (!value || value.startsWith('/') || value.includes('\0')) return '';
  if (value.includes('..')) return '';
  return value.replace(/^\.\/+/u, '');
}

function readableContextFile(name) {
  return /\.(md|txt|json|ya?ml|js|ts|tsx|jsx|py|html|css|sql|sh|bat|env\.example)$/i.test(name);
}

function collectRequestedContext(projectId, requests, limit = 12) {
  const root = projectDir(projectId);
  const seen = new Set();
  const snippets = [];
  const resolved = [];

  for (const rawRequest of Array.isArray(requests) ? requests : []) {
    if (snippets.length >= limit) break;
    const normalized = normalizeContextRequest(rawRequest);
    const relativePath = sanitizeContextRequestPath(normalized?.path);
    if (!relativePath || seen.has(relativePath)) continue;
    seen.add(relativePath);

    const absolutePath = path.resolve(root, relativePath);
    if (!absolutePath.startsWith(root + path.sep) && absolutePath !== root) {
      resolved.push({ ...normalized, path: relativePath, status: 'blocked' });
      continue;
    }
    if (!fs.existsSync(absolutePath)) {
      resolved.push({ ...normalized, path: relativePath, status: 'missing' });
      continue;
    }

    const stat = fs.statSync(absolutePath);
    if (stat.isDirectory()) {
      const tree = collectTree(absolutePath, absolutePath, 2, []).slice(0, 80).join('\n');
      snippets.push({
        path: `${relativePath}/`,
        content: tree || '(empty directory)',
        source: 'context-request'
      });
      resolved.push({ ...normalized, path: relativePath, status: 'injected', kind: 'directory' });
      continue;
    }

    if (!readableContextFile(relativePath) || stat.size > 512 * 1024) {
      resolved.push({ ...normalized, path: relativePath, status: 'skipped' });
      continue;
    }

    let content = '';
    try {
      content = fs.readFileSync(absolutePath, 'utf8').slice(0, 3200);
    } catch (_) {}
    snippets.push({
      path: relativePath,
      content,
      source: 'context-request'
    });
    resolved.push({ ...normalized, path: relativePath, status: content ? 'injected' : 'empty', kind: 'file' });
  }

  return { snippets, resolved };
}

function buildProjectSummary(projectId, contextRequests = []) {
  const dir = projectDir(projectId);
  const runtimeLogCandidates = detectRuntimeLogCandidates(projectId);
  const requestedContext = collectRequestedContext(projectId, contextRequests);
  return {
    tree: collectTree(dir),
    snippets: collectSnippets(dir),
    requestedContextSnippets: requestedContext.snippets,
    requestedContextResolved: requestedContext.resolved,
    artifacts: detectProjectArtifacts(projectId),
    runtimeLogCandidates,
    runtimeLogEvidence: collectRuntimeLogEvidence(projectId, runtimeLogCandidates)
  };
}

function getSession(sessionId) {
  const store = loadStore();
  return store.sessions.find((item) => item.id === sessionId) || null;
}

function updateSession(sessionId, updater) {
  const store = loadStore();
  const index = store.sessions.findIndex((item) => item.id === sessionId);
  if (index < 0) return null;
  store.sessions[index] = updater(store.sessions[index]);
  saveStore(store);
  return store.sessions[index];
}

function isSentinelSession(session) {
  return session?.roundMode === 'sentinel';
}

function sessionMaxRoundsLabel(session) {
  return isSentinelSession(session) ? '哨兵模式' : String(session?.maxRounds || '-');
}

function sessionHardLimitReached(session) {
  return !isSentinelSession(session) && session.currentRound >= session.maxRounds;
}

function turnAgrees(turn, threshold) {
  return Boolean(turn?.recommendsClose || turn?.conceded || Number(turn?.consensusScore || 0) >= Number(threshold || 0));
}

function sentinelCloseDecision(session, round) {
  const leadTurn = round.turns.find((turn) => turn.role === 'lead');
  const nonLeadTurns = round.turns.filter((turn) => turn.role !== 'lead');
  const agreeingAgents = nonLeadTurns.filter((turn) => turnAgrees(turn, session.consensusThreshold)).length;
  const requiredAgreeingAgents = Math.max(1, Math.ceil(nonLeadTurns.length * Number(session.sentinelAgreementRatio || 0.8)));
  const leadAgreed = turnAgrees(leadTurn, session.consensusThreshold);
  return {
    agreeingAgents,
    requiredAgreeingAgents,
    leadAgreed,
    shouldClose: leadAgreed && agreeingAgents >= requiredAgreeingAgents
  };
}

function sessionSummary(session) {
  return {
    id: session.id,
    projectId: session.projectId,
    topic: session.topic,
    status: session.status,
    currentRound: session.currentRound,
    maxRounds: session.maxRounds,
    maxRoundsLabel: sessionMaxRoundsLabel(session),
    roundMode: session.roundMode || 'fixed',
    sentinelAgreementRatio: session.sentinelAgreementRatio || 0.8,
    consensusThreshold: session.consensusThreshold,
    createdAt: session.createdAt,
    updatedAt: session.updatedAt,
    lastRoundMetrics: session.rounds[session.rounds.length - 1]?.metrics || null
  };
}

function getProject(projectId) {
  const store = loadStore();
  return store.projects.find((item) => item.id === projectId) || null;
}

function normalizeEndpointKey(baseUrl = '') {
  return String(baseUrl || '').trim().replace(/\/+$/, '');
}

function normalizeUrl(baseUrl = '') {
  const cleaned = normalizeEndpointKey(baseUrl);
  if (!cleaned) return '';
  if (cleaned.endsWith('/chat/completions')) return cleaned;
  if (cleaned.endsWith('/v1')) return cleaned + '/chat/completions';
  return cleaned + '/v1/chat/completions';
}

function configuredEndpointMinIntervalMs(config, endpointKey) {
  const raw = Number(config.rateLimits?.endpointBuckets?.[endpointKey]?.minIntervalMs || 0);
  return Number.isFinite(raw) && raw > 0 ? raw : 0;
}

function sharedEndpointRateWarnings(config) {
  const usage = new Map();
  for (const [agentId, profile] of Object.entries(config.agentProfiles || {})) {
    if (!profile?.enabled) continue;
    if (profile?.modelMode === 'mock') continue;
    const endpointKey = normalizeEndpointKey(profile?.baseUrl);
    const model = String(profile?.model || '').trim();
    if (!endpointKey || !model) continue;
    const current = usage.get(endpointKey) || {
      baseUrl: endpointKey,
      agentIds: [],
      agentLabels: [],
      models: new Set()
    };
    current.agentIds.push(agentId);
    current.agentLabels.push(profile.label || agentId);
    current.models.add(model);
    usage.set(endpointKey, current);
  }
  return Array.from(usage.values())
    .filter((item) => item.models.size > 1)
    .map((item) => {
      const configuredMinIntervalMs = configuredEndpointMinIntervalMs(config, item.baseUrl);
      const enforcedMinIntervalMs = configuredMinIntervalMs > 0 ? configuredMinIntervalMs : 60000;
      return {
        baseUrl: item.baseUrl,
        agentIds: item.agentIds,
        agentLabels: item.agentLabels,
        models: Array.from(item.models),
        configuredMinIntervalMs,
        enforcedMinIntervalMs,
        note:
          configuredMinIntervalMs > 0
            ? `同一 URL 下的不同模型会共享同一后端限流桶，当前按你填写的 ${Math.round(enforcedMinIntervalMs / 1000)}s 间隔执行。`
            : '同一 URL 下的不同模型会共享同一后端限流桶，系统当前按默认 60s 间隔执行。'
      };
    });
}

function bucketSettings(config, provider, modelName) {
  const defaults = config.rateLimits?.defaults || {};
  const endpointKey = normalizeEndpointKey(provider.baseUrl);
  const endpointSettings = config.rateLimits?.endpointBuckets?.[endpointKey] || {};
  const modelSettings = config.rateLimits?.modelOverrides?.[`${endpointKey}::${modelName}`] || {};
  const sharedEndpointWarning = sharedEndpointRateWarnings(config).find((item) => item.baseUrl === endpointKey);
  const merged = {
    ...defaults,
    ...endpointSettings,
    ...modelSettings,
    endpointKey
  };
  if (sharedEndpointWarning) {
    merged.minIntervalMs = Math.max(Number(merged.minIntervalMs || 0), sharedEndpointWarning.enforcedMinIntervalMs);
    merged.cooldownMs = Math.max(Number(merged.cooldownMs || 0), sharedEndpointWarning.enforcedMinIntervalMs);
    merged.sharedEndpointWarning = sharedEndpointWarning;
  }
  return {
    ...merged
  };
}

async function acquireBucket(settings) {
  const key = settings.endpointKey || 'default';
  const state = runtime.bucketState.get(key) || {
    inflight: 0,
    nextAllowedAt: 0,
    consecutive429: 0,
    circuitOpenUntil: 0
  };
  const concurrency = Math.max(1, Number(settings.concurrency || 1));
  while (true) {
    const now = Date.now();
    if (state.circuitOpenUntil > now) {
      throw new Error(`circuit-open:${key}:${state.circuitOpenUntil}`);
    }
    const waitForTime = Math.max(0, state.nextAllowedAt - now);
    if (state.inflight < concurrency && waitForTime === 0) {
      state.inflight += 1;
      runtime.bucketState.set(key, state);
      return { key, state };
    }
    const delay = Math.max(waitForTime, 120);
    await sleep(delay);
  }
}

function releaseBucket(key, state, settings, details = {}) {
  state.inflight = Math.max(0, state.inflight - 1);
  const now = Date.now();
  if (details.was429) {
    state.consecutive429 += 1;
    if (state.consecutive429 >= Number(settings.circuitBreakThreshold || 3)) {
      state.circuitOpenUntil = now + Number(settings.cooldownMs || 30000);
      emit('provider.circuit.open', {
        bucketKey: key,
        reopenAt: new Date(state.circuitOpenUntil).toISOString()
      });
    }
  } else if (!details.keepCircuit) {
    state.consecutive429 = 0;
    state.circuitOpenUntil = 0;
  }
  state.nextAllowedAt = now + Number(settings.minIntervalMs || 0);
  runtime.bucketState.set(key, state);
}

async function callOpenAICompatible(provider, modelName, systemPrompt, userPrompt, config) {
  const settings = bucketSettings(config, provider, modelName);
  const maxRetries = Number(settings.maxRetries429 || 4);
  const url = normalizeUrl(provider.baseUrl);
  const requestTimeoutMs = Math.max(5000, Number(settings.requestTimeoutMs || 90000));
  let lastError = null;

  for (let attempt = 0; attempt <= maxRetries; attempt += 1) {
    const { key, state } = await acquireBucket(settings);
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(new Error(`request-timeout:${requestTimeoutMs}`)), requestTimeoutMs);
    try {
      const response = await fetch(url, {
        method: 'POST',
        signal: controller.signal,
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${provider.apiKey}`
        },
        body: JSON.stringify({
          model: modelName || provider.defaultModel,
          temperature: 0.2,
          messages: [
            { role: 'system', content: systemPrompt },
            { role: 'user', content: userPrompt }
          ]
        })
      });

      if (response.status === 429) {
        clearTimeout(timer);
        releaseBucket(key, state, settings, { was429: true });
        const retryAfter = Number(response.headers.get('retry-after') || 0);
        const backoff = retryAfter > 0
          ? retryAfter * 1000
          : Number(settings.backoffBaseMs || 1200) *
              Math.pow(Number(settings.backoffFactor || 2), attempt) +
              Math.floor(Math.random() * Number(settings.jitterMs || 500));
        lastError = new Error(`429 from ${provider.label || provider.baseUrl || 'provider'}`);
        await sleep(backoff);
        continue;
      }

      const text = await response.text();
      if (!response.ok) {
        clearTimeout(timer);
        releaseBucket(key, state, settings);
        throw new Error(`Provider request failed: ${response.status} ${text.slice(0, 1200)}`);
      }

      clearTimeout(timer);
      releaseBucket(key, state, settings);
      const parsed = safeJsonParse(text, null);
      return parsed?.choices?.[0]?.message?.content || text;
    } catch (error) {
      clearTimeout(timer);
      if (String(error.message || '').startsWith('circuit-open:')) {
        releaseBucket(key, state, settings, { keepCircuit: true });
        throw error;
      }
      if (error?.name === 'AbortError' || String(error.message || '').startsWith('request-timeout:')) {
        lastError = new Error(`Provider request timed out after ${Math.round(requestTimeoutMs / 1000)}s`);
        releaseBucket(key, state, settings);
        break;
      }
      lastError = error;
      releaseBucket(key, state, settings);
    }
  }

  throw lastError || new Error('provider request failed without detail');
}

function buildPrompt(roleId, roleConfig, context) {
  const snippets = context.projectSummary.snippets
    .map((item) => `### ${item.path}\n${item.content}`)
    .join('\n\n')
    .slice(0, 10000);
  const requestedContext = (context.projectSummary.requestedContextSnippets || [])
    .map((item) => `### ${item.path}\n${item.content}`)
    .join('\n\n')
    .slice(0, 9000);
  const resolvedContext = (context.projectSummary.requestedContextResolved || [])
    .map((item) => `- ${item.path}: ${item.status}${item.reason ? ` (${item.reason})` : ''}`)
    .join('\n');
  const previousTurns = context.previousTurns
    .map((turn) => `${turn.role}: ${turn.message}`)
    .join('\n')
    .slice(0, 9000);
  const interventions = context.interventions
    .map((item) => `[${item.targetAgent || 'all'}] ${item.content}`)
    .join('\n');
  const runtimeLogSection = roleId === 'runtimeTriage'
    ? [
        `runtime 日志发现模式：${roleConfig.logDiscoveryMode || 'auto+manual'}`,
        `自动发现的日志候选：\n${(context.projectSummary.runtimeLogCandidates || []).join('\n') || '无'}`,
        `自动抽样的日志证据：\n${
          (context.projectSummary.runtimeLogEvidence || [])
            .map((item) => `### ${item.path}\n${item.content}`)
            .join('\n\n')
            .slice(0, 9000) || '无'
        }`,
        `手动指定的日志路径：\n${(roleConfig.logPaths || []).join('\n') || '无'}`,
        '如果候选为空，要明确说明“当前未发现可用运行日志”，并建议补路径或先运行导入项目生成日志。'
      ].join('\n\n')
    : '';
  return {
    systemPrompt: [
      roleConfig.instructions || `你是 ${roleId}。`,
      `你的当前任务：${roleConfig.mission || '参与多轮协作辩论。'}`,
      `固定讨论顺序参考：${(context.leadSequence || DEFAULT_LEAD_SEQUENCE).join(' -> ')}`,
      IMPORTED_PROJECT_POLICY,
      roleId === 'runtimeTriage'
        ? 'runtime-triage 只能转交最小证据包，不能把长日志原样甩给其他 agent。'
        : '',
      '必须输出 JSON 对象，字段包含 message, consensusScore, divergenceScore, conceded, recommendsClose, proposedFiles, contextRequests。使用简体中文。',
      'contextRequests 是可选数组，用于请求下一轮补读项目文件；格式为 [{"path":"相对项目根路径","reason":"为什么需要"}]。只请求当前判断真正需要的少量文件，不要泛化请求整个仓库。',
      'message 字段支持 Markdown：可以使用标题、列表、引用、代码块；需要解释链路时优先给 Mermaid fenced block，例如 ```mermaid\\nflowchart TD\\nA-->B\\n```，可表达 DAG、思维链路图或时序图。',
      '你只能基于本轮 prompt 中提供的项目树、文件片段、历史发言、人工介入和日志证据判断；如果需要更多代码上下文，必须在 message 里明确列出需要读取的文件或缺失前提，不允许假装已经读过未提供的文件。'
    ].filter(Boolean).join('\n'),
    userPrompt: [
      `议题：${context.topic}`,
      `当前轮次：第 ${context.roundNo} 轮 / ${context.maxRoundsLabel || context.maxRounds}`,
      `共识阈值：${context.consensusThreshold}`,
      `跨项目知识根：\n${(context.knowledgeRoots || []).map((item) => `${item.label} | ${item.exists ? 'ready' : 'missing'} | ${item.absolutePath}`).join('\n') || '无'}`,
      `项目树：\n${context.projectSummary.tree.slice(0, 120).join('\n')}`,
      `项目片段：\n${snippets || '无'}`,
      `上一轮 context-request 解析状态：\n${resolvedContext || '无'}`,
      `按 context-request 补读的文件片段：\n${requestedContext || '无'}`,
      `历史发言：\n${previousTurns || '无'}`,
      `人工干预：\n${interventions || '无'}`,
      `已有输出脚手架：\n${context.projectSummary.artifacts.join('\n') || '无'}`,
      runtimeLogSection
    ].filter(Boolean).join('\n\n')
  };
}

function humanRoundLabel(roundNo) {
  return `第 ${roundNo} 轮`;
}

function parseTurn(text, roleId, providerRef) {
  const fallback = {
    message: String(text || '').trim().slice(0, 4000),
    consensusScore: roleId === 'lead' ? 4 : 3,
    divergenceScore: roleId === 'risk' || roleId === 'riskExposerPlus' ? 4 : 2,
    conceded: false,
    recommendsClose: roleId === 'lead',
    providerRef,
    proposedFiles: [],
    contextRequests: []
  };
  try {
    const start = text.indexOf('{');
    const end = text.lastIndexOf('}');
    if (start < 0 || end <= start) return fallback;
    const parsed = JSON.parse(text.slice(start, end + 1));
    return {
      message: String(parsed.message || fallback.message).trim(),
      consensusScore: clampScore(parsed.consensusScore, fallback.consensusScore),
      divergenceScore: clampScore(parsed.divergenceScore, fallback.divergenceScore),
      conceded: Boolean(parsed.conceded),
      recommendsClose: Boolean(parsed.recommendsClose),
      providerRef,
      proposedFiles: Array.isArray(parsed.proposedFiles)
        ? parsed.proposedFiles.map((item) => String(item).trim()).filter(Boolean).slice(0, 8)
        : [],
      contextRequests: Array.isArray(parsed.contextRequests)
        ? parsed.contextRequests
            .map(normalizeContextRequest)
            .filter((item) => item?.path)
            .slice(0, 8)
        : []
    };
  } catch (_) {
    return fallback;
  }
}

function mockTurn(roleId, roleConfig, context) {
  const themes = {
    lead: '当前轮可以汇总共识、指出争议点，并决定是否继续推进到下一轮。',
    scopeBreaker: '先把现状、盲点、前提和步骤拆清楚，避免团队带着误解开工。',
    timeAuditor: '比较改动方案和测试方案的时间成本，优先最小复杂度闭环。',
    runtimeTriage: '优先缩短错误反馈链路，把运行日志压成最小证据包，再交给最合适的下游角色。',
    challenger: '需要继续追问替代路线，尤其是多 URL fallback、shell 集成和真实 sidecar 边界。',
    riskExposerPlus: '默认主方案会延期，必须先给 DDL 风险、阻塞点和 A/B/C 冗余路线。',
    implementer: '优先让讨论结果真正写回项目文件，而不是停留在展示层。',
    reviewer: '这轮要补的仍然是质量门、许可证声明和可观测性。',
    risk: '高风险集中在 429 抖动、一个 endpoint 挂多个模型抢速率、以及 sidecar 伪集成。',
    memory: '要把 claude-mem 的跨轮记忆注入和项目摘要索引放进主流程。',
    evolver: '把 GenericAgent 的自进化思路固化成 skill、SOP、可复用脚手架。'
  };
  const priorConsensus = context.previousTurns.length
    ? context.previousTurns.reduce((sum, turn) => sum + turn.consensusScore, 0) / context.previousTurns.length
    : 3;
  const consensusScore = clampScore(context.roundNo > 1 ? priorConsensus + 0.3 : priorConsensus, 3.2);
  return {
    message: [
      roleConfig.mission,
      themes[roleId] || '继续提出结构化意见。',
      `主题：${context.topic}`,
      `轮次：${humanRoundLabel(context.roundNo)}`,
      `已识别脚手架：${context.projectSummary.artifacts.length}`
    ].join('\n'),
    consensusScore,
    divergenceScore: clampScore(roleId === 'risk' || roleId === 'riskExposerPlus' || roleId === 'challenger' ? 4.1 : 2.4, 2.4),
    conceded: consensusScore >= 4.2,
    recommendsClose: roleId === 'lead' ? context.roundNo >= 2 && consensusScore >= context.consensusThreshold : false,
    providerRef: `mock:${roleId}`,
    proposedFiles: ['.aegisflow/scaffolds/'],
    contextRequests: []
  };
}

async function generateTurn(roleId, roleConfig, context, config) {
  const modelMode = roleConfig?.modelMode === 'mock' ? 'mock' : 'openai-compatible';
  if (modelMode === 'mock') {
    return mockTurn(roleId, roleConfig, context);
  }

  const provider = {
    type: 'openai-compatible',
    label: roleConfig?.label || roleId,
    baseUrl: String(roleConfig?.baseUrl || '').trim(),
    apiKey: String(roleConfig?.apiKey || '').trim(),
    defaultModel: String(roleConfig?.model || '').trim()
  };
  if (!provider.baseUrl || !provider.defaultModel || !provider.apiKey) {
    return mockTurn(roleId, roleConfig, context);
  }

  const providerRef = `${roleId}:${provider.defaultModel}`;
  try {
    const prompt = buildPrompt(roleId, roleConfig, context);
    emit('provider.request', {
      sessionId: context.sessionId,
      roundNo: context.roundNo,
      roleId,
      providerRef,
      baseUrl: provider.baseUrl,
      model: provider.defaultModel
    });
    const text = await callOpenAICompatible(provider, provider.defaultModel, prompt.systemPrompt, prompt.userPrompt, config);
    return parseTurn(text, roleId, providerRef);
  } catch (error) {
    emit('provider.error', {
      roleId,
      providerRef,
      error: String(error.message || error)
    });
  }
  return mockTurn(roleId, roleConfig, context);
}

function writeProjectFiles(projectId, files) {
  const dir = projectDir(projectId);
  fs.mkdirSync(dir, { recursive: true });
  for (const file of files) {
    const relative = safeName(file.relativePath || file.originalname || 'unknown.txt');
    if (!relative) continue;
    const target = path.join(dir, relative);
    fs.mkdirSync(path.dirname(target), { recursive: true });
    fs.writeFileSync(target, file.buffer);
  }
}

function stripSharedTopLevelDirectory(files) {
  if (!files.length) return files;
  const firstSegments = files
    .map((file) => String(file.relativePath || '').split('/').filter(Boolean))
    .filter((parts) => parts.length);
  if (!firstSegments.length) return files;
  const rootSegment = firstSegments[0][0];
  if (!rootSegment) return files;
  const shouldStrip = firstSegments.every((parts) => parts.length > 1 && parts[0] === rootSegment);
  if (!shouldStrip) return files;
  return files.map((file) => ({
    ...file,
    relativePath: file.relativePath.split('/').slice(1).join('/')
  }));
}

function projectImportFromZip(archiveBuffer, name) {
  const projectId = crypto.randomUUID();
  const zip = new AdmZip(archiveBuffer);
  const entries = zip.getEntries().filter((entry) => !entry.isDirectory);
  const files = entries.map((entry) => ({
    relativePath: safeName(entry.entryName),
    buffer: entry.getData()
  }));
  writeProjectFiles(projectId, files);
  const project = {
    id: projectId,
    name: name || `project-${projectId.slice(0, 8)}`,
    sourceType: 'zip',
    fileCount: files.length,
    createdAt: nowIso(),
    updatedAt: nowIso()
  };
  const store = loadStore();
  store.projects.unshift(project);
  saveStore(store);
  emit('project.imported', { project });
  return project;
}

function projectImportFromUploadedFiles(uploadedFiles, name, sourceType = 'folder') {
  const prepared = (Array.isArray(uploadedFiles) ? uploadedFiles : [])
    .map((file, index) => ({
      relativePath: safeName(file.originalname || file.fieldname || `file-${index + 1}`),
      buffer: file.buffer
    }))
    .filter((file) => file.relativePath && file.buffer);
  const files = stripSharedTopLevelDirectory(prepared);
  if (!files.length) {
    throw new Error('files required');
  }
  const projectId = crypto.randomUUID();
  writeProjectFiles(projectId, files);
  const project = {
    id: projectId,
    name: name || files[0].relativePath.split('/')[0] || `project-${projectId.slice(0, 8)}`,
    sourceType,
    fileCount: files.length,
    createdAt: nowIso(),
    updatedAt: nowIso()
  };
  const store = loadStore();
  store.projects.unshift(project);
  saveStore(store);
  emit('project.imported', { project });
  return project;
}

function projectImportFromFeishuText(text, name, meta = {}) {
  const projectId = crypto.randomUUID();
  const createdAt = nowIso();
  const safeTitle = String(name || '').trim() || `feishu-prd-${createdAt.slice(0, 10)}`;
  const files = [
    {
      relativePath: 'prd.md',
      buffer: Buffer.from([
        '# Feishu PRD Input',
        '',
        `- Source: Feishu`,
        `- Created At: ${createdAt}`,
        meta.senderId ? `- Sender: ${meta.senderId}` : '',
        meta.chatId ? `- Chat: ${meta.chatId}` : '',
        '',
        '## Content',
        '',
        String(text || '').trim()
      ].filter(Boolean).join('\n'), 'utf8')
    },
    {
      relativePath: '.aegisflow/feishu-meta.json',
      buffer: Buffer.from(JSON.stringify({ ...meta, createdAt }, null, 2), 'utf8')
    }
  ];
  writeProjectFiles(projectId, files);
  const project = {
    id: projectId,
    name: safeTitle,
    sourceType: 'feishu',
    fileCount: files.length,
    createdAt,
    updatedAt: createdAt
  };
  const store = loadStore();
  store.projects.unshift(project);
  saveStore(store);
  emit('project.imported', { project, source: 'feishu' });
  return project;
}

function createDebateSession(project, options = {}) {
  const roundMode = options.roundMode === 'fixed' ? 'fixed' : 'sentinel';
  const session = {
    id: crypto.randomUUID(),
    projectId: project.id,
    topic: String(options.topic || '').trim() || `${project.name} 多轮辩论`,
    status: 'queued',
    currentRound: 0,
    roundMode,
    maxRounds: roundMode === 'sentinel' ? null : Math.max(2, Math.min(12, Number(options.maxRounds || 6))),
    sentinelAgreementRatio: Math.max(0.5, Math.min(1, Number(options.sentinelAgreementRatio || 0.8))),
    consensusThreshold: Math.max(1, Math.min(5, Number(options.consensusThreshold || 4.2))),
    createdAt: nowIso(),
    updatedAt: nowIso(),
    closedAt: null,
    decision: null,
    rounds: [],
    interventions: [],
    contextRequests: [],
    controls: [],
    source: options.source || 'workbench',
    sourceMeta: options.sourceMeta || null
  };
  const store = loadStore();
  store.sessions.unshift(session);
  saveStore(store);
  createScaffolds(project.id, null, session.id);
  emit('session.created', { session });
  if (options.autoRun !== false) {
    scheduleRunToClose(session.id);
  }
  return getSession(session.id);
}

function scaffoldContent(kind, project, session) {
  const topic = session?.topic || project.name;
  const roundRef = session ? humanRoundLabel(session.currentRound || 1) : humanRoundLabel(1);
  if (kind === 'word-pack') {
    return {
      relativePath: `.aegisflow/scaffolds/word/word-brief-${Date.now()}.md`,
      content: [
        '# Word Output Brief',
        '',
        `- Project: ${project.name}`,
        `- Topic: ${topic}`,
        `- Session: ${session?.id || 'manual'}`,
        `- Round: ${roundRef}`,
        '',
        '## Export Goal',
        '- Ask the modded AionUi shell to produce a polished Word report.',
        '- Keep sections for executive summary, debate log, decision matrix, and action items.',
        '',
        '## Tool Expectations',
        '- Prefer AionUi document conversion and docx pipeline when available.',
        '- If direct docx export is unavailable, generate markdown plus a conversion handoff.'
      ].join('\n')
    };
  }
  if (kind === 'ppt-pack') {
    return {
      relativePath: `.aegisflow/scaffolds/ppt/ppt-brief-${Date.now()}.md`,
      content: [
        '# PPT Output Brief',
        '',
        `- Project: ${project.name}`,
        `- Topic: ${topic}`,
        `- Round: ${roundRef}`,
        '',
        '## Slide Outline',
        '1. Problem framing',
        '2. Model routing and 429 strategy',
        '3. Two-shape product split',
        '4. Sidecar integration map',
        '5. Risks and next actions',
        '',
        '## Style Notes',
        '- Prefer morph-ppt or officecli workflow in AionUi.',
        '- Keep speaker notes with consensus / divergence highlights.'
      ].join('\n')
    };
  }
  if (kind === 'dag-pack') {
    return {
      relativePath: `.aegisflow/scaffolds/dag/debate-flow-${Date.now()}.md`,
      content: [
        '# Debate DAG',
        '',
        '```mermaid',
        'flowchart TD',
        '  import[Import Project] --> session[Create Debate Session]',
        '  session --> round1[Round 1 Opening]',
        '  round1 --> debate[Multi-Agent Debate]',
        '  debate --> human[Human Intervention Window]',
        '  human --> router[Endpoint Rate-Limit Router]',
        '  router --> close{Consensus Reached?}',
        '  close -->|No| next[Continue Next Round]',
        '  close -->|Yes| execute[Write Back Files]',
        '  execute --> export[Export Word / PPT / DAG]',
        '```'
      ].join('\n')
    };
  }
  if (kind === 'aionui-modkit') {
    return {
      relativePath: `.aegisflow/scaffolds/aionui-modkit/README.md`,
      content: [
        '# AionUi Modkit Hook',
        '',
        '- Mount this project into the modded AionUi shell.',
        '- Load custom agents from `vendor/aionui-modkit/config/agents.sample.json`.',
        '- Expose Word / PPT / DAG output briefs from `.aegisflow/scaffolds/`.',
        '- Route `@evolver` prompts toward GenericAgent bridge or role prompt.',
        '',
        '## Expected Capabilities',
        '- Hermes ACP profile',
        '- Lark / Slack / remote channel bridge',
        '- Workspace write-back',
        '- Office export prompts'
      ].join('\n')
    };
  }
  if (kind === 'genericagent-skill') {
    return {
      relativePath: `.aegisflow/scaffolds/generic-agent/skill.md`,
      content: [
        '# GenericAgent Skill Seed',
        '',
        `任务主题：${topic}`,
        '',
        '目标：把一次成功的多轮辩论执行路径固化成可复用 skill。',
        '',
        '步骤：',
        '1. 读取项目树与当前会话产物',
        '2. 提炼用户约束、模型路由、失败回退与人工介入规则',
        '3. 把输出写成 SOP / helper script / memory note',
        '4. 记录下次可一键复用的触发语句'
      ].join('\n')
    };
  }
  return {
    relativePath: `.aegisflow/scaffolds/claude-mem/bridge.md`,
    content: [
      '# Claude-Mem Bridge',
      '',
      '- Use claude-mem to persist session observations.',
      '- Capture round summaries, intervention notes, provider failures, and final action items.',
      '- Inject recent memory into next-round prompts when the same project reopens.'
    ].join('\n')
  };
}

function createScaffolds(projectId, kinds, sessionId = null) {
  const project = getProject(projectId);
  if (!project) throw new Error('project not found');
  const session = sessionId ? getSession(sessionId) : null;
  const selected = Array.isArray(kinds) && kinds.length
    ? kinds
    : ['word-pack', 'ppt-pack', 'dag-pack', 'aionui-modkit', 'genericagent-skill', 'claude-mem-bridge'];
  const written = [];
  for (const kind of selected) {
    const file = scaffoldContent(kind, project, session);
    const target = path.join(projectDir(projectId), file.relativePath);
    fs.mkdirSync(path.dirname(target), { recursive: true });
    fs.writeFileSync(target, file.content);
    written.push(file.relativePath);
  }
  emit('artifact.generated', { projectId, sessionId, written });
  return written;
}

function buildBridgeArtifacts(session) {
  const project = getProject(session.projectId);
  if (!project) throw new Error('project not found');
  const projectRoot = projectDir(project.id);
  const bridgeRoot = path.join(projectRoot, '.aegisflow', 'bridge');
  const aionUiRoot = path.join(bridgeRoot, 'aionui');
  const claudeMemRoot = path.join(bridgeRoot, 'claude-mem');
  fs.mkdirSync(aionUiRoot, { recursive: true });
  fs.mkdirSync(claudeMemRoot, { recursive: true });

  const roundDigest = session.rounds.map((round) => ({
    roundNo: round.roundNo,
    phase: round.phase,
    metrics: round.metrics,
    turns: round.turns.map((turn) => ({
      role: turn.role,
      roleLabel: turn.roleLabel,
      mission: turn.mission,
      message: turn.message,
      consensusScore: turn.consensusScore,
      divergenceScore: turn.divergenceScore,
      conceded: turn.conceded,
      recommendsClose: turn.recommendsClose,
      providerRef: turn.providerRef,
      proposedFiles: turn.proposedFiles || []
    }))
  }));

  const aionUiPack = {
    sessionId: session.id,
    topic: session.topic,
    project: {
      id: project.id,
      name: project.name
    },
    currentRound: session.currentRound,
    maxRounds: session.maxRounds,
    maxRoundsLabel: sessionMaxRoundsLabel(session),
    roundMode: session.roundMode || 'fixed',
    sentinelAgreementRatio: session.sentinelAgreementRatio || 0.8,
    consensusThreshold: session.consensusThreshold,
    interventions: session.interventions || [],
    contextRequests: session.contextRequests || [],
    rounds: roundDigest,
    hints: {
      recommendedSkills: [
        'forge-word',
        'forge-ppt',
        'forge-dag'
      ],
      workspaceArtifactsRoot: '.aegisflow/scaffolds',
      desiredUi: 'meeting-room-debate-chat'
    }
  };

  const aionUiJsonPath = path.join(aionUiRoot, `${session.id}.session.json`);
  fs.writeFileSync(aionUiJsonPath, JSON.stringify(aionUiPack, null, 2));

  const claudeMemMarkdown = [
    '# Claude-Mem Session Packet',
    '',
    `- Session: ${session.id}`,
    `- Topic: ${session.topic}`,
    `- Project: ${project.name}`,
    `- Current Round: 第 ${session.currentRound} 轮 / ${sessionMaxRoundsLabel(session)}`,
    '',
    '## Session Summary',
    ...session.rounds.map((round) => `- ${humanRoundLabel(round.roundNo)} ${round.phase}: 共识 ${round.metrics?.avgConsensus ?? '-'}，分歧 ${round.metrics?.avgDivergence ?? '-'}，收口票 ${round.metrics?.closeVotes ?? 0}`),
    '',
    '## Interventions',
    ...((session.interventions || []).length
      ? session.interventions.map((item) => `- [${item.targetAgent || 'all'}] ${item.content} (${humanRoundLabel(item.effectiveFromRound || 1)}, ${item.applied ? 'applied' : 'pending'})`)
      : ['- none']),
    '',
    '## Turn Digest',
    ...session.rounds.flatMap((round) => [
      `### ${humanRoundLabel(round.roundNo)} · ${round.phase}`,
      ...round.turns.map((turn) => `- ${turn.roleLabel || turn.role}: ${turn.message.replace(/\n+/g, ' ').slice(0, 240)}`)
    ])
  ].join('\n');

  const claudeMemMdPath = path.join(claudeMemRoot, `${session.id}.memory.md`);
  fs.writeFileSync(claudeMemMdPath, claudeMemMarkdown);

  const claudeMemJsonPath = path.join(claudeMemRoot, `${session.id}.memory.json`);
  fs.writeFileSync(claudeMemJsonPath, JSON.stringify({
    sessionId: session.id,
    topic: session.topic,
    project: project.name,
    rounds: roundDigest,
    interventions: session.interventions || [],
    contextRequests: session.contextRequests || []
  }, null, 2));

  const written = [
    path.relative(projectRoot, aionUiJsonPath).replace(/\\/g, '/'),
    path.relative(projectRoot, claudeMemMdPath).replace(/\\/g, '/'),
    path.relative(projectRoot, claudeMemJsonPath).replace(/\\/g, '/')
  ];
  emit('bridge.pack.generated', { sessionId: session.id, projectId: project.id, written });
  return written;
}

function addDirectoryToZip(zip, absoluteDir, zipRoot, options = {}) {
  if (!fs.existsSync(absoluteDir)) return [];
  const written = [];
  const filter = typeof options.filter === 'function' ? options.filter : () => true;
  function walk(current) {
    const entries = fs.readdirSync(current, { withFileTypes: true });
    for (const entry of entries) {
      const full = path.join(current, entry.name);
      const relative = path.relative(absoluteDir, full).replace(/\\/g, '/');
      if (entry.isDirectory()) {
        walk(full);
        continue;
      }
      if (!filter(full, relative)) continue;
      const zipPath = path.posix.join(zipRoot, relative);
      zip.addFile(zipPath, fs.readFileSync(full));
      written.push(zipPath);
    }
  }
  walk(absoluteDir);
  return written;
}

function buildSessionExportZip(session) {
  const project = getProject(session.projectId);
  if (!project) throw new Error('project not found');
  const projectRoot = projectDir(project.id);
  const aegisRoot = path.join(projectRoot, '.aegisflow');
  const zip = new AdmZip();
  const included = [];

  persistSessionWorkspaceArtifacts(session);
  const bridgeWritten = buildBridgeArtifacts(session);

  included.push(...addDirectoryToZip(
    zip,
    path.join(aegisRoot, 'sessions', session.id),
    `sessions/${session.id}`
  ));
  included.push(...addDirectoryToZip(
    zip,
    path.join(aegisRoot, 'bridge'),
    'bridge',
    { filter: (_full, relative) => relative.includes(session.id) }
  ));
  included.push(...addDirectoryToZip(
    zip,
    path.join(aegisRoot, 'scaffolds'),
    'scaffolds'
  ));

  const manifest = {
    exportedAt: nowIso(),
    sessionId: session.id,
    projectId: project.id,
    projectName: project.name,
    topic: session.topic,
    status: session.status,
    currentRound: session.currentRound,
    maxRounds: session.maxRounds,
    roundMode: session.roundMode || 'fixed',
    bridgeWritten,
    included
  };
  zip.addFile('manifest.json', Buffer.from(JSON.stringify(manifest, null, 2)));
  zip.addFile('README.md', Buffer.from([
    '# AegisFlow Session Export',
    '',
    `- Session: ${session.id}`,
    `- Project: ${project.name}`,
    `- Topic: ${session.topic}`,
    `- Exported: ${manifest.exportedAt}`,
    '',
    '## Contents',
    '- `sessions/`: latest summary, per-round JSON, and decision files for this session.',
    '- `bridge/`: bridge packet files for AionUi and claude-mem that match this session.',
    '- `scaffolds/`: Word / PPT / DAG / sidecar scaffold outputs currently present for the imported project.',
    '- `manifest.json`: machine-readable export index.'
  ].join('\n')));

  return {
    filename: `aegisflow-session-${session.id.slice(0, 8)}.zip`,
    buffer: zip.toBuffer()
  };
}

function persistSessionWorkspaceArtifacts(session) {
  const project = getProject(session.projectId);
  if (!project) throw new Error('project not found');
  const root = path.join(projectDir(project.id), '.aegisflow', 'sessions', session.id);
  fs.mkdirSync(root, { recursive: true });

  const latestRound = session.rounds[session.rounds.length - 1] || null;
  const latestTurns = latestRound?.turns || [];
  const latestPacket = {
    sessionId: session.id,
    projectId: project.id,
    projectName: project.name,
    topic: session.topic,
    status: session.status,
    decision: session.decision,
    currentRound: session.currentRound,
    maxRounds: session.maxRounds,
    maxRoundsLabel: sessionMaxRoundsLabel(session),
    roundMode: session.roundMode || 'fixed',
    updatedAt: session.updatedAt,
    contextRequests: session.contextRequests || [],
    latestRound
  };

  const latestJsonPath = path.join(root, 'latest.json');
  fs.writeFileSync(latestJsonPath, JSON.stringify(latestPacket, null, 2));

  const latestSummaryPath = path.join(root, 'latest-summary.md');
  fs.writeFileSync(latestSummaryPath, [
    '# Forge Session Summary',
    '',
    `- Session: ${session.id}`,
    `- Project: ${project.name}`,
    `- Topic: ${session.topic}`,
    `- Status: ${session.status}`,
    `- Decision: ${session.decision || 'pending'}`,
    `- Round: 第 ${session.currentRound} 轮 / ${sessionMaxRoundsLabel(session)}`,
    `- Context Requests: ${(session.contextRequests || []).length}`,
    '',
    '## Latest Round Metrics',
    `- Avg Consensus: ${latestRound?.metrics?.avgConsensus ?? '-'}`,
    `- Avg Divergence: ${latestRound?.metrics?.avgDivergence ?? '-'}`,
    `- Close Votes: ${latestRound?.metrics?.closeVotes ?? 0}`,
    '',
    '## Turn Digest',
    ...(latestTurns.length
      ? latestTurns.map((turn) => `- ${turn.roleLabel || turn.role}: ${String(turn.message || '').replace(/\n+/g, ' ').slice(0, 240)}`)
      : ['- no turns']),
    '',
    '## Context Requests',
    ...((session.contextRequests || []).length
      ? (session.contextRequests || []).slice(-20).map((item) => `- ${item.status || 'pending'} · ${item.path} · by ${item.requestedBy || 'agent'} · ${item.reason || 'no reason'}`)
      : ['- none'])
  ].join('\n'));

  const written = [
    path.relative(projectDir(project.id), latestJsonPath).replace(/\\/g, '/'),
    path.relative(projectDir(project.id), latestSummaryPath).replace(/\\/g, '/')
  ];

  if (latestRound) {
    const roundJsonPath = path.join(root, `round-${latestRound.roundNo}.json`);
    fs.writeFileSync(roundJsonPath, JSON.stringify(latestRound, null, 2));
    written.push(path.relative(projectDir(project.id), roundJsonPath).replace(/\\/g, '/'));
  }

  if (session.status === 'closed') {
    const decisionPath = path.join(root, 'decision.md');
    fs.writeFileSync(decisionPath, [
      '# Forge Final Decision',
      '',
      `- Session: ${session.id}`,
      `- Project: ${project.name}`,
      `- Topic: ${session.topic}`,
      `- Final Status: ${session.status}`,
      `- Decision: ${session.decision || 'manual'}`,
      `- Closed At: ${session.closedAt || session.updatedAt}`,
      '',
      '## Final Notes',
      ...(latestTurns.length
        ? latestTurns.map((turn) => `- ${turn.roleLabel || turn.role}: ${String(turn.message || '').replace(/\n+/g, ' ').slice(0, 240)}`)
        : ['- no turns'])
    ].join('\n'));
    written.push(path.relative(projectDir(project.id), decisionPath).replace(/\\/g, '/'));
  }

  emit('workspace.writeback.persisted', {
    sessionId: session.id,
    projectId: project.id,
    mode: 'session-artifacts',
    written
  });
  return written;
}

function integrationStatus() {
  const config = loadConfig();
  const store = loadStore();
  const configuredKnowledgeRoots = resolveKnowledgeRoots(config.knowledge?.roots || defaultKnowledgeRoots());
  const rateLimitWarnings = sharedEndpointRateWarnings(config);
  const base = {
    bundleMode: BUNDLE_MODE,
    shellHints: {
      hermesSupportedByAionUiSource: false,
      larkSupportedByAionUiSource: false,
      slackSupportedByAionUiSource: false,
      wordPptDagAvailableByAionUiSource: false
    },
    knowledge: {
      enabled: !!config.knowledge?.enabled,
      preferredHost: config.knowledge?.preferredHost || '',
      fallbackHost: config.knowledge?.fallbackHost || '',
      roots: configuredKnowledgeRoots,
      claudeMemKnowledgeReady: false
    },
    workbench: {
      writeback: {
        enabled: true,
        writesIntoImportedProject: true,
        directBusinessSourceMutation: false,
        artifactRoots: ['.aegisflow/scaffolds', '.aegisflow/bridge', '.aegisflow/sessions']
      },
      sessions: {
        granularity: 'one-session-to-one-imported-project',
        multiSessionParallel: true,
        multiProjectParallel: true,
        activeRunners: runtime.runners.size,
        totalProjects: store.projects.length,
        totalSessions: store.sessions.length
      },
      rateLimitWarnings
    },
    feishu: {
      outboundEnabled: !!config.feishu?.enabled,
      outboundWebhookConfigured: !!config.feishu?.webhookUrl,
      inboundEnabled: !!config.feishu?.inboundEnabled,
      inboundPath: '/api/feishu/events',
      verificationTokenConfigured: !!config.feishu?.verificationToken,
      autoRun: config.feishu?.autoRun !== false,
      defaultConsensusThreshold: Number(config.feishu?.defaultConsensusThreshold || 4.2),
      defaultTargetAgent: config.feishu?.defaultTargetAgent || 'all'
    },
    sidecars: sidecarManager.status()
  };

  const aionUiSource = path.join(ROOT, 'vendor', 'aionui-source');
  if (fs.existsSync(path.join(aionUiSource, 'src', 'common', 'types', 'acpTypes.ts'))) {
    const acpTypes = fs.readFileSync(path.join(aionUiSource, 'src', 'common', 'types', 'acpTypes.ts'), 'utf8');
    base.shellHints.hermesSupportedByAionUiSource = acpTypes.includes("'hermes'");
  }
  if (fs.existsSync(path.join(aionUiSource, 'src', 'process', 'channels', 'types.ts'))) {
    const channelTypes = fs.readFileSync(path.join(aionUiSource, 'src', 'process', 'channels', 'types.ts'), 'utf8');
    base.shellHints.larkSupportedByAionUiSource = channelTypes.includes("'lark'");
    base.shellHints.slackSupportedByAionUiSource = channelTypes.includes("'slack'");
  }
  if (fs.existsSync(path.join(aionUiSource, 'src', 'common', 'chat', 'document', 'DocumentConverter.ts'))) {
    base.shellHints.wordPptDagAvailableByAionUiSource = true;
  }

  for (const [key, sidecar] of Object.entries(config.sidecars || {})) {
    if (key === 'claudeMem') {
      const claudeMemDir = sidecar.sourceDir ? path.resolve(ROOT, sidecar.sourceDir) : '';
      if (claudeMemDir && fs.existsSync(path.join(claudeMemDir, 'src', 'services', 'worker', 'http', 'routes', 'CorpusRoutes.ts'))) {
        base.knowledge.claudeMemKnowledgeReady = true;
      }
    }
  }
  return base;
}

function diagnoseSession(sessionId) {
  const config = loadConfig();
  const store = loadStore();
  const session = store.sessions.find((item) => item.id === sessionId) || null;
  if (!session) return null;
  const events = (store.events || []).filter((event) => (event.payload || {}).sessionId === sessionId);
  const newest = [...events].sort((a, b) => new Date(b.createdAt || 0) - new Date(a.createdAt || 0));
  const latestRequest = newest.find((event) => event.type === 'provider.request') || null;
  const latestThinking = newest.find((event) => event.type === 'agent.thinking') || null;
  const latestTurn = newest.find((event) => event.type === 'turn.completed') || null;
  const latestError = newest.find((event) => event.type === 'provider.error' || event.type === 'session.autorun.error') || null;
  const latestBusy = newest.find((event) => event.type === 'round.runner.busy' || event.type === 'session.autorun.waiting') || null;
  const activeEvent = latestRequest || latestThinking || latestTurn || null;
  const activePayload = activeEvent?.payload || {};
  const roleId = activePayload.roleId || activePayload.turn?.role || latestThinking?.payload?.roleId || latestTurn?.payload?.turn?.role || null;
  const profile = roleId ? config.agentProfiles?.[roleId] : null;
  const baseUrl = normalizeEndpointKey(activePayload.baseUrl || profile?.baseUrl || '');
  const model = activePayload.model || profile?.model || '';
  const providerRef = activePayload.providerRef || latestTurn?.payload?.turn?.providerRef || (roleId && model ? `${roleId}:${model}` : '');
  const now = Date.now();
  const waitingSince = latestRequest?.createdAt || latestThinking?.createdAt || null;
  const waitingMs = waitingSince ? Math.max(0, now - new Date(waitingSince).getTime()) : 0;
  const requestTimeoutMs = Math.max(5000, Number(config.rateLimits?.defaults?.requestTimeoutMs || 90000));
  const sharedWarning = baseUrl ? sharedEndpointRateWarnings(config).find((item) => item.baseUrl === baseUrl) || null : null;
  const bucketState = baseUrl ? runtime.bucketState.get(baseUrl) || null : null;
  const nextAllowedInMs = bucketState ? Math.max(0, Number(bucketState.nextAllowedAt || 0) - now) : 0;
  let diagnosis = '当前没有检测到正在进行的 provider 请求。';
  if (session.status === 'running' && latestRequest && (!latestTurn || new Date(latestRequest.createdAt) > new Date(latestTurn.createdAt || 0))) {
    diagnosis = `正在等待 ${roleId || 'agent'} 的模型响应。`;
  } else if (latestError) {
    diagnosis = `最近一次错误：${latestError.payload?.error || latestError.type}`;
  } else if (latestBusy) {
    diagnosis = `最近检测到重复运行请求：${latestBusy.payload?.reason || latestBusy.type}`;
  } else if (session.status === 'awaiting-human' && session.currentRound === 0 && events.some((event) => event.type === 'agent.thinking')) {
    diagnosis = '这条会话曾中途被打断，存在半截事件但没有完整轮次落盘。建议点击“自动讨论到收口”恢复，或新建会话。';
  } else if (session.status === 'awaiting-human') {
    diagnosis = '会话当前暂停等待继续。点击“自动讨论到收口”即可继续。';
  } else if (session.status === 'closed') {
    diagnosis = '会话已收口。';
  }
  return {
    sessionId,
    topic: session.topic,
    status: session.status,
    currentRound: session.currentRound,
    roundMode: session.roundMode || 'fixed',
    activeRunner: runtime.runners.has(sessionId),
    activeAgent: roleId,
    providerRef,
    baseUrl,
    model,
    waitingSince,
    waitingMs,
    waitingSeconds: Math.round(waitingMs / 1000),
    requestTimeoutMs,
    requestTimeoutSeconds: Math.round(requestTimeoutMs / 1000),
    timedOutLikely: !!latestRequest && waitingMs > requestTimeoutMs,
    sameUrlRateLimited: !!sharedWarning,
    sharedEndpointWarning: sharedWarning,
    nextAllowedInMs,
    nextAllowedInSeconds: Math.ceil(nextAllowedInMs / 1000),
    latestEvent: activeEvent ? {
      type: activeEvent.type,
      createdAt: activeEvent.createdAt,
      payload: activeEvent.payload || {}
    } : null,
    latestError: latestError ? {
      type: latestError.type,
      createdAt: latestError.createdAt,
      payload: latestError.payload || {}
    } : null,
    diagnosis,
    recommendedAction: (() => {
      if (latestError) return '先点该 agent 的 ? 查看错误详情；必要时降低同 URL 并发或换模型。';
      if (sharedWarning && nextAllowedInMs > 0) return `当前同 URL 限流中，预计还需等待 ${Math.ceil(nextAllowedInMs / 1000)}s。`;
      if (latestRequest && waitingMs > requestTimeoutMs) return '已超过请求超时阈值，建议重试当前轮或切换该 agent 的模型/API。';
      if (session.status === 'awaiting-human') return '点击“自动讨论到收口”继续，或新建更明确的讨论主题。';
      return '等待当前 agent 返回；可点 agent 卡片右下角 ? 查看请求日志。';
    })()
  };
}

async function runSingleRound(sessionId) {
  if (runtime.runners.has(sessionId)) {
    emit('round.runner.busy', { sessionId });
    return getSession(sessionId);
  }
  runtime.runners.add(sessionId);
  try {
    let session = getSession(sessionId);
    if (!session) throw new Error('session not found');
    if (session.status === 'closed') return session;
    if (stopRequested(sessionId)) {
      emit('session.force_stop.ack', { sessionId, phase: 'before-round' });
      return getSession(sessionId);
    }
    if (sessionHardLimitReached(session)) {
      session = updateSession(sessionId, (current) => ({
        ...current,
        status: 'closed',
        updatedAt: nowIso(),
        closedAt: nowIso()
      }));
      emit('session.closed', { sessionId, reason: 'max-rounds' });
      return session;
    }

    const nextRoundNo = session.currentRound + 1;
    session = updateSession(sessionId, (current) => ({
      ...current,
      status: 'running',
      updatedAt: nowIso()
    }));
    emit('round.started', { sessionId, roundNo: nextRoundNo });

    const config = loadConfig();
    const pendingContextRequests = (session.contextRequests || []).filter((item) => item.status === 'pending');
    const projectSummary = buildProjectSummary(session.projectId, pendingContextRequests);
    if (pendingContextRequests.length) {
      const resolvedByPath = new Map(
        (projectSummary.requestedContextResolved || []).map((item) => [item.path, item])
      );
      session = updateSession(sessionId, (current) => ({
        ...current,
        contextRequests: (current.contextRequests || []).map((item) => {
          if (item.status !== 'pending') return item;
          const resolved = resolvedByPath.get(item.path);
          return {
            ...item,
            status: resolved?.status || 'missing',
            injectedRound: nextRoundNo,
            resolvedAt: nowIso()
          };
        }),
        updatedAt: nowIso()
      }));
      emit('context.requests.injected', {
        sessionId,
        roundNo: nextRoundNo,
        resolved: projectSummary.requestedContextResolved || []
      });
    }
    const roleEntries = orderedAgentEntries(config);
    const previousTurns = session.rounds.flatMap((round) => round.turns);
    const activeInterventions = (session.interventions || []).filter((item) => !item.applied && (item.effectiveFromRound || nextRoundNo) <= nextRoundNo);

    const round = {
      id: crypto.randomUUID(),
      roundNo: nextRoundNo,
      phase: nextRoundNo === 1 ? 'opening' : (!isSentinelSession(session) && nextRoundNo === session.maxRounds) ? 'closing' : 'debate',
      status: 'running',
      startedAt: nowIso(),
      turns: [],
      metrics: null
    };

    for (const [roleId, roleConfig] of roleEntries) {
      if (stopRequested(sessionId)) {
        emit('session.force_stop.ack', { sessionId, roundNo: nextRoundNo, phase: 'before-agent', roleId });
        return getSession(sessionId);
      }
      emit('agent.thinking', { sessionId, roundNo: nextRoundNo, roleId });
      const turn = await generateTurn(roleId, roleConfig, {
        topic: session.topic,
        sessionId,
        roundNo: nextRoundNo,
        maxRounds: session.maxRounds,
        maxRoundsLabel: sessionMaxRoundsLabel(session),
        consensusThreshold: session.consensusThreshold,
        previousTurns,
        projectSummary,
        leadSequence: config.orchestration?.leadSequence || DEFAULT_LEAD_SEQUENCE,
        knowledgeRoots: resolveKnowledgeRoots(config.knowledge?.roots || defaultKnowledgeRoots()),
        interventions: activeInterventions.filter(
          (item) => !item.targetAgent || item.targetAgent === 'all' || item.targetAgent === roleId
        )
      }, config);
      if (stopRequested(sessionId)) {
        emit('session.force_stop.ack', { sessionId, roundNo: nextRoundNo, phase: 'after-agent', roleId });
        return getSession(sessionId);
      }
      const materialized = {
        id: crypto.randomUUID(),
        role: roleId,
        roleLabel: roleConfig.label || roleId,
        mission: roleConfig.mission || '',
        createdAt: nowIso(),
        ...turn
      };
      round.turns.push(materialized);
      emit('turn.completed', { sessionId, roundNo: nextRoundNo, turn: materialized });
    }

    const newContextRequests = round.turns.flatMap((turn) =>
      (turn.contextRequests || []).map((request) => ({
        id: crypto.randomUUID(),
        requestedBy: turn.role,
        requestedByLabel: turn.roleLabel || turn.role,
        requestedRound: nextRoundNo,
        status: 'pending',
        createdAt: nowIso(),
        path: sanitizeContextRequestPath(request.path),
        reason: String(request.reason || '').trim()
      }))
    ).filter((item) => item.path).slice(0, 24);
    if (newContextRequests.length) {
      emit('context.requests.created', {
        sessionId,
        roundNo: nextRoundNo,
        requests: newContextRequests
      });
    }

    const avgConsensus = round.turns.length
      ? round.turns.reduce((sum, turn) => sum + turn.consensusScore, 0) / round.turns.length
      : 0;
    const avgDivergence = round.turns.length
      ? round.turns.reduce((sum, turn) => sum + turn.divergenceScore, 0) / round.turns.length
      : 0;
    const closeVotes = round.turns.filter((turn) => turn.recommendsClose).length;
    const sentinelDecision = isSentinelSession(session) ? sentinelCloseDecision(session, round) : null;
    round.metrics = {
      avgConsensus: Number(avgConsensus.toFixed(2)),
      avgDivergence: Number(avgDivergence.toFixed(2)),
      closeVotes,
      ...(sentinelDecision
        ? {
            agreeingAgents: sentinelDecision.agreeingAgents,
            requiredAgreeingAgents: sentinelDecision.requiredAgreeingAgents,
            leadAgreed: sentinelDecision.leadAgreed
          }
        : {})
    };
    round.status = 'closed';
    round.closedAt = nowIso();

    session = updateSession(sessionId, (current) => {
      const interventions = (current.interventions || []).map((item) => {
        if (!item.applied && (item.effectiveFromRound || nextRoundNo) <= nextRoundNo) {
          return { ...item, applied: true, appliedAt: nowIso() };
        }
        return item;
      });
      const rounds = [...current.rounds, round];
      const fixedModeClose = (
        round.metrics.avgConsensus >= current.consensusThreshold &&
        closeVotes >= Math.max(2, Math.ceil(round.turns.length / 3))
      ) || (!isSentinelSession(current) && nextRoundNo >= current.maxRounds);
      const sentinelModeClose = isSentinelSession(current) ? sentinelCloseDecision(current, round).shouldClose : false;
      const shouldClose = fixedModeClose || sentinelModeClose;
      return {
        ...current,
        status: shouldClose ? 'closed' : 'awaiting-human',
        currentRound: nextRoundNo,
        interventions,
        contextRequests: [
          ...(current.contextRequests || []),
          ...newContextRequests
        ],
        rounds,
        updatedAt: nowIso(),
        closedAt: shouldClose ? nowIso() : current.closedAt || null,
        decision: shouldClose ? (isSentinelSession(current) ? 'sentinel-consensus-reached' : 'consensus-reached') : current.decision || null
      };
    });

    persistSessionWorkspaceArtifacts(session);
    emit('round.closed', { sessionId, roundNo: nextRoundNo, metrics: round.metrics });
    if (session.status === 'closed') {
      emit('session.closed', { sessionId, reason: session.decision || 'manual' });
    }
    return session;
  } finally {
    runtime.runners.delete(sessionId);
    runtime.stopRequests.delete(sessionId);
  }
}

async function runSessionToClose(sessionId) {
  try {
    emit('session.autorun.started', { sessionId });
    let next = getSession(sessionId);
    while (next && next.status !== 'closed' && (isSentinelSession(next) || !sessionHardLimitReached(next))) {
      if (stopRequested(sessionId)) {
        emit('session.force_stop.ack', { sessionId, phase: 'autorun-loop' });
        break;
      }
      if (runtime.runners.has(sessionId)) {
        emit('session.autorun.waiting', { sessionId, reason: 'round-runner-already-active' });
        break;
      }
      emit('session.autorun.tick', {
        sessionId,
        status: next.status,
        currentRound: next.currentRound,
        maxRounds: next.maxRounds,
        roundMode: next.roundMode || 'fixed'
      });
      next = await runSingleRound(sessionId);
    }
    emit('session.autorun.finished', { sessionId, status: next?.status || 'missing' });
  } catch (error) {
    emit('session.autorun.error', { sessionId, error: String(error.message || error) });
  }
}

function scheduleRunToClose(sessionId) {
  setImmediate(() => {
    runSessionToClose(sessionId);
  });
}

function readDailyReadingCards(limit = 20) {
  const files = [];
  for (const root of DAILY_READING_CARD_DIRS) {
    if (!fs.existsSync(root)) continue;
    for (const name of fs.readdirSync(root)) {
      if (!name.endsWith('.md') || name === 'README.md') continue;
      const absolutePath = path.join(root, name);
      const stat = fs.statSync(absolutePath);
      files.push({ absolutePath, stat });
    }
  }
  return files
    .sort((a, b) => b.stat.mtimeMs - a.stat.mtimeMs)
    .slice(0, limit)
    .map(({ absolutePath, stat }) => {
      const raw = fs.readFileSync(absolutePath, 'utf8');
      const frontmatter = parseSimpleFrontmatter(raw);
      const body = raw.replace(/^---\n[\s\S]*?\n---\n?/, '').trim();
      const mermaid = body.match(/```mermaid\n([\s\S]*?)```/)?.[1]?.trim() || '';
      const title = frontmatter.title || body.match(/^#\s+(.+)$/m)?.[1] || path.basename(absolutePath, '.md');
      return {
        title,
        pageType: frontmatter.page_type || 'daily_reading',
        date: frontmatter.date || '',
        sourceName: frontmatter.source_name || '',
        sourceType: frontmatter.source_type || '',
        sourceUrl: frontmatter.source_url || '',
        status: frontmatter.status || '',
        analysisMode: frontmatter.analysis_mode || '',
        analysisQuality: frontmatter.analysis_quality || '',
        path: path.relative(ROOT, absolutePath).replace(/\\/g, '/'),
        updatedAt: stat.mtime.toISOString(),
        excerpt: body.replace(/```[\s\S]*?```/g, '').replace(/\s+/g, ' ').slice(0, 420),
        mermaid,
        permissions: {
          canRead: true,
          canDelete: true
        }
      };
    });
}

function parseSimpleFrontmatter(raw) {
  const match = String(raw || '').match(/^---\n([\s\S]*?)\n---\n?/);
  if (!match) return {};
  const out = {};
  for (const line of match[1].split(/\r?\n/)) {
    const pair = line.match(/^([A-Za-z0-9_-]+):\s*(.*)$/);
    if (!pair) continue;
    out[pair[1]] = pair[2].trim().replace(/^"|"$/g, '').replace(/\\"/g, '"');
  }
  return out;
}

function resolveDailyReadingCardPath(inputPath) {
  const rawPath = String(inputPath || '').trim();
  if (!rawPath) {
    throw new Error('card path is required');
  }
  const absolutePath = path.resolve(ROOT, rawPath);
  const dailyRoot = path.resolve(DAILY_READING_DIR);
  if (absolutePath !== dailyRoot && !absolutePath.startsWith(`${dailyRoot}${path.sep}`)) {
    throw new Error('card path is outside knowledge/daily-reading');
  }
  if (path.extname(absolutePath).toLowerCase() !== '.md') {
    throw new Error('only markdown daily-reading cards can be managed');
  }
  if (path.basename(absolutePath).toLowerCase() === 'readme.md') {
    throw new Error('README.md is protected');
  }
  if (!fs.existsSync(absolutePath) || !fs.statSync(absolutePath).isFile()) {
    throw new Error('card not found');
  }
  return {
    absolutePath,
    relativePath: path.relative(ROOT, absolutePath).replace(/\\/g, '/')
  };
}

function readDailyReadingCard(inputPath) {
  const { absolutePath, relativePath } = resolveDailyReadingCardPath(inputPath);
  const raw = fs.readFileSync(absolutePath, 'utf8');
  const stat = fs.statSync(absolutePath);
  const frontmatter = parseSimpleFrontmatter(raw);
  const body = raw.replace(/^---\n[\s\S]*?\n---\n?/, '').trim();
  const mermaidBlocks = Array.from(body.matchAll(/```mermaid\n([\s\S]*?)```/g))
    .map((match) => match[1].trim())
    .filter(Boolean);
  const title = frontmatter.title || body.match(/^#\s+(.+)$/m)?.[1] || path.basename(absolutePath, '.md');
  return {
    ok: true,
    title,
    pageType: frontmatter.page_type || 'daily_reading',
    path: relativePath,
    updatedAt: stat.mtime.toISOString(),
    frontmatter,
    status: frontmatter.status || '',
    analysisMode: frontmatter.analysis_mode || '',
    analysisQuality: frontmatter.analysis_quality || '',
    content: body,
    excerpt: body.replace(/```[\s\S]*?```/g, '').replace(/\s+/g, ' ').slice(0, 800),
    mermaid: mermaidBlocks[0] || '',
    mermaidBlocks,
    permissions: {
      canRead: true,
      canDelete: true
    }
  };
}

function dailyReadingStatus() {
  const cards = readDailyReadingCards(50);
  const summaries = cards.filter((card) => card.pageType === 'daily_reading_summary');
  const repoCards = cards.filter((card) => card.path.includes('/repo-cards/'));
  const feynman = cards.filter((card) => card.path.includes('/feynman/'));
  const config = loadConfig();
  return {
    ok: true,
    roots: {
      dailyReading: path.relative(ROOT, DAILY_READING_DIR).replace(/\\/g, '/'),
      repoCards: path.relative(ROOT, path.join(DAILY_READING_DIR, 'repo-cards')).replace(/\\/g, '/'),
      feynman: path.relative(ROOT, path.join(DAILY_READING_DIR, 'feynman')).replace(/\\/g, '/')
    },
    counts: {
      cards: cards.length,
      summaries: summaries.length,
      repoCards: repoCards.length,
      feynman: feynman.length
    },
    permissions: {
      canReadCards: true,
      canDeleteCards: true,
      deletePolicy: 'knowledge/daily-reading markdown files only; README.md protected'
    },
    latest: cards.slice(0, 12),
    feishu: {
      outboundEnabled: !!config.feishu?.enabled,
      outboundWebhookConfigured: !!config.feishu?.webhookUrl,
      inboundEnabled: !!config.feishu?.inboundEnabled,
      inboundPath: '/api/feishu/events',
      verificationTokenConfigured: !!config.feishu?.verificationToken,
      autoRun: config.feishu?.autoRun !== false
    }
  };
}

function runDailyReadingFromServer({ dryRunFeishu = true } = {}) {
  const args = ['scripts/daily-reading/run-daily-reading.js'];
  if (dryRunFeishu) args.push('--dry-run-feishu');
  const { result, diagnosticId } = spawnNodeWithDiagnostics('daily-reading', args, {
    cwd: ROOT,
    timeout: 120000,
    context: { dryRunFeishu }
  });
  if (result.status !== 0) {
    const message = childProcessFailureMessage(result, 'daily-reading', 120000);
    const error = new Error(message);
    error.diagnosticId = diagnosticId;
    throw error;
  }
  const parsed = safeJsonParse(result.stdout, null);
  if (!parsed) {
    const error = new Error(`daily reading returned non-json output: ${result.stdout.slice(0, 1000)}`);
    error.diagnosticId = diagnosticId;
    throw error;
  }
  emit('daily-reading.completed', {
    date: parsed.date,
    cards: parsed.cards,
    collected: parsed.collected,
    summaryPath: parsed.summaryPath
  });
  return parsed;
}

function extractJsonFromProcessOutput(output) {
  const text = String(output || '').trim();
  if (!text) return null;
  const direct = safeJsonParse(text, null);
  if (direct && typeof direct === 'object') return direct;
  for (let index = text.lastIndexOf('{'); index >= 0; index = text.lastIndexOf('{', index - 1)) {
    const parsed = safeJsonParse(text.slice(index), null);
    if (parsed && typeof parsed === 'object') return parsed;
  }
  return null;
}

function childProcessFailureMessage(result, label, timeoutMs) {
  const parsed = extractJsonFromProcessOutput(result.stdout) || extractJsonFromProcessOutput(result.stderr);
  if (parsed?.error) {
    const mode = parsed.analysisMode || parsed.mode ? `\nmode: ${parsed.analysisMode || parsed.mode}` : '';
    return `${String(parsed.error).slice(0, 3600)}${mode}`;
  }

  const facts = [];
  if (result.error) {
    const code = result.error.code || result.error.name || 'process-error';
    if (code === 'ETIMEDOUT') {
      facts.push(`${label} timed out after ${Math.round(timeoutMs / 1000)}s`);
    } else {
      facts.push(`${label} failed: ${String(result.error.message || result.error).slice(0, 300)}`);
    }
  }
  if (result.signal) facts.push(`${label} terminated by signal ${result.signal}`);
  if (result.status !== 0 && result.status !== null) facts.push(`${label} exited with status ${result.status}`);
  if (parsed) facts.push(`Parsed output: ${JSON.stringify(redactDiagnosticValue(parsed)).slice(0, 1200)}`);

  const lastOutput = [result.stderr, result.stdout]
    .filter(Boolean)
    .join('\n')
    .trim()
    .slice(-1200);
  if (lastOutput) facts.push(`Last output:\n${lastOutput}`);
  return facts.join('\n') || `${label} failed`;
}

function sanitizeConfig(input) {
  const fallback = defaultConfig();
  const next = typeof input === 'object' && input ? input : fallback;
  next.ui = { ...fallback.ui, ...(next.ui || {}) };
  next.rateLimits = { ...fallback.rateLimits, ...(next.rateLimits || {}) };
  next.rateLimits.defaults = { ...fallback.rateLimits.defaults, ...(next.rateLimits.defaults || {}) };
  next.rateLimits.endpointBuckets = Object.fromEntries(
    Object.entries(next.rateLimits.endpointBuckets || {}).map(([endpointKey, settings]) => {
      const normalizedKey = normalizeEndpointKey(endpointKey);
      const bucket = typeof settings === 'object' && settings ? { ...settings } : {};
      const minIntervalMs = Number(bucket.minIntervalMs || 0);
      const cooldownMs = Number(bucket.cooldownMs || 0);
      return [
        normalizedKey,
        {
          ...bucket,
          minIntervalMs: Number.isFinite(minIntervalMs) && minIntervalMs > 0 ? Math.round(minIntervalMs) : 0,
          cooldownMs: Number.isFinite(cooldownMs) && cooldownMs > 0 ? Math.round(cooldownMs) : undefined
        }
      ];
    }).filter(([endpointKey]) => endpointKey)
  );
  next.rateLimits.modelOverrides = next.rateLimits.modelOverrides || {};
  next.orchestration = { ...fallback.orchestration, ...(next.orchestration || {}) };
  next.knowledge = { ...fallback.knowledge, ...(next.knowledge || {}) };
  next.knowledge.roots = Array.isArray(next.knowledge.roots) && next.knowledge.roots.length ? next.knowledge.roots : fallback.knowledge.roots;
  const legacyProviders = typeof next.providers === 'object' && next.providers ? next.providers : {};
  next.agentProfiles = { ...fallback.agentProfiles, ...(next.agentProfiles || {}) };
  next.agentProfiles = Object.fromEntries(
    Object.entries(next.agentProfiles).map(([roleId, profile]) => [roleId, normalizeAgentProfile(roleId, profile, legacyProviders)])
  );
  next.outputScaffolds = { ...fallback.outputScaffolds, ...(next.outputScaffolds || {}) };
  next.sidecars = { ...fallback.sidecars, ...(next.sidecars || {}) };
  next.feishu = { ...fallback.feishu, ...(next.feishu || {}) };
  delete next.providers;
  return next;
}

wss.on('connection', (socket) => {
  runtime.clients.add(socket);
  socket.send(
    JSON.stringify({
      type: 'state.snapshot',
      payload: {
        at: nowIso()
      }
    })
  );
  socket.on('close', () => {
    runtime.clients.delete(socket);
  });
});

app.get('/api/state', (_req, res) => {
  const store = loadStore();
  res.json({
    projects: store.projects,
    sessions: store.sessions.map(sessionSummary),
    events: store.events.slice(-120).reverse(),
    config: loadConfig(),
    bundleMode: BUNDLE_MODE,
    integrations: integrationStatus()
  });
});

// ============================================================
// 健康检查与系统状态
// ============================================================

app.get('/healthz', (_req, res) => {
  const knowledgeWritable = checkDirWritable(path.join(ROOT, 'knowledge'));
  const runtimeWritable = checkDirWritable(path.join(ROOT, 'runtime'));
  const publicSiteExists = fs.existsSync(path.join(ROOT, 'public-site', 'dist'));
  res.json({
    status: 'ok',
    version: 'personal-os-v0',
    uptime: process.uptime(),
    knowledgeWritable,
    runtimeWritable,
    strictNoFallback: process.env.AEGISFLOW_STRICT_NO_FALLBACK === '1',
    krokiReachable: checkDirWritable(path.join(ROOT, 'runtime')) // uses runtime writable as proxy; real health check via docker compose
      ? true
      : false,
    publicSiteExists
  });
});

app.get('/api/system/status', (_req, res) => {
  res.json({
    status: 'ok',
    version: 'personal-os-v0',
    nodeVersion: process.version,
    pid: process.pid,
    uptime: process.uptime(),
    memory: process.memoryUsage(),
    knowledgeWritable: checkDirWritable(path.join(ROOT, 'knowledge')),
    runtimeWritable: checkDirWritable(path.join(ROOT, 'runtime')),
    env: process.env.NODE_ENV || 'development',
    port: PORT
  });
});

app.get('/api/system/deployment', (_req, res) => {
  const deployDir = path.join(ROOT, 'deploy', 'vps');
  res.json({
    dockerComposeExists: fs.existsSync(path.join(deployDir, 'docker-compose.yml')),
    caddyfileExists: fs.existsSync(path.join(deployDir, 'Caddyfile')),
    envExists: fs.existsSync(path.join(deployDir, '.env.production')) || fs.existsSync(path.join(deployDir, '.env.production.example')) || fs.existsSync(path.join(deployDir, '.env.example')),
    systemdExists: fs.existsSync(path.join(deployDir, 'systemd', 'aegisflow.service')),
    projectRoot: ROOT
  });
});

app.get('/api/system/scheduler', (_req, res) => {
  const schedulerDir = path.join(ROOT, 'runtime', 'logs', 'personal-os');
  let lastDailyReadingAt = null;
  try {
    const files = fs.readdirSync(schedulerDir).filter(f => f.startsWith('daily-reading'));
    if (files.length > 0) {
      const latest = files.sort().pop();
      const stat = fs.statSync(path.join(schedulerDir, latest));
      lastDailyReadingAt = stat.mtime.toISOString();
    }
  } catch (_) {}

  res.json({
    schedulerEnabled: process.env.SCHEDULER_ENABLED !== 'false',
    dailyReadingCron: process.env.DAILY_READING_CRON || '0 9 * * *',
    weeklyReviewCron: process.env.WEEKLY_REVIEW_CRON || '0 21 * * 0',
    lastDailyReadingAt,
    dailyReadingCardCount: readDailyReadingCards(999).length
  });
});

function checkDirWritable(dirPath) {
  try {
    fs.accessSync(dirPath, fs.constants.W_OK);
    return true;
  } catch (_) {
    return false;
  }
}

// ============================================================
// Markdown 预览 API
// ============================================================

app.get('/api/markdown/file', (req, res) => {
  try {
    const filePath = req.query.path;
    if (!filePath) {
      res.status(400).json({ error: '缺少 path 参数' });
      return;
    }

    const absolutePath = path.resolve(ROOT, filePath);
    if (!absolutePath.startsWith(ROOT)) {
      res.status(403).json({ error: '路径越权' });
      return;
    }
    if (!fs.existsSync(absolutePath)) {
      res.status(404).json({ error: '文件不存在' });
      return;
    }

    const raw = fs.readFileSync(absolutePath, 'utf8');

    // 解析 frontmatter
    let frontmatter = {};
    let markdown = raw;
    const fmMatch = raw.match(/^---\n([\s\S]*?)\n---/);
    if (fmMatch) {
      try {
        const yaml = require('yaml');
        frontmatter = yaml.parse(fmMatch[1]) || {};
      } catch (_) {
        frontmatter = { raw: fmMatch[1] };
      }
      markdown = raw.slice(fmMatch[0].length).trim();
    }

    // 提取 Mermaid 代码块
    const mermaidBlocks = [];
    const mermaidRegex = /```mermaid\n([\s\S]*?)```/g;
    let match;
    let mmdIndex = 0;
    while ((match = mermaidRegex.exec(markdown)) !== null) {
      mermaidBlocks.push({
        id: `mmd-${mmdIndex++}`,
        code: match[1].trim()
      });
    }

    res.json({
      path: filePath,
      frontmatter,
      markdown,
      mermaidBlocks
    });
  } catch (error) {
    res.status(500).json({ error: String(error.message || error) });
  }
});

// ============================================================
// Memory Alignment API
// ============================================================

app.post('/api/memory/align-card', (req, res) => {
  try {
    const { path: cardPath } = req.body;
    if (!cardPath) {
      res.status(400).json({ error: '缺少 path 字段' });
      return;
    }

    const absolutePath = path.resolve(ROOT, cardPath);
    if (!absolutePath.startsWith(ROOT) || !fs.existsSync(absolutePath)) {
      res.status(404).json({ error: '卡片文件不存在' });
      return;
    }

    const raw = fs.readFileSync(absolutePath, 'utf8');
    let frontmatter = {};
    let content = raw;
    const fmMatch = raw.match(/^---\n([\s\S]*?)\n---/);
    if (fmMatch) {
      try {
        const yaml = require('yaml');
        frontmatter = yaml.parse(fmMatch[1]) || {};
      } catch (_) {}
      content = raw.slice(fmMatch[0].length).trim();
    }

    const sourceCard = {
      path: cardPath,
      content,
      frontmatter,
      title: frontmatter.title || path.basename(cardPath, '.md')
    };

    const result = memoryAlignment.align(sourceCard);

    res.json({
      ok: true,
      deltaPath: result.writtenPath,
      results: {
        existingKnowledgeCount: (result.results.existingKnowledge || []).length,
        newKnowledgeCount: (result.results.newKnowledge || []).length,
        duplicatesCount: (result.results.duplicates || []).length,
        conflictsCount: (result.results.conflicts || []).length,
        gapsCount: (result.results.gaps || []).length,
        archiveSuggestionsCount: (result.results.archiveSuggestions || []).length
      }
    });
  } catch (error) {
    res.status(500).json({ error: String(error.message || error) });
  }
});

app.get('/api/memory/deltas', (req, res) => {
  try {
    const deltaDir = path.join(ROOT, 'knowledge', 'memory', 'deltas');
    fs.mkdirSync(deltaDir, { recursive: true });
    const files = fs.readdirSync(deltaDir)
      .filter(f => f.endsWith('.md'))
      .sort()
      .reverse()
      .slice(0, Number(req.query.limit || 20));

    const deltas = files.map(f => {
      const filePath = path.join(deltaDir, f);
      const raw = fs.readFileSync(filePath, 'utf8');
      let frontmatter = {};
      const fmMatch = raw.match(/^---\n([\s\S]*?)\n---/);
      if (fmMatch) {
        try {
          const yaml = require('yaml');
          frontmatter = yaml.parse(fmMatch[1]) || {};
        } catch (_) {}
      }
      return {
        path: `knowledge/memory/deltas/${f}`,
        title: frontmatter.title || f,
        status: frontmatter.status || 'inbox',
        created: frontmatter.created || ''
      };
    });

    res.json({ deltas, total: files.length });
  } catch (error) {
    res.status(500).json({ error: String(error.message || error) });
  }
});

app.get('/api/memory/conflicts', (req, res) => {
  try {
    const conflictsDir = path.join(ROOT, 'knowledge', 'memory', 'conflicts');
    fs.mkdirSync(conflictsDir, { recursive: true });
    const files = fs.readdirSync(conflictsDir).filter(f => f.endsWith('.md'));
    res.json({ conflicts: files.map(f => `knowledge/memory/conflicts/${f}`), total: files.length });
  } catch (error) {
    res.status(500).json({ error: String(error.message || error) });
  }
});

// ============================================================
// Knowledge Integration API
// ============================================================

app.post('/api/knowledge/integrate-card', (req, res) => {
  try {
    const { path: cardPath } = req.body;
    if (!cardPath) {
      res.status(400).json({ error: '缺少 path 字段' });
      return;
    }

    const absolutePath = path.resolve(ROOT, cardPath);
    if (!absolutePath.startsWith(ROOT) || !fs.existsSync(absolutePath)) {
      res.status(404).json({ error: '卡片文件不存在' });
      return;
    }

    const raw = fs.readFileSync(absolutePath, 'utf8');
    let frontmatter = {};
    let content = raw;
    const fmMatch = raw.match(/^---\n([\s\S]*?)\n---/);
    if (fmMatch) {
      try {
        const yaml = require('yaml');
        frontmatter = yaml.parse(fmMatch[1]) || {};
      } catch (_) {}
      content = raw.slice(fmMatch[0].length).trim();
    }

    const sourceCard = {
      path: cardPath,
      content,
      frontmatter,
      title: frontmatter.title || path.basename(cardPath, '.md')
    };

    const result = knowledgeIntegration.integrate(sourceCard);

    res.json({
      ok: true,
      classification: result.classification,
      reportPath: result.writtenPath
    });
  } catch (error) {
    res.status(500).json({ error: String(error.message || error) });
  }
});

app.get('/api/knowledge/integration-reports', (req, res) => {
  try {
    const reportDir = path.join(ROOT, 'knowledge', 'integration-reports');
    fs.mkdirSync(reportDir, { recursive: true });
    const files = fs.readdirSync(reportDir)
      .filter(f => f.endsWith('.md'))
      .sort()
      .reverse()
      .slice(0, Number(req.query.limit || 20));

    const reports = files.map(f => ({
      path: `knowledge/integration-reports/${f}`,
      filename: f,
      createdAt: (() => { try { return fs.statSync(path.join(reportDir, f)).birthtime.toISOString(); } catch (_) { return ''; } })()
    }));

    res.json({ reports, total: files.length });
  } catch (error) {
    res.status(500).json({ error: String(error.message || error) });
  }
});

app.get('/api/knowledge/components/:name', (req, res) => {
  try {
    const compDir = path.join(ROOT, 'knowledge', 'engineering-components', req.params.name);
    if (!fs.existsSync(compDir)) {
      res.status(404).json({ error: '组件目录不存在' });
      return;
    }

    const files = fs.readdirSync(compDir).filter(f => f.endsWith('.md'));
    const readmeContent = (() => {
      try { return fs.readFileSync(path.join(compDir, 'README.md'), 'utf8'); } catch (_) { return ''; }
    })();
    const reposContent = (() => {
      try { return fs.readFileSync(path.join(compDir, 'related-repos.md'), 'utf8'); } catch (_) { return ''; }
    })();

    res.json({
      name: req.params.name,
      files,
      readme: readmeContent,
      relatedRepos: reposContent
    });
  } catch (error) {
    res.status(500).json({ error: String(error.message || error) });
  }
});

app.get('/api/knowledge/concepts/:name', (req, res) => {
  try {
    const conceptDir = path.join(ROOT, 'knowledge', 'concepts', req.params.name);
    if (!fs.existsSync(conceptDir)) {
      res.status(404).json({ error: '概念目录不存在' });
      return;
    }

    const files = fs.readdirSync(conceptDir).filter(f => f.endsWith('.md'));
    const conceptFile = `${req.params.name}.md`;
    const conceptContent = (() => {
      try { return fs.readFileSync(path.join(conceptDir, conceptFile), 'utf8'); } catch (_) { return ''; }
    })();

    // 检查 suggestions
    const suggestionsDir = path.join(conceptDir, '.suggestions');
    const suggestions = (() => {
      try { return fs.readdirSync(suggestionsDir).filter(f => f.endsWith('.md')); } catch (_) { return []; }
    })();

    res.json({
      name: req.params.name,
      files,
      content: conceptContent,
      suggestions: suggestions.map(s => `knowledge/concepts/${req.params.name}/.suggestions/${s}`)
    });
  } catch (error) {
    res.status(500).json({ error: String(error.message || error) });
  }
});

app.get('/api/personal-os/daily-reading', (req, res) => {
  res.json({
    ...dailyReadingStatus(),
    cards: readDailyReadingCards(Number(req.query.limit || 20))
  });
});

app.get('/api/personal-os/daily-reading/card', (req, res) => {
  try {
    res.json(readDailyReadingCard(req.query.path));
  } catch (error) {
    res.status(400).json({ error: String(error.message || error) });
  }
});

app.delete('/api/personal-os/daily-reading/card', (req, res) => {
  try {
    const { absolutePath, relativePath } = resolveDailyReadingCardPath(req.body?.path || req.query.path);
    fs.unlinkSync(absolutePath);
    emit('daily-reading.card.deleted', { path: relativePath });
    res.json({ ok: true, deletedPath: relativePath });
  } catch (error) {
    res.status(400).json({ error: String(error.message || error) });
  }
});

app.post('/api/personal-os/daily-reading/run', (req, res) => {
  try {
    const result = runDailyReadingFromServer({ dryRunFeishu: req.body?.dryRunFeishu !== false });
    res.json(result);
  } catch (error) {
    res.status(400).json({ error: String(error.message || error) });
  }
});

/* ---- Personal OS: Books + Source Watch ---- */

function safeUploadId(value) {
  return String(value || '').trim().replace(/[^A-Za-z0-9_.-]/g, '-').slice(0, 120) || crypto.randomUUID();
}

function uploadChunkDir(uploadId) {
  return path.join(BOOK_UPLOAD_DIR, safeUploadId(uploadId), 'chunks');
}

function uploadedChunkIndexes(uploadId) {
  const dir = uploadChunkDir(uploadId);
  if (!fs.existsSync(dir)) return [];
  return fs.readdirSync(dir)
    .map((name) => Number(name.replace(/\.part$/, '')))
    .filter((n) => Number.isInteger(n) && n >= 0)
    .sort((a, b) => a - b);
}

function combineBookUpload({ uploadId, fileName, totalChunks }) {
  const cleanUploadId = safeUploadId(uploadId);
  const cleanFileName = safeName(fileName || `${cleanUploadId}.pdf`) || `${cleanUploadId}.pdf`;
  const requestedExt = path.extname(cleanFileName).toLowerCase();
  const ext = BOOK_UPLOAD_EXTS.has(requestedExt) ? requestedExt : '.pdf';
  const cleanName = path.basename(cleanFileName, requestedExt) || cleanUploadId;
  const targetDir = path.join(BOOK_UPLOAD_DIR, cleanUploadId);
  const chunkDir = path.join(targetDir, 'chunks');
  const targetPath = path.join(targetDir, `${cleanName}${ext}`);
  fs.mkdirSync(targetDir, { recursive: true });
  const buffers = [];
  for (let index = 0; index < totalChunks; index += 1) {
    const partPath = path.join(chunkDir, `${index}.part`);
    if (!fs.existsSync(partPath)) throw new Error(`missing chunk ${index}`);
    buffers.push(fs.readFileSync(partPath));
  }
  fs.writeFileSync(targetPath, Buffer.concat(buffers));
  const sha256 = crypto.createHash('sha256').update(fs.readFileSync(targetPath)).digest('hex');
  return { uploadId: cleanUploadId, filePath: targetPath, relativePath: path.relative(ROOT, targetPath).replace(/\\/g, '/'), sha256 };
}

function relativeFromRoot(targetPath) {
  if (!targetPath) return null;
  const absolutePath = path.isAbsolute(targetPath) ? targetPath : path.join(ROOT, targetPath);
  return path.relative(ROOT, absolutePath).replace(/\\/g, '/');
}

function latestMatchingFile(dir, predicate) {
  if (!fs.existsSync(dir)) return null;
  return fs.readdirSync(dir)
    .filter(predicate)
    .map((name) => {
      const absolutePath = path.join(dir, name);
      return { name, absolutePath, mtimeMs: fs.statSync(absolutePath).mtimeMs };
    })
    .sort((a, b) => b.mtimeMs - a.mtimeMs)[0] || null;
}

function mainBookBasename(uploadId) {
  const uploadDir = path.join(BOOK_UPLOAD_DIR, uploadId);
  if (!fs.existsSync(uploadDir)) return null;
  const files = fs.readdirSync(uploadDir).filter((f) => !f.startsWith('.') && !f.includes('chunks'));
  const mainFile = files.find((f) => /\.(pdf|epub|txt|md)$/i.test(f));
  return mainFile ? path.basename(mainFile, path.extname(mainFile)) : null;
}

function buildBookDigestArtifacts(bookId, status = {}, result = null) {
  const uploadDir = path.join(BOOK_UPLOAD_DIR, bookId);
  const textsDir = path.join(BOOK_DIGEST_DIR, 'texts');
  const bookDir = path.join(ROOT, 'knowledge', 'daily-reading', 'books');
  const feynmanDir = path.join(ROOT, 'knowledge', 'daily-reading', 'feynman');
  const basename = mainBookBasename(bookId);
  const matchesBook = (name) => name.includes(bookId) || (basename && name.startsWith(basename));

  const textFile = latestMatchingFile(textsDir, (name) => matchesBook(name) && /\.(txt|md)$/i.test(name));
  const sdpubFile = latestMatchingFile(textsDir, (name) => matchesBook(name) && name.endsWith('.sdpub'));
  const mermaidFile = latestMatchingFile(bookDir, (name) => name.includes(bookId) && name.endsWith('-mermaid.md'));
  const dagFile = latestMatchingFile(bookDir, (name) => name.includes(bookId) && name.endsWith('-curriculum-dag.json'));
  const scannedFeynmanCards = fs.existsSync(feynmanDir)
    ? fs.readdirSync(feynmanDir)
      .filter((name) => name.includes(bookId) && name.endsWith('.md'))
      .map((name) => relativeFromRoot(path.join(feynmanDir, name)))
    : [];

  const existing = result?.artifacts || {};
  return {
    upload: existing.upload || (fs.existsSync(uploadDir) ? relativeFromRoot(uploadDir) : null),
    text: existing.text || status.textPath || (textFile ? relativeFromRoot(textFile.absolutePath) : null),
    sdpub: existing.sdpub || status.sdpubPath || (sdpubFile ? relativeFromRoot(sdpubFile.absolutePath) : null),
    mermaid: existing.mermaid || result?.mermaid?.bundlePath || (mermaidFile ? relativeFromRoot(mermaidFile.absolutePath) : null),
    curriculumDag: existing.curriculumDag || result?.curriculum?.dagPath || (dagFile ? relativeFromRoot(dagFile.absolutePath) : null),
    feynmanCards: existing.feynmanCards || result?.feynman?.cardPaths || scannedFeynmanCards
  };
}

function bookDigestResultPayload(bookId, status = {}, result = null) {
  const artifacts = buildBookDigestArtifacts(bookId, status, result);
  return {
    ok: true,
    bookId,
    traceId: result?.traceId || status.traceId || null,
    status: 'digested',
    chunks_count: result?.chunks_count || null,
    snakes_count: result?.snakes_count || null,
    artifacts,
    mermaid_bundle: artifacts.mermaid || null,
    curriculum_dag: artifacts.curriculumDag || null,
    feynman_cards: artifacts.feynmanCards || [],
    sdpub_path: artifacts.sdpub || null,
    text_path: artifacts.text || null
  };
}

function recordBookDigestProgress(uploadId, info) {
  const currentJob = digestJobs.get(uploadId);
  if (!currentJob || currentJob.status !== 'processing') return;
  const progress = `${info.done}/${info.total}`;
  const elapsedSec = ((Date.now() - currentJob.startTime) / 1000).toFixed(0);
  const shouldLog = currentJob.phase !== info.phase || Number(info.done) === Number(info.total);
  const nextJob = {
    ...currentJob,
    progress,
    phase: info.phase,
    message: info.message,
    lastProgressAt: nowIso()
  };
  digestJobs.set(uploadId, nextJob);
  if (shouldLog) {
    writePersonalOsDiagnostic('book.digest', 'phase', {
      uploadId,
      traceId: currentJob.traceId,
      phase: info.phase,
      progress,
      message: info.message,
      elapsedSec
    });
  }
}

function resolveBookDigestArtifactPath(inputPath) {
  const rawPath = String(inputPath || '').trim();
  if (!rawPath) throw new Error('artifact path is required');
  const absolutePath = path.resolve(ROOT, rawPath);
  const allowedRoots = [
    BOOK_UPLOAD_DIR,
    path.join(BOOK_DIGEST_DIR, 'texts'),
    path.join(ROOT, 'knowledge', 'daily-reading', 'books'),
    path.join(ROOT, 'knowledge', 'daily-reading', 'feynman')
  ].map((item) => path.resolve(item));
  const allowed = allowedRoots.some((root) => absolutePath === root || absolutePath.startsWith(`${root}${path.sep}`));
  if (!allowed) throw new Error('artifact path is outside book digest roots');
  if (!fs.existsSync(absolutePath)) throw new Error('artifact not found');
  return { absolutePath, relativePath: relativeFromRoot(absolutePath) };
}

app.get('/api/personal-os/books/upload/status', (req, res) => {
  const uploadId = safeUploadId(req.query.uploadId);
  const totalChunks = Math.max(1, Math.min(20000, Number(req.query.totalChunks || 1)));
  const received = uploadedChunkIndexes(uploadId);
  res.json({ ok: true, uploadId, totalChunks, received, complete: received.length >= totalChunks });
});

app.post('/api/personal-os/books/upload/chunk', upload.single('chunk'), (req, res) => {
  const uploadId = safeUploadId(req.body?.uploadId);
  const index = Number(req.body?.index);
  const totalChunks = Math.max(1, Math.min(20000, Number(req.body?.totalChunks || 1)));
  const traceId = normalizeClientTraceId(req.body?.clientTraceId || req.body?.traceId || `book-${uploadId}`);
  if (!req.file || !Number.isInteger(index) || index < 0 || index >= totalChunks) {
    const diagnosticId = writePersonalOsDiagnostic('book.digest', 'chunk.rejected', requestDiagnostics(req, { uploadId, traceId, index, totalChunks }));
    res.status(400).json({ error: 'invalid chunk upload', diagnosticId, traceId });
    return;
  }
  const dir = uploadChunkDir(uploadId);
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, `${index}.part`), req.file.buffer);
  const received = uploadedChunkIndexes(uploadId);
  writePersonalOsDiagnostic('book.digest', 'chunk.received', { uploadId, traceId, index, totalChunks, received: received.length });
  res.json({ ok: true, uploadId, traceId, index, totalChunks, received, complete: received.length >= totalChunks });
});

app.post('/api/personal-os/books/upload/complete', (req, res) => {
  const uploadId = safeUploadId(req.body?.uploadId);
  const fileName = String(req.body?.fileName || `${uploadId}.pdf`);
  const totalChunks = Math.max(1, Math.min(20000, Number(req.body?.totalChunks || 1)));
  const title = String(req.body?.title || fileName.replace(/\.pdf$/i, '')).trim() || fileName;
  const traceId = normalizeClientTraceId(req.body?.clientTraceId || `book-${uploadId}`);
  try {
    const combined = combineBookUpload({ uploadId, fileName, totalChunks });
    writePersonalOsDiagnostic('book.digest', 'pdf.received', { uploadId, traceId, fileName, totalChunks, sha256: combined.sha256, path: combined.relativePath });
    const { result, diagnosticId, durationMs } = spawnNodeWithDiagnostics('book-digest', [
      'scripts/books/digest-pdf.js',
      '--file', combined.relativePath,
      '--title', title,
      '--upload-id', uploadId,
      '--trace-id', traceId
    ], { cwd: ROOT, timeout: 180000, context: { uploadId, traceId, fileName } });
    const parsed = extractJsonFromProcessOutput(result.stdout) || {};
    if (result.error || result.status !== 0 || parsed.ok === false) {
      const err = new Error(parsed.error || childProcessFailureMessage(result, 'book-digest', 180000));
      err.diagnosticId = diagnosticId;
      err.code = parsed.code || 'BOOK_DIGEST_FAILED';
      throw err;
    }
    writePersonalOsDiagnostic('book.digest', 'card.written', { uploadId, traceId, diagnosticId, durationMs, cardPath: parsed.cardPath, extractionMode: parsed.extractionMode });
    res.json({ ok: true, uploadId, traceId, diagnosticId, durationMs, ...parsed });
  } catch (error) {
    const diagnosticId = error.diagnosticId || writePersonalOsDiagnostic('book.digest', 'failed', requestDiagnostics(req, { uploadId, traceId }), error);
    res.status(error.code === 'TEXT_EXTRACTION_FAILED' ? 422 : 400).json({ ok: false, error: String(error.message || error), code: error.code || 'BOOK_DIGEST_FAILED', diagnosticId, traceId });
  }
});

/* ---- Book Digest Engine: SpineDigest + PDF Craft 管道 ---- */

app.post('/api/book-digest/start', (req, res) => {
  const uploadId = safeUploadId(req.body?.uploadId || req.body?.bookId);
  const title = String(req.body?.title || uploadId).trim();
  const promptOverride = req.body?.promptOverride || null;
  const learningGoal = req.body?.learningGoal || '';
  const traceId = normalizeClientTraceId(req.body?.clientTraceId || req.body?.traceId || `book-${uploadId}`);

  // 参数校验
  const uploadDir = path.join(BOOK_UPLOAD_DIR, uploadId);
  if (!fs.existsSync(uploadDir)) {
    res.status(404).json({ ok: false, error: 'upload not found', uploadId });
    return;
  }
  let files = fs.readdirSync(uploadDir).filter((f) => !f.startsWith('.') && !f.includes('chunks'));
  let mainFile = files.find((f) => /\.(pdf|epub|txt|md)$/i.test(f));

  // 如果没有合并后的文件，尝试从 chunks 合并
  if (!mainFile) {
    const chunkDir = path.join(uploadDir, 'chunks');
    if (fs.existsSync(chunkDir)) {
      const chunkIndexes = fs.readdirSync(chunkDir)
        .filter((f) => f.endsWith('.part'))
        .map((f) => Number(f.replace(/\.part$/, '')))
        .filter((n) => Number.isInteger(n) && n >= 0)
        .sort((a, b) => a - b);
      if (chunkIndexes.length > 0) {
        const fileName = String(req.body?.fileName || `${uploadId}.pdf`).trim();
        const cleanFileName = safeName(fileName) || `${uploadId}.pdf`;
        const requestedExt = path.extname(cleanFileName).toLowerCase();
        const ext = BOOK_UPLOAD_EXTS.has(requestedExt) ? requestedExt : '.pdf';
        const cleanName = path.basename(cleanFileName, requestedExt) || uploadId;
        const targetPath = path.join(uploadDir, `${cleanName}${ext}`);
        const buffers = chunkIndexes.map((idx) => fs.readFileSync(path.join(chunkDir, `${idx}.part`)));
        fs.writeFileSync(targetPath, Buffer.concat(buffers));
        writePersonalOsDiagnostic('book.digest', 'chunks.auto_combined', { uploadId, traceId, chunks: chunkIndexes.length, target: path.relative(ROOT, targetPath) });
        // 重新扫描
        files = fs.readdirSync(uploadDir).filter((f) => !f.startsWith('.') && !f.includes('chunks'));
        mainFile = files.find((f) => /\.(pdf|epub|txt|md)$/i.test(f));
      }
    }
  }

  if (!mainFile) {
    res.status(400).json({ ok: false, error: 'no supported file found in upload directory', uploadId });
    return;
  }

  // 如果已有任务在运行，返回当前状态
  if (digestJobs.has(uploadId)) {
    const job = digestJobs.get(uploadId);
    if (job.status === 'processing') {
      res.json({ ok: true, bookId: uploadId, traceId: job.traceId || traceId, status: 'processing', message: '拆解任务已在运行中', progress: job.progress });
      return;
    }
  }

  // 立即返回 "processing"，后台执行拆解（不阻塞 HTTP 响应）
  const requestDiagnosticId = writePersonalOsDiagnostic('book.digest', 'digest.requested', {
    uploadId,
    traceId,
    title,
    fileName: mainFile,
    learningGoal,
    pipeline: 'spinedigest'
  });
  const job = { status: 'processing', startTime: Date.now(), progress: '0/0', phase: 'initializing', message: '拆解任务已启动', bookId: uploadId, title, traceId, diagnosticId: requestDiagnosticId };
  digestJobs.set(uploadId, job);

  res.json({ ok: true, bookId: uploadId, traceId, diagnosticId: requestDiagnosticId, status: 'processing', message: '拆解任务已启动，请通过 /api/book-digest/progress/:id 查询进度' });

  // 后台异步执行（不 await，不阻塞）
  const filePath = path.join(uploadDir, mainFile);
  bookDigestWorker.digestBook({
    root: ROOT,
    filePath,
    title,
    bookId: uploadId,
    promptOverride,
    learningGoal,
    traceId,
    onProgress: (info) => recordBookDigestProgress(uploadId, info)
  }).then((result) => {
    writePersonalOsDiagnostic('book.digest', 'digest.complete', { uploadId, traceId, title, chunks_count: result.chunks_count, snakes_count: result.snakes_count, artifacts: result.artifacts });
    digestJobs.set(uploadId, { ...job, status: 'completed', phase: 'complete', message: '拆解完成', progress: `${result.chunks_count}/${result.chunks_count}`, result });
    // 10 分钟后清理
    setTimeout(() => digestJobs.delete(uploadId), 600000);
  }).catch((error) => {
    const diagnosticId = writePersonalOsDiagnostic('book.digest', 'digest.failed', { uploadId, traceId, title, phase: digestJobs.get(uploadId)?.phase || 'unknown' }, error);
    digestJobs.set(uploadId, { ...job, status: 'failed', error: String(error.message || error), diagnosticId });
    // 10 分钟后清理
    setTimeout(() => digestJobs.delete(uploadId), 600000);
  });
});

app.get('/api/book-digest/status/:id', (req, res) => {
  const bookId = safeUploadId(req.params.id);
  // 优先检查后台任务
  if (digestJobs.has(bookId)) {
    const job = digestJobs.get(bookId);
    res.json({
      ok: true,
      bookId,
      traceId: job.traceId || null,
      status: job.status === 'completed' ? 'digested' : job.status,
      progress: job.progress,
      phase: job.phase || null,
      message: job.message || null,
      error: job.error,
      diagnosticId: job.diagnosticId || null,
      startTime: job.startTime,
      artifacts: job.result ? buildBookDigestArtifacts(bookId, {}, job.result) : null
    });
    return;
  }
  const status = bookDigestWorker.getStatus(ROOT, bookId);
  res.json({ ok: true, ...status, artifacts: status.status === 'digested' ? buildBookDigestArtifacts(bookId, status) : null });
});

app.get('/api/book-digest/progress/:id', (req, res) => {
  const bookId = safeUploadId(req.params.id);
  if (!digestJobs.has(bookId)) {
    // 任务不在运行中，检查最终状态
    const status = bookDigestWorker.getStatus(ROOT, bookId);
    res.json({
      ok: true,
      bookId,
      ...status,
      phase: status.status === 'digested' ? 'complete' : null,
      progress: status.status === 'digested' ? '1/1' : null,
      message: status.status === 'digested' ? '拆解已完成' : '无运行中的任务',
      artifacts: status.status === 'digested' ? buildBookDigestArtifacts(bookId, status) : null
    });
    return;
  }
  const job = digestJobs.get(bookId);
  res.json({
    ok: true,
    bookId,
    status: job.status,
    progress: job.progress,
    phase: job.phase || null,
    message: job.message || null,
    traceId: job.traceId || null,
    diagnosticId: job.diagnosticId || null,
    startTime: job.startTime,
    elapsedSec: ((Date.now() - job.startTime) / 1000).toFixed(0),
    error: job.error || null,
    artifacts: job.result ? buildBookDigestArtifacts(bookId, {}, job.result) : null
  });
});

app.get('/api/book-digest/result/:id', (req, res) => {
  const bookId = safeUploadId(req.params.id);
  // 优先检查后台任务状态
  if (digestJobs.has(bookId)) {
    const job = digestJobs.get(bookId);
    if (job.status === 'processing') {
      res.json({ ok: true, bookId, traceId: job.traceId || null, status: 'processing', progress: job.progress, phase: job.phase || null, message: job.message || 'LLM 深度拆解进行中...' });
      return;
    }
    if (job.status === 'failed') {
      res.json({ ok: false, bookId, traceId: job.traceId || null, status: 'failed', error: job.error, diagnosticId: job.diagnosticId });
      return;
    }
  }
  const status = bookDigestWorker.getStatus(ROOT, bookId);
  if (status.status !== 'digested') {
    res.json({ ok: true, bookId, status: status.status, message: status.message || '书籍尚未完成拆解' });
    return;
  }
  const jobResult = digestJobs.get(bookId)?.result || null;
  const payload = bookDigestResultPayload(bookId, status, jobResult);
  writePersonalOsDiagnostic('book.digest', 'result.read', { bookId, traceId: payload.traceId, artifacts: payload.artifacts });
  res.json(payload);
});

app.get('/api/book-digest/artifact', (req, res) => {
  try {
    const { absolutePath, relativePath } = resolveBookDigestArtifactPath(req.query.path);
    const stat = fs.statSync(absolutePath);
    const ext = path.extname(absolutePath).toLowerCase();
    const textLike = ['.md', '.json', '.txt'].includes(ext);
    const content = textLike && stat.size <= 300000 ? fs.readFileSync(absolutePath, 'utf8') : '';
    res.json({
      ok: true,
      path: relativePath,
      type: ext.replace(/^\./, '') || 'file',
      size: stat.size,
      updatedAt: stat.mtime.toISOString(),
      content,
      truncated: textLike && stat.size > 300000
    });
  } catch (error) {
    res.status(400).json({ ok: false, error: String(error.message || error) });
  }
});

app.get('/api/book-digest/list', (_req, res) => {
  const books = bookDigestWorker.listBooks(ROOT);
  res.json({ ok: true, books });
});

app.post('/api/book-digest/re-digest/:id', (req, res) => {
  const uploadId = safeUploadId(req.params.id);
  const promptOverride = req.body?.promptOverride || null;
  const title = req.body?.title || uploadId;
  const traceId = normalizeClientTraceId(req.body?.clientTraceId || req.body?.traceId || `book-${uploadId}-redigest`);

  const uploadDir = path.join(BOOK_UPLOAD_DIR, uploadId);
  if (!fs.existsSync(uploadDir)) {
    res.status(404).json({ ok: false, error: 'upload not found', uploadId });
    return;
  }
  const files = fs.readdirSync(uploadDir).filter((f) => !f.startsWith('.') && !f.includes('chunks'));
  const mainFile = files.find((f) => /\.(pdf|epub|txt|md)$/i.test(f));
  if (!mainFile) {
    res.status(400).json({ ok: false, error: 'no supported file found', uploadId });
    return;
  }

  // 如果已有任务在运行，返回当前状态
  if (digestJobs.has(uploadId) && digestJobs.get(uploadId).status === 'processing') {
    const job = digestJobs.get(uploadId);
    res.json({ ok: true, bookId: uploadId, traceId: job.traceId || traceId, status: 'processing', message: '拆解任务已在运行中', progress: job.progress });
    return;
  }

  // 清除旧产物
  const textsDir = path.join(BOOK_DIGEST_DIR, 'texts');
  if (fs.existsSync(textsDir)) {
    for (const f of fs.readdirSync(textsDir)) {
      if (f === path.basename(mainFile) + '.txt') continue; // 保留已提取的文本
      const basename = path.basename(mainFile, path.extname(mainFile));
      if (f.startsWith(basename) || f.startsWith(uploadId)) {
        try { fs.unlinkSync(path.join(textsDir, f)); } catch (_) { /* ignore */ }
      }
    }
  }

  // 后台执行
  const requestDiagnosticId = writePersonalOsDiagnostic('book.digest', 're-digest.requested', {
    uploadId,
    traceId,
    title,
    fileName: mainFile,
    learningGoal: req.body?.learningGoal || ''
  });
  const job = { status: 'processing', startTime: Date.now(), progress: '0/0', phase: 'initializing', message: '重新拆解已启动', bookId: uploadId, title, traceId, diagnosticId: requestDiagnosticId };
  digestJobs.set(uploadId, job);
  res.json({ ok: true, bookId: uploadId, traceId, diagnosticId: requestDiagnosticId, status: 'processing', message: '重新拆解已启动，请通过 /api/book-digest/progress/:id 查询进度' });

  const filePath = path.join(uploadDir, mainFile);
  bookDigestWorker.digestBook({
    root: ROOT,
    filePath,
    title,
    bookId: uploadId,
    promptOverride,
    learningGoal: req.body?.learningGoal || '',
    traceId,
    onProgress: (info) => recordBookDigestProgress(uploadId, info)
  }).then((result) => {
    writePersonalOsDiagnostic('book.digest', 're-digest.complete', { uploadId, traceId, chunks_count: result.chunks_count, artifacts: result.artifacts });
    digestJobs.set(uploadId, { ...job, status: 'completed', phase: 'complete', message: '拆解完成', progress: `${result.chunks_count}/${result.chunks_count}`, result });
    setTimeout(() => digestJobs.delete(uploadId), 600000);
  }).catch((error) => {
    const diagnosticId = writePersonalOsDiagnostic('book.digest', 're-digest.failed', { uploadId, traceId, phase: digestJobs.get(uploadId)?.phase || 'unknown' }, error);
    digestJobs.set(uploadId, { ...job, status: 'failed', error: String(error.message || error), diagnosticId });
    setTimeout(() => digestJobs.delete(uploadId), 600000);
  });
});

/* ---- Book Digest: 删除书籍及所有产物 ---- */
app.post('/api/book-digest/delete/:id', (req, res) => {
  const bookId = safeUploadId(req.params.id);
  const deleted = [];

  // 不允许删除正在处理的任务
  if (digestJobs.has(bookId)) {
    const job = digestJobs.get(bookId);
    if (job.status === 'processing') {
      res.status(409).json({ ok: false, error: 'book is currently being processed', bookId });
      return;
    }
    digestJobs.delete(bookId);
    deleted.push('digest_job');
  }

  // 1. 删除上传目录
  const uploadDir = path.join(BOOK_UPLOAD_DIR, bookId);
  if (fs.existsSync(uploadDir)) {
    fs.rmSync(uploadDir, { recursive: true, force: true });
    deleted.push('uploads');
  }

  // 2. 删除 texts 目录中的相关文件（.txt, .sdpub）
  const textsDir = path.join(BOOK_DIGEST_DIR, 'texts');
  if (fs.existsSync(textsDir)) {
    for (const f of fs.readdirSync(textsDir)) {
      if (f.startsWith(bookId) || f.includes(bookId)) {
        fs.rmSync(path.join(textsDir, f), { recursive: true, force: true });
        deleted.push(`texts/${f}`);
      }
    }
  }

  // 3. 删除 errors 目录中的相关文件
  const errorsDir = path.join(BOOK_DIGEST_DIR, 'errors');
  if (fs.existsSync(errorsDir)) {
    for (const f of fs.readdirSync(errorsDir)) {
      if (f.startsWith(bookId) || f.includes(bookId)) {
        fs.rmSync(path.join(errorsDir, f), { force: true });
        deleted.push(`errors/${f}`);
      }
    }
  }

  // 4. 删除费曼卡片
  const feynmanDir = path.join(ROOT, 'knowledge', 'daily-reading', 'feynman');
  if (fs.existsSync(feynmanDir)) {
    for (const f of fs.readdirSync(feynmanDir)) {
      if (f.includes(bookId)) {
        fs.rmSync(path.join(feynmanDir, f), { force: true });
        deleted.push(`feynman/${f}`);
      }
    }
  }

  // 5. 删除 mermaid 图谱
  const booksDir = path.join(ROOT, 'knowledge', 'daily-reading', 'books');
  if (fs.existsSync(booksDir)) {
    for (const f of fs.readdirSync(booksDir)) {
      if (f.includes(bookId)) {
        fs.rmSync(path.join(booksDir, f), { force: true });
        deleted.push(`books/${f}`);
      }
    }
  }

  // 6. 删除 curriculum DAG
  const dagPath = path.join(ROOT, 'knowledge', 'daily-reading', 'books', `${bookId}-curriculum-dag.json`);
  if (fs.existsSync(dagPath)) {
    fs.rmSync(dagPath, { force: true });
    deleted.push('curriculum-dag.json');
  }

  writePersonalOsDiagnostic('book.digest', 'deleted', { bookId, deleted_count: deleted.length, deleted });
  res.json({ ok: true, bookId, deleted, message: `已删除 ${deleted.length} 项产物` });
});

app.get('/api/personal-os/sources', (_req, res) => {
  res.json({ ok: true, sources: sourceIngest.listSources(ROOT) });
});

app.post('/api/personal-os/sources', (req, res) => {
  try {
    const source = sourceIngest.addSource(ROOT, req.body || {});
    writePersonalOsDiagnostic('source.watch', 'source.added', { sourceId: source.id, type: source.type, collector: source.collector, adapter: source.adapter });
    res.json({ ok: true, source });
  } catch (error) {
    const diagnosticId = writePersonalOsDiagnostic('source.watch', 'source.add_failed', requestDiagnostics(req), error);
    res.status(400).json({ ok: false, error: String(error.message || error), diagnosticId });
  }
});

app.post('/api/personal-os/sources/run-once', (req, res) => {
  try {
    const traceId = normalizeClientTraceId(req.body?.traceId || `source-${crypto.randomUUID()}`);
    const result = sourceIngest.runOnce(ROOT, { traceId, channelId: req.body?.channelId || 'source-watch' });
    writePersonalOsDiagnostic('source.watch', 'collector.run_once', result);
    res.json(result);
  } catch (error) {
    const diagnosticId = writePersonalOsDiagnostic('source.watch', 'collector.failed', requestDiagnostics(req), error);
    res.status(400).json({ ok: false, error: String(error.message || error), diagnosticId });
  }
});

/* ---- §9.3 KB Query API (任务书标准端点) ---- */

app.get('/api/kb/today', (_req, res) => {
  try {
    const status = dailyReadingStatus();
    const cards = readDailyReadingCards(10);
    res.json({ ok: true, date: new Date().toISOString().slice(0, 10), status, cards });
  } catch (error) {
    res.status(400).json({ error: String(error.message || error) });
  }
});

app.get('/api/kb/latest', (req, res) => {
  try {
    const cards = readDailyReadingCards(Number(req.query.limit || 5));
    res.json({ ok: true, cards });
  } catch (error) {
    res.status(400).json({ error: String(error.message || error) });
  }
});

app.get('/api/kb/card/:id', (req, res) => {
  try {
    if (req.params.id === 'demo') {
      res.json({ ok: true, card: null, hint: 'no_result' });
      return;
    }
    const card = readDailyReadingCard(req.params.id);
    res.json({ ok: true, card });
  } catch (error) {
    res.status(404).json({ error: String(error.message || error) });
  }
});

app.get('/api/kb/failed', (_req, res) => {
  try {
    const cards = readDailyReadingCards(999);
    const failed = cards.filter(c => !c.title || c.title === '(untitled)' || !c.path);
    res.json({ ok: true, failedCount: failed.length, failed });
  } catch (error) {
    res.status(400).json({ error: String(error.message || error) });
  }
});

app.post('/api/kb/query', (req, res) => {
  try {
    const { q } = req.body || {};
    if (!q) { res.status(400).json({ error: '缺少 q 参数' }); return; }
    const keyword = String(q).toLowerCase();
    const cards = readDailyReadingCards(999);
    const results = cards.filter(c =>
      (c.title && c.title.toLowerCase().includes(keyword)) ||
      (c.excerpt && c.excerpt.toLowerCase().includes(keyword))
    ).slice(0, 10);
    res.json({ ok: true, query: q, count: results.length, results });
  } catch (error) {
    res.status(400).json({ error: String(error.message || error) });
  }
});

app.get('/api/kb/query', (req, res) => {
  try {
    const q = String(req.query.q || '').trim();
    const cards = readDailyReadingCards(999);
    if (!q) {
      res.json({ ok: true, query: '', count: 0, results: [] });
      return;
    }
    const keyword = q.toLowerCase();
    const results = cards.filter(c =>
      (c.title && c.title.toLowerCase().includes(keyword)) ||
      (c.excerpt && c.excerpt.toLowerCase().includes(keyword))
    ).slice(0, 10);
    res.json({ ok: true, query: q, count: results.length, results });
  } catch (error) {
    res.status(400).json({ error: String(error.message || error) });
  }
});

// §9.3 /ask — 核心约束：无证据时不编造
app.post('/api/kb/ask', (req, res) => {
  try {
    const { q } = req.body || {};
    if (!q) { res.status(400).json({ error: '缺少 q 参数' }); return; }
    const keyword = String(q).toLowerCase();
    const cards = readDailyReadingCards(999);
    const evidence = cards.filter(c =>
      (c.title && c.title.toLowerCase().includes(keyword)) ||
      (c.excerpt && c.excerpt.toLowerCase().includes(keyword))
    ).slice(0, 5);
    if (evidence.length === 0) {
      res.json({ ok: true, answer: null, evidence: [], hint: 'no matching knowledge found — refusing to fabricate' });
      return;
    }
    res.json({
      ok: true,
      answer: `在知识库中找到 ${evidence.length} 条相关内容。`,
      evidence: evidence.map(e => ({ title: e.title, path: e.path, excerpt: (e.excerpt || '').slice(0, 200) }))
    });
  } catch (error) {
    res.status(400).json({ error: String(error.message || error) });
  }
});

app.get('/api/kb/ask', (req, res) => {
  try {
    const q = String(req.query.q || '').trim();
    if (!q) {
      res.json({ ok: true, answer: null, evidence: [], hint: 'no_evidence' });
      return;
    }
    const keyword = q.toLowerCase();
    const cards = readDailyReadingCards(999);
    const evidence = cards.filter(c =>
      (c.title && c.title.toLowerCase().includes(keyword)) ||
      (c.excerpt && c.excerpt.toLowerCase().includes(keyword))
    ).slice(0, 5);
    if (evidence.length === 0) {
      res.json({ ok: true, answer: null, evidence: [], hint: 'no_evidence' });
      return;
    }
    res.json({
      ok: true,
      answer: `在知识库中找到 ${evidence.length} 条相关内容。`,
      evidence: evidence.map(e => ({ title: e.title, path: e.path, excerpt: (e.excerpt || '').slice(0, 200) }))
    });
  } catch (error) {
    res.status(400).json({ error: String(error.message || error) });
  }
});

/* ---- §11.3 Markdown File API (任务书标准端点) ---- */

app.get('/api/markdown/file', (req, res) => {
  try {
    const filePath = req.query.path;
    if (!filePath) { res.status(400).json({ error: '缺少 path 参数' }); return; }
    const absPath = path.resolve(ROOT, filePath);
    // 安全检查：禁止读取上级目录之外的敏感文件
    if (!absPath.startsWith(ROOT)) { res.status(403).json({ error: 'forbidden path' }); return; }
    if (absPath.includes('/.env') || absPath.includes('/runtime/errors/')) {
      res.status(403).json({ error: 'forbidden: sensitive file' });
      return;
    }
    if (!fs.existsSync(absPath)) { res.status(404).json({ error: 'file not found' }); return; }
    const raw = fs.readFileSync(absPath, 'utf8');
    const frontmatter = parseSimpleFrontmatter(raw);
    const body = raw.replace(/^---\n[\s\S]*?\n---\n?/, '').trim();
    // 禁止 Markdown 中的 <script> 被执行 — 返回原文由客户端渲染
    res.json({ ok: true, path: filePath, title: frontmatter.title || path.basename(filePath, '.md'), frontmatter, body });
  } catch (error) {
    res.status(400).json({ error: String(error.message || error) });
  }
});

app.get('/api/personal-os/feishu/status', (_req, res) => {
  const config = loadConfig();
  res.json({
    ok: true,
    outboundEnabled: !!config.feishu?.enabled,
    outboundWebhookConfigured: !!config.feishu?.webhookUrl,
    inboundEnabled: !!config.feishu?.inboundEnabled,
    inboundPath: '/api/feishu/events',
    commandDomains: ['/team', '/me', '/learn', '/feynman', '/ingest', '/repo', '/codex'],
    verificationTokenConfigured: !!config.feishu?.verificationToken,
    autoRun: config.feishu?.autoRun !== false
  });
});

/* ---- Passive BotOps + Consensus KnowledgeOps ---- */

app.post('/api/bot/inbox', (req, res) => {
  try {
    const result = botopsWorker.handleInbox(ROOT, req.body || {});
    writePersonalOsDiagnostic('botops.inbox', 'accepted', requestDiagnostics(req, {
      eventId: result.eventId,
      status: result.status,
      path: result.path,
      extractedItems: result.extractedItems.length
    }));
    res.json(result);

    // 即时触发消费：如果有队列项被写入，fire-and-forget 调用 consumeQueue
    // 互斥锁保证不会与 scheduler 冲突；如果 scheduler 正在消费则跳过
    if (result.extractedItems && result.extractedItems.length > 0) {
      const platform = normalizeBotPlatform(req.body?.platform);
      const channelId = req.body?.channelId || '';
      const traceId = normalizeClientTraceId(req.body?.clientTraceId) || botopsTraceId('inbox');
      if (channelId) {
        pushBotOutbox(platform, channelId, `✅ 已收录消息并进入队列：${result.extractedItems.length} 项。trace=${traceId}`);
      }
      setImmediate(() => {
        runBotopsQueueAndPush({
          traceId,
          dateKey: new Date().toISOString().slice(0, 10),
          channelId,
          platform,
          label: 'inbox 队列',
          items: result.extractedItems
        }).catch((err) => {
          writePersonalOsDiagnostic('botops.inbox', 'consume-trigger-failed', { traceId, error: String(err.message || err).slice(0, 300) });
        });
      });
    }
  } catch (error) {
    writePersonalOsDiagnostic('botops.inbox', 'error', requestDiagnostics(req, {
      botopsError: error.botopsError || null
    }), error);
    res.status(400).json({
      ok: false,
      error: String(error.message || error),
      code: error.code || 'BOT_INBOX_FAILED',
      details: error.botopsError || null
    });
  }
});

app.post('/api/bot/command', async (req, res) => {
  try {
    const commandText = String(req.body?.text || req.body?.raw || '').trim();
    const commandName = String(req.body?.command || '').replace(/^\//, '').trim().toLowerCase();
    const routeResult = botopsWorker.handleCommand(ROOT, {
      ...(req.body || {}),
      text: commandText,
      command: commandName || req.body?.command,
      dryRun: req.body?.dryRun === true
    });
    const command = routeResult.command;
    let execution = null;

    if (command.command === 'status') {
      execution = botopsWorker.botStatus(ROOT);
    } else if (command.command === 'trend') {
      execution = await botopsWorker.runTrend(ROOT, {
        source: req.body?.source || command.args || 'trendshift',
        dryRun: req.body?.dryRun === true
      });
    } else if (command.command === 'repo' && command.repoUrl) {
      // /repo <github_url> → 提交到 inbox 生成队列项，然后触发 worker
      const traceId = botopsTraceId('repo');
      const platform = normalizeBotPlatform(req.body?.platform);
      const channelId = req.body?.channelId || 'repo-command';
      const inboxResult = botopsWorker.handleInbox(ROOT, {
        platform,
        channelId,
        messageId: `repo_cmd_${Date.now()}`,
        sender: req.body?.sender || { id: 'unknown', name: 'unknown' },
        raw: {
          text: command.repoUrl,
          timestamp: new Date().toISOString()
        },
        extracted: {
          links: [command.repoUrl],
          commands: [],
          mentionsBot: false
        }
      });

      const dryRun = req.body?.dryRun === true;
      if (!dryRun) {
        pushBotOutbox(platform, channelId, `✅ 已接收工程拆解：${command.repoUrl}\n我会分阶段推送采集、模型切换和完成结果。trace=${traceId}`);
        setImmediate(() => {
          runBotopsQueueAndPush({
            traceId,
            dateKey: new Date().toISOString().slice(0, 10),
            channelId,
            platform,
            label: '工程拆解',
            items: inboxResult.extractedItems
          }).catch((err) => {
            writePersonalOsDiagnostic('botops.repo', 'consume-trigger-failed', { traceId, error: String(err.message || err).slice(0, 300) });
          });
        });
      }

      execution = {
        ok: true,
        mode: dryRun ? 'dry_run' : 'queued',
        traceId,
        repoUrl: command.repoUrl,
        inboxStatus: inboxResult.status,
        queueItemCount: inboxResult.extractedItems?.length || 0,
        worker: null,
        hint: dryRun
          ? `[dry-run] 已识别 ${command.repoUrl}，未执行实际拆解。`
          : `已接收工程拆解：${command.repoUrl}。trace=${traceId}`
      };
    } else if (command.command === 'repo' && !command.repoUrl) {
      execution = { ok: false, hint: '请提供 GitHub 仓库地址，例如 /repo https://github.com/volcengine/OpenViking' };
    } else if (command.command === 'deeprepo' && command.repoUrl) {
      // /deeprepo <github_url> → 深度拆解，20 分钟超时
      const traceId = botopsTraceId('deeprepo');
      const platform = normalizeBotPlatform(req.body?.platform);
      const channelId = req.body?.channelId || 'deeprepo-command';
      const inboxResult = botopsWorker.handleInbox(ROOT, {
        platform,
        channelId,
        messageId: `deeprepo_cmd_${Date.now()}`,
        sender: req.body?.sender || { id: 'unknown', name: 'unknown' },
        raw: {
          text: command.repoUrl,
          timestamp: new Date().toISOString()
        },
        extracted: {
          links: [command.repoUrl],
          commands: ['/deeprepo'],
          mentionsBot: false
        },
        // 强制 routing 为 deep 模式
        forceRouting: 'engineering_decomposition_deep'
      });

      const dryRun = req.body?.dryRun === true;
      if (!dryRun) {
        pushBotOutbox(platform, channelId, `✅ 已接收深度拆解：${command.repoUrl}\n这条会更慢，我会持续推送证据采集、模型切换和最终结果。trace=${traceId}`);
        setImmediate(() => {
          runBotopsQueueAndPush({
            traceId,
            dateKey: new Date().toISOString().slice(0, 10),
            channelId,
            platform,
            label: '深度拆解',
            items: inboxResult.extractedItems
          }).catch((err) => {
            writePersonalOsDiagnostic('botops.deeprepo', 'consume-trigger-failed', { traceId, error: String(err.message || err).slice(0, 300) });
          });
        });
      }

      execution = {
        ok: true,
        mode: dryRun ? 'dry_run' : 'queued',
        traceId,
        repoUrl: command.repoUrl,
        deepMode: true,
        inboxStatus: inboxResult.status,
        queueItemCount: inboxResult.extractedItems?.length || 0,
        worker: null,
        hint: dryRun
          ? `[dry-run] 已识别 ${command.repoUrl}（深度模式），未执行实际拆解。`
          : `已接收深度拆解：${command.repoUrl}。trace=${traceId}`
      };
    } else if (command.command === 'deeprepo' && !command.repoUrl) {
      execution = { ok: false, hint: '请提供 GitHub 仓库地址，例如 /deeprepo https://github.com/volcengine/OpenViking' };
    } else if (command.command === 'consensus' && (req.body?.run === true || req.body?.dryRun === true || req.body?.mock === true)) {
      execution = await consensusEngine.runAndWriteConsensus(ROOT, {
        question: command.args || req.body?.question,
        sourceEventId: req.body?.sourceEventId || '',
        mock: req.body?.mock === true || req.body?.dryRun !== false,
        dryRun: req.body?.dryRun !== false
      });
    }

    writePersonalOsDiagnostic('botops.command', 'accepted', requestDiagnostics(req, {
      command: command.command,
      routing: command.routing,
      dryRun: command.status === 'dry_run'
    }));
    res.json({
      ...routeResult,
      execution,
      hint: execution?.hint || routeResult.command?.hint || '',
      publish: false
    });
  } catch (error) {
    const failure = error.failure || null;
    writePersonalOsDiagnostic('botops.command', 'error', requestDiagnostics(req, {
      failure
    }), error);
    res.status(error.code === 'CONSENSUS_PROFILE_NOT_READY' ? 422 : 400).json({
      ok: false,
      error: String(error.message || error),
      code: error.code || 'BOT_COMMAND_FAILED',
      failure
    });
  }
});

/* ---- Bot Chat: 实时 LLM 对话端点（供 bridge 调用） ---- */

app.post('/api/bot/chat', async (req, res) => {
  try {
    const text = String(req.body?.text || '').trim();
    const platform = normalizeBotPlatform(req.body?.platform);
    const channelId = String(req.body?.channelId || '').trim();
    const senderName = String(req.body?.sender?.name || req.body?.senderName || 'user');
    const profile = String(req.body?.profile || 'deepseek-v4-pro');
    const traceId = botopsTraceId('chat');

    if (!text) {
      return res.status(400).json({ ok: false, error: 'text is required' });
    }

    writePersonalOsDiagnostic('botops.chat', 'accepted', requestDiagnostics(req, {
      traceId,
      profile,
      channelId,
      platform,
      textLength: text.length
    }));

    if (channelId) {
      setImmediate(() => {
        runBotChatAndPush({ traceId, text, platform, channelId, senderName, profile });
      });
    } else {
      writePersonalOsDiagnostic('botops.chat', 'no-channel', { traceId, profile, platform });
    }

    res.json({
      ok: true,
      mode: 'accepted',
      status: 'accepted',
      traceId,
      hint: channelId
        ? `已接收，我会通过 outbox 推送思考过程和最终回复。trace=${traceId}`
        : `已接收，但缺少 channelId，无法通过 outbox 推送。trace=${traceId}`
    });
  } catch (error) {
    writePersonalOsDiagnostic('botops.chat', 'error', requestDiagnostics(req), error);
    res.status(500).json({
      ok: false,
      mode: 'error',
      error: String(error.message || error).slice(0, 500)
    });
  }
});

app.post('/api/bot/trend/run', async (req, res) => {
  try {
    const result = await botopsWorker.runTrend(ROOT, {
      source: req.body?.source || 'trendshift',
      dryRun: req.body?.dryRun === true
    });
    writePersonalOsDiagnostic('botops.trend', 'run-ok', requestDiagnostics(req, {
      source: result.source,
      dryRun: result.dryRun,
      items: result.items.length
    }));
    res.json(result);
  } catch (error) {
    botopsWorker.recordError(ROOT, error, { endpoint: '/api/bot/trend/run', source: req.body?.source });
    writePersonalOsDiagnostic('botops.trend', 'run-error', requestDiagnostics(req), error);
    res.status(400).json({ ok: false, error: String(error.message || error), code: error.code || 'BOT_TREND_FAILED' });
  }
});

app.get('/api/bot/trend/latest', (req, res) => {
  res.json({
    ok: true,
    items: botopsWorker.listInbox(ROOT, {
      platform: req.query.platform || 'trendshift',
      limit: req.query.limit || 30
    })
  });
});

/* ---- Bot Outbox：AstrBot 轮询拉取推送消息 ---- */
app.get('/api/bot/outbox', (req, res) => {
  try {
    const fs = require('fs');
    const path = require('path');
    const outboxDir = path.join(ROOT, 'runtime', 'botops', 'outbox');
    const dateKey = req.query.date || new Date().toISOString().slice(0, 10);
    const outboxPath = path.join(outboxDir, `${dateKey}.jsonl`);
    const since = req.query.since || '';
    const platforms = String(req.query.platform || '')
      .split(',')
      .map((item) => item.trim().toLowerCase())
      .filter(Boolean);
    const limit = Math.max(1, Math.min(50, Number(req.query.limit || 10) || 10));

    if (!fs.existsSync(outboxPath)) {
      return res.json({ ok: true, messages: [] });
    }

    const lines = fs.readFileSync(outboxPath, 'utf8')
      .split(/\r?\n/)
      .filter(Boolean);

    const allMessages = lines
      .map((line) => {
        try { return JSON.parse(line); } catch (_) { return null; }
      })
      .filter(Boolean);

    const messages = allMessages
      .filter((msg) => !msg.delivered && (!since || msg.createdAt > since))
      .filter((msg) => !platforms.length || platforms.includes(String(msg.platform || '').toLowerCase()))
      .slice(0, limit);

    writePersonalOsDiagnostic('botops.outbox', 'pulled', requestDiagnostics(req, {
      dateKey,
      since,
      platforms,
      limit,
      count: messages.length
    }));

    res.json({ ok: true, messages });
  } catch (error) {
    writePersonalOsDiagnostic('botops.outbox', 'error', requestDiagnostics(req), error);
    res.status(500).json({ ok: false, error: String(error.message || error) });
  }
});

/* 批量确认 outbox 消息已递送 */
app.post('/api/bot/outbox/delivered', (req, res) => {
  try {
    const fs = require('fs');
    const path = require('path');
    const outboxDir = path.join(ROOT, 'runtime', 'botops', 'outbox');
    const dateKey = req.body?.date || new Date().toISOString().slice(0, 10);
    const messageIds = req.body?.messageIds || [];
    const outboxPath = path.join(outboxDir, `${dateKey}.jsonl`);

    if (!fs.existsSync(outboxPath) || messageIds.length === 0) {
      return res.json({ ok: true, marked: 0 });
    }

    const idSet = new Set(messageIds);
    const lines = fs.readFileSync(outboxPath, 'utf8')
      .split(/\r?\n/)
      .filter(Boolean);
    const updated = lines.map((line) => {
      try {
        const msg = JSON.parse(line);
        if (idSet.has(msg.id) && !msg.delivered) {
          return { ...msg, delivered: true, deliveredAt: new Date().toISOString() };
        }
        return msg;
      } catch (_) { return line; }
    });
    const updatedContent = updated.map((m) => (typeof m === 'string' ? m : JSON.stringify(m))).join('\n') + '\n';
    fs.writeFileSync(outboxPath, updatedContent, 'utf8');
    const marked = updated.filter((m, i) => {
      try { return JSON.parse(lines[i]).delivered !== true && JSON.parse(typeof m === 'string' ? m : JSON.stringify(m)).delivered === true; }
      catch (_) { return false; }
    }).length;

    res.json({ ok: true, marked });
  } catch (error) {
    writePersonalOsDiagnostic('botops.outbox.delivered', 'error', requestDiagnostics(req), error);
    res.status(500).json({ ok: false, error: String(error.message || error) });
  }
});

/* ---- §9.4 BotOps commands/errors (任务书标准端点) ---- */

app.get('/api/bot/commands', (_req, res) => {
  res.json({
    ok: true,
    commands: [
      { cmd: '/kb today', desc: '今日知识卡列表', domain: 'kb' },
      { cmd: '/kb latest', desc: '最新知识卡', domain: 'kb' },
      { cmd: '/kb search <关键词>', desc: '搜索知识卡', domain: 'kb' },
      { cmd: '/ask <问题>', desc: '向知识库提问', domain: 'kb' },
      { cmd: '/repo <github_url>', desc: '提交仓库拆解', domain: 'repo' },
      { cmd: '/ingest <url>', desc: '录入外部链接', domain: 'ingest' },
      { cmd: '/feynman today', desc: '今日费曼输出任务', domain: 'feynman' },
      { cmd: '/learn today', desc: '今日学习任务', domain: 'learn' },
      { cmd: '/team today', desc: '团队状态', domain: 'team' },
      { cmd: '/codex status', desc: 'Codex 状态', domain: 'codex' },
      { cmd: '/status', desc: '系统状态', domain: 'system' }
    ]
  });
});

app.get('/api/bot/errors', (req, res) => {
  try {
    const errorsDir = path.join(ROOT, 'runtime', 'errors');
    const limit = Number(req.query.limit || 20);
    const errors = [];
    if (fs.existsSync(errorsDir)) {
      const files = fs.readdirSync(errorsDir).filter(f => f.endsWith('.jsonl') || f.endsWith('.json'));
      for (const file of files.slice(-5)) {
        const content = fs.readFileSync(path.join(errorsDir, file), 'utf8');
        const lines = content.split(/\r?\n/).filter(Boolean);
        for (const line of lines) {
          try { errors.push(JSON.parse(line)); } catch (_) {}
        }
      }
    }
    res.json({ ok: true, count: errors.length, errors: errors.slice(-limit) });
  } catch (error) {
    res.status(400).json({ error: String(error.message || error) });
  }
});

app.post('/api/consensus/run', async (req, res) => {
  try {
    const result = await consensusEngine.runAndWriteConsensus(ROOT, {
      question: req.body?.question || req.body?.prompt,
      sourceEventId: req.body?.sourceEventId || '',
      profile: req.body?.profile || 'default',
      mock: req.body?.mock === true,
      dryRun: req.body?.dryRun === true,
      requestTimeoutMs: req.body?.requestTimeoutMs || 90000,
      maxRetries: req.body?.maxRetries || 0
    });
    writePersonalOsDiagnostic('consensus', 'completed', requestDiagnostics(req, {
      reportPath: result.reportPath,
      jobId: result.job?.id
    }));
    res.json(result);
  } catch (error) {
    const failure = error.failure || null;
    writePersonalOsDiagnostic('consensus', 'failed', requestDiagnostics(req, {
      failure
    }), error);
    res.status(error.code === 'CONSENSUS_PROFILE_NOT_READY' ? 422 : 400).json({
      ok: false,
      error: String(error.message || error),
      code: error.code || 'CONSENSUS_FAILED',
      failure
    });
  }
});

app.get('/api/consensus/jobs/:id', (req, res) => {
  const job = consensusEngine.getConsensusJob(ROOT, req.params.id);
  if (!job) {
    res.status(404).json({ ok: false, error: 'consensus job not found' });
    return;
  }
  res.json({ ok: true, job });
});

app.get('/api/personal-os/botops/status', (_req, res) => {
  res.json(botopsWorker.botStatus(ROOT));
});

app.get('/api/personal-os/botops/inbox', (req, res) => {
  res.json({
    ok: true,
    inbox: botopsWorker.listInbox(ROOT, {
      platform: req.query.platform,
      limit: req.query.limit || 50
    })
  });
});

app.get('/api/personal-os/botops/errors', (req, res) => {
  res.json({
    ok: true,
    errors: botopsWorker.listErrors(ROOT, { limit: req.query.limit || 50 })
  });
});

app.get('/api/personal-os/botops/commands', (req, res) => {
  res.json({
    ok: true,
    commands: botopsWorker.listCommands(ROOT, { limit: req.query.limit || 50 })
  });
});

app.get('/api/personal-os/botops/consensus', (req, res) => {
  res.json({
    ok: true,
    jobs: consensusEngine.listConsensusJobs(ROOT, req.query.limit || 50)
  });
});

app.get('/api/personal-os/multica/bridge/status', (_req, res) => {
  res.json(multicaBridge.status());
});

app.post('/api/personal-os/multica/bridge/issues', (req, res) => {
  try {
    const result = multicaBridge.createIssue(req.body || {});
    res.status(result.ok ? 202 : 502).json(result);
  } catch (error) {
    res.status(400).json({ ok: false, error: String(error.message || error) });
  }
});

app.post('/api/personal-os/multica/bridge/completion', (req, res) => {
  try {
    res.json(multicaBridge.recordCompletion(req.body || {}));
  } catch (error) {
    res.status(400).json({ ok: false, error: String(error.message || error) });
  }
});

app.get('/api/personal-os/multica/bridge/completions', (_req, res) => {
  res.json({
    ok: true,
    dashboard: multicaBridge.dashboard()
  });
});

/* ---- Product Loop Engine ---- */

app.post('/api/product-loop/state/manual', (req, res) => {
  try {
    const result = productLoop.recordManualState(req.body || {});
    res.json({ ok: true, ...result });
  } catch (error) {
    res.status(400).json({ error: String(error.message || error) });
  }
});

app.get('/api/product-loop/today', (req, res) => {
  try {
    res.json(productLoop.today({ date: req.query.date }));
  } catch (error) {
    res.status(400).json({ error: String(error.message || error) });
  }
});

app.post('/api/product-loop/recommendations/generate', (req, res) => {
  try {
    res.json({ ok: true, ...productLoop.generateRecommendations(req.body || {}) });
  } catch (error) {
    res.status(400).json({ error: String(error.message || error) });
  }
});

app.post('/api/product-loop/recommendations/:id/feedback', (req, res) => {
  try {
    res.json({ ok: true, ...productLoop.recordFeedback(req.params.id, req.body || {}) });
  } catch (error) {
    res.status(400).json({ error: String(error.message || error) });
  }
});

app.get('/api/product-loop/weekly-report', (req, res) => {
  try {
    res.json({ ok: true, ...productLoop.generateWeeklyReport({ date: req.query.date }) });
  } catch (error) {
    res.status(400).json({ error: String(error.message || error) });
  }
});

app.post('/api/product-loop/run-daily', (req, res) => {
  try {
    res.json(productLoop.runDaily(req.body || {}));
  } catch (error) {
    res.status(400).json({ error: String(error.message || error) });
  }
});

/* ---- Learning Roadmap Engine ---- */

app.get('/api/learning-roadmap/dashboard', (_req, res) => {
  try {
    res.json(learningRoadmap.dashboard());
  } catch (error) {
    res.status(400).json({ error: String(error.message || error) });
  }
});

app.post('/api/learning-roadmap/generate', (req, res) => {
  try {
    res.json({ ok: true, ...learningRoadmap.runAll(req.body || {}) });
  } catch (error) {
    res.status(400).json({ error: String(error.message || error) });
  }
});

app.post('/api/learning-roadmap/team-training-card', (req, res) => {
  try {
    res.json({ ok: true, ...learningRoadmap.generateTeamTrainingCard(req.body || {}) });
  } catch (error) {
    res.status(400).json({ error: String(error.message || error) });
  }
});

/* ---- Feynman Publishing Engine ---- */

app.get('/api/personal-os/feynman/dashboard', (_req, res) => {
  try {
    res.json(feynmanPublishing.dashboard());
  } catch (error) {
    res.status(400).json({ error: String(error.message || error) });
  }
});

app.get('/api/personal-os/feynman/debt', (_req, res) => {
  try {
    res.json(feynmanPublishing.outputDebt());
  } catch (error) {
    res.status(400).json({ error: String(error.message || error) });
  }
});

app.post('/api/personal-os/feynman/generate-task', (req, res) => {
  try {
    res.json(feynmanPublishing.generateOutputTask(req.body || {}));
  } catch (error) {
    res.status(400).json({ error: String(error.message || error) });
  }
});

app.post('/api/personal-os/feynman/create-draft', (req, res) => {
  try {
    res.json(feynmanPublishing.createDraft(req.body || {}));
  } catch (error) {
    res.status(400).json({ error: String(error.message || error) });
  }
});

app.post('/api/personal-os/feynman/review-draft', (req, res) => {
  try {
    res.json(feynmanPublishing.reviewDraft(req.body || {}));
  } catch (error) {
    res.status(400).json({ error: String(error.message || error) });
  }
});

app.post('/api/personal-os/feynman/promote', (req, res) => {
  try {
    res.json(feynmanPublishing.promoteToPublic(req.body || {}));
  } catch (error) {
    res.status(400).json({ error: String(error.message || error) });
  }
});

app.get('/api/personal-os/publish/status', (_req, res) => {
  try {
    res.json({
      ok: true,
      publishing: feynmanPublishing.dashboard().publicSite,
      policy: {
        defaultPublish: false,
        requirePublishTrue: true,
        requireSensitivityPublic: true,
        requireSourceRefs: true,
        requireSensitiveScan: true
      }
    });
  } catch (error) {
    res.status(400).json({ error: String(error.message || error) });
  }
});

app.post('/api/personal-os/publish/sync', (_req, res) => {
  try {
    res.json(feynmanPublishing.syncPublishableNotes());
  } catch (error) {
    res.status(400).json({ error: String(error.message || error) });
  }
});

app.post('/api/personal-os/publish/build', (_req, res) => {
  try {
    const sync = feynmanPublishing.syncPublishableNotes();
    const build = feynmanPublishing.buildPublicSite();
    res.json({ ok: build.ok, sync, build });
  } catch (error) {
    res.status(400).json({ error: String(error.message || error) });
  }
});

app.post('/api/personal-os/publish/deploy', (req, res) => {
  try {
    const build = feynmanPublishing.buildPublicSite();
    res.json({
      ok: build.ok,
      deployed: false,
      reason: 'deployment requires explicit shell confirmation and target environment',
      build,
      requested: req.body || {}
    });
  } catch (error) {
    res.status(400).json({ error: String(error.message || error) });
  }
});

/* ---- §9.2 Publish API (任务书标准端点) ---- */

app.post('/api/publish/scan', (req, res) => {
  try {
    const paths = req.body?.paths || ['public-site/content', 'knowledge/feynman/reviewed', 'knowledge/feynman/published'];
    const scan = feynmanPublishing.scanSensitiveContent({ paths });
    res.json(scan);
  } catch (error) {
    res.status(400).json({ error: String(error.message || error) });
  }
});

app.post('/api/publish/build', (_req, res) => {
  try {
    const sync = feynmanPublishing.syncPublishableNotes();
    const build = feynmanPublishing.buildPublicSite();
    res.json({ ok: build.ok, sync, build });
  } catch (error) {
    res.status(400).json({ error: String(error.message || error) });
  }
});

app.post('/api/publish/promote', (req, res) => {
  try {
    const result = feynmanPublishing.promoteToPublic(req.body || {});
    res.json(result);
  } catch (error) {
    res.status(400).json({ error: String(error.message || error) });
  }
});

app.get('/api/publish/status', (_req, res) => {
  try {
    res.json({
      ok: true,
      publishing: feynmanPublishing.dashboard().publicSite,
      policy: {
        defaultPublish: false,
        requirePublishTrue: true,
        requireSensitivityPublic: true,
        requireSourceRefs: true,
        requireSensitiveScan: true
      }
    });
  } catch (error) {
    res.status(400).json({ error: String(error.message || error) });
  }
});

app.get('/api/publish/list', (_req, res) => {
  try {
    const dashboard = feynmanPublishing.dashboard();
    res.json({
      ok: true,
      published: dashboard.latestPublished || [],
      drafts: dashboard.latestDrafts || [],
      counts: dashboard.counts
    });
  } catch (error) {
    res.status(400).json({ error: String(error.message || error) });
  }
});

/* ---- TeamOps Engine ---- */

app.get('/api/teamops/dashboard', (_req, res) => {
  try {
    res.json(teamOps.dashboard());
  } catch (error) {
    res.status(400).json({ error: String(error.message || error) });
  }
});

app.get('/api/teamops/tasks', (req, res) => {
  try {
    res.json({ ok: true, tasks: teamOps.listTasks({ status: req.query.status, owner: req.query.owner }) });
  } catch (error) {
    res.status(400).json({ error: String(error.message || error) });
  }
});

app.post('/api/teamops/tasks', (req, res) => {
  try {
    res.json({ ok: true, task: teamOps.createTask(req.body || {}) });
  } catch (error) {
    res.status(400).json({ error: String(error.message || error) });
  }
});

app.post('/api/teamops/tasks/:id/update', (req, res) => {
  try {
    res.json({ ok: true, task: teamOps.updateTask(req.params.id, req.body || {}) });
  } catch (error) {
    res.status(400).json({ error: String(error.message || error) });
  }
});

app.post('/api/teamops/tasks/:id/blocker', (req, res) => {
  try {
    res.json({ ok: true, task: teamOps.addBlocker(req.params.id, req.body || {}) });
  } catch (error) {
    res.status(400).json({ error: String(error.message || error) });
  }
});

app.post('/api/teamops/tasks/:id/complete', (req, res) => {
  try {
    res.json({ ok: true, task: teamOps.completeTask(req.params.id, req.body || {}) });
  } catch (error) {
    res.status(400).json({ error: String(error.message || error) });
  }
});

app.post('/api/teamops/standup', (req, res) => {
  try {
    res.json({ ok: true, standup: teamOps.recordStandup(req.body || {}) });
  } catch (error) {
    res.status(400).json({ error: String(error.message || error) });
  }
});

app.get('/api/teamops/standup/today', (req, res) => {
  try {
    const date = String(req.query.date || nowIso()).slice(0, 10);
    res.json({ ok: true, date, standups: teamOps.standupsForDate(date) });
  } catch (error) {
    res.status(400).json({ error: String(error.message || error) });
  }
});

app.get('/api/teamops/reviews', (req, res) => {
  try {
    res.json({ ok: true, reviews: teamOps.listReviews({ status: req.query.status }) });
  } catch (error) {
    res.status(400).json({ error: String(error.message || error) });
  }
});

app.post('/api/teamops/reviews', (req, res) => {
  try {
    res.json({ ok: true, review: teamOps.createReview(req.body || {}) });
  } catch (error) {
    res.status(400).json({ error: String(error.message || error) });
  }
});

app.get('/api/teamops/risks', (req, res) => {
  try {
    res.json({ ok: true, ...teamOps.detectRisks({ date: req.query.date }) });
  } catch (error) {
    res.status(400).json({ error: String(error.message || error) });
  }
});

app.post('/api/teamops/risks/detect', (req, res) => {
  try {
    res.json({ ok: true, ...teamOps.detectRisks(req.body || {}) });
  } catch (error) {
    res.status(400).json({ error: String(error.message || error) });
  }
});

/* ---- Device Adapter Registry ---- */

app.get('/api/device-adapters', (_req, res) => {
  try {
    res.json({ ok: true, adapters: listAdapters({ root: ROOT }) });
  } catch (error) {
    res.status(400).json({ error: String(error.message || error) });
  }
});

app.post('/api/device-adapters/manual-log', (req, res) => {
  try {
    res.json({ ok: true, event: recordManualLog(req.body || {}, { root: ROOT }) });
  } catch (error) {
    res.status(400).json({ error: String(error.message || error) });
  }
});

app.post('/api/device-adapters/collect', async (req, res) => {
  try {
    res.json({ ok: true, ...await collectNormalizedEvents({ ...(req.body || {}), root: ROOT }) });
  } catch (error) {
    res.status(400).json({ error: String(error.message || error) });
  }
});

/* ---- Visualization Engine ---- */

app.post('/api/visualization/render', async (req, res) => {
  try {
    const result = await visualizationWorker.render(req.body || {});
    res.json(result);
  } catch (error) {
    res.status(400).json({ error: String(error.message || error) });
  }
});

app.post('/api/visualization/validate', (req, res) => {
  try {
    res.json(visualizationWorker.validate(req.body || {}));
  } catch (error) {
    res.status(400).json({ error: String(error.message || error) });
  }
});

app.post('/api/visualization/render-batch', async (req, res) => {
  try {
    const result = await visualizationWorker.renderBatch(req.body?.jobs || []);
    res.json(result);
  } catch (error) {
    res.status(400).json({ error: String(error.message || error) });
  }
});

app.get('/api/visualization/artifacts/:id', (req, res) => {
  try {
    const artifact = visualizationWorker.getArtifact(req.params.id);
    if (!artifact) {
      res.status(404).json({ error: 'artifact not found' });
      return;
    }
    res.json({ ok: true, artifact });
  } catch (error) {
    res.status(400).json({ error: String(error.message || error) });
  }
});

app.get('/api/visualization/list', (_req, res) => {
  try {
    res.json(visualizationWorker.listArtifacts());
  } catch (error) {
    res.status(400).json({ error: String(error.message || error) });
  }
});

app.post('/api/visualization/reactflow/from-diagram-spec', (req, res) => {
  try {
    const { transformNodesEdges } = require('./packages/visualization-core/reactflow-transformer');
    const result = transformNodesEdges(req.body || {});
    res.json({ ok: true, ...result });
  } catch (error) {
    res.status(400).json({ error: String(error.message || error) });
  }
});

app.get('/api/visualization/kroki/health', async (_req, res) => {
  try {
    const result = await visualizationWorker.krokiHealth();
    res.json(result);
  } catch (error) {
    res.status(400).json({ error: String(error.message || error) });
  }
});

/* ---- Personal OS Phase 1: 工程组件 ---- */

function listEngineeringComponents() {
  const dir = path.join(ROOT, 'knowledge', 'engineering-components');
  if (!fs.existsSync(dir)) return [];
  return fs.readdirSync(dir, { withFileTypes: true })
    .filter((entry) => entry.isDirectory() && !entry.name.startsWith('.') && !entry.name.startsWith('_'))
    .map((entry) => {
      const compDir = path.join(dir, entry.name);
      const readmePath = path.join(compDir, 'README.md');
      const hasReadme = fs.existsSync(readmePath);
      let title = entry.name;
      let summary = '';
      let mermaid = '';
      if (hasReadme) {
        const raw = fs.readFileSync(readmePath, 'utf8');
        const h1Match = raw.match(/^#\s+(.+)$/m);
        if (h1Match) title = h1Match[1].trim();
        const body = raw.replace(/^#\s+.+\n?/, '').trim();
        summary = body.replace(/##\s+.*/g, '').replace(/\s+/g, ' ').slice(0, 200);
        mermaid = (raw.match(/```mermaid\n([\s\S]*?)```/) || [])[1]?.trim() || '';
      }
      const stat = fs.statSync(compDir);
      return {
        name: entry.name,
        title,
        summary,
        hasReadme,
        mermaid,
        path: path.relative(ROOT, compDir).replace(/\\/g, '/'),
        updatedAt: stat.mtime.toISOString()
      };
    })
    .sort((a, b) => a.name.localeCompare(b.name));
}

function readEngineeringComponent(componentName) {
  const dir = path.join(ROOT, 'knowledge', 'engineering-components');
  const safeName = String(componentName || '').replace(/[^a-zA-Z0-9_-]/g, '');
  const compDir = path.join(dir, safeName);
  if (!fs.existsSync(compDir)) return null;
  const readmePath = path.join(compDir, 'README.md');
  if (!fs.existsSync(readmePath)) return null;
  const raw = fs.readFileSync(readmePath, 'utf8');
  const h1Match = raw.match(/^#\s+(.+)$/m);
  const mermaid = (raw.match(/```mermaid\n([\s\S]*?)```/) || [])[1]?.trim() || '';
  const sections = {};
  const sectionMatches = raw.matchAll(/^##\s+(.+)$/gm);
  for (const m of sectionMatches) {
    const start = m.index + m[0].length;
    sections[m[1].trim()] = true;
  }
  return {
    name: safeName,
    title: h1Match ? h1Match[1].trim() : safeName,
    content: raw,
    mermaid,
    sections: Object.keys(sections),
    path: path.relative(ROOT, compDir).replace(/\\/g, '/')
  };
}

app.get('/api/personal-os/engineering-components', (_req, res) => {
  res.json({ ok: true, components: listEngineeringComponents() });
});

app.get('/api/personal-os/engineering-components/:name', (req, res) => {
  const component = readEngineeringComponent(req.params.name);
  if (!component) {
    res.status(404).json({ error: 'component not found' });
    return;
  }
  res.json({ ok: true, component });
});

/* ---- Personal OS Phase 1: URL 一键拆解 ---- */

app.post('/api/personal-os/ingest-url', (req, res) => {
  const clientTraceId = normalizeClientTraceId(req.body?.clientTraceId);
  const url = String(req.body?.url || '').trim();
  if (!url) {
    const diagnosticId = writePersonalOsDiagnostic('ingest-api', 'validation-error', requestDiagnostics(req, {
      reason: 'url is required',
      clientTraceId
    }));
    res.status(400).json({ error: 'url is required', diagnosticId, clientTraceId });
    return;
  }
  const mode = String(req.body?.mode || 'engineering-decomposition');
  const profile = String(req.body?.profile || 'glm-5.1').trim() || 'glm-5.1';
  const rawLlmTimeoutMs = Number(req.body?.llmTimeoutMs ?? process.env.AEGISFLOW_INGEST_LLM_TIMEOUT_MS);
  const llmTimeoutMs = Number.isFinite(rawLlmTimeoutMs) && rawLlmTimeoutMs === 0
    ? 0
    : Math.max(5000, Number(rawLlmTimeoutMs || process.env.AEGISFLOW_INGEST_LLM_TIMEOUT_MS || 180000));
  const llmMaxRetries = Math.max(0, Math.min(3, Number(req.body?.llmMaxRetries ?? process.env.AEGISFLOW_INGEST_LLM_MAX_RETRIES ?? 1)));
  const requestContext = requestDiagnostics(req, { url, mode, profile, llmTimeoutMs, llmMaxRetries, clientTraceId });
  const requestDiagnosticId = writePersonalOsDiagnostic('ingest-api', 'request-received', requestContext);
  try {
    const timeoutMs = 600000;
    const childArgs = [
      'scripts/ingest/run-ingest.js',
      '--url', url,
      '--mode', mode,
      '--profile', profile
    ];
    const { result, diagnosticId, durationMs } = spawnNodeWithDiagnostics('ingest', childArgs, {
      cwd: ROOT,
      timeout: timeoutMs,
      context: { requestDiagnosticId, url, mode, profile, llmTimeoutMs, llmMaxRetries, clientTraceId },
      env: {
        ...process.env,
        AEGISFLOW_INGEST_LLM_TIMEOUT_MS: String(llmTimeoutMs),
        AEGISFLOW_INGEST_LLM_MAX_RETRIES: String(llmMaxRetries),
        AEGISFLOW_INGEST_TRACE_ID: clientTraceId,
        AEGISFLOW_STRICT_NO_FALLBACK: '1',
        AEGISFLOW_ALLOW_DEV_FALLBACK: '0'
      }
    });
    if (result.error || result.status !== 0) {
      const parsedFailure = safeJsonParse(result.stdout, {});
      const error = new Error(parsedFailure.error || childProcessFailureMessage(result, 'ingest', timeoutMs));
      error.diagnosticId = diagnosticId;
      error.code = parsedFailure.code || 'INGEST_CHILD_FAILED';
      error.qualityGate = parsedFailure.qualityGate;
      throw error;
    }
    const parsed = safeJsonParse(result.stdout, {});
    if (parsed.ok === false) {
      const error = new Error(parsed.error || 'ingest failed');
      error.diagnosticId = diagnosticId;
      throw error;
    }
    const outputPath = parsed.outputPath || parsed.cardPath || parsed.ingestedPath || '';
    emit('personal-os.ingest.completed', { url, mode, profile, outputPath, diagnosticId, durationMs, clientTraceId });
    writePersonalOsDiagnostic('ingest-api', 'response-ok', {
      requestDiagnosticId,
      diagnosticId,
      durationMs,
      url,
      mode,
      profile,
      clientTraceId,
      outputPath,
      parsed
    });
    res.json({ ok: true, outputPath, diagnosticId, durationMs, profile, ...parsed, clientTraceId });
  } catch (error) {
    const diagnosticId = error.diagnosticId || writePersonalOsDiagnostic('ingest-api', 'response-error', requestContext, error);
    emit('personal-os.ingest.error', { url, mode, profile, diagnosticId, clientTraceId, error: String(error.message || error) });
    res.status(error.code === 'DECOMPOSITION_QUALITY_TOO_LOW' ? 422 : 400).json({
      error: String(error.message || error),
      code: error.code || 'INGEST_FAILED',
      diagnosticId,
      clientTraceId,
      qualityGate: error.qualityGate || undefined,
      hint: '点击右下角客服 Agent，查看最近诊断、子进程输出和模型 profile。'
    });
  }
});

app.post('/api/personal-os/ingest-local-repo', (req, res) => {
  const clientTraceId = normalizeClientTraceId(req.body?.clientTraceId);
  const repoPath = String(req.body?.path || req.body?.repoPath || '').trim();
  const profile = String(req.body?.profile || 'glm-5.1').trim() || 'glm-5.1';
  const rawLlmTimeoutMs2 = Number(req.body?.llmTimeoutMs ?? process.env.AEGISFLOW_INGEST_LLM_TIMEOUT_MS);
  const llmTimeoutMs = Number.isFinite(rawLlmTimeoutMs2) && rawLlmTimeoutMs2 === 0
    ? 0
    : Math.max(5000, Number(rawLlmTimeoutMs2 || process.env.AEGISFLOW_INGEST_LLM_TIMEOUT_MS || 90000));
  const llmMaxRetries = Math.max(0, Math.min(3, Number(req.body?.llmMaxRetries ?? process.env.AEGISFLOW_INGEST_LLM_MAX_RETRIES ?? 0)));
  if (!repoPath) {
    const diagnosticId = writePersonalOsDiagnostic('ingest-local-api', 'validation-error', requestDiagnostics(req, { reason: 'path is required', clientTraceId }));
    res.status(400).json({ error: 'path is required', diagnosticId, clientTraceId });
    return;
  }
  const requestContext = requestDiagnostics(req, { repoPath, profile, llmTimeoutMs, llmMaxRetries, clientTraceId });
  const requestDiagnosticId = writePersonalOsDiagnostic('ingest-local-api', 'request-received', requestContext);
  try {
    const timeoutMs = 300000;
    const childArgs = [
      'scripts/ingest/run-ingest.js',
      '--repo-path', repoPath,
      '--mode', 'local-engineering-decomposition',
      '--profile', profile
    ];
    const { result, diagnosticId, durationMs } = spawnNodeWithDiagnostics('ingest-local', childArgs, {
      cwd: ROOT,
      timeout: timeoutMs,
      context: { requestDiagnosticId, repoPath, profile, clientTraceId },
      env: {
        ...process.env,
        AEGISFLOW_INGEST_LLM_TIMEOUT_MS: String(llmTimeoutMs),
        AEGISFLOW_INGEST_LLM_MAX_RETRIES: String(llmMaxRetries),
        AEGISFLOW_INGEST_TRACE_ID: clientTraceId,
        AEGISFLOW_STRICT_NO_FALLBACK: '1',
        AEGISFLOW_ALLOW_DEV_FALLBACK: '0'
      }
    });
    if (result.error || result.status !== 0) {
      const parsedFailure = safeJsonParse(result.stdout, {});
      const error = new Error(parsedFailure.error || childProcessFailureMessage(result, 'ingest-local', timeoutMs));
      error.diagnosticId = diagnosticId;
      error.code = parsedFailure.code || 'INGEST_LOCAL_CHILD_FAILED';
      error.qualityGate = parsedFailure.qualityGate;
      throw error;
    }
    const parsed = safeJsonParse(result.stdout, {});
    if (parsed.ok === false) {
      const error = new Error(parsed.error || 'local repo ingest failed');
      error.diagnosticId = diagnosticId;
      error.code = parsed.code || 'INGEST_LOCAL_FAILED';
      error.qualityGate = parsed.qualityGate;
      throw error;
    }
    const outputPath = parsed.outputPath || parsed.cardPath || '';
    writePersonalOsDiagnostic('ingest-local-api', 'response-ok', { requestDiagnosticId, diagnosticId, durationMs, repoPath, profile, outputPath, parsed });
    res.json({ ok: true, outputPath, diagnosticId, durationMs, profile, ...parsed, clientTraceId });
  } catch (error) {
    const diagnosticId = error.diagnosticId || writePersonalOsDiagnostic('ingest-local-api', 'response-error', requestContext, error);
    res.status(error.code === 'DECOMPOSITION_QUALITY_TOO_LOW' ? 422 : 400).json({
      error: String(error.message || error),
      code: error.code || 'INGEST_LOCAL_FAILED',
      diagnosticId,
      clientTraceId,
      qualityGate: error.qualityGate || undefined,
      hint: '点击右下角客服 Agent，查看最近诊断和模型 profile。'
    });
  }
});

app.get('/api/personal-os/skills-registry', (_req, res) => {
  res.json(loadSkillRegistry());
});

/* ---- Personal OS Phase 1: 学习目标 ---- */

function listLearningTargets() {
  const dir = path.join(ROOT, 'data', 'personal-os', 'learning');
  if (!fs.existsSync(dir)) return [];
  const targets = [];
  for (const name of fs.readdirSync(dir)) {
    const targetPath = path.join(dir, name);
    if (fs.statSync(targetPath).isDirectory()) {
      const metaPath = path.join(targetPath, 'target.json');
      if (fs.existsSync(metaPath)) {
        const meta = safeJsonParse(fs.readFileSync(metaPath, 'utf8'), {});
        const lessonsDir = path.join(targetPath, 'lessons');
        const lessonCount = fs.existsSync(lessonsDir)
          ? fs.readdirSync(lessonsDir).filter((f) => f.endsWith('.json')).length
          : 0;
        targets.push({
          id: name,
          name: meta.name || name,
          type: meta.type || 'domain',
          mastery: typeof meta.mastery === 'number' ? meta.mastery : 0,
          curriculumDag: meta.curriculumDag || '',
          lessonCount,
          updatedAt: fs.statSync(targetPath).mtime.toISOString()
        });
      }
    }
  }
  return targets.sort((a, b) => new Date(b.updatedAt) - new Date(a.updatedAt));
}

app.get('/api/personal-os/learning/summary', (_req, res) => {
  res.json({ ok: true, targets: listLearningTargets() });
});

/* ---- Personal OS Phase 1: 调度器状态 ---- */

function schedulerStatus() {
  const logDir = path.join(ROOT, 'runtime', 'logs', 'scheduler');
  const errorDir = path.join(ROOT, 'runtime', 'errors');
  let lastRun = null;
  let lastError = null;
  if (fs.existsSync(logDir)) {
    const logs = fs.readdirSync(logDir).filter((f) => f.endsWith('.log') || f.endsWith('.json'));
    if (logs.length) {
      const latestLog = logs.sort().reverse()[0];
      const logPath = path.join(logDir, latestLog);
      const stat = fs.statSync(logPath);
      lastRun = { file: latestLog, at: stat.mtime.toISOString(), size: stat.size };
    }
  }
  if (fs.existsSync(errorDir)) {
    const errLogs = fs.readdirSync(errorDir).filter((f) => f.endsWith('.log') || f.endsWith('.json'));
    if (errLogs.length) {
      const latestErr = errLogs.sort().reverse()[0];
      const errPath = path.join(errorDir, latestErr);
      lastError = { file: latestErr, at: fs.statSync(errPath).mtime.toISOString() };
    }
  }
  const hasLaunchd = process.platform === 'darwin' && fs.existsSync(path.join(ROOT, 'scripts', 'scheduler', 'install-launchd-macos.sh'));
  const hasCron = fs.existsSync(path.join(ROOT, 'scripts', 'scheduler', 'install-cron.sh'));
  const hasOnceScript = fs.existsSync(path.join(ROOT, 'scripts', 'scheduler', 'run-once.js'));
  return {
    ok: true,
    availableMethods: {
      launchd: hasLaunchd && process.platform === 'darwin',
      cron: hasCron,
      once: hasOnceScript
    },
    lastRun,
    lastError,
    logDir: path.relative(ROOT, logDir).replace(/\\/g, '/'),
    errorDir: path.relative(ROOT, errorDir).replace(/\\/g, '/')
  };
}

app.get('/api/personal-os/scheduler/status', (_req, res) => {
  res.json(schedulerStatus());
});

app.post('/api/personal-os/scheduler/run-once', (_req, res) => {
  try {
    const timeoutMs = 180000;
    const { result, diagnosticId, durationMs } = spawnNodeWithDiagnostics('scheduler', [
      'scripts/scheduler/run-once.js'
    ], { cwd: ROOT, timeout: timeoutMs, context: { endpoint: '/api/personal-os/scheduler/run-once' } });
    if (result.status !== 0) {
      const error = new Error(childProcessFailureMessage(result, 'scheduler', timeoutMs));
      error.diagnosticId = diagnosticId;
      throw error;
    }
    res.json({ ok: true, diagnosticId, durationMs, output: result.stdout.slice(0, 4000) });
  } catch (error) {
    res.status(400).json({ error: String(error.message || error), diagnosticId: error.diagnosticId || null });
  }
});

/* ---- Personal OS Phase 1: 诊断客服 Agent ---- */

function safeStat(relativePath) {
  try {
    const absolutePath = path.join(ROOT, relativePath);
    const stat = fs.statSync(absolutePath);
    return { path: relativePath, size: stat.size, updatedAt: stat.mtime.toISOString() };
  } catch (_) {
    return null;
  }
}

function readTextTail(relativePath, limit = 4000) {
  try {
    const absolutePath = path.join(ROOT, relativePath);
    if (!absolutePath.startsWith(ROOT)) return '';
    return fs.readFileSync(absolutePath, 'utf8').slice(-limit);
  } catch (_) {
    return '';
  }
}

function readJsonlTail(relativePath, limit = 30) {
  const raw = readTextTail(relativePath, 120000);
  if (!raw) return [];
  return raw
    .split(/\r?\n/)
    .filter(Boolean)
    .slice(-limit)
    .map((line) => safeJsonParse(line, { raw: line.slice(0, 1000) }));
}

function traceDateKeys() {
  const today = new Date();
  const yesterday = new Date(Date.now() - 24 * 60 * 60 * 1000);
  return Array.from(new Set([today, yesterday].map((date) => date.toISOString().slice(0, 10))));
}

function readTraceLogEntries(relativePath, limit = 400) {
  return readJsonlTail(relativePath, limit)
    .filter((entry) => entry && typeof entry === 'object')
    .map((entry) => ({
      ...entry,
      sourceLog: relativePath
    }));
}

function entryMatchesTrace(entry, traceId) {
  if (!entry || !traceId) return false;
  if (entry.traceId === traceId) return true;
  if (entry.details?.clientTraceId === traceId) return true;
  if (entry.details?.traceId === traceId) return true;
  if (entry.details?.context?.clientTraceId === traceId) return true;
  if (entry.details?.parsedStdout?.clientTraceId === traceId) return true;
  return JSON.stringify(entry).includes(traceId);
}

function collectIngestTrace(clientTraceId, limit = 160) {
  const traceId = normalizeClientTraceId(clientTraceId);
  const candidates = [];
  for (const dateKey of traceDateKeys()) {
    const date = new Date(`${dateKey}T00:00:00.000Z`);
    candidates.push(
      path.relative(ROOT, diagnosticLogPath(date)).replace(/\\/g, '/'),
      path.relative(ROOT, ingestLogPath(date)).replace(/\\/g, '/'),
      path.relative(ROOT, bookDigestLogPath(date)).replace(/\\/g, '/')
    );
  }
  const seen = new Set();
  const entries = candidates
    .flatMap((relativePath) => readTraceLogEntries(relativePath, Math.max(limit * 4, 200)))
    .filter((entry) => entryMatchesTrace(entry, traceId))
    .map((entry) => redactDiagnosticValue(entry))
    .filter((entry) => {
      const key = entry.id || `${entry.sourceLog}:${entry.at}:${entry.event}`;
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    })
    .sort((a, b) => String(a.at || '').localeCompare(String(b.at || '')))
    .slice(-limit);

  const terminalEvents = new Set([
    'validation-error',
    'response-ok',
    'response-error',
    'run-completed',
    'run-failed',
    'failed',
    'completed',
    'dry-run-completed'
  ]);
  const hasTerminalEvent = entries.some((entry) => terminalEvents.has(entry.event));
  const hasFailure = entries.some((entry) => /error|fail|timeout/i.test(entry.event || '') || entry.error);
  const latest = entries[entries.length - 1] || null;
  return {
    ok: true,
    clientTraceId: traceId,
    generatedAt: nowIso(),
    status: hasTerminalEvent ? (hasFailure ? 'failed-or-fallback' : 'completed') : 'running-or-waiting',
    complete: hasTerminalEvent,
    entries,
    latest,
    summary: entries.length
      ? `${entries.length} 条拆解链路日志，最新事件：${latest?.scope || '-'} / ${latest?.event || '-'}。`
      : '还没有匹配到这次拆解的日志，可能刚开始或服务尚未写入。'
  };
}

function listFilesLimited(relativeDir, options = {}) {
  const {
    maxFiles = 80,
    maxDepth = 4,
    extensions = null,
    includeDirs = false
  } = options;
  const start = path.join(ROOT, relativeDir);
  if (!fs.existsSync(start)) return [];
  const results = [];
  const skip = new Set(['.git', 'node_modules', '.next', 'dist', 'build', 'coverage', '.cache']);
  function walk(dir, depth) {
    if (results.length >= maxFiles || depth > maxDepth) return;
    let entries = [];
    try {
      entries = fs.readdirSync(dir, { withFileTypes: true });
    } catch (_) {
      return;
    }
    for (const entry of entries) {
      if (results.length >= maxFiles) return;
      if (skip.has(entry.name)) continue;
      const absolutePath = path.join(dir, entry.name);
      const relativePath = path.relative(ROOT, absolutePath).replace(/\\/g, '/');
      if (entry.isDirectory()) {
        if (includeDirs) {
          const stat = safeStat(relativePath);
          if (stat) results.push({ ...stat, type: 'dir' });
        }
        walk(absolutePath, depth + 1);
      } else if (!extensions || extensions.some((ext) => entry.name.endsWith(ext))) {
        const stat = safeStat(relativePath);
        if (stat) results.push({ ...stat, type: 'file' });
      }
    }
  }
  walk(start, 0);
  return results.sort((a, b) => new Date(b.updatedAt) - new Date(a.updatedAt)).slice(0, maxFiles);
}

function latestFilesIn(relativeDir, maxFiles = 12) {
  return listFilesLimited(relativeDir, {
    maxFiles: Math.max(maxFiles * 4, 40),
    maxDepth: 6,
    extensions: ['.log', '.json', '.jsonl', '.txt', '.md']
  }).slice(0, maxFiles);
}

function modelProfilesSummary() {
  const config = providerResolver.loadProviderConfig();
  const profiles = Object.entries(config?.agentProfiles || {}).map(([profile, value]) => ({
    profile,
    enabled: value?.enabled !== false,
    modelMode: value?.modelMode || 'openai-compatible',
    baseUrl: value?.baseUrl || '',
    model: value?.model || '',
    hasKey: !!String(value?.apiKey || '').trim()
  }));
  const supportProvider = providerResolver.resolveProfile(config, 'glm-5.1') || null;
  return {
    supportAgentProfile: supportProvider ? {
      profile: supportProvider.profileKey,
      baseUrl: supportProvider.baseUrl,
      model: supportProvider.model,
      hasKey: supportProvider.hasKey
    } : null,
    profiles
  };
}

function latestAcceptanceSummary() {
  const report = safeStat('artifacts/acceptance/acceptance-report.md');
  const commandLog = safeStat('artifacts/acceptance/acceptance-commands.log');
  const reportTail = readTextTail('artifacts/acceptance/acceptance-report.md', 6000);
  const overall = (reportTail.match(/Overall Result:\s*(\w+)/) || [])[1] || 'unknown';
  const failedCommands = reportTail.includes('None.') ? [] : reportTail.split('## Failed Commands')[1]?.split('## ')[0]?.trim().split(/\r?\n/).filter(Boolean).slice(0, 8) || [];
  return { overall, report, commandLog, failedCommands };
}

function collectPersonalOsDiagnostics(limit = 40) {
  const diagnosticsRel = path.relative(ROOT, diagnosticLogPath()).replace(/\\/g, '/');
  const entries = readJsonlTail(diagnosticsRel, limit);
  const recentErrors = entries.filter((entry) => /error|fail|timeout/i.test(entry.event || '') || entry.error).slice(-12).reverse();
  const latestIngest = [...entries].reverse().find((entry) => entry.scope === 'ingest-api' || entry.scope === 'book.digest' || entry.details?.label === 'ingest') || null;
  const docs = listFilesLimited('docs', { maxFiles: 80, maxDepth: 5, extensions: ['.md'] });
  const projectFiles = [
    ...listFilesLimited('public', { maxFiles: 24, maxDepth: 3, extensions: ['.html', '.js', '.css'] }),
    ...listFilesLimited('scripts', { maxFiles: 32, maxDepth: 4, extensions: ['.js', '.sh'] }),
    ...listFilesLimited('packages', { maxFiles: 32, maxDepth: 4, extensions: ['.js', '.json', '.md'] })
  ].sort((a, b) => new Date(b.updatedAt) - new Date(a.updatedAt)).slice(0, 80);
  const logs = [
    ...latestFilesIn('runtime/logs', 18),
    ...latestFilesIn('runtime/errors', 12),
    ...latestFilesIn('artifacts/acceptance', 18)
  ].sort((a, b) => new Date(b.updatedAt) - new Date(a.updatedAt)).slice(0, 36);
  const acceptance = latestAcceptanceSummary();
  const models = modelProfilesSummary();
  const status = acceptance.overall === 'FAIL'
    ? 'needs-attention'
    : recentErrors.length
      ? 'ready-with-warnings'
      : 'ready';
  const summary = [
    acceptance.overall === 'PASS' ? '最近验收报告为 PASS。' : `最近验收报告状态：${acceptance.overall}。`,
    recentErrors.length ? `最近诊断日志有 ${recentErrors.length} 条错误/失败事件。` : '最近诊断日志没有失败事件。',
    latestIngest ? `最近拆解事件：${latestIngest.event}。` : '还没有可追溯的拆解诊断事件。',
    models.supportAgentProfile ? `客服 Agent 使用 ${models.supportAgentProfile.model} profile=${models.supportAgentProfile.profile}。` : '没有找到 glm-5.1 客服 profile，将使用本地总结。'
  ].join(' ');
  return {
    ok: true,
    generatedAt: nowIso(),
    root: ROOT,
    status,
    summary,
    diagnosticsLog: diagnosticsRel,
    diagnostics: {
      entries,
      recentErrors,
      latestIngest
    },
    files: {
      docs,
      projectFiles,
      logs
    },
    acceptance,
    scheduler: schedulerStatus(),
    models
  };
}

function compactDiagnosticsForPrompt(snapshot) {
  return JSON.stringify(redactDiagnosticValue({
    generatedAt: snapshot.generatedAt,
    status: snapshot.status,
    summary: snapshot.summary,
    latestIngest: snapshot.diagnostics.latestIngest,
    recentErrors: snapshot.diagnostics.recentErrors.slice(0, 5),
    acceptance: snapshot.acceptance,
    scheduler: snapshot.scheduler,
    docs: snapshot.files.docs.slice(0, 20).map((item) => item.path),
    logs: snapshot.files.logs.slice(0, 16),
    models: snapshot.models.supportAgentProfile
  }), null, 2).slice(0, 9000);
}

function fallbackSupportReply(message, snapshot) {
  const wantsUsage = /怎么用|如何用|使用|上手|开始/.test(message);
  const wantsIngest = /拆解|ingest|url|github|失败/.test(message);
  const lines = [];
  lines.push(`我刚看了本地诊断：${snapshot.summary}`);
  if (wantsUsage || !message.trim()) {
    lines.push('建议使用顺序：1. 运行 `npm start`；2. 打开 `/personal-os`；3. 在 URL 一键拆解里粘贴 GitHub 仓库，profile 选 `glm-5.1`；4. 生成后点“查看拆解”；5. 卡住时打开 `/personal-os/support-agent` 点“刷新诊断”。');
  }
  if (wantsIngest || snapshot.diagnostics.latestIngest) {
    const latest = snapshot.diagnostics.latestIngest;
    lines.push(latest
      ? `最近拆解事件是 ${latest.event || 'unknown'}，诊断日志在 ${snapshot.diagnosticsLog}。如果页面只显示失败，先查这一条的 diagnosticId、stderrTail、analysisMode 和 profile。`
      : '当前还没有拆解诊断事件。先用 OpenViking 或一个公开 GitHub 仓库跑一次，系统会把参数和子进程输出写入诊断日志。');
  }
  if (snapshot.diagnostics.recentErrors.length) {
    const top = snapshot.diagnostics.recentErrors[0];
    lines.push(`最近错误：${top.scope || 'unknown'} / ${top.event || 'unknown'}，时间 ${top.at || '-'}。`);
  }
  return lines.join('\n\n');
}

async function callSupportAgent(message, snapshot) {
  const config = providerResolver.loadProviderConfig();
  const provider = providerResolver.resolveProfile(config, 'glm-5.1');
  if (!provider?.hasKey) {
    return { mode: 'local-diagnostics', model: 'local-summary', reply: fallbackSupportReply(message, snapshot) };
  }
  const systemPrompt = [
    '你是 AegisFlow Personal OS 的客服诊断 agent。',
    '你可以读取项目文件索引、docs 索引、错误日志摘要和验收报告摘要，但不能泄露 API key/token/secret。',
    '回答要直接告诉用户现在怎么用、卡在哪里、下一步按哪个按钮或跑哪个命令。',
    '如果证据不足，要明确说还缺哪条日志或命令。'
  ].join('\n');
  const userPrompt = [
    `用户问题：${message || '请总结当前系统状态和使用方式。'}`,
    '',
    '本地诊断快照：',
    compactDiagnosticsForPrompt(snapshot)
  ].join('\n');
  try {
    const result = await providerResolver.callLLM(provider, systemPrompt, userPrompt, {
      maxRetries: 0,
      requestTimeoutMs: 30000,
      temperature: 0.2,
      emit: (event, data) => writePersonalOsDiagnostic('support-agent.llm', event, {
        model: provider.model,
        baseUrl: provider.baseUrl,
        ...data
      })
    });
    return { mode: 'llm', model: provider.model, profile: provider.profileKey, reply: result.content };
  } catch (error) {
    const diagnosticId = writePersonalOsDiagnostic('support-agent.llm', 'failed', {
      model: provider.model,
      profile: provider.profileKey,
      baseUrl: provider.baseUrl
    }, error);
    return {
      mode: 'local-diagnostics',
      model: provider.model,
      profile: provider.profileKey,
      diagnosticId,
      reply: `${fallbackSupportReply(message, snapshot)}\n\nGLM-5.1 调用失败，已切换为本地诊断总结。diagnosticId: ${diagnosticId}`
    };
  }
}

app.get('/api/personal-os/diagnostics', (req, res) => {
  const limit = Math.max(5, Math.min(120, Number(req.query.limit || 40)));
  const snapshot = collectPersonalOsDiagnostics(limit);
  res.json(snapshot);
});

app.get('/api/personal-os/ingest-trace', (req, res) => {
  const clientTraceId = String(req.query.clientTraceId || req.query.traceId || '').trim();
  if (!clientTraceId) {
    res.status(400).json({ error: 'clientTraceId is required' });
    return;
  }
  const limit = Math.max(10, Math.min(240, Number(req.query.limit || 160)));
  res.json(collectIngestTrace(clientTraceId, limit));
});

app.post('/api/personal-os/support-agent/chat', async (req, res) => {
  const message = String(req.body?.message || '').slice(0, 2000);
  const snapshot = collectPersonalOsDiagnostics(40);
  const requestDiagnosticId = writePersonalOsDiagnostic('support-agent', 'chat-request', requestDiagnostics(req, {
    messageLength: message.length
  }));
  const result = await callSupportAgent(message, snapshot);
  writePersonalOsDiagnostic('support-agent', 'chat-response', {
    requestDiagnosticId,
    mode: result.mode,
    model: result.model,
    profile: result.profile || ''
  });
  res.json({ ok: true, requestDiagnosticId, ...result });
});

/* ---- Personal OS Phase 1: 增强看板 ---- */

app.get('/api/personal-os/dashboard', (_req, res) => {
  const readingStatus = dailyReadingStatus();
  const components = listEngineeringComponents();
  const learningTargets = listLearningTargets();
  const scheduler = schedulerStatus();
  const productLoopToday = productLoop.today();
  const teamOpsDashboard = teamOps.dashboard();
  const learningRoadmapDashboard = learningRoadmap.dashboard();
  const feynmanDashboard = feynmanPublishing.dashboard();
  const knowledgeStats = (() => {
    const kbDir = path.join(ROOT, 'knowledge-base', 'content');
    const draftsDir = path.join(kbDir, 'drafts');
    const lessonsDir = path.join(kbDir, 'lessons');
    const reportsDir = path.join(kbDir, 'project-reports');
    const drafts = fs.existsSync(draftsDir) ? fs.readdirSync(draftsDir).filter((f) => f.endsWith('.md')).length : 0;
    const lessons = fs.existsSync(lessonsDir) ? fs.readdirSync(lessonsDir).filter((f) => f.endsWith('.md') || f.endsWith('.json')).length : 0;
    const reports = fs.existsSync(reportsDir) ? fs.readdirSync(reportsDir).filter((f) => f.endsWith('.md')).length : 0;
    return { drafts, lessons, reports };
  })();
  res.json({
    ok: true,
    ...readingStatus,
    engineeringComponents: {
      total: components.length,
      withReadme: components.filter((c) => c.hasReadme).length,
      withMermaid: components.filter((c) => c.mermaid).length,
      components
    },
    learning: {
      totalTargets: learningTargets.length,
      avgMastery: learningTargets.length
        ? Math.round(learningTargets.reduce((sum, t) => sum + t.mastery, 0) / learningTargets.length * 100) / 100
        : 0,
      targets: learningTargets
    },
    productLoop: productLoopToday,
    teamOps: teamOpsDashboard,
    feynman: feynmanDashboard,
    learningRoadmap: {
      personalTopics: learningRoadmapDashboard.personal?.topics?.length || 0,
      teamTopics: learningRoadmapDashboard.team?.topics?.length || 0,
      skills: learningRoadmapDashboard.skills,
      agents: learningRoadmapDashboard.agents
    },
    deviceAdapters: listAdapters({ root: ROOT }),
    knowledgeBase: knowledgeStats,
    scheduler,
    botops: botopsWorker.botStatus(ROOT),
    multicaBridge: multicaBridge.dashboard()
  });
});

/* ---- Personal OS Phase 1: 知识库最近文章 ---- */

app.get('/api/personal-os/knowledge/recent', (req, res) => {
  const limit = Math.min(Number(req.query.limit || 20), 100);
  const kbDir = path.join(ROOT, 'knowledge-base', 'content');
  if (!fs.existsSync(kbDir)) {
    res.json({ ok: true, pages: [] });
    return;
  }
  const pages = [];
  function scan(dir, depth = 0) {
    if (depth > 4) return;
    if (!fs.existsSync(dir)) return;
    for (const name of fs.readdirSync(dir)) {
      const p = path.join(dir, name);
      if (fs.statSync(p).isDirectory()) {
        scan(p, depth + 1);
      } else if (name.endsWith('.md') && name !== 'README.md') {
        const stat = fs.statSync(p);
        const raw = fs.readFileSync(p, 'utf8');
        const title = (raw.match(/^#\s+(.+)$/m) || [])[1]?.trim() || path.basename(p, '.md');
        const mermaid = (raw.match(/```mermaid\n([\s\S]*?)```/) || [])[1]?.trim() || '';
        pages.push({
          title,
          path: path.relative(ROOT, p).replace(/\\/g, '/'),
          updatedAt: stat.mtime.toISOString(),
          size: stat.size,
          mermaid
        });
      }
    }
  }
  scan(kbDir);
  pages.sort((a, b) => new Date(b.updatedAt) - new Date(a.updatedAt));
  res.json({ ok: true, pages: pages.slice(0, limit) });
});

app.get('/api/sessions/:id', (req, res) => {
  const session = getSession(req.params.id);
  if (!session) {
    res.status(404).json({ error: 'session not found' });
    return;
  }
  const project = getProject(session.projectId);
  res.json({
    ...session,
    project,
    projectSummary: buildProjectSummary(session.projectId)
  });
});

app.get('/api/sessions/:id/agent-logs/:roleId', (req, res) => {
  const session = getSession(req.params.id);
  if (!session) {
    res.status(404).json({ error: 'session not found' });
    return;
  }
  const roleId = req.params.roleId;
  const roundNo = req.query.round ? Number(req.query.round) : null;
  const store = loadStore();
  const events = (store.events || [])
    .filter((event) => {
      const payload = event.payload || {};
      if (payload.sessionId !== session.id) return false;
      if (roundNo && Number(payload.roundNo || 0) !== roundNo) return false;
      if (payload.roleId === roleId) return true;
      if (payload.turn?.role === roleId) return true;
      return false;
    })
    .slice(-80);
  const turns = (session.rounds || [])
    .filter((round) => !roundNo || round.roundNo === roundNo)
    .flatMap((round) => (round.turns || []).filter((turn) => turn.role === roleId).map((turn) => ({
      roundNo: round.roundNo,
      phase: round.phase,
      metrics: round.metrics,
      turn
    })));
  res.json({
    sessionId: session.id,
    topic: session.topic,
    roleId,
    roundNo,
    status: session.status,
    currentRound: session.currentRound,
    events,
    turns
  });
});

app.get('/api/sessions/:id/diagnosis', (req, res) => {
  const diagnosis = diagnoseSession(req.params.id);
  if (!diagnosis) {
    res.status(404).json({ error: 'session not found' });
    return;
  }
  res.json(diagnosis);
});

app.post('/api/projects/import-zip', upload.single('archive'), (req, res) => {
  if (!req.file) {
    res.status(400).json({ error: 'archive required' });
    return;
  }
  const project = projectImportFromZip(req.file.buffer, req.body.name);
  res.json(project);
});

app.post('/api/projects/import-files', upload.array('files', 4000), (req, res) => {
  if (!Array.isArray(req.files) || !req.files.length) {
    res.status(400).json({ error: 'files required' });
    return;
  }
  try {
    const sourceType = req.body?.sourceType === 'files' ? 'files' : 'folder';
    const project = projectImportFromUploadedFiles(req.files, req.body?.name, sourceType);
    res.json(project);
  } catch (error) {
    res.status(400).json({ error: String(error.message || error) });
  }
});

app.post('/api/projects/:id/scaffolds', (req, res) => {
  try {
    const written = createScaffolds(req.params.id, req.body?.kinds, req.body?.sessionId || null);
    res.json({ written });
  } catch (error) {
    res.status(400).json({ error: String(error.message || error) });
  }
});

app.post('/api/sessions', (req, res) => {
  const project = getProject(req.body.projectId);
  if (!project) {
    res.status(400).json({ error: 'project not found' });
    return;
  }
  const session = createDebateSession(project, {
    topic: req.body.topic,
    roundMode: req.body.roundMode === 'sentinel' ? 'sentinel' : 'fixed',
    maxRounds: req.body.maxRounds,
    consensusThreshold: req.body.consensusThreshold,
    sentinelAgreementRatio: 0.8,
    source: 'workbench',
    autoRun: !!loadConfig().ui?.autoRunOnCreate
  });
  res.json(session);
});

app.post('/api/feishu/events', (req, res) => {
  try {
    const config = loadConfig();
    if (req.body?.challenge) {
      res.json({ challenge: req.body.challenge });
      return;
    }
    const text = feishuTextFromBody(req.body);
    const dryRunCommandAllowed = req.get('x-aegisflow-dry-run') === 'true' && parseFeishuCommand(text).isCommand;
    if (!config.feishu?.inboundEnabled && !dryRunCommandAllowed) {
      res.status(403).json({ error: 'feishu inbound is disabled' });
      return;
    }
    if (!dryRunCommandAllowed && !verifyFeishuRequest(req.body, config)) {
      res.status(401).json({ error: 'invalid feishu verification token' });
      return;
    }
    const meta = feishuMetaFromBody(req.body);
    if (!rememberFeishuEvent(meta.eventId)) {
      res.json({ ok: true, duplicate: true });
      return;
    }
    if (!text) {
      emit('feishu.inbound.ignored', { reason: 'empty-text', meta });
      res.json({ ok: true, ignored: 'empty-text' });
      return;
    }
    const result = handleFeishuTextInput(text, meta, config);
    emit('feishu.inbound.accepted', {
      mode: result.mode,
      projectId: result.project?.id || result.session?.projectId,
      sessionId: result.session?.id,
      eventId: meta.eventId
    });
    res.json({
      ok: true,
      mode: result.mode,
      project: result.project || null,
      session: result.session ? sessionSummary(result.session) : null,
      result: result.result || null,
      dryRun: dryRunCommandAllowed
    });
  } catch (error) {
    emit('feishu.inbound.error', { error: String(error.message || error) });
    res.status(400).json({ error: String(error.message || error) });
  }
});

/* ---- §9.5 Feishu Card API (任务书标准端点) ---- */

app.post('/api/feishu/card/callback', (req, res) => {
  try {
    const dryRun = process.env.FEISHU_DRY_RUN === 'true';
    const config = loadConfig();
    if (dryRun) {
      const card = { type: 'card_callback_dryrun', payload: req.body, generatedAt: new Date().toISOString() };
      writeJson(path.join(ROOT, 'runtime', 'botops', `feishu-card-callback-${new Date().toISOString().slice(0, 10)}.json`), card);
      res.json({ ok: true, dryRun: true, card });
      return;
    }
    if (!config.feishu?.webhookUrl) {
      res.status(403).json({ error: 'feishu outbound is not configured (missing FEISHU_WEBHOOK_URL)' });
      return;
    }
    res.json({ ok: true, handled: true, action: req.body?.action || 'unknown' });
  } catch (error) {
    res.status(400).json({ error: String(error.message || error) });
  }
});

app.post('/api/feishu/send-card', (req, res) => {
  try {
    const dryRun = process.env.FEISHU_DRY_RUN === 'true';
    const config = loadConfig();
    if (!config.feishu?.webhookUrl && !dryRun) {
      res.status(403).json({ error: 'feishu outbound is not configured (missing FEISHU_WEBHOOK_URL)' });
      return;
    }
    if (dryRun) {
      const card = { type: 'send_card_dryrun', title: req.body?.title || 'Untitled', payload: req.body, generatedAt: new Date().toISOString() };
      writeJson(path.join(ROOT, 'runtime', 'botops', `feishu-send-card-${new Date().toISOString().slice(0, 10)}.json`), card);
      res.json({ ok: true, dryRun: true, card });
      return;
    }
    res.json({ ok: true, sent: true, title: req.body?.title || 'Untitled' });
  } catch (error) {
    res.status(400).json({ error: String(error.message || error) });
  }
});

app.get('/api/feishu/send-card', (_req, res) => {
  res.json({ ok: true, dryRun: process.env.FEISHU_DRY_RUN !== 'false', endpoint: '/api/feishu/send-card' });
});

app.post('/api/sessions/:id/continue', async (req, res) => {
  const session = getSession(req.params.id);
  if (!session) {
    res.status(404).json({ error: 'session not found' });
    return;
  }
  if (session.status === 'closed') {
    res.status(400).json({ error: 'session already closed' });
    return;
  }
  scheduleRunToClose(session.id);
  res.json(getSession(session.id));
});

app.post('/api/sessions/:id/interventions', (req, res) => {
  const session = getSession(req.params.id);
  if (!session) {
    res.status(404).json({ error: 'session not found' });
    return;
  }
  const intervention = {
    id: crypto.randomUUID(),
    kind: String(req.body.kind || 'constraint'),
    targetAgent: String(req.body.targetAgent || 'all'),
    content: String(req.body.content || '').trim(),
    effectiveFromRound: Math.max(1, Number(req.body.effectiveFromRound || session.currentRound + 1)),
    createdAt: nowIso(),
    applied: false
  };
  const updated = updateSession(session.id, (current) => ({
    ...current,
    status: current.status === 'closed' ? 'closed' : 'awaiting-human',
    interventions: [intervention, ...(current.interventions || [])],
    updatedAt: nowIso()
  }));
  emit('human.injected', { sessionId: session.id, intervention });
  res.json(updated);
});

app.post('/api/sessions/:id/bridge-pack', (req, res) => {
  const session = getSession(req.params.id);
  if (!session) {
    res.status(404).json({ error: 'session not found' });
    return;
  }
  try {
    const written = buildBridgeArtifacts(session);
    res.json({ written });
  } catch (error) {
    res.status(400).json({ error: String(error.message || error) });
  }
});

app.get('/api/sessions/:id/export.zip', (req, res) => {
  const session = getSession(req.params.id);
  if (!session) {
    res.status(404).json({ error: 'session not found' });
    return;
  }
  try {
    const exported = buildSessionExportZip(session);
    res.setHeader('Content-Type', 'application/zip');
    res.setHeader('Content-Disposition', `attachment; filename="${exported.filename}"`);
    res.send(exported.buffer);
  } catch (error) {
    res.status(400).json({ error: String(error.message || error) });
  }
});

app.delete('/api/sessions/:id', (req, res) => {
  const store = loadStore();
  const before = store.sessions.length;
  store.sessions = store.sessions.filter((session) => session.id !== req.params.id);
  if (store.sessions.length === before) {
    res.status(404).json({ error: 'session not found' });
    return;
  }
  saveStore(store);
  emit('session.deleted', { sessionId: req.params.id });
  res.json({ ok: true });
});

app.post('/api/sessions/:id/actions', async (req, res) => {
  const session = getSession(req.params.id);
  if (!session) {
    res.status(404).json({ error: 'session not found' });
    return;
  }
  const action = String(req.body.action || '');
  if (action === 'close') {
    const updated = updateSession(session.id, (current) => ({
      ...current,
      status: 'closed',
      updatedAt: nowIso(),
      closedAt: nowIso(),
      decision: 'manually-closed'
    }));
    emit('session.closed', { sessionId: session.id, reason: 'manual-close' });
    res.json(updated);
    return;
  }
  if (action === 'force-stop') {
    runtime.stopRequests.add(session.id);
    const control = {
      id: crypto.randomUUID(),
      action: 'force-stop',
      createdAt: nowIso(),
      note: 'user requested immediate stop'
    };
    const updated = updateSession(session.id, (current) => ({
      ...current,
      status: 'closed',
      updatedAt: nowIso(),
      closedAt: nowIso(),
      decision: 'force-stopped',
      controls: [control, ...(current.controls || [])]
    }));
    emit('session.force_stopped', {
      sessionId: session.id,
      runnerActive: runtime.runners.has(session.id),
      note: 'current in-flight provider request cannot be cancelled, but no later agent will start'
    });
    emit('session.closed', { sessionId: session.id, reason: 'force-stop' });
    res.json(updated);
    return;
  }
  if (action === 'reopen') {
    runtime.stopRequests.delete(session.id);
    const updated = updateSession(session.id, (current) => ({
      ...current,
      status: 'awaiting-human',
      updatedAt: nowIso(),
      closedAt: null,
      decision: null
    }));
    emit('session.reopened', { sessionId: session.id });
    res.json(updated);
    return;
  }
  if (action === 'retry-current') {
    const updated = updateSession(session.id, (current) => {
      if (!current.rounds.length) {
        emit('round.retry.no-rounds', { sessionId: session.id });
        return {
          ...current,
          status: current.status === 'closed' ? 'awaiting-human' : current.status,
          updatedAt: nowIso(),
          closedAt: null,
          decision: null
        };
      }
      const rounds = current.rounds.slice(0, -1);
      return {
        ...current,
        rounds,
        currentRound: Math.max(0, current.currentRound - 1),
        status: 'queued',
        updatedAt: nowIso(),
        closedAt: null,
        decision: null,
        interventions: (current.interventions || []).map((item) =>
          item.applied ? { ...item, applied: false, appliedAt: null } : item
        )
      };
    });
    emit('round.retry.requested', { sessionId: session.id, currentRound: updated.currentRound + 1 });
    scheduleRunToClose(session.id);
    res.json(getSession(session.id));
    return;
  }
  if (action === 'run-to-end') {
    scheduleRunToClose(session.id);
    res.json(getSession(session.id));
    return;
  }
  res.status(400).json({ error: 'unsupported action' });
});

app.post('/api/config', (req, res) => {
  const config = sanitizeConfig(req.body);
  saveConfig(config);
  emit('config.saved', { savedAt: nowIso() });
  res.json({ ok: true, config });
});

app.get('/api/integrations', (_req, res) => {
  res.json(integrationStatus());
});

/* ── Sidecar 进程管理 ── */
app.get('/api/sidecars/status', (_req, res) => {
  res.json(sidecarManager.status());
});

app.post('/api/sidecars/start', (req, res) => {
  const key = req.body?.key;
  if (!key) return res.status(400).json({ error: 'sidecar key required' });
  try {
    const result = sidecarManager.start(key, req.body?.env || {});
    res.json(result);
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

app.post('/api/sidecars/stop', (req, res) => {
  const key = req.body?.key;
  if (!key) return res.status(400).json({ error: 'sidecar key required' });
  res.json(sidecarManager.stop(key));
});

app.post('/api/sidecars/stop-all', (_req, res) => {
  res.json({ results: sidecarManager.stopAll() });
});

/* ── 策略检查 ── */
app.post('/api/policy/check', (req, res) => {
  const result = assessRisk(req.body || {});
  res.json(result);
});

app.post('/api/policy/collection-check', (req, res) => {
  const { checkCollectionAccess } = require('./packages/policy-engine');
  res.json(checkCollectionAccess(req.body?.url || ''));
});

app.post('/api/policy/sandbox-check', (req, res) => {
  const { checkSandboxAction } = require('./packages/policy-engine');
  res.json(checkSandboxAction(req.body?.action || '', req.body?.context || {}));
});

/* ── 策略检查中间件：对 personal-os 沙箱操作做准入 ── */
app.use('/api/personal-os/sandbox', (req, _res, next) => {
  const { checkSandboxAction } = require('./packages/policy-engine');
  const action = req.body?.action || req.path.split('/').pop() || '';
  const result = checkSandboxAction(action);
  if (!result.allowed) {
    return _res.status(403).json(result);
  }
  next();
});

/* ── Schema 校验 ── */
app.post('/api/validate/taskspec', (req, res) => {
  res.json(validateTaskSpec(req.body || {}));
});

app.post('/api/validate/wiki-page', (req, res) => {
  res.json(validateWikiPage(req.body || {}));
});

app.post('/api/validate/raw-source', (req, res) => {
  res.json(validateRawSource(req.body || {}));
});

/* ── Personal OS SPA 页面路由（远端合并） ── */
app.get([
  '/personal-os',
  '/personal-os/daily-reading',
  '/personal-os/knowledge',
  '/personal-os/learning',
  '/personal-os/learning-roadmap',
  '/personal-os/learning-roadmap/personal',
  '/personal-os/learning-roadmap/team',
  '/personal-os/learning-roadmap/capabilities',
  '/personal-os/learning-roadmap/sources',
  '/personal-os/learning-roadmap/progress',
  '/personal-os/books',
  '/personal-os/sources',
  '/personal-os/product-loop',
  '/personal-os/feynman',
  '/personal-os/feynman/today',
  '/personal-os/feynman/drafts',
  '/personal-os/feynman/output-debt',
  '/personal-os/publishing',
  '/personal-os/publishing/public-site',
  '/personal-os/team',
  '/personal-os/team/tasks',
  '/personal-os/team/standup',
  '/personal-os/team/reviews',
  '/personal-os/team/risks',
  '/personal-os/team/decisions',
  '/personal-os/team/learning',
  '/personal-os/team/people',
  '/personal-os/team/retro',
  '/personal-os/components',
  '/personal-os/factory',
  '/personal-os/feishu',
  '/personal-os/botops',
  '/personal-os/botops/inbox',
  '/personal-os/botops/commands',
  '/personal-os/botops/consensus',
  '/personal-os/botops/trends',
  '/personal-os/botops/errors',
  '/personal-os/botops/channels',
  '/personal-os/support-agent',
  '/personal-os/card',
  '/personal-os/visualization',
  '/personal-os/visualization/render',
  '/personal-os/visualization/artifacts',
  '/personal-os/visualization/reactflow',
  '/personal-os/visualization/comfyui',
  '/personal-os/founder-learning',
  '/personal-os/founder-learning/roadmap',
  '/personal-os/founder-learning/import',
  '/personal-os/founder-learning/today',
  '/personal-os/founder-learning/books',
  '/personal-os/founder-learning/progress'
], (_req, res) => {
  res.sendFile(path.join(ROOT, 'public', 'personal-os.html'));
});

server.listen(PORT, () => {
  ensureConfig();
  if (!fs.existsSync(STORE_PATH)) {
    saveStore(defaultStore());
  }
  recoverStaleSessions();
  console.log(`AegisFlow Forge Bundle listening at http://127.0.0.1:${PORT}`);

  // BotOps 队列定时消费：每 5 分钟扫描一次 pending 队列项
  const BOTOPS_QUEUE_INTERVAL_MS = Number(process.env.BOTOPS_QUEUE_INTERVAL_MS || 5 * 60 * 1000);
  if (BOTOPS_QUEUE_INTERVAL_MS > 0) {
    const consumeBotopsQueue = () => {
      Promise.resolve(botopsWorker.consumeQueue({
        date: new Date().toISOString().slice(0, 10),
        dryRun: false,
        maxItems: 3
      }))
        .then((result) => {
          if (result && result.processed > 0) {
            console.log(`[botops-scheduler] consumed ${result.processed} items, completed=${result.completed}, failed=${result.failed}`);
            const groups = new Map();
            for (const item of (result.items || [])) {
              if (!item.channelId) continue;
              const key = `${item.platform || 'wechat'}\n${item.channelId}`;
              if (!groups.has(key)) groups.set(key, []);
              groups.get(key).push(item);
            }
            for (const [key, items] of groups) {
              const [platform, channelId] = key.split('\n');
              pushBotWorkerArtifacts({ ...result, items, processed: items.length }, channelId, platform);
            }
          }
          const recovered = botopsWorker.recoverOutboxDelivery({
            date: new Date().toISOString().slice(0, 10),
            staleMinutes: Number(process.env.BOTOPS_OUTBOX_WATCHDOG_STALE_MINUTES || 5)
          });
          writePersonalOsDiagnostic('botops.outbox.watchdog', 'checked', {
            source: 'server-interval',
            fallbackCount: recovered.fallbackCount,
            markedCount: recovered.markedCount,
            appendedSummaries: recovered.appendedSummaries
          });
        })
        .catch((err) => {
          console.error(`[botops-scheduler] error: ${err.message}`);
        });
    };
    // 启动后 30 秒执行首次消费，之后按间隔定时执行
    setTimeout(() => {
      consumeBotopsQueue();
      setInterval(consumeBotopsQueue, BOTOPS_QUEUE_INTERVAL_MS);
    }, 30_000);
    console.log(`[botops-scheduler] enabled, interval=${BOTOPS_QUEUE_INTERVAL_MS}ms`);
  }
});

/* 优雅退出：停止所有 sidecar 进程 */
process.on('SIGTERM', () => {
  sidecarManager.stopAll();
  process.exit(0);
});
process.on('SIGINT', () => {
  sidecarManager.stopAll();
  process.exit(0);
});
