/**
 * AutopilotEngine — Codex 额度感知自动调度器主引擎
 * 
 * 核心能力：
 * 1. 任务队列管理
 * 2. Codex 窗口感知（不绕过限制）
 * 3. codex exec 调度
 * 4. rate limit 自动暂停/恢复
 * 5. 断点续跑
 * 6. 降级路由
 * 7. 飞书推送
 */

const fs = require('fs');
const path = require('path');
const { TaskPlanner } = require('./task-planner');
const { QuotaWindowManager } = require('./quota-window-manager');
const { CheckpointManager } = require('./checkpoint-manager');
const { FallbackRouter } = require('./fallback-router');
const { FeishuReporter } = require('./feishu-reporter');
const { CodexRunner } = require('./codex-runner');

class AutopilotEngine {
  constructor(opts = {}) {
    this.root = opts.root || process.cwd();
    this.taskPlanner = new TaskPlanner({ root: this.root });
    this.quotaManager = new QuotaWindowManager({
      root: this.root,
      config: opts.quotaConfig
    });
    this.checkpointManager = new CheckpointManager({ root: this.root });
    this.fallbackRouter = new FallbackRouter({ root: this.root });
    this.feishuReporter = new FeishuReporter({
      root: this.root,
      dryRun: opts.feishuDryRun !== false
    });
    this.codexRunner = new CodexRunner({ root: this.root });
    this._paused = opts.paused || false;
    this._running = false;
    this._ensureDirs();
  }

  _ensureDirs() {
    const dirs = [
      'runtime/codex/queue',
      'runtime/codex/running',
      'runtime/codex/checkpoints',
      'runtime/codex/logs',
      'runtime/codex/reports',
      'runtime/codex/handoffs'
    ];
    for (const d of dirs) {
      fs.mkdirSync(path.join(this.root, d), { recursive: true });
    }
  }

  /** 入队一个任务 */
  enqueueTask(params) {
    const job = this.taskPlanner.enqueue(params);
    this.feishuReporter.reportStepStatus({
      job_id: job.job_id,
      status: 'QUEUED',
      title: job.title,
      step_count: job.steps.length
    });
    return job;
  }

  /** 单次巡检执行 */
  async runOnce(opts = {}) {
    if (this._paused && !opts.force) {
      return { status: 'PAUSED', reason: 'manually paused' };
    }

    if (this._running) {
      return { status: 'ALREADY_RUNNING' };
    }

    this._running = true;

    try {
      // 1. 检查 Codex 可用性
      const codexAvailable = this.quotaManager.isCodexAvailable();

      // 2. 获取下一个待执行 Job
      let job = this.taskPlanner.getNextQueuedJob();

      if (!job) {
        return { status: 'IDLE', reason: 'no jobs in queue' };
      }

      // 3. 获取当前 Step
      const currentStep = this.taskPlanner.getCurrentStep(job);
      if (!currentStep) {
        return { status: 'IDLE', reason: 'no steps remaining', job_id: job.job_id };
      }

      // 4. 判断是否需要 Codex
      const needsCodex = currentStep.requires_codex !== false;

      if (needsCodex && !codexAvailable) {
        // Codex 不可用，尝试降级
        if (this.fallbackRouter.canFallback(currentStep)) {
          const handoff = this.fallbackRouter.createHandoff(currentStep);
          this.feishuReporter.reportStepStatus({
            job_id: job.job_id,
            step_id: currentStep.step_id,
            status: 'FALLBACK',
            handoff_id: handoff.handoff_id
          });
          this.taskPlanner.updateJob(job.job_id, {
            status: 'WAITING_FOR_CODEX_WINDOW'
          });
          return {
            status: 'FALLBACK',
            job_id: job.job_id,
            step_id: currentStep.step_id,
            handoff_id: handoff.handoff_id
          };
        }

        // 不能降级，进入等待
        const nextWindow = this.quotaManager.estimateNextWindow();
        this.taskPlanner.updateJob(job.job_id, {
          status: 'WAITING_FOR_CODEX_WINDOW'
        });
        this.feishuReporter.reportPause({
          reason: 'codex_unavailable',
          current_step: currentStep.step_id,
          completed_steps: job.current_step_index,
          total_steps: job.steps.length,
          estimated_resume: nextWindow.toISOString()
        });
        return {
          status: 'WAITING_FOR_CODEX_WINDOW',
          job_id: job.job_id,
          step_id: currentStep.step_id,
          estimated_resume: nextWindow.toISOString()
        };
      }

      // 5. 更新 Job 状态为运行中
      this.taskPlanner.updateJob(job.job_id, { status: 'CODEX_RUNNING' });
      this.quotaManager.incrementActiveRuns();

      // 6. 执行 codex
      const runResult = this.codexRunner.execute(currentStep, {
        dryRun: opts.dryRun !== false
      });

      this.quotaManager.decrementActiveRuns();

      // 7. 处理执行结果
      if (runResult.status === 'RATE_LIMITED') {
        // 频率限制
        const rateLimitEvent = this.quotaManager.recordRateLimit(
          'rate_limit_from_codex_exec',
          currentStep.step_id
        );

        this.taskPlanner.updateJob(job.job_id, {
          status: 'RATE_LIMITED'
        });
        this.taskPlanner.updateJob(job.job_id, {
          rate_limit_events: [
            ...(job.rate_limit_events || []),
            rateLimitEvent
          ]
        });

        // 创建 checkpoint
        this.checkpointManager.create({
          jobId: job.job_id,
          stepId: currentStep.step_id,
          runId: runResult.run_id,
          status: 'RATE_LIMITED',
          estimatedResumeAt: rateLimitEvent.estimated_resume,
          handoffNotes: `Rate limited at step ${currentStep.step_id}. Handoff ready for next window.`,
          requiredActions: ['wait_for_next_window', 're-run_step']
        });

        this.feishuReporter.reportPause({
          reason: 'rate_limited',
          current_step: currentStep.step_id,
          completed_steps: job.current_step_index,
          total_steps: job.steps.length,
          estimated_resume: rateLimitEvent.estimated_resume
        });

        this._running = false;
        return {
          status: 'RATE_LIMITED',
          job_id: job.job_id,
          step_id: currentStep.step_id,
          estimated_resume: rateLimitEvent.estimated_resume
        };
      }

      if (runResult.status === 'FAILED') {
        // 失败
        this.checkpointManager.create({
          jobId: job.job_id,
          stepId: currentStep.step_id,
          runId: runResult.run_id,
          status: 'FAILED',
          outputSummary: `Exit code: ${runResult.exit_code}`,
          handoffNotes: `Step ${currentStep.step_id} failed. Needs human review.`,
          requiredActions: ['review_failure', 'fix_issues', 're-run_step']
        });

        this.taskPlanner.updateJob(job.job_id, {
          status: 'FAILED',
          handoff: {
            last_completed_step: job.steps[Math.max(0, job.current_step_index - 1)]?.step_id || null,
            last_checkpoint_at: new Date().toISOString(),
            pending_step: currentStep.step_id,
            notes: `Step ${currentStep.step_id} failed with exit code ${runResult.exit_code}`
          }
        });

        this.feishuReporter.reportFailure({
          job_id: job.job_id,
          step_id: currentStep.step_id,
          error: `Exit code: ${runResult.exit_code}`,
          needs_human: true
        });

        this._running = false;
        return {
          status: 'FAILED',
          job_id: job.job_id,
          step_id: currentStep.step_id,
          exit_code: runResult.exit_code
        };
      }

      // 8. 成功通过
      // 跑验收命令
      const acceptanceResults = this.codexRunner.runAcceptance(currentStep);
      const allPassed = acceptanceResults.every(r => r.passed);

      // 创建 checkpoint
      this.checkpointManager.create({
        jobId: job.job_id,
        stepId: currentStep.step_id,
        runId: runResult.run_id,
        status: allPassed ? 'COMPLETED' : 'FAILED',
        gitCommit: runResult.git_commit || null,
        gitDiffFile: runResult.diff_file || null,
        acceptancePassed: acceptanceResults.map(r => r.passed),
        acceptanceCommands: acceptanceResults.map(r => r.command),
        handoffNotes: allPassed
          ? `Step ${currentStep.step_id} completed successfully.`
          : `Step ${currentStep.step_id} passed codex but acceptance failed.`
      });

      // 推进到下一步
      if (allPassed) {
        this.taskPlanner.advanceToNextStep(job.job_id);
      }

      // 飞书报告
      job = this.taskPlanner.loadJob(job.job_id);
      this.feishuReporter.reportJobProgress({
        job_id: job.job_id,
        status: job.status,
        current_step: currentStep.step_id,
        completed_steps: job.current_step_index,
        total_steps: job.steps.length,
        codex_available: this.quotaManager.isCodexAvailable(),
        last_passed_acceptance: allPassed ? (currentStep.acceptance?.[0] || 'all') : 'none',
        failed_items: allPassed ? 'none' : acceptanceResults.filter(r => !r.passed).map(r => r.command).join(', '),
        needs_human: !allPassed
      });

      this._running = false;
      return {
        status: allPassed ? 'PASSED' : 'FAILED',
        job_id: job.job_id,
        step_id: currentStep.step_id,
        acceptance_results: acceptanceResults,
        all_passed: allPassed,
        job_status: job.status,
        next_step_index: job.current_step_index
      };
    } catch (err) {
      this._running = false;
      return {
        status: 'ERROR',
        error: String(err.message || err)
      };
    }
  }

  /** 排空窗口模式：在剩余窗口时间内跑尽可能多的 step */
  async drainWindow(opts = {}) {
    const maxHours = opts.hours || 4.5;
    const maxMinutes = maxHours * 60;
    const startTime = Date.now();
    const results = [];
    const maxDuration = maxMinutes * 60 * 1000;

    while (true) {
      const elapsed = Date.now() - startTime;
      if (elapsed >= maxDuration) {
        results.push({ status: 'WINDOW_EXPIRED', elapsed_minutes: Math.floor(elapsed / 60000) });
        break;
      }

      const remainingMinutes = this.quotaManager.remainingWindowMinutes();
      if (remainingMinutes <= this.quotaManager.config.conservative_buffer_minutes) {
        results.push({
          status: 'WINDOW_CLOSING',
          reason: `only ${remainingMinutes}min remaining, below ${this.quotaManager.config.conservative_buffer_minutes}min buffer`,
          elapsed_minutes: Math.floor(elapsed / 60000)
        });
        break;
      }

      const result = await this.runOnce({ ...opts, dryRun: opts.dryRun !== false });

      results.push(result);

      // 停止条件
      if (result.status === 'IDLE') break;
      if (result.status === 'FAILED') break;
      if (result.status === 'NEEDS_HUMAN') break;
      if (result.status === 'RATE_LIMITED') break;
      if (result.status === 'PAUSED') break;
      if (result.status === 'COMPLETED') break;
    }

    return results;
  }

  /** 暂停自动调度 */
  pause() {
    this._paused = true;
    this.feishuReporter.reportPause({
      reason: 'manual_pause',
      current_step: 'N/A',
      completed_steps: 0,
      total_steps: 0,
      estimated_resume: 'manual_resume_required'
    });
    return { status: 'PAUSED', paused_at: new Date().toISOString() };
  }

  /** 恢复自动调度 */
  resume() {
    this._paused = false;
    return { status: 'RESUMED', resumed_at: new Date().toISOString() };
  }

  /** 获取完整状态 */
  getStatus() {
    const quotaStatus = this.quotaManager.getStatus();
    const queue = this.taskPlanner.listQueue();
    const handoffs = this.fallbackRouter.listPendingHandoffs();

    return {
      autopilot: {
        paused: this._paused,
        running: this._running,
        uptime: process.uptime()
      },
      quota: quotaStatus,
      queue: {
        total: queue.length,
        active: queue.filter(j => j.status === 'CODEX_RUNNING').length,
        waiting: queue.filter(j => j.status === 'WAITING_FOR_CODEX_WINDOW').length,
        jobs: queue.map(j => ({
          job_id: j.job_id,
          title: j.title,
          domain: j.domain,
          priority: j.priority,
          status: j.status,
          progress: `${j.current_step_index}/${j.steps.length}`,
          current_step: j.steps[j.current_step_index]?.step_id || null
        }))
      },
      handoffs: {
        pending: handoffs.length,
        items: handoffs.map(h => ({
          handoff_id: h.handoff_id,
          job_id: h.job_id,
          step_id: h.step_id,
          type: h.fallback_task_type
        }))
      },
      codex_report: {
        status: quotaStatus.available ? '可用' : (
          quotaStatus.window_open ? '已达并发上限' : '窗口关闭中'
        ),
        remaining_minutes: quotaStatus.remaining_minutes,
        next_window: quotaStatus.next_window_estimate,
        recent_rate_limits: quotaStatus.recent_events
      }
    };
  }
}

module.exports = { AutopilotEngine };
