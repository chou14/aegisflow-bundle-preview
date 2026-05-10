#!/usr/bin/env node
/**
 * run-once.js — 执行一次完整的 Personal OS 闭环。
 * 采集来源 → 生成卡片 → 同步知识库 → 记录日志。
 */
const fs = require('fs');
const path = require('path');
const { spawnSync } = require('child_process');

const ROOT = path.resolve(__dirname, '../..');
const LOG_DIR = path.join(ROOT, 'runtime', 'logs', 'scheduler');
const ERROR_DIR = path.join(ROOT, 'runtime', 'errors');

function nowIso() {
  return new Date().toISOString();
}

function todayKey() {
  return nowIso().slice(0, 10);
}

function ensureDir(dirPath) {
  fs.mkdirSync(dirPath, { recursive: true });
}

function logLine(level, message) {
  const stamp = nowIso();
  const line = `[${stamp}] [${level}] ${message}`;
  console.log(line);
  return line;
}

function appendLog(logFile, lines) {
  ensureDir(path.dirname(logFile));
  fs.appendFileSync(logFile, lines.join('\n') + '\n');
}

function runScript(scriptPath, args = [], timeout = 120000) {
  const absPath = path.resolve(ROOT, scriptPath);
  const result = spawnSync(process.execPath, [absPath, ...args], {
    cwd: ROOT,
    encoding: 'utf8',
    timeout,
    env: { ...process.env }
  });
  return {
    ok: result.status === 0,
    status: result.status,
    stdout: (result.stdout || '').trim(),
    stderr: (result.stderr || '').trim()
  };
}

function runDailyReadingPhase(dateKey) {
  logLine('INFO', `[daily-reading] 开始: ${dateKey}`);
  const result = runScript('scripts/daily-reading/run-daily-reading.js', [
    '--date', dateKey,
    '--dry-run-feishu'
  ]);
  if (!result.ok) {
    logLine('ERROR', `[daily-reading] 失败: ${result.stderr.slice(0, 400)}`);
  } else {
    const parsed = safeJsonParse(result.stdout, null);
    if (parsed) {
      logLine('INFO', `[daily-reading] 完成: ${parsed.cards} 卡片, ${parsed.collected} 采集`);
    }
  }
  return result;
}

function syncKnowledgeBase() {
  logLine('INFO', '[knowledge] 开始重建索引');
  const result = runScript('scripts/personal-os-smoke.js');
  if (result.ok) {
    logLine('INFO', '[knowledge] 索引重建完成');
  } else {
    logLine('WARN', `[knowledge] 索引重建警告: ${result.stderr.slice(0, 200)}`);
  }
  return result;
}

function runProductLoopPhase(dateKey) {
  logLine('INFO', `[product-loop] 开始: ${dateKey}`);
  const result = runScript('scripts/product-loop/run-daily.js', ['--date', dateKey, '--dry-run']);
  if (result.ok) {
    logLine('INFO', '[product-loop] 今日状态、建议和飞书 dry-run 完成');
  } else {
    logLine('ERROR', `[product-loop] 失败: ${result.stderr.slice(0, 400)}`);
  }
  return result;
}

function runLearningRoadmapPhase(dateKey) {
  logLine('INFO', `[learning-roadmap] 开始: ${dateKey}`);
  const result = runScript('scripts/learning-roadmap/run-learning-roadmap.js', ['--date', dateKey]);
  if (result.ok) {
    logLine('INFO', '[learning-roadmap] 路线图、日课、Skill 和 Tutor Agent 完成');
  } else {
    logLine('ERROR', `[learning-roadmap] 失败: ${result.stderr.slice(0, 400)}`);
  }
  return result;
}

function runTeamOpsPhase(dateKey) {
  logLine('INFO', `[teamops] 开始: ${dateKey}`);
  const result = runScript('scripts/teamops/run-daily-teamops.js', ['--date', dateKey]);
  if (result.ok) {
    logLine('INFO', '[teamops] 任务卡、站会卡、风险卡和分享候选完成');
  } else {
    logLine('ERROR', `[teamops] 失败: ${result.stderr.slice(0, 400)}`);
  }
  return result;
}

function runFeynmanPhase(dateKey) {
  logLine('INFO', `[feynman] 开始: ${dateKey}`);
  const taskResult = runScript('scripts/feynman/generate-output-task.js', ['--date', dateKey]);
  const draftResult = runScript('scripts/feynman/create-feynman-draft.js', ['--date', dateKey]);
  if (taskResult.ok && draftResult.ok) {
    logLine('INFO', '[feynman] 输出任务和费曼草稿完成');
  } else {
    logLine('ERROR', `[feynman] 失败: ${(taskResult.stderr || draftResult.stderr).slice(0, 400)}`);
  }
  return { ok: taskResult.ok && draftResult.ok, taskResult, draftResult };
}

function runTrendShiftPhase(dateKey) {
  logLine('INFO', `[trendshift] 开始拉取 TrendShift Top10: ${dateKey}`);
  const result = runScript('scripts/botops/run-trendshift.js', [
    '--date', dateKey,
    '--limit', '10'
  ]);
  if (!result.ok) {
    logLine('ERROR', `[trendshift] TrendShift 拉取失败: ${result.stderr.slice(0, 400)}`);
  } else {
    const parsed = safeJsonParse(result.stdout, null);
    if (parsed) {
      logLine('INFO', `[trendshift] 完成: ${parsed.items} 个项目, ${parsed.withGithubUrl || 0} 个有 GitHub URL`);
    }
  }
  return result;
}

function runQueueWorkerPhase(dateKey) {
  const maxItems = String(Number(process.env.BOTOPS_SCHEDULER_QUEUE_MAX_ITEMS || 3));
  const timeoutMs = Number(process.env.BOTOPS_SCHEDULER_QUEUE_TIMEOUT_MS || 60 * 60 * 1000);
  logLine('INFO', `[queue-worker] 开始消费工程拆解队列: ${dateKey}, maxItems=${maxItems}, timeoutMs=${timeoutMs}`);
  const result = runScript('apps/worker-botops/queue-worker.js', [
    '--date', dateKey,
    '--max-items', maxItems
  ], timeoutMs);

  if (!result.ok) {
    logLine('ERROR', `[queue-worker] 队列消费失败: ${result.stderr.slice(0, 400)}`);
    return result;
  }

  const parsed = safeJsonParse(result.stdout, null);
  if (parsed) {
    logLine('INFO', `[queue-worker] 完成: ${parsed.processed} 处理, ${parsed.completed} 成功, ${parsed.failed} 失败`);
    try {
      const { pushWorkerResults, pushDecompositionSummary, pushDiagramCard, recoverOutboxDelivery } = require('../../apps/worker-botops/outbox-pusher');
      // 推送到 outbox（如已配置 BOTOPS_OUTBOX_CHANNEL_ID）
      const channelId = process.env.BOTOPS_OUTBOX_CHANNEL_ID || '';
      if (channelId && parsed && parsed.ok && parsed.processed > 0) {
        pushWorkerResults(parsed, channelId, 'wechat');
        for (const item of (parsed.items || [])) {
          pushDecompositionSummary(item, channelId, 'wechat');
          pushDiagramCard(item, channelId, 'wechat');
        }
        logLine('INFO', '[queue-worker] 结果已推送到 outbox');
      }
      const recovered = recoverOutboxDelivery({ date: dateKey, staleMinutes: Number(process.env.BOTOPS_OUTBOX_WATCHDOG_STALE_MINUTES || 5) });
      logLine('INFO', `[queue-worker] outbox watchdog: fallback=${recovered.fallbackCount}, missingSummary=${recovered.appendedSummaries}`);
    } catch (_) {}
  }
  return result;
}

function safeJsonParse(raw, fallback) {
  try { return JSON.parse(raw); } catch (_) { return fallback; }
}

function main() {
  const args = process.argv.slice(2);
  const dateKey = args.includes('--date') ? args[args.indexOf('--date') + 1] : todayKey();

  ensureDir(LOG_DIR);
  ensureDir(ERROR_DIR);

  logLine('INFO', `===== Personal OS run-once ${dateKey} =====`);
  logLine('INFO', `ROOT: ${ROOT}`);

  const logFile = path.join(LOG_DIR, `${dateKey}.log`);
  const errorFile = path.join(ERROR_DIR, `${dateKey}.jsonl`);
  const logLines = [];
  const errors = [];

  function record(level, message) {
    const line = logLine(level, message);
    logLines.push(line);
  }

  function recordError(context, error) {
    errors.push({
      timestamp: nowIso(),
      context,
      error: String(error.message || error).slice(0, 2000)
    });
  }

  try {
    // 1. 每日阅读采集与卡片生成
    const readingResult = runDailyReadingPhase(dateKey);
  } catch (error) {
    record('ERROR', `[run-once] 每日阅读异常: ${error.message}`);
    recordError('daily-reading', error);
  }

  try {
    // 2. 知识库索引同步
    syncKnowledgeBase();
  } catch (error) {
    record('ERROR', `[run-once] 知识库同步异常: ${error.message}`);
    recordError('knowledge-sync', error);
  }

  try {
    runProductLoopPhase(dateKey);
  } catch (error) {
    record('ERROR', `[run-once] Product Loop 异常: ${error.message}`);
    recordError('product-loop', error);
  }

  try {
    runLearningRoadmapPhase(dateKey);
  } catch (error) {
    record('ERROR', `[run-once] Learning Roadmap 异常: ${error.message}`);
    recordError('learning-roadmap', error);
  }

  try {
    runTeamOpsPhase(dateKey);
  } catch (error) {
    record('ERROR', `[run-once] TeamOps 异常: ${error.message}`);
    recordError('teamops', error);
  }

  try {
    runFeynmanPhase(dateKey);
  } catch (error) {
    record('ERROR', `[run-once] Feynman 异常: ${error.message}`);
    recordError('feynman', error);
  }

  try {
    // 6. TrendShift Top10 采集
    runTrendShiftPhase(dateKey);
  } catch (error) {
    record('ERROR', `[run-once] TrendShift 异常: ${error.message}`);
    recordError('trendshift', error);
  }

  try {
    // 7. BotOps 工程拆解队列消费
    runQueueWorkerPhase(dateKey);
  } catch (error) {
    record('ERROR', `[run-once] Queue Worker 异常: ${error.message}`);
    recordError('queue-worker', error);
  }

  try {
    // 8. 写入调度日志
    appendLog(logFile, logLines);
  } catch (error) {
    record('ERROR', `[run-once] 日志写入失败: ${error.message}`);
  }

  // 4. 写入错误日志
  if (errors.length) {
    fs.writeFileSync(errorFile, errors.map((e) => JSON.stringify(e)).join('\n') + '\n');
    record('WARN', `写入 ${errors.length} 条错误到 ${errorFile}`);
  }

  record('INFO', `===== run-once 完成 ${dateKey} =====`);

  const summary = {
    ok: errors.length === 0,
    date: dateKey,
    logFile: path.relative(ROOT, logFile),
    errors: errors.length
  };

  console.log(JSON.stringify(summary, null, 2));
  process.exit(errors.length ? 1 : 0);
}

main();
