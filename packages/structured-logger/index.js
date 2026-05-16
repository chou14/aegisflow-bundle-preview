/**
 * 全链路 INTJ 结构化日志模块。
 *
 * 设计原则：
 *   - 每条日志必须包含 trace_id，方便 grep 串联全链路
 *   - 关键决策点记录 assumptions + decision + reason
 *   - 外部调用记录 cost（耗时）
 *   - 错误记录 full error message + context 而非仅 err.message
 *   - JSONL 格式，按天归档
 *
 * 日志字段说明：
 *   at          — ISO 时间戳
 *   module      — 模块名（twitter/site-reverse/analogy/scheduler/book-digest/...）
 *   op          — 操作名（fetch/api_call/reverse/detect/map/...）
 *   trace_id    — 全局追踪 ID，跨模块串联
 *   status      — ok | error | warn | info
 *   assumptions — 前置假设（数组）
 *   decision    — 当前决策
 *   reason      — 决策依据
 *   cost_ms     — 操作耗时
 *   extra       — 模块特定字段
 *
 * Java 类比：
 *   结构化日志 ≈ Spring AOP @Around 切面的结构化输出版 —
 *   每个操作被拦截后自动记录 trace_id + op + cost + status，
 *   类似 Sentinel 的 trace-log 模块。
 *
 * 使用方式：
 *   const { createLogger, chain } = require('@aegisflow/structured-logger');
 *   const log = createLogger({ root, module: 'twitter', traceId: 'xxx' });
 *   log.log({ op: 'fetch', status: 'ok', costMs: 230, extra: { tweets: 5 } });
 *   log.warn({ op: 'parse', event: 'github_url_not_found', extra: { text: '...' } });
 *   log.error({ op: 'api_call', error, extra: { url: '...' } });
 *
 *   // 串联: 在不同模块间传递 traceId
 *   const child = chain(parent, 'site-reverse');
 *   child.log({ op: 'reverse', status: 'ok', costMs: 1200 });
 */

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

function nowIso() {
  return new Date().toISOString();
}

/**
 * 生成不依赖 crypto 的简易 trace ID（Node < 14 fallback + 确定性场景）。
 */
function generateTraceId() {
  try {
    return crypto.randomUUID();
  } catch (_) {
    return `tr_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;
  }
}

function logDir(root) {
  return path.join(root, 'runtime', 'logs', 'personal-os');
}

function logFileName(date, module) {
  const d = (date || new Date()).toISOString().slice(0, 10);
  return `${module}-${d}.jsonl`;
}

/**
 * @param {Object} options
 * @param {string} options.root - 项目根目录
 * @param {string} options.module - 模块名
 * @param {string} [options.traceId] - 全局追踪 ID
 * @returns {Object} logger 对象
 */
function createLogger({ root, module, traceId }) {
  const mod = String(module || 'unknown');
  const actualTraceId = traceId || generateTraceId();

  function filePath() {
    return path.join(logDir(root), logFileName(null, mod));
  }

  function write(entry) {
    const fp = filePath();
    fs.mkdirSync(path.dirname(fp), { recursive: true });
    fs.appendFileSync(fp, JSON.stringify(entry) + '\n', 'utf8');
  }

  return {
    traceId: actualTraceId,

    /**
     * 记录一条结构化日志。
     * @param {Object} opts
     * @param {string} opts.op - 操作名
     * @param {string} opts.status - ok | error | warn | info
     * @param {number} [opts.costMs] - 操作耗时
     * @param {string[]} [opts.assumptions] - 前置假设
     * @param {string} [opts.decision] - 当前决策
     * @param {string} [opts.reason] - 决策依据
     * @param {Error|string} [opts.error] - 错误对象
     * @param {Object} [opts.extra] - 额外字段
     */
    log({ op, status, costMs, assumptions, decision, reason, error, extra = {} }) {
      const entry = {
        at: nowIso(),
        module: mod,
        trace_id: actualTraceId,
        op: String(op || 'unknown'),
        status: String(status || 'info')
      };

      if (costMs != null) entry.cost_ms = Number(costMs);
      if (Array.isArray(assumptions) && assumptions.length) entry.assumptions = assumptions;
      if (decision) entry.decision = String(decision);
      if (reason) entry.reason = String(reason);

      if (error) {
        entry.error = {
          message: String(error.message || error).slice(0, 500),
          code: error.code || null,
          stack: (error.stack || '').split('\n').slice(0, 5).join('\n')
        };
      }

      if (Object.keys(extra).length) {
        entry.extra = extra;
      }

      write(entry);
      return entry;
    },

    /** 快捷：操作成功 */
    ok(op, opts = {}) {
      return this.log({ op, status: 'ok', ...opts });
    },

    /** 快捷：警告 */
    warn(op, opts = {}) {
      return this.log({ op, status: 'warn', ...opts });
    },

    /** 快捷：错误 */
    errorLog(op, opts = {}) {
      return this.log({ op, status: 'error', ...opts });
    },

    /** 快捷：INFO 级别 */
    info(op, opts = {}) {
      return this.log({ op, status: 'info', ...opts });
    },

    /** 获取日志文件路径 */
    getFilePath() {
      return filePath();
    }
  };
}

/**
 * 从父 logger 派生子 logger（共享 traceId，切换 module）。
 * 用于跨模块日志串联。
 *
 * @param {Object} parentLogger - createLogger 返回的 logger 对象
 * @param {string} childModule - 子模块名
 */
function chain(parentLogger, childModule) {
  const mod = String(childModule || (parentLogger.module || 'unknown'));
  return createLogger({
    root: path.resolve(logDir(process.cwd()), '..', '..', '..'),
    module: mod,
    traceId: parentLogger.traceId
  });
}

module.exports = {
  createLogger,
  chain,
  generateTraceId,
  logDir,
  logFileName
};
