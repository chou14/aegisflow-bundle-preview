/**
 * FeishuReporter — Codex Autopilot 飞书推送报告器
 * 
 * 默认 dry-run 模式。将状态推送到 runtime/feishu-dryrun/ 目录。
 */

const fs = require('fs');
const path = require('path');

class FeishuReporter {
  /**
   * @param {object} opts
   * @param {string} opts.root
   * @param {boolean} [opts.dryRun=true]
   */
  constructor(opts = {}) {
    this.root = opts.root || process.cwd();
    this.dryRun = opts.dryRun !== false;
    this.dryRunDir = path.join(this.root, 'runtime', 'feishu-dryrun');
    this._ensureDirs();
  }

  _ensureDirs() {
    fs.mkdirSync(this.dryRunDir, { recursive: true });
  }

  _writeDryRun(type, payload) {
    const date = new Date().toISOString().slice(0, 10);
    const ts = new Date().toISOString().replace(/[:.]/g, '-');
    const filename = `${date}-codex-${type}-${ts}.json`;
    const filePath = path.join(this.dryRunDir, filename);
    fs.writeFileSync(filePath, JSON.stringify(payload, null, 2));
    return { dryRun: true, file: filePath };
  }

  /** 报告 step 状态 */
  reportStepStatus(status) {
    const payload = {
      type: 'codex_autopilot_step',
      ...status,
      reported_at: new Date().toISOString()
    };

    if (this.dryRun) {
      return this._writeDryRun('step', payload);
    }

    return { sent: true, payload };
  }

  /** 报告 Job 进度 */
  reportJobProgress(progress) {
    const payload = {
      type: 'codex_autopilot_progress',
      title: 'Codex Autopilot 进度',
      ...progress,
      reported_at: new Date().toISOString()
    };

    const card = this._generateProgressCard(payload);

    if (this.dryRun) {
      return this._writeDryRun('progress', { payload, card });
    }

    return { sent: true, payload, card };
  }

  /** 报告 rate limit 暂停 */
  reportPause(reason) {
    const payload = {
      type: 'codex_autopilot_pause',
      title: 'Codex Autopilot 暂停',
      ...reason,
      reported_at: new Date().toISOString()
    };

    const card = {
      header: { title: { tag: 'plain_text', content: '⏸ Codex Autopilot 已暂停' } },
      elements: [
        { tag: 'div', text: { tag: 'lark_md', content: `**原因：**${reason.reason || 'rate limited'}\n**当前步骤：**${reason.current_step || 'N/A'}\n**已完成：**${reason.completed_steps || 0}/${reason.total_steps || '?'}\n**预计恢复：**${reason.estimated_resume || '下一窗口'}` } }
      ]
    };

    if (this.dryRun) {
      return this._writeDryRun('pause', { payload, card });
    }

    return { sent: true, payload, card };
  }

  /** 报告 Job 失败 */
  reportFailure(failure) {
    const payload = {
      type: 'codex_autopilot_failure',
      title: 'Codex Autopilot 步骤失败',
      ...failure,
      reported_at: new Date().toISOString()
    };

    const card = {
      header: { title: { tag: 'plain_text', content: '❌ Codex Autopilot 步骤失败' } },
      elements: [
        { tag: 'div', text: { tag: 'lark_md', content: `**Job：**${failure.job_id || 'N/A'}\n**步骤：**${failure.step_id || 'N/A'}\n**错误：**${failure.error || 'unknown'}\n**需要人工介入：**是` } }
      ]
    };

    if (this.dryRun) {
      return this._writeDryRun('failure', { payload, card });
    }

    return { sent: true, payload, card };
  }

  /** 报告状态摘要 */
  reportStatusSummary(summary) {
    const payload = {
      type: 'codex_autopilot_status',
      title: 'Codex Autopilot 状态',
      ...summary,
      reported_at: new Date().toISOString()
    };

    const card = this._generateProgressCard({
      title: 'Codex Autopilot 状态',
      ...summary
    });

    if (this.dryRun) {
      return this._writeDryRun('status', { payload, card });
    }

    return { sent: true, payload, card };
  }

  _generateProgressCard(data) {
    const statusEmoji = {
      'CODEX_RUNNING': '🔄',
      'WAITING_FOR_CODEX_WINDOW': '⏳',
      'QUEUED': '📋',
      'PASSED': '✅',
      'FAILED': '❌',
      'RATE_LIMITED': '🚫',
      'NEEDS_HUMAN': '👤',
      'PAUSED': '⏸',
      'COMPLETED': '🎉'
    };

    const emoji = statusEmoji[data.status] || '📌';

    return {
      header: { title: { tag: 'plain_text', content: `${emoji} ${data.title || 'Codex Autopilot'}` } },
      elements: [
        { tag: 'div', text: { tag: 'lark_md', content:
          `**状态：**${data.status || 'N/A'}\n` +
          `**Codex 可用：**${data.codex_available ? '是' : '否'}\n` +
          `**当前 Job：**${data.job_id || '无'}\n` +
          `**当前步骤：**${data.current_step || 'N/A'}\n` +
          `**进度：**${data.completed_steps || 0}/${data.total_steps || '?'}\n` +
          `**最近通过验收：**${data.last_passed_acceptance || '无'}\n` +
          `**失败项：**${data.failed_items || '无'}\n` +
          `**需要决策：**${data.needs_human ? '是' : '否'}`
        } }
      ]
    };
  }
}

module.exports = { FeishuReporter };
