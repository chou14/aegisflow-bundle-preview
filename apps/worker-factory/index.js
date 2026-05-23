/**
 * worker-factory: 任务规划与编排
 *
 * 将任务分解为可执行步骤，管理检查点和人工闸门。
 * 可与 PersonalOsRuntime 的 orchestrationGraph 协同。
 */

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const ROOT = path.join(__dirname, '..', '..');

class FactoryWorker {
  constructor(options = {}) {
    this.checkpointsRoot = options.checkpointsRoot || path.join(ROOT, 'data', 'personal-os', 'checkpoints');
    this.projectsRoot = options.projectsRoot || path.join(ROOT, 'data', 'personal-os', 'projects');
  }

  /** 创建任务规划 */
  createPlan(taskSpec) {
    const planId = `plan_${Date.now()}_${crypto.randomUUID().slice(0, 8)}`;
    const taskType = taskSpec.task_type || 'create_project';

    const steps = this._generateSteps(taskType, taskSpec);
    const checkpointIds = steps.map((_, i) => `cp_${planId}_${i + 1}`);

    const plan = {
      id: planId,
      taskSpec,
      status: 'planned',
      createdAt: new Date().toISOString(),
      steps: steps.map((step, i) => ({
        id: `step_${planId}_${i + 1}`,
        index: i + 1,
        checkpointId: checkpointIds[i],
        ...step,
        status: 'pending'
      })),
      humanGates: steps
        .filter((s) => s.requiresApproval)
        .map((s, i) => ({ stepIndex: i + 1, action: s.action, reason: s.approvalReason }))
    };

    return plan;
  }

  /** 根据任务类型生成步骤 */
  _generateSteps(taskType, taskSpec) {
    switch (taskType) {
      case 'create_project':
        return [
          { action: 'context_bundle', description: '收集上下文和源文件', requiresApproval: false },
          { action: 'sandbox_create', description: '创建隔离工作区', requiresApproval: false },
          { action: 'plan_review', description: '生成执行计划并展示', requiresApproval: true, approvalReason: 'plan_review' },
          { action: 'artifact_generate', description: '生成项目产物', requiresApproval: false },
          { action: 'test_run', description: '运行测试验证', requiresApproval: false },
          { action: 'knowledge_writeback', description: '将总结写回知识库', requiresApproval: false }
        ];

      case 'analyze_repo':
        return [
          { action: 'clone_or_read', description: '读取仓库内容', requiresApproval: false },
          { action: 'index_analyze', description: '分析代码结构', requiresApproval: false },
          { action: 'report_draft', description: '生成分析报告', requiresApproval: false },
          { action: 'report_review', description: '报告审核', requiresApproval: true, approvalReason: 'code_analysis_review' }
        ];

      case 'generate_lesson':
        return [
          { action: 'gather_sources', description: '收集学习材料', requiresApproval: false },
          { action: 'extract_claims', description: '提取关键声明', requiresApproval: false },
          { action: 'compile_lesson', description: '编译课程', requiresApproval: false },
          { action: 'lesson_review', description: '课程审核', requiresApproval: true, approvalReason: 'lesson_review' }
        ];

      case 'write_wiki':
        return [
          { action: 'collect_sources', description: '收集参考资料', requiresApproval: false },
          { action: 'draft_wiki', description: '起草 Wiki 页', requiresApproval: false },
          { action: 'wiki_review', description: 'Wiki 审核', requiresApproval: true, approvalReason: 'wiki_review' }
        ];

      case 'run_sandbox':
        return [
          { action: 'sandbox_create', description: '创建沙箱', requiresApproval: false },
          { action: 'exec_commands', description: '执行命令', requiresApproval: true, approvalReason: 'command_execution' },
          { action: 'collect_output', description: '收集输出', requiresApproval: false },
          { action: 'cleanup', description: '清理沙箱', requiresApproval: false }
        ];

      default:
        return [
          { action: 'execute', description: taskSpec.goal || taskSpec.title, requiresApproval: true, approvalReason: 'unknown_task_type' }
        ];
    }
  }

  /** 推进任务到下一步 */
  advanceStep(plan, stepIndex, result = null) {
    if (stepIndex < 0 || stepIndex >= plan.steps.length) {
      throw new Error(`invalid step index: ${stepIndex}`);
    }
    const step = plan.steps[stepIndex];
    step.status = 'completed';
    step.completedAt = new Date().toISOString();
    step.result = result;

    const nextStep = plan.steps[stepIndex + 1];
    if (nextStep) {
      nextStep.status = 'active';
      nextStep.startedAt = new Date().toISOString();
    } else {
      plan.status = 'completed';
      plan.completedAt = new Date().toISOString();
    }
    return plan;
  }

  /** 保存检查点 */
  saveCheckpoint(planId, stepIndex, snapshot) {
    const step = `step_${planId}_${stepIndex}`;
    fs.mkdirSync(this.checkpointsRoot, { recursive: true });
    const cpPath = path.join(this.checkpointsRoot, `${planId}_${step}_checkpoint.json`);
    const checkpoint = {
      planId,
      step,
      createdAt: new Date().toISOString(),
      snapshot
    };
    fs.writeFileSync(cpPath, JSON.stringify(checkpoint, null, 2));
    return { path: path.relative(ROOT, cpPath), step };
  }

  /** 获取任务全部检查点 */
  getCheckpoints(planId) {
    if (!fs.existsSync(this.checkpointsRoot)) return [];
    return fs.readdirSync(this.checkpointsRoot)
      .filter((f) => f.startsWith(planId) && f.endsWith('.json'))
      .map((f) => {
        const raw = fs.readFileSync(path.join(this.checkpointsRoot, f), 'utf8');
        return JSON.parse(raw);
      });
  }
}

module.exports = { FactoryWorker };

/* 独立进程模式：stdin JSONL */
if (require.main === module) {
  const worker = new FactoryWorker();
  const readline = require('readline');
  const rl = readline.createInterface({ input: process.stdin });

  rl.on('line', (line) => {
    try {
      const msg = JSON.parse(line);
      let result;
      switch (msg.type) {
        case 'create_plan':
          result = worker.createPlan(msg.payload);
          break;
        case 'advance_step':
          result = worker.advanceStep(msg.payload.plan, msg.payload.stepIndex, msg.payload.result);
          break;
        case 'save_checkpoint':
          result = worker.saveCheckpoint(msg.payload.planId, msg.payload.stepIndex, msg.payload.snapshot);
          break;
        case 'get_checkpoints':
          result = worker.getCheckpoints(msg.payload.planId);
          break;
        default:
          result = { error: `unknown message type: ${msg.type}` };
      }
      process.stdout.write(JSON.stringify({ id: msg.id, result }) + '\n');
    } catch (err) {
      process.stdout.write(JSON.stringify({ error: err.message }) + '\n');
    }
  });
}
