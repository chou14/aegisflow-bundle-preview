/**
 * SpineDigest CLI 调用封装。
 * 将 EPUB/MD/TXT 拆解为 .sdpub 归档。
 */
'use strict';

const { spawnSync } = require('child_process');
const fs = require('fs');
const path = require('path');
const logger = require('./logger');

/**
 * 调用 SpineDigest CLI 拆解书籍。
 * @param {object} options
 * @param {string} options.root - 项目根目录
 * @param {string} options.inputPath - EPUB/MD/TXT 文件绝对路径
 * @param {string} options.outputDir - .sdpub 输出目录
 * @param {string} options.prompt - SpineDigest 费曼学习 prompt
 * @param {object} [options.config] - 配置
 * @returns {{ sdpubPath: string, durationMs: number }} | throws
 */
function runSpineDigest({ root, inputPath, outputDir, prompt, config = {} }) {
  const ext = path.extname(inputPath).toLowerCase();
  const baseName = path.basename(inputPath, ext);
  const command = config.command || 'npx';
  const pkg = config.package || '@oomol-lab/spinedigest';
  const timeout = config.timeout_ms || 600000;
  const sdpubPath = path.join(outputDir, `${baseName}.sdpub`);

  if (!fs.existsSync(inputPath)) {
    throw new Error(`输入文件不存在: ${inputPath}`);
  }

  const args = [
    pkg,
    '--input', inputPath,
    '--output', sdpubPath
  ];
  if (prompt) {
    args.push('--prompt', prompt);
  }

  const start = Date.now();
  const result = spawnSync(command, args, {
    cwd: root,
    encoding: 'utf8',
    timeout,
    env: { ...process.env }
  });
  const durationMs = Date.now() - start;

  if (result.error || result.status !== 0 || !fs.existsSync(sdpubPath)) {
    const errorDetail = String(result.stderr || result.error || '').slice(0, 2000);
    const errorDir = path.join(root, 'runtime', 'book-digest', 'errors');
    fs.mkdirSync(errorDir, { recursive: true });
    const errorPath = path.join(errorDir, `${baseName}_spine_stderr.txt`);
    fs.writeFileSync(errorPath, errorDetail, 'utf8');

    logger.log({
      root,
      op: 'spine.digest',
      bookId: baseName,
      status: 'error',
      extra: { durationMs, error: errorDetail.slice(0, 500), stderr_path: path.relative(root, errorPath) }
    });

    throw new Error(`SpineDigest 拆解失败: ${errorDetail.slice(0, 300)}`);
  }

  logger.log({
    root,
    op: 'spine.digest',
    bookId: baseName,
    status: 'ok',
    extra: { durationMs, sdpub_path: path.relative(root, sdpubPath), prompt_length: (prompt || '').length }
  });

  return { sdpubPath, durationMs };
}

/**
 * 检测 SpineDigest CLI 是否可用。
 */
function isAvailable(config = {}) {
  const command = config.command || 'npx';
  const result = spawnSync(command, ['--version'], { encoding: 'utf8', timeout: 10000 });
  return result.status === 0;
}

module.exports = { runSpineDigest, isAvailable };
