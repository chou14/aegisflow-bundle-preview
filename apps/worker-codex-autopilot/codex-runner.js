/**
 * CodexRunner — codex exec 封装器
 * 
 * 封装单次 codex exec 调用。
 * 包含：worktree 准备、sandbox 参数、stdout/stderr 捕获、git diff 保存。
 */

const { spawnSync } = require('child_process');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

class CodexRunner {
  /**
   * @param {object} opts
   * @param {string} opts.root - 项目根目录
   * @param {object} [opts.sandboxPolicy]
   */
  constructor(opts = {}) {
    this.root = opts.root || process.cwd();
    this.codexBin = opts.codexBin || process.env.CODEX_BIN || 'codex';
    this.logsDir = path.join(this.root, 'runtime', 'codex', 'logs');
    this.runsDir = path.join(this.root, 'runtime', 'codex', 'running');
    this._ensureDirs();
  }

  _ensureDirs() {
    fs.mkdirSync(this.logsDir, { recursive: true });
    fs.mkdirSync(this.runsDir, { recursive: true });
  }

  /**
   * 执行一个 StepSpec（dry-run 模式：不实际调用 codex exec）
   * @param {object} stepSpec - StepSpec 对象
   * @param {object} [opts]
   * @param {boolean} [opts.dryRun=true] - 是否 dry-run
   * @param {boolean} [opts.skipGitWorktree=false] - 是否跳过 git worktree
   * @returns {object} CodexRun 记录
   */
  execute(stepSpec, opts = {}) {
    const dryRun = opts.dryRun !== false;
    const runId = `run_${Date.now()}_${crypto.randomUUID().slice(0, 8)}`;
    const startedAt = new Date().toISOString();

    const run = {
      run_id: runId,
      job_id: stepSpec.job_id,
      step_id: stepSpec.step_id,
      started_at: startedAt,
      status: 'RUNNING',
      stdout_file: path.join(this.logsDir, `${runId}.stdout.log`),
      stderr_file: path.join(this.logsDir, `${runId}.stderr.log`),
      git_branch: stepSpec.branch,
      worktree_path: this._worktreePath(stepSpec),
      acceptance_results: []
    };

    // 写运行中状态
    fs.writeFileSync(
      path.join(this.runsDir, `${runId}.json`),
      JSON.stringify(run, null, 2)
    );

    if (dryRun) {
      return this._simulateExecution(run, stepSpec);
    }

    return this._executeRealGit(run, stepSpec);
  }

  _worktreePath(stepSpec) {
    return path.resolve(
      this.root,
      stepSpec.worktree || path.join('..', 'worktrees', `${stepSpec.job_id}-${stepSpec.step_id}`)
    );
  }

  /** Dry-run 模拟执行 */
  _simulateExecution(run, stepSpec) {
    const now = new Date().toISOString();

    // 模拟 stdout
    fs.writeFileSync(run.stdout_file, [
      `[DRY-RUN] Codex Autopilot simulation`,
      `Job: ${stepSpec.job_id}`,
      `Step: ${stepSpec.step_id}`,
      `Title: ${stepSpec.title}`,
      `Branch: ${stepSpec.branch}`,
      `Allowed files: ${stepSpec.allowed_files.join(', ')}`,
      `Acceptance: ${stepSpec.acceptance.join(', ') || 'none'}`,
      '',
      `[SIMULATED] Checking prompt file: ${stepSpec.prompt_file}`,
      `[SIMULATED] Preparing worktree for branch: ${stepSpec.branch}`,
      `[SIMULATED] Running: codex exec --cd <worktree> --sandbox workspace-write`,
      `[SIMULATED] codex exec completed successfully.`,
      `[SIMULATED] Running acceptance commands...`,
      ...(stepSpec.acceptance.map(c => `[SIMULATED] ${c} -> PASSED`)),
      `[SIMULATED] All acceptance checks passed.`
    ].join('\n'));

    // 模拟 stderr
    fs.writeFileSync(run.stderr_file, '');

    // 模拟 acceptance
    run.acceptance_results = stepSpec.acceptance.map(c => ({
      command: c,
      passed: true,
      exit_code: 0
    }));

    // 模拟 git commit
    const fakeCommit = `autopilot_${stepSpec.job_id.slice(-8)}_${Date.now().toString(16)}`;
    run.git_commit = fakeCommit;
    run.exit_code = 0;
    run.status = 'PASSED';
    run.finished_at = now;

    // 写 diff 文件
    const diffFile = path.join(this.root, 'runtime', 'codex', 'running', `${run.run_id}.diff`);
    fs.writeFileSync(diffFile, [
      `# Simulated diff for ${stepSpec.step_id}`,
      `# Job: ${stepSpec.job_id}`,
      `# This is a dry-run. No actual code changes.`,
      '',
      `diff --git a/dry-run b/dry-run`,
      `new file mode 100644`,
      `--- /dev/null`,
      `+++ b/dry-run`,
      `@@ -0,0 +1 @@`,
      `+Dry-run execution at ${now}`
    ].join('\n'));
    run.diff_file = path.relative(this.root, diffFile);

    // 写 checkpoint 信息
    run.checkpoint = {
      checkpoint_ready: true,
      step_id: stepSpec.step_id,
      status: 'COMPLETED'
    };

    return run;
  }

  /** 真实 codex exec 调用（需用户明确授权） */
  _executeRealGit(run, stepSpec) {
    const worktreePath = this._worktreePath(stepSpec);

    // 检查 codex 命令是否可用
    const checkResult = spawnSync('sh', ['-lc', `command -v ${this.codexBin}`], { encoding: 'utf-8', timeout: 5000 });
    if (checkResult.status !== 0) {
      run.status = 'FAILED';
      run.finished_at = new Date().toISOString();
      run.exit_code = -1;
      fs.writeFileSync(run.stderr_file, 'codex CLI not found. Install or set CODEX_BIN to the codex executable.');
      return run;
    }

    // 准备 worktree
    if (!fs.existsSync(worktreePath)) {
      const wtResult = spawnSync('git', [
        'worktree', 'add', '-b', stepSpec.branch, worktreePath, 'HEAD'
      ], { cwd: this.root, encoding: 'utf-8', timeout: 30000 });
      if (wtResult.status !== 0) {
        const retryResult = spawnSync('git', [
          'worktree', 'add', worktreePath, stepSpec.branch
        ], { cwd: this.root, encoding: 'utf-8', timeout: 30000 });
        if (retryResult.status !== 0) {
          run.status = 'FAILED';
          run.finished_at = new Date().toISOString();
          run.exit_code = retryResult.status;
          fs.writeFileSync(run.stderr_file, `git worktree failed:\n${wtResult.stderr}\n${retryResult.stderr}`);
          return run;
        }
      }
    }

    // 读取 prompt
    let promptContent = '';
    try {
      const promptPath = path.join(this.root, stepSpec.prompt_file);
      promptContent = fs.readFileSync(promptPath, 'utf-8');
    } catch (_) {
      promptContent = stepSpec.title;
    }

    // 调用 codex exec。保持 workspace-write sandbox，不使用 yolo/bypass。
    const lastMessageFile = path.join(this.logsDir, `${run.run_id}.last-message.md`);
    const codexArgs = [
      'exec',
      '--cd', worktreePath,
      '--sandbox', 'workspace-write',
      '--output-last-message', lastMessageFile,
      promptContent
    ];

    const result = spawnSync(this.codexBin, codexArgs, {
      encoding: 'utf-8',
      timeout: (stepSpec.max_minutes || 40) * 60 * 1000,
      maxBuffer: 10 * 1024 * 1024,
      env: { ...process.env, HOME: process.env.HOME }
    });

    fs.writeFileSync(run.stdout_file, result.stdout || '');
    fs.writeFileSync(run.stderr_file, result.stderr || '');
    run.last_message_file = lastMessageFile;

    run.exit_code = result.status == null ? -1 : result.status;
    run.finished_at = new Date().toISOString();

    if (result.error || result.signal) {
      run.status = result.signal === 'SIGTERM' ? 'TIMEOUT' : 'FAILED';
      fs.appendFileSync(run.stderr_file, `\n${String(result.error?.message || result.signal || '').trim()}`);
    } else if (result.status !== 0) {
      // 检测是否 rate limit
      const stderr = (result.stderr || '').toLowerCase();
      if (stderr.includes('rate limit') || stderr.includes('too many requests') || stderr.includes('quota')) {
        run.status = 'RATE_LIMITED';
        run.rate_limit_info = {
          detected_at: new Date().toISOString(),
          message: (result.stderr || '').slice(0, 500)
        };
      } else {
        run.status = 'FAILED';
      }
    } else {
      run.status = 'PASSED';
    }

    return run;
  }

  /** 跑验收命令 */
  runAcceptance(stepSpec) {
    const results = [];
    const cwd = fs.existsSync(this._worktreePath(stepSpec)) ? this._worktreePath(stepSpec) : this.root;
    for (const cmd of stepSpec.acceptance || []) {
      try {
        const result = spawnSync('bash', ['-c', cmd], {
          cwd,
          encoding: 'utf-8',
          timeout: 120000
        });
        results.push({
          command: cmd,
          passed: result.status === 0,
          exit_code: result.status,
          stdout: (result.stdout || '').slice(0, 500),
          stderr: (result.stderr || '').slice(0, 500)
        });
      } catch (err) {
        results.push({
          command: cmd,
          passed: false,
          exit_code: -1,
          stderr: String(err.message || err).slice(0, 500)
        });
      }
    }
    return results;
  }
}

module.exports = { CodexRunner };
