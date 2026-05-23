/**
 * worker-sandbox: 隔离命令执行
 *
 * 支持受限的命令执行、工作区管理、执行结果收集。
 * 实际安全约束由 policy-engine 在调用侧执行。
 */

const { execSync, exec } = require('child_process');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const ROOT = path.join(__dirname, '..', '..');

function nowIso() {
  return new Date().toISOString();
}

class SandboxWorker {
  constructor(options = {}) {
    this.sandboxRoot = options.sandboxRoot || path.join(ROOT, 'sandboxes', 'workspaces');
    this.defaultTimeout = options.defaultTimeout || 60000;
    this.defaultShell = options.defaultShell || '/bin/bash';
  }

  /** 创建沙箱工作区 */
  createWorkspace(projectId) {
    const wsId = `ws_${projectId}_${Date.now()}`;
    const wsPath = path.join(this.sandboxRoot, wsId);
    fs.mkdirSync(wsPath, { recursive: true });

    const manifest = {
      id: wsId,
      projectId,
      createdAt: nowIso(),
      root: wsPath,
      status: 'created'
    };
    fs.writeFileSync(path.join(wsPath, '.workspace.json'), JSON.stringify(manifest, null, 2));
    return manifest;
  }

  /** 写入文件到沙箱 */
  writeFile(workspaceId, relativePath, content) {
    const wsPath = path.join(this.sandboxRoot, workspaceId);
    if (!fs.existsSync(wsPath)) throw new Error(`workspace not found: ${workspaceId}`);

    const targetPath = path.join(wsPath, relativePath);
    fs.mkdirSync(path.dirname(targetPath), { recursive: true });
    fs.writeFileSync(targetPath, content);
    return { path: targetPath, bytes: Buffer.byteLength(content) };
  }

  /** 读取沙箱中的文件 */
  readFile(workspaceId, relativePath) {
    const wsPath = path.join(this.sandboxRoot, workspaceId);
    const targetPath = path.join(wsPath, relativePath);
    if (!fs.existsSync(targetPath)) return null;
    return fs.readFileSync(targetPath, 'utf8');
  }

  /** 同步执行命令 */
  execCommand(workspaceId, command, options = {}) {
    const wsPath = path.join(this.sandboxRoot, workspaceId);
    if (!fs.existsSync(wsPath)) throw new Error(`workspace not found: ${workspaceId}`);

    const timeout = options.timeout || this.defaultTimeout;
    const shell = options.shell || this.defaultShell;
    const env = { ...process.env, ...(options.env || {}) };

    try {
      const stdout = execSync(command, {
        cwd: wsPath,
        shell,
        env,
        timeout,
        encoding: 'utf8',
        maxBuffer: options.maxBuffer || 10 * 1024 * 1024,
        stdio: ['ignore', 'pipe', 'pipe']
      });
      return {
        success: true,
        stdout: stdout.slice(0, 50000),
        workspaceId,
        command
      };
    } catch (err) {
      return {
        success: false,
        stdout: (err.stdout || '').slice(0, 50000),
        stderr: (err.stderr || err.message || '').slice(0, 10000),
        exitCode: err.status,
        workspaceId,
        command
      };
    }
  }

  /** 异步执行命令，返回 Promise */
  execCommandAsync(workspaceId, command, options = {}) {
    const wsPath = path.join(this.sandboxRoot, workspaceId);
    if (!fs.existsSync(wsPath)) return Promise.reject(new Error(`workspace not found: ${workspaceId}`));

    const timeout = options.timeout || this.defaultTimeout;
    const shell = options.shell || this.defaultShell;
    const env = { ...process.env, ...(options.env || {}) };

    return new Promise((resolve) => {
      const startTime = Date.now();
      const child = exec(command, { cwd: wsPath, shell, env, timeout, maxBuffer: 10 * 1024 * 1024 });

      let stdout = '';
      let stderr = '';

      child.stdout?.on('data', (d) => { stdout += d; });
      child.stderr?.on('data', (d) => { stderr += d; });

      child.on('close', (code) => {
        resolve({
          success: code === 0,
          exitCode: code,
          stdout: stdout.slice(0, 50000),
          stderr: stderr.slice(0, 10000),
          durationMs: Date.now() - startTime,
          workspaceId,
          command
        });
      });

      child.on('error', (err) => {
        resolve({
          success: false,
          error: err.message,
          durationMs: Date.now() - startTime,
          workspaceId,
          command
        });
      });
    });
  }

  /** 列出沙箱中的文件 */
  listFiles(workspaceId, subPath = '') {
    const wsPath = path.join(this.sandboxRoot, workspaceId);
    const targetPath = subPath ? path.join(wsPath, subPath) : wsPath;
    if (!fs.existsSync(targetPath)) return [];

    const results = [];
    for (const entry of fs.readdirSync(targetPath, { withFileTypes: true })) {
      if (entry.name.startsWith('.')) continue;
      results.push({
        name: entry.name,
        type: entry.isDirectory() ? 'dir' : 'file',
        path: path.relative(wsPath, path.join(targetPath, entry.name))
      });
    }
    return results;
  }

  /** 清理沙箱 */
  cleanupWorkspace(workspaceId) {
    const wsPath = path.join(this.sandboxRoot, workspaceId);
    if (!fs.existsSync(wsPath)) return { removed: false, reason: 'not found' };

    fs.rmSync(wsPath, { recursive: true, force: true });
    return { removed: true, path: wsPath };
  }

  /** 状态 */
  status() {
    const workspaces = fs.existsSync(this.sandboxRoot)
      ? fs.readdirSync(this.sandboxRoot).filter((d) => {
          const p = path.join(this.sandboxRoot, d);
          return fs.statSync(p).isDirectory() && fs.existsSync(path.join(p, '.workspace.json'));
        })
      : [];

    return {
      root: this.sandboxRoot,
      activeWorkspaces: workspaces.length,
      workspaceIds: workspaces,
      defaultTimeout: this.defaultTimeout
    };
  }
}

module.exports = { SandboxWorker };

/* 独立进程模式：stdin JSONL */
if (require.main === module) {
  const worker = new SandboxWorker();
  const readline = require('readline');
  const rl = readline.createInterface({ input: process.stdin });

  rl.on('line', (line) => {
    try {
      const msg = JSON.parse(line);
      let result;
      switch (msg.type) {
        case 'create_workspace':
          result = worker.createWorkspace(msg.payload.projectId);
          break;
        case 'exec':
          result = worker.execCommand(msg.payload.workspaceId, msg.payload.command, msg.payload.options);
          break;
        case 'exec_async':
          worker.execCommandAsync(msg.payload.workspaceId, msg.payload.command, msg.payload.options)
            .then((r) => process.stdout.write(JSON.stringify({ id: msg.id, result: r }) + '\n'));
          return;
        case 'write_file':
          result = worker.writeFile(msg.payload.workspaceId, msg.payload.path, msg.payload.content);
          break;
        case 'read_file':
          result = worker.readFile(msg.payload.workspaceId, msg.payload.path);
          break;
        case 'list_files':
          result = worker.listFiles(msg.payload.workspaceId, msg.payload.subPath);
          break;
        case 'cleanup':
          result = worker.cleanupWorkspace(msg.payload.workspaceId);
          break;
        case 'status':
          result = worker.status();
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
