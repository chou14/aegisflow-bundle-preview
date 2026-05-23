/**
 * CheckpointManager — 断点续跑管理器
 * 
 * 每个 Step 执行后自动保存 checkpoint。
 * 支持恢复、查询、清理。
 */

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

class CheckpointManager {
  /**
   * @param {object} opts
   * @param {string} opts.root - 项目根目录
   */
  constructor(opts = {}) {
    this.root = opts.root || process.cwd();
    this.checkpointsDir = path.join(this.root, 'runtime', 'codex', 'checkpoints');
    this._ensureDirs();
  }

  _ensureDirs() {
    fs.mkdirSync(this.checkpointsDir, { recursive: true });
  }

  /**
   * 创建一个 checkpoint
   * @param {object} params
   * @param {string} params.jobId
   * @param {string} params.stepId
   * @param {string} params.runId
   * @param {'COMPLETED'|'RATE_LIMITED'|'FAILED'|'TIMEOUT'} params.status
   * @param {object} [params.extra]
   */
  create(params) {
    const checkpointId = `ckpt_${Date.now()}_${crypto.randomUUID().slice(0, 8)}`;
    const checkpoint = {
      checkpoint_id: checkpointId,
      job_id: params.jobId,
      step_id: params.stepId,
      run_id: params.runId || null,
      created_at: new Date().toISOString(),
      status: params.status,
      git_commit: params.gitCommit || null,
      git_diff_file: params.gitDiffFile || null,
      acceptance_passed: params.acceptancePassed || [],
      acceptance_commands: params.acceptanceCommands || [],
      output_summary: params.outputSummary || null,
      error_summary: params.errorSummary || null,
      handoff_notes: params.handoffNotes || null,
      resume_from: {
        can_resume: params.status !== 'FAILED',
        resume_step_id: params.resumeStepId || params.stepId,
        estimated_resume_at: params.estimatedResumeAt || null,
        required_actions: params.requiredActions || []
      }
    };

    const filePath = path.join(this.checkpointsDir, `${checkpointId}.json`);
    fs.writeFileSync(filePath, JSON.stringify(checkpoint, null, 2));
    return checkpoint;
  }

  /** 获取指定 checkpoint */
  get(checkpointId) {
    const filePath = path.join(this.checkpointsDir, `${checkpointId}.json`);
    if (!fs.existsSync(filePath)) return null;
    return JSON.parse(fs.readFileSync(filePath, 'utf-8'));
  }

  /** 列出某个 Job 的所有 checkpoint */
  listByJob(jobId) {
    try {
      const files = fs.readdirSync(this.checkpointsDir).filter(f => f.endsWith('.json'));
      const checkpoints = [];
      for (const f of files) {
        const c = JSON.parse(fs.readFileSync(path.join(this.checkpointsDir, f), 'utf-8'));
        if (c.job_id === jobId) checkpoints.push(c);
      }
      checkpoints.sort((a, b) => new Date(a.created_at) - new Date(b.created_at));
      return checkpoints;
    } catch (_) {
      return [];
    }
  }

  /** 获取某个 Job 的最新 checkpoint */
  getLatestByJob(jobId) {
    const list = this.listByJob(jobId);
    return list.length > 0 ? list[list.length - 1] : null;
  }

  /** 列出所有 checkpoint 摘要 */
  listAll(limit = 50) {
    try {
      const files = fs.readdirSync(this.checkpointsDir).filter(f => f.endsWith('.json'));
      const items = files.map(f => JSON.parse(fs.readFileSync(path.join(this.checkpointsDir, f), 'utf-8')));
      items.sort((a, b) => new Date(b.created_at) - new Date(a.created_at));
      return items.slice(0, limit);
    } catch (_) {
      return [];
    }
  }

  /** 清理指定天数之前的 checkpoint */
  cleanupBefore(days = 7) {
    const cutoff = Date.now() - days * 24 * 3600 * 1000;
    const files = fs.readdirSync(this.checkpointsDir).filter(f => f.endsWith('.json'));
    let removed = 0;
    for (const f of files) {
      const filePath = path.join(this.checkpointsDir, f);
      const stat = fs.statSync(filePath);
      if (stat.mtimeMs < cutoff) {
        fs.unlinkSync(filePath);
        removed++;
      }
    }
    return removed;
  }
}

module.exports = { CheckpointManager };
