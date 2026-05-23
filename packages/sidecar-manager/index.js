const { spawn } = require('child_process');
const path = require('path');
const fs = require('fs');
const EventEmitter = require('events');

const ROOT = path.join(__dirname, '..', '..');

/* 已注册的 sidecar 定义 */
const SIDECAR_DEFS = {
  'aionui-modkit': {
    label: 'AionUi Modkit',
    vendorDir: 'vendor/aionui-modkit',
    configDir: 'config',
    runbookDir: 'runbooks',
    requiredFiles: ['config', 'runbooks', 'scripts', 'skills'],
    mode: 'static'
  },
  'claude-mem-bridge': {
    label: 'Claude-Mem Bridge',
    vendorDir: 'vendor/claude-mem-bridge',
    requiredFiles: ['TEMPLATE-CLAUDE-MD.md'],
    mode: 'static'
  },
  'cherry-studio': {
    label: 'Cherry Studio',
    vendorDir: 'vendor/cherry-studio',
    mode: 'external-optional'
  },
  'generic-agent-bridge': {
    label: 'Generic Agent Bridge',
    vendorDir: 'vendor/generic-agent-bridge',
    mode: 'external-optional'
  },
  'hermes-runbook': {
    label: 'Hermes Runbook',
    vendorDir: 'vendor/hermes-runbook',
    mode: 'external-optional'
  }
};

class SidecarManager extends EventEmitter {
  constructor() {
    super();
    this.processes = new Map();
  }

  /* 检查 sidecar 源目录是否为有效目录（非仅 README 占位） */
  isSourceReady(sidecarKey) {
    const def = SIDECAR_DEFS[sidecarKey];
    if (!def) return false;
    const dirPath = path.join(ROOT, def.vendorDir);
    if (!fs.existsSync(dirPath)) return false;

    const entries = fs.readdirSync(dirPath, { withFileTypes: true });
    const nonReadmeFiles = entries.filter(
      (e) => !e.name.startsWith('README') && !e.name.startsWith('.') && e.name !== 'LICENSE'
    );
    return nonReadmeFiles.length > 0;
  }

  /* 获取所有 sidecar 的状态 */
  status() {
    const result = {};
    for (const [key, def] of Object.entries(SIDECAR_DEFS)) {
      const dirPath = path.join(ROOT, def.vendorDir);
      const exists = fs.existsSync(dirPath);
      const sourceReady = this.isSourceReady(key);
      const proc = this.processes.get(key);
      result[key] = {
        label: def.label,
        enabled: true,
        command: def.command || null,
        fallbackCommand: def.fallbackCommand || null,
        sourceDir: dirPath,
        overlayDir: null,
        sourceReady,
        overlayReady: false,
        embedded: def.mode === 'static',
        processRunning: proc ? !proc.killed : false,
        processPid: proc?.pid || null
      };
    }
    return result;
  }

  /* 启动指定 sidecar 进程 */
  start(key, envOverride = {}) {
    const def = SIDECAR_DEFS[key];
    if (!def) throw new Error(`unknown sidecar: ${key}`);
    if (def.mode === 'static') {
      this.emit('sidecar.started', { key, mode: 'static', pid: null });
      return { key, running: false, note: 'static sidecar, no process needed' };
    }
    if (def.mode === 'external-optional') {
      const ready = this.isSourceReady(key);
      this.emit('sidecar.started', { key, mode: 'external-optional', ready });
      return { key, running: false, ready, note: ready ? 'source directory present' : 'source not available (external-optional)' };
    }

    if (this.processes.has(key)) {
      const proc = this.processes.get(key);
      if (!proc.killed) {
        return { key, running: true, pid: proc.pid, note: 'already running' };
      }
    }

    const dirPath = path.join(ROOT, def.vendorDir);
    const scriptPath = def.startScript ? path.join(dirPath, def.startScript) : null;

    if (scriptPath && fs.existsSync(scriptPath)) {
      const proc = spawn('node', [scriptPath], {
        cwd: dirPath,
        env: { ...process.env, ...envOverride },
        stdio: ['ignore', 'pipe', 'pipe'],
        detached: false
      });

      this.processes.set(key, proc);

      proc.stdout?.on('data', (data) => {
        this.emit('sidecar.stdout', { key, data: data.toString() });
      });

      proc.stderr?.on('data', (data) => {
        this.emit('sidecar.stderr', { key, data: data.toString() });
      });

      proc.on('error', (err) => {
        this.emit('sidecar.error', { key, error: err.message });
        this.processes.delete(key);
      });

      proc.on('exit', (code) => {
        this.emit('sidecar.exit', { key, code });
        this.processes.delete(key);
      });

      this.emit('sidecar.started', { key, pid: proc.pid });
      return { key, running: true, pid: proc.pid };
    }

    this.emit('sidecar.missing', { key, expectedScript: scriptPath });
    return { key, running: false, note: `no start script at ${scriptPath || 'undefined'}` };
  }

  /* 停止指定 sidecar */
  stop(key) {
    const proc = this.processes.get(key);
    if (!proc) return { key, running: false, note: 'no process' };

    proc.kill('SIGTERM');
    this.emit('sidecar.stopping', { key, pid: proc.pid });

    const timeout = setTimeout(() => {
      if (this.processes.has(key)) {
        proc.kill('SIGKILL');
        this.emit('sidecar.force_killed', { key });
      }
    }, 5000);

    proc.on('exit', () => {
      clearTimeout(timeout);
      this.processes.delete(key);
    });

    return { key, running: false, note: 'shutdown initiated' };
  }

  /* 停止所有 sidecar */
  stopAll() {
    const results = [];
    for (const key of this.processes.keys()) {
      results.push(this.stop(key));
    }
    return results;
  }
}

module.exports = { SidecarManager, SIDECAR_DEFS };
