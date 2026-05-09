/**
 * BotOps 队列消费者。
 *
 * 读取 runtime/botops/queue/YYYY-MM-DD.jsonl 中的排队项，
 * 根据 routing 字段分派到不同的处理流程。
 *
 * 支持的路由类型：
 *   - engineering_decomposition      → /repo 命令，10 分钟超时
 *   - engineering_decomposition_deep → /deeprepo 命令，20 分钟超时
 *   - trend_collect                  → 调用 TrendShift adapter 采集趋势项目
 *   - 其他                           → 记录日志，暂不处理
 *
 * 处理完成后更新项状态，写入处理结果。
 *
 * 使用方式：
 *   node apps/worker-botops/queue-worker.js
 *   node apps/worker-botops/queue-worker.js --date 2026-05-06
 *   node apps/worker-botops/queue-worker.js --dry-run
 */

const fs = require('fs');
const path = require('path');
const { spawn } = require('child_process');
const crypto = require('crypto');

const ROOT = path.resolve(__dirname, '../..');
const QUEUE_DIR = path.join(ROOT, 'runtime', 'botops', 'queue');
const RESULT_DIR = path.join(ROOT, 'runtime', 'botops', 'results');
const LOG_DIR = path.join(ROOT, 'runtime', 'logs', 'botops');

// 按 routing 类型配置差异化超时：/repo 10 分钟，/deeprepo 20 分钟
// LLM 5 模型降级链最坏情况 5×180s=900s，10 分钟覆盖 2~3 模型成功的典型路径
// 可通过环境变量 BOTOPS_TIMEOUT_REPO_MS / BOTOPS_TIMEOUT_DEEP_MS 覆盖
const TIMEOUT_PRESETS = {
  engineering_decomposition: Number(process.env.BOTOPS_TIMEOUT_REPO_MS || 600000),       // 10 分钟
  engineering_decomposition_deep: Number(process.env.BOTOPS_TIMEOUT_DEEP_MS || 1200000)   // 20 分钟
};
const MAX_TIMEOUT_CEILING_MS = Number(process.env.BOTOPS_TIMEOUT_CEILING_MS || 1200000);  // 20 分钟硬上限

function getTimeoutForRouting(routing) {
  const timeoutMs = TIMEOUT_PRESETS[routing] || TIMEOUT_PRESETS.engineering_decomposition;
  if (timeoutMs > MAX_TIMEOUT_CEILING_MS) {
    workerLog('timeout-ceiling-applied', { routing, originalTimeoutMs: timeoutMs, ceilingMs: MAX_TIMEOUT_CEILING_MS });
    return MAX_TIMEOUT_CEILING_MS;
  }
  return timeoutMs;
}

function nowIso() {
  return new Date().toISOString();
}

function todayKey(date = new Date()) {
  return date.toISOString().slice(0, 10);
}

function ensureDir(dirPath) {
  fs.mkdirSync(dirPath, { recursive: true });
}

function readJsonl(filePath) {
  if (!fs.existsSync(filePath)) return [];
  return fs.readFileSync(filePath, 'utf8')
    .split(/\r?\n/)
    .filter(Boolean)
    .map((line) => {
      try { return JSON.parse(line); } catch (_) { return { raw: line }; }
    });
}

function appendJsonl(filePath, value) {
  ensureDir(path.dirname(filePath));
  fs.appendFileSync(filePath, `${JSON.stringify(value)}\n`);
}

function workerLog(event, details = {}, error = null) {
  const entry = {
    id: crypto.randomUUID(),
    at: nowIso(),
    scope: 'queue-worker',
    event,
    details: error ? { ...details, error: String(error.message || error).slice(0, 500) } : details
  };
  try {
    ensureDir(LOG_DIR);
    const logPath = path.join(LOG_DIR, `worker-${todayKey()}.jsonl`);
    fs.appendFileSync(logPath, `${JSON.stringify(entry)}\n`, 'utf8');
  } catch (_) {}
  const line = `[queue-worker] ${event}: ${JSON.stringify(details).slice(0, 300)}`;
  if (error) console.error(line);
  else console.error(line);
  return entry.id;
}

/**
 * 调用 run-ingest.js 对 GitHub URL 进行工程拆解。
 * 使用 spawn 异步执行，流式捕获 stdout/stderr，实时输出进度日志。
 * @param {Object} item - 队列项
 * @param {number} [timeoutMs] - 超时毫秒数，未提供则按 routing 查预设表
 * @returns {Promise<{ ok: boolean, result: object|null, error: string|null }>}
 */
function runEngineeringDecomposition(item, timeoutMs) {
  return new Promise((resolve) => {
    const url = item.url;
    if (!url) {
      resolve({ ok: false, result: null, error: 'Missing URL in queue item' });
      return;
    }

    const effectiveTimeout = getTimeoutForRouting(item.routing);
    const usedTimeout = timeoutMs || effectiveTimeout;
    workerLog('decomposition-start', { itemId: item.id, url, timeoutMs: usedTimeout, routing: item.routing });

    const args = [
      path.join(ROOT, 'scripts', 'ingest', 'run-ingest.js'),
      '--url', url,
      '--mode', 'engineering-decomposition'
    ];
    if (item.channelId) {
      args.push('--channel-id', item.channelId);
    }
    if (item.platform) {
      args.push('--platform', item.platform);
    }

    const child = spawn(process.execPath, args, {
      cwd: ROOT,
      env: { ...process.env },
      stdio: ['ignore', 'pipe', 'pipe']
    });

    let stdout = '';
    let stderr = '';

    child.stdout.on('data', (chunk) => {
      const text = chunk.toString('utf8');
      stdout += text;
      // 流式输出到 worker 日志
      const lines = text.trim().split('\n').filter(Boolean);
      for (const line of lines) {
        try {
          const parsed = JSON.parse(line);
          if (parsed.event || parsed.ok !== undefined) {
            workerLog('ingest-stream', { itemId: item.id, event: parsed.event || 'result', ok: parsed.ok, model: parsed.completedByModel || parsed.modelProfile || '' });
          }
        } catch (_) {
          // 非 JSON 行，忽略
        }
      }
    });

    child.stderr.on('data', (chunk) => {
      const text = chunk.toString('utf8');
      stderr += text;
      // stderr 上可能有 ingest 日志，记录关键行
      const lines = text.trim().split('\n').filter(Boolean);
      for (const line of lines) {
        if (line.includes('[ingest]')) {
          workerLog('ingest-progress', { itemId: item.id, line: line.slice(0, 300) });
        }
      }
    });

    // 超时控制
    let timedOut = false;
    let timer = null;
    const startedAt = Date.now();
    if (usedTimeout > 0) {
      timer = setTimeout(() => {
        timedOut = true;
        child.kill('SIGTERM');
        // 给 5s 时间优雅退出，再 SIGKILL
        setTimeout(() => {
          if (!child.killed) child.kill('SIGKILL');
        }, 5000);
      }, usedTimeout);
    }

    child.on('close', (code) => {
      if (timer) clearTimeout(timer);

      if (timedOut) {
        const elapsedMs = Date.now() - startedAt;
        const errorMsg = `Worker timeout after ${usedTimeout}ms`;
        workerLog('decomposition-timeout', {
          itemId: item.id, url, routing: item.routing,
          timeoutMs: usedTimeout, elapsedMs,
          timeoutCeiling: MAX_TIMEOUT_CEILING_MS
        });
        resolve({ ok: false, result: null, error: errorMsg });
        return;
      }

      if (code !== 0) {
        const errorMsg = stderr ? stderr.slice(0, 1000) : `Exit code ${code}`;
        workerLog('decomposition-failed', { itemId: item.id, url, exitCode: code, routing: item.routing }, new Error(errorMsg));
        resolve({ ok: false, result: null, error: errorMsg });
        return;
      }

      try {
        const parsed = JSON.parse(stdout.trim() || '{}');
        workerLog('decomposition-completed', {
          itemId: item.id,
          url,
          cardPath: parsed.cardPath || '',
          analysisMode: parsed.analysisMode || '',
          componentsDetected: parsed.componentsDetected || 0,
          completedByModel: parsed.completedByModel || ''
        });
        resolve({ ok: true, result: parsed, error: null });
      } catch (parseError) {
        workerLog('decomposition-parse-error', { itemId: item.id, stdout: stdout.slice(0, 500) }, parseError);
        resolve({ ok: true, result: { raw: stdout }, error: null });
      }
    });

    child.on('error', (err) => {
      if (timer) clearTimeout(timer);
      workerLog('decomposition-spawn-error', { itemId: item.id, url }, err);
      resolve({ ok: false, result: null, error: `Spawn error: ${err.message}` });
    });
  });
}

/**
 * 处理单个队列项。
 */
async function processItem(item) {
  const routing = item.routing || 'unknown';

  switch (routing) {
    case 'engineering_decomposition':
    case 'engineering_decomposition_deep': {
      if (item.type !== 'github_repo' || !item.url) {
        return {
          status: 'skipped',
          reason: 'Not a github_repo item or missing URL',
          processedAt: nowIso()
        };
      }
      const decompResult = await runEngineeringDecomposition(item);
      return {
        status: decompResult.ok ? 'completed' : 'failed',
        routing,
        decomposition: decompResult.result,
        error: decompResult.error,
        processedAt: nowIso()
      };
    }

    case 'trend_collect': {
      // Trend 采集由 trend-scheduler 处理，这里标记为已路由
      return {
        status: 'delegated',
        routing,
        note: 'Delegated to trend-scheduler',
        processedAt: nowIso()
      };
    }

    case 'save_or_digest': {
      // 通用链接/阅读项，由 daily-reading 流程处理
      return {
        status: 'delegated',
        routing,
        note: 'Delegated to daily-reading pipeline',
        processedAt: nowIso()
      };
    }

    default: {
      return {
        status: 'skipped',
        routing,
        reason: `Unsupported routing: ${routing}`,
        processedAt: nowIso()
      };
    }
  }
}

/**
 * 消费指定日期的队列。
 *
 * @param {Object} options
 * @param {string} options.date - 日期 YYYY-MM-DD，默认当天
 * @param {boolean} options.dryRun - 是否 dry-run
 * @param {number} options.maxItems - 最大处理数量，默认 5
 * @returns {Object} 处理摘要
 */
const MAX_RETRIES = 3;
let _consuming = false;

function consumeQueue(options = {}) {
  // 互斥锁：防止 scheduler 和手动触发同时消费导致重复
  if (_consuming) {
    workerLog('consume-skipped', { reason: 'Another consume in progress' });
    return Promise.resolve({ ok: true, date: options.date || todayKey(), processed: 0, reason: 'Another consume in progress', items: [] });
  }
  _consuming = true;
  try {
    return _consumeQueueInner(options).finally(() => { _consuming = false; });
  } catch (_) {
    _consuming = false;
    throw _;
  }
}

async function _consumeQueueInner(options = {}) {
  const dateKey = options.date || todayKey();
  const dryRun = options.dryRun === true;
  const maxItems = Number(options.maxItems || 5);
  const queuePath = path.join(QUEUE_DIR, `${dateKey}.jsonl`);
  const resultPath = path.join(RESULT_DIR, `${dateKey}.jsonl`);

  ensureDir(RESULT_DIR);
  ensureDir(LOG_DIR);

  workerLog('consume-started', { dateKey, dryRun, maxItems, queuePath });

  if (!fs.existsSync(queuePath)) {
    workerLog('consume-skipped', { dateKey, reason: 'Queue file not found' });
    return {
      ok: true,
      date: dateKey,
      processed: 0,
      reason: 'Queue file not found',
      items: []
    };
  }

  const items = readJsonl(queuePath);

  // 从 results 文件获取已处理条目 ID 和已成功处理的 URL，防止重复处理
  const existingResults = fs.existsSync(resultPath) ? readJsonl(resultPath) : [];
  const processedIds = new Set(existingResults.map((r) => r.id));
  const completedUrls = new Set(
    existingResults.filter((r) => r.status === 'completed' && r.url).map((r) => r.url)
  );

  // 筛出待处理条目：排除已处理、已达重试上限、URL 已成功处理的条目
  const pending = items.filter((item) => {
    if (processedIds.has(item.id)) return false;
    if (item.url && completedUrls.has(item.url)) {
      // URL 已成功处理，直接标记为去重跳过
      item.status = 'deduplicated';
      item.deduplicatedAt = nowIso();
      return false;
    }
    const retryCount = item.retryCount || 0;
    if (item.status === 'failed_final') return false;
    if (retryCount >= MAX_RETRIES) return false;
    return item.status === 'queued' || item.status === 'pending' || item.status === 'failed';
  });

  workerLog('queue-scan', {
    dateKey,
    total: items.length,
    pending: pending.length,
    alreadyProcessed: processedIds.size,
    routings: [...new Set(pending.map((i) => i.routing))]
  });

  const toProcess = pending.slice(0, maxItems);
  const results = [];

  for (const item of toProcess) {
    workerLog('item-processing', { itemId: item.id, type: item.type, routing: item.routing, url: item.url });

    if (dryRun) {
      const dryResult = {
        id: item.id,
        type: item.type,
        routing: item.routing,
        url: item.url,
        status: 'dry_run',
        processedAt: nowIso(),
        dryRun: true
      };
      results.push(dryResult);
      appendJsonl(resultPath, dryResult);
      workerLog('item-dry-run', { itemId: item.id, routing: item.routing });
      continue;
    }

    // 标记处理中
    appendJsonl(resultPath, {
      id: item.id,
      status: 'processing',
      startedAt: nowIso()
    });

    const processResult = await processItem(item);
    const finalResult = {
      id: item.id,
      type: item.type,
      routing: item.routing,
      url: item.url,
      platform: item.platform || 'manual',
      channelId: item.channelId || '',
      command: item.command,
      ...processResult
    };
    results.push(finalResult);
    appendJsonl(resultPath, finalResult);
  }

  // 将处理结果写回队列文件，更新条目状态和重试计数
  for (const item of items) {
    const resultItem = results.find((r) => r.id === item.id);
    if (!resultItem) continue;

    if (resultItem.status === 'failed') {
      item.retryCount = (item.retryCount || 0) + 1;
      item.lastRetryAt = nowIso();
      item.lastError = resultItem.error || null;
      if (item.retryCount >= MAX_RETRIES) {
        item.status = 'failed_final';
        workerLog('item-max-retries', { itemId: item.id, retryCount: item.retryCount, url: item.url });
      } else {
        item.status = 'failed';
      }
    } else {
      item.status = resultItem.status;
    }
  }

  // 原子写入：先写临时文件再 rename
  const tmpPath = queuePath + '.tmp';
  const updatedLines = items.map((item) => JSON.stringify(item)).join('\n') + (items.length ? '\n' : '');
  fs.writeFileSync(tmpPath, updatedLines, 'utf8');
  fs.renameSync(tmpPath, queuePath);

  const summary = {
    ok: true,
    date: dateKey,
    dryRun,
    queuePath: path.relative(ROOT, queuePath),
    resultPath: path.relative(ROOT, resultPath),
    totalInQueue: items.length,
    pendingTotal: pending.length,
    processed: results.length,
    completed: results.filter((r) => r.status === 'completed').length,
    failed: results.filter((r) => r.status === 'failed').length,
    delegated: results.filter((r) => r.status === 'delegated').length,
    skipped: results.filter((r) => r.status === 'skipped').length,
    dryRunCount: results.filter((r) => r.status === 'dry_run').length,
    items: results.map((r) => ({
      id: r.id,
      routing: r.routing,
      url: r.url || null,
      platform: r.platform || null,
      channelId: r.channelId || null,
      status: r.status,
      error: r.error || null,
      cardPath: r.decomposition && r.decomposition.cardPath ? r.decomposition.cardPath : null,
      analysisMode: r.decomposition && r.decomposition.analysisMode ? r.decomposition.analysisMode : null,
      componentsDetected: r.decomposition && typeof r.decomposition.componentsDetected === 'number' ? r.decomposition.componentsDetected : null,
      thoughtsDetected: r.decomposition && typeof r.decomposition.thoughtsDetected === 'number' ? r.decomposition.thoughtsDetected : null
    }))
  };

  workerLog('consume-completed', summary);
  return summary;
}

function parseArgs(argv) {
  const options = {};
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--date') options.date = argv[++i];
    else if (arg === '--dry-run') options.dryRun = true;
    else if (arg === '--max-items') options.maxItems = Number(argv[++i]);
    else if (arg === '--help') {
      console.log([
        'BotOps Queue Worker — 消费工程拆解队列',
        '',
        'Usage: node apps/worker-botops/queue-worker.js [options]',
        '',
        'Options:',
        '  --date <YYYY-MM-DD>  日期（默认当天）',
        '  --dry-run            不执行实际拆解',
        '  --max-items <N>      最大处理数量（默认 5）',
        '  --help               显示帮助'
      ].join('\n'));
      process.exit(0);
    }
  }
  return options;
}

if (require.main === module) {
  const opts = parseArgs(process.argv.slice(2));
  consumeQueue(opts)
    .then((summary) => {
      console.log(JSON.stringify(summary, null, 2));
      if (!summary.ok) process.exit(1);
    })
    .catch((error) => {
      console.error(String(error.message || error));
      process.exit(1);
    });
}

module.exports = {
  consumeQueue,
  processItem,
  runEngineeringDecomposition,
  getTimeoutForRouting,
  TIMEOUT_PRESETS,
  MAX_TIMEOUT_CEILING_MS
};
