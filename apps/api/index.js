/**
 * apps/api: Personal OS 统一 API 表面
 *
 * 将 worker 作为子进程管理起来，对外暴露统一的 HTTP API。
 * 这是之前 PersonalOsRuntime 在 server.js 内联注册路由的拆分版本。
 */

const { spawn } = require('child_process');
const path = require('path');
const { PersonalOsRuntime } = require('../../packages/personal-os-runtime');
const { KnowledgeWorker } = require('../worker-knowledge');
const { LearningWorker } = require('../worker-learning');
const { FactoryWorker } = require('../worker-factory');
const { SandboxWorker } = require('../worker-sandbox');
const { IndexerWorker } = require('../worker-indexer');

const ROOT = path.join(__dirname, '..', '..');

class ApiGateway {
  constructor(options = {}) {
    this.root = options.root || ROOT;
    this.runtime = new PersonalOsRuntime({ root: this.root });
    this.knowledge = new KnowledgeWorker();
    this.learning = new LearningWorker();
    this.factory = new FactoryWorker();
    this.sandbox = new SandboxWorker();
    this.indexer = new IndexerWorker();
    this.spawnedProcesses = new Map();
  }

  /** 以子进程模式启动 worker（可选） */
  spawnWorker(name) {
    const workers = {
      knowledge: path.join(__dirname, '..', 'worker-knowledge', 'index.js'),
      learning: path.join(__dirname, '..', 'worker-learning', 'index.js'),
      factory: path.join(__dirname, '..', 'worker-factory', 'index.js'),
      sandbox: path.join(__dirname, '..', 'worker-sandbox', 'index.js'),
      indexer: path.join(__dirname, '..', 'worker-indexer', 'index.js')
    };

    const scriptPath = workers[name];
    if (!scriptPath) throw new Error(`unknown worker: ${name}`);
    if (!require('fs').existsSync(scriptPath)) throw new Error(`worker script not found: ${scriptPath}`);

    const proc = spawn('node', [scriptPath], {
      cwd: this.root,
      env: process.env,
      stdio: ['pipe', 'pipe', 'pipe']
    });
    this.spawnedProcesses.set(name, proc);
    return proc;
  }

  status() {
    return {
      runtime: this.runtime.status(),
      sandbox: this.sandbox.status(),
      indexer: this.indexer.status(),
      spawnedWorkers: Array.from(this.spawnedProcesses.entries()).map(([name, proc]) => ({
        name,
        pid: proc.pid,
        running: !proc.killed
      }))
    };
  }
}

/** 注册 Personal OS 路由到 Express app */
function registerRoutes(app, options = {}) {
  const runtime = new PersonalOsRuntime(options);
  const knowledge = new KnowledgeWorker();
  const learning = new LearningWorker();
  const factory = new FactoryWorker();
  const sandbox = new SandboxWorker();
  const indexer = new IndexerWorker();

  const sendResult = (res, fn) => {
    Promise.resolve()
      .then(fn)
      .then((result) => res.json(result))
      .catch((error) => res.status(400).json({ error: String(error.message || error) }));
  };

  /* ── 健康检查 ── */
  app.get('/api/personal-os/health', (_req, res) => res.json(runtime.status()));

  /* ── 来源采集 ── */
  app.post('/api/personal-os/sources/ingest', (req, res) => {
    sendResult(res, () => knowledge.ingestSource(req.body || {}));
  });

  app.post('/api/personal-os/sources/ingest-batch', (req, res) => {
    sendResult(res, () => knowledge.ingestBatch(req.body?.sources || []));
  });

  /* ── 知识写入 ── */
  app.post('/api/personal-os/knowledge/write', (req, res) => {
    sendResult(res, () => runtime.writeKnowledgePage(req.body || {}));
  });

  /* ── 索引 ── */
  app.post('/api/personal-os/index/rebuild', (_req, res) => {
    sendResult(res, () => indexer.rebuildAll());
  });

  app.get('/api/personal-os/index/status', (_req, res) => {
    sendResult(res, () => indexer.status());
  });

  /* ── OpenViking ── */
  app.post('/api/personal-os/openviking/sync', (_req, res) => {
    sendResult(res, () => runtime.syncOpenViking());
  });

  app.get('/api/personal-os/openviking/health', (_req, res) => {
    sendResult(res, () => {
      const payload = runtime.syncOpenViking();
      return { ok: true, resources: payload.resources.length };
    });
  });

  /* ── 搜索 ── */
  app.get('/api/personal-os/search', (req, res) => {
    sendResult(res, () => runtime.search({
      query: req.query.q || req.query.query || '',
      mode: req.query.mode || 'hybrid',
      scope: req.query.scope ? String(req.query.scope).split(',') : undefined,
      explain: req.query.explain === 'true',
      limit: req.query.limit
    }));
  });

  /* ── 编排图 ── */
  app.get('/api/personal-os/orchestration/graph', (_req, res) => {
    sendResult(res, () => runtime.orchestrationGraph());
  });

  app.post('/api/personal-os/context-bundle', (req, res) => {
    sendResult(res, () => runtime.contextBundle(req.body || {}));
  });

  /* ── 学习 ── */
  app.post('/api/personal-os/learning/targets', (req, res) => {
    sendResult(res, () => learning.importTarget(req.body || {}));
  });

  app.get('/api/personal-os/learning/targets', (_req, res) => {
    sendResult(res, () => learning.listTargets());
  });

  app.post('/api/personal-os/learning/targets/:id/lessons', (req, res) => {
    sendResult(res, () => learning.generateLesson({ ...(req.body || {}), targetId: req.params.id }));
  });

  app.get('/api/personal-os/learning/targets/:id/lessons', (req, res) => {
    sendResult(res, () => learning.listLessons(req.params.id));
  });

  app.post('/api/personal-os/learning/lessons/:id/review', (req, res) => {
    sendResult(res, () => learning.submitReview({ ...(req.body || {}), lessonId: req.params.id }));
  });

  app.post('/api/personal-os/learning/targets/:id/extract-skill', (req, res) => {
    sendResult(res, () => learning.extractSkill({ ...(req.body || {}), targetId: req.params.id }));
  });

  /* ── 任务工厂 ── */
  app.post('/api/personal-os/tasks', (req, res) => {
    sendResult(res, () => factory.createPlan(req.body || {}));
  });

  app.post('/api/personal-os/tasks/:id/run', (req, res) => {
    sendResult(res, () => {
      const plan = factory.createPlan(req.body || {});
      factory.advanceStep(plan, 0);
      return plan;
    });
  });

  app.post('/api/personal-os/tasks/:id/actions', (req, res) => {
    sendResult(res, () => {
      const action = req.body?.action;
      if (action === 'save_checkpoint') {
        return factory.saveCheckpoint(req.params.id, req.body?.stepIndex || 0, req.body?.snapshot || {});
      }
      if (action === 'advance') {
        return factory.advanceStep(req.body?.plan, req.body?.stepIndex || 0, req.body?.result);
      }
      throw new Error(`unknown task action: ${action}`);
    });
  });

  app.get('/api/personal-os/tasks/:id/checkpoints', (req, res) => {
    sendResult(res, () => factory.getCheckpoints(req.params.id));
  });

  /* ── 沙箱 ── */
  app.post('/api/personal-os/sandbox/workspaces', (req, res) => {
    sendResult(res, () => sandbox.createWorkspace(req.body?.projectId || 'default'));
  });

  app.post('/api/personal-os/sandbox/exec', (req, res) => {
    sendResult(res, () => sandbox.execCommand(req.body?.workspaceId, req.body?.command, req.body?.options));
  });

  app.get('/api/personal-os/sandbox/status', (_req, res) => {
    sendResult(res, () => sandbox.status());
  });

  app.delete('/api/personal-os/sandbox/workspaces/:id', (req, res) => {
    sendResult(res, () => sandbox.cleanupWorkspace(req.params.id));
  });

  /* ── 闭环 ── */
  app.post('/api/personal-os/closed-loop/ideas', (req, res) => {
    sendResult(res, () => runtime.detectProjectIdeas(req.body || {}));
  });

  app.post('/api/personal-os/closed-loop/lesson-to-task', (req, res) => {
    sendResult(res, () => runtime.lessonToTask(req.body?.lessonId));
  });

  app.post('/api/personal-os/closed-loop/project-report-writeback', (req, res) => {
    sendResult(res, () => runtime.writeProjectReportBack(req.body?.taskId));
  });

  /* ── 站点构建和备份 ── */
  app.post('/api/personal-os/site/build', (_req, res) => {
    sendResult(res, () => runtime.buildStaticSite());
  });

  app.post('/api/personal-os/backups', (_req, res) => {
    sendResult(res, () => runtime.createBackup());
  });

  app.post('/api/personal-os/restore', (req, res) => {
    sendResult(res, () => runtime.restoreBackup(req.body?.backupPath, { apply: !!req.body?.apply }));
  });

  return { runtime, knowledge, learning, factory, sandbox, indexer };
}

module.exports = { ApiGateway, registerRoutes };
