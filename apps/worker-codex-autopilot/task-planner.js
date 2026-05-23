/**
 * TaskPlanner — 任务拆分与规划器
 * 
 * 将大需求拆为可恢复的 StepSpec 单元。
 * 每个 Step 10-40 分钟内可完成，失败可重试。
 */

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

class TaskPlanner {
  /**
   * @param {object} opts
   * @param {string} opts.root
   */
  constructor(opts = {}) {
    this.root = opts.root || process.cwd();
    this.queueDir = path.join(this.root, 'runtime', 'codex', 'queue');
    this.reportsDir = path.join(this.root, 'runtime', 'codex', 'reports');
    this._ensureDirs();
  }

  _ensureDirs() {
    fs.mkdirSync(this.queueDir, { recursive: true });
    fs.mkdirSync(this.reportsDir, { recursive: true });
  }

  /**
   * 入队一个新任务
   * @param {object} params
   * @param {string} params.title - 任务标题
   * @param {string} params.domain - 任务域
   * @param {string} params.priority - P0/P1/P2/P3
   * @param {string} params.prompt - 任务 prompt
   * @param {string} params.repo - 仓库目录（相对于项目根）
   * @param {object} [params.meta] - 额外元数据
   * @returns {object} 创建的 Job
   */
  enqueue(params) {
    const jobId = this._generateJobId(params.domain, params.priority);
    const jobDir = path.join(this.queueDir, jobId);
    fs.mkdirSync(jobDir, { recursive: true });

    // 写下原始 prompt
    const promptFile = path.join(jobDir, 'original.prompt.md');
    fs.writeFileSync(promptFile, params.prompt || '# No prompt provided\n');

    // 生成 StepSpec 列表
    const steps = this._decomposeSteps(jobId, params);

    const job = {
      job_id: jobId,
      title: params.title,
      domain: params.domain,
      priority: params.priority,
      status: 'QUEUED',
      steps,
      current_step_index: 0,
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
      git_branch: 'autopilot/' + jobId,
      repo: params.repo || path.basename(this.root),
      meta: params.meta || {},
      rate_limit_events: [],
      handoff: null
    };

    // 写入每个 Step 的 prompt 文件
    for (const step of steps) {
      const stepPromptFile = path.join(jobDir, step.step_id + '.prompt.md');
      fs.writeFileSync(stepPromptFile, this._generateStepPrompt(step, params.prompt));
      step.prompt_file = path.relative(this.root, stepPromptFile);
    }

    // 写 Job 文件
    const jobFile = path.join(jobDir, 'job.json');
    fs.writeFileSync(jobFile, JSON.stringify(job, null, 2));

    return job;
  }

  _generateJobId(domain, priority) {
    const ts = Date.now();
    const suffix = crypto.randomUUID().slice(0, 6);
    return 'job_' + domain + '_' + priority + '_' + ts + '_' + suffix;
  }

  /**
   * 将任务拆为多个 StepSpec
   * 拆分原则：每个 step 10-40 分钟可完成
   */
  _decomposeSteps(jobId, params) {
    const repo = params.repo || path.basename(this.root);
    const branch = 'autopilot/' + jobId;

    // 默认拆分策略
    const stepTemplates = [
      {
        suffix: 'step_001',
        title_suffix: '— 需求分析与设计',
        allowed: ['docs/**', 'schemas/**', 'policies/**', 'templates/**'],
        acceptance: [],
        priority: 2,
        requiresCodex: false
      },
      {
        suffix: 'step_002',
        title_suffix: '— 核心实现',
        allowed: ['packages/**', 'apps/**', 'scripts/**'],
        acceptance: [],
        priority: 1,
        requiresCodex: true
      },
      {
        suffix: 'step_003',
        title_suffix: '— 测试与验收',
        allowed: ['scripts/acceptance/**', 'scripts/**', 'runtime/**'],
        acceptance: [],
        priority: 1,
        requiresCodex: true
      },
      {
        suffix: 'step_004',
        title_suffix: '— 文档与清理',
        allowed: ['docs/**', 'README.md', 'templates/**'],
        acceptance: [],
        priority: 3,
        requiresCodex: false
      }
    ];

    return stepTemplates.map((t, i) => ({
      job_id: jobId,
      step_id: t.suffix,
      title: params.title + ' ' + t.title_suffix,
      repo,
      branch,
      allowed_files: t.allowed.map(a => repo + '/' + a),
      acceptance: t.acceptance,
      prompt_file: 'runtime/codex/queue/' + jobId + '/' + t.suffix + '.prompt.md',
      priority: t.priority,
      max_minutes: 40,
      max_files: 12,
      requires_codex: t.requiresCodex,
      dependencies: i > 0 ? [stepTemplates[i - 1].suffix] : [],
      metadata: { domain: params.domain, original_priority: params.priority }
    }));
  }

  _generateStepPrompt(step, originalPrompt) {
    var BT = String.fromCharCode(96);
    var acceptanceLines = step.acceptance.length > 0
      ? step.acceptance.map(function(c) { return '- ' + BT + c + BT; }).join('\n')
      : '- 暂无自动化验收命令';

    return [
      '# ' + step.title,
      '',
      '## 原始需求',
      '',
      originalPrompt,
      '',
      '## 本步骤要求',
      '',
      '- 允许修改的文件：' + step.allowed_files.join(', '),
      '- 最大执行时间：' + step.max_minutes + ' 分钟',
      '- 需要 Codex：' + (step.requires_codex ? '是' : '否'),
      '',
      '## 验收命令',
      '',
      acceptanceLines,
      '',
      '## 完成标准',
      '',
      '1. 代码实现完成且功能正确',
      '2. 验收命令全部返回 0',
      '3. 不修改 allowed_files 范围以外的文件',
      ''
    ].join('\n');
  }

  /** 从队列中加载一个 Job */
  loadJob(jobId) {
    const jobFile = path.join(this.queueDir, jobId, 'job.json');
    if (!fs.existsSync(jobFile)) return null;
    return JSON.parse(fs.readFileSync(jobFile, 'utf-8'));
  }

  /** 更新 Job 状态 */
  updateJob(jobId, updates) {
    const jobFile = path.join(this.queueDir, jobId, 'job.json');
    if (!fs.existsSync(jobFile)) return null;
    const job = JSON.parse(fs.readFileSync(jobFile, 'utf-8'));
    Object.assign(job, updates, { updated_at: new Date().toISOString() });
    fs.writeFileSync(jobFile, JSON.stringify(job, null, 2));
    return job;
  }

  /** 列出所有队列中的 Job */
  listQueue() {
    try {
      const dirs = fs.readdirSync(this.queueDir, { withFileTypes: true })
        .filter(d => d.isDirectory());

      return dirs.map(d => {
        const jobFile = path.join(this.queueDir, d.name, 'job.json');
        if (!fs.existsSync(jobFile)) return null;
        return JSON.parse(fs.readFileSync(jobFile, 'utf-8'));
      }).filter(Boolean).sort((a, b) => {
        const pOrder = { 'P0': 0, 'P1': 1, 'P2': 2, 'P3': 3 };
        return (pOrder[a.priority] || 9) - (pOrder[b.priority] || 9);
      });
    } catch (_) {
      return [];
    }
  }

  /** 获取下一个待执行的 Job（优先级最高、未完成） */
  getNextQueuedJob() {
    const queue = this.listQueue();
    return queue.find(j =>
      ['QUEUED', 'WAITING_FOR_CODEX_WINDOW', 'PLANNED'].includes(j.status)
    ) || null;
  }

  /** 获取当前活跃的 StepSpec */
  getCurrentStep(job) {
    if (!job || !job.steps || job.current_step_index >= job.steps.length) return null;
    return job.steps[job.current_step_index];
  }

  /** 推进到下一步 */
  advanceToNextStep(jobId) {
    const job = this.loadJob(jobId);
    if (!job) return null;
    const nextIndex = job.current_step_index + 1;
    if (nextIndex >= job.steps.length) {
      return this.updateJob(jobId, {
        status: 'COMPLETED',
        current_step_index: nextIndex,
        completed_at: new Date().toISOString()
      });
    }
    return this.updateJob(jobId, {
      current_step_index: nextIndex,
      status: 'QUEUED'
    });
  }
}

module.exports = { TaskPlanner };
