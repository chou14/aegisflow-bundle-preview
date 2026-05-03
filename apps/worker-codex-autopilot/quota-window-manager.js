/**
 * QuotaWindowManager — Codex 额度窗口感知器
 * 
 * 不绕过频率限制。只做检测、记录、估算下一窗口。
 * 可配置窗口模式：rolling_window / fixed_schedule / manual。
 */

const fs = require('fs');
const path = require('path');

class QuotaWindowManager {
  /**
   * @param {object} opts
   * @param {string} opts.root - 项目根目录
   * @param {object} [opts.config] - 覆盖默认配置
   */
  constructor(opts = {}) {
    this.root = opts.root || process.cwd();
    this.config = {
      provider: 'codex',
      mode: 'rolling_window',
      window_hours: 5,
      conservative_buffer_minutes: 15,
      user_defined_reset_times: [],
      enabled: true,
      max_parallel_codex_runs: 1,
      cooldown_strategy: 'wait_until_next_window',
      ...(opts.config || {})
    };

    this._lastRateLimitAt = null;
    this._nextWindowEstimate = null;
    this._windowOpen = true;
    this._activeRuns = 0;
    this._eventsFile = path.join(this.root, 'runtime', 'codex', 'rate-limit-events.jsonl');
    this._ensureDirs();
    this._loadLastEvent();
  }

  _ensureDirs() {
    fs.mkdirSync(path.dirname(this._eventsFile), { recursive: true });
  }

  _loadLastEvent() {
    try {
      if (fs.existsSync(this._eventsFile)) {
        const lines = fs.readFileSync(this._eventsFile, 'utf-8').trim().split('\n').filter(Boolean);
        if (lines.length > 0) {
          const last = JSON.parse(lines[lines.length - 1]);
          this._lastRateLimitAt = new Date(last.at);
          this._nextWindowEstimate = new Date(last.estimated_resume);
          this._windowOpen = new Date() >= this._nextWindowEstimate;
        }
      }
    } catch (_) {
      // 文件损坏或不存在，重置状态
    }
  }

  /** 检查 Codex 当前是否可用 */
  isCodexAvailable() {
    if (!this.config.enabled) return true; // 额度感知关闭时总是可用
    if (this.config.mode === 'manual') return true;
    if (this._activeRuns >= this.config.max_parallel_codex_runs) return false;
    return this._windowOpen;
  }

  /** 获取下一可用窗口的估算时间 */
  estimateNextWindow() {
    if (this._nextWindowEstimate && this._nextWindowEstimate > new Date()) {
      return this._nextWindowEstimate;
    }

    if (this.config.mode === 'rolling_window') {
      const now = new Date();
      const baseTime = this._lastRateLimitAt || now;
      const next = new Date(baseTime.getTime() + this.config.window_hours * 3600 * 1000);
      this._nextWindowEstimate = next;
      return next;
    }

    if (this.config.mode === 'fixed_schedule') {
      const now = new Date();
      const resetTimes = this.config.user_defined_reset_times || [];
      resetTimes.sort();

      const today = now.toISOString().slice(0, 10);
      for (const t of resetTimes) {
        const candidate = new Date(`${today}T${t}:00Z`);
        if (candidate > now) return candidate;
      }

      // 今天的重置时间都已过，取明天的第一个
      if (resetTimes.length > 0) {
        const tomorrow = new Date(now);
        tomorrow.setDate(tomorrow.getDate() + 1);
        const tomorrowStr = tomorrow.toISOString().slice(0, 10);
        return new Date(`${tomorrowStr}T${resetTimes[0]}:00Z`);
      }
    }

    // fallback: 默认 5 小时后
    return new Date(Date.now() + 5 * 3600 * 1000);
  }

  /** 获取当前窗口剩余可用分钟数 */
  remainingWindowMinutes() {
    if (!this._lastRateLimitAt) return this.config.window_hours * 60;
    
    const elapsed = (Date.now() - this._lastRateLimitAt.getTime()) / 60000;
    const total = this.config.window_hours * 60 - this.config.conservative_buffer_minutes;
    const remaining = total - elapsed;
    return Math.max(0, Math.floor(remaining));
  }

  /** 记录一次 rate limit 事件 */
  recordRateLimit(reason = 'rate_limit_detected', stepId = null) {
    const now = new Date();
    const estimatedResume = this.estimateNextWindow();

    const event = {
      at: now.toISOString(),
      reason,
      step_id: stepId || null,
      estimated_resume: estimatedResume.toISOString(),
      window_hours: this.config.window_hours,
      cooldown_strategy: this.config.cooldown_strategy
    };

    this._lastRateLimitAt = now;
    this._nextWindowEstimate = estimatedResume;
    this._windowOpen = false;

    fs.mkdirSync(path.dirname(this._eventsFile), { recursive: true });
    fs.appendFileSync(this._eventsFile, JSON.stringify(event) + '\n');

    return event;
  }

  /** 标记窗口已恢复（手动或自动检测） */
  markWindowOpen() {
    this._windowOpen = true;
    this._activeRuns = 0;
  }

  /** 增加活跃运行数 */
  incrementActiveRuns() {
    this._activeRuns++;
    if (this._activeRuns >= this.config.max_parallel_codex_runs) {
      // 达到并发上限时不算窗口关闭，但 isCodexAvailable 会返回 false
    }
  }

  /** 减少活跃运行数 */
  decrementActiveRuns() {
    this._activeRuns = Math.max(0, this._activeRuns - 1);
  }

  /** 获取历史 rate limit 事件 */
  getRateLimitHistory(limit = 20) {
    try {
      if (!fs.existsSync(this._eventsFile)) return [];
      const lines = fs.readFileSync(this._eventsFile, 'utf-8').trim().split('\n').filter(Boolean);
      return lines.slice(-limit).map(l => JSON.parse(l));
    } catch (_) {
      return [];
    }
  }

  /** 获取当前额度状态摘要 */
  getStatus() {
    return {
      provider: this.config.provider,
      mode: this.config.mode,
      window_hours: this.config.window_hours,
      window_open: this._windowOpen,
      active_runs: this._activeRuns,
      max_parallel_runs: this.config.max_parallel_codex_runs,
      available: this.isCodexAvailable(),
      remaining_minutes: this.remainingWindowMinutes(),
      last_rate_limit_at: this._lastRateLimitAt ? this._lastRateLimitAt.toISOString() : null,
      next_window_estimate: this._nextWindowEstimate ? this._nextWindowEstimate.toISOString() : null,
      cooldown_strategy: this.config.cooldown_strategy,
      recent_events: this.getRateLimitHistory(5).length
    };
  }
}

module.exports = { QuotaWindowManager };
