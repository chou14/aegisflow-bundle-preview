/**
 * PDF Craft CLI 调用封装。
 * 将 PDF 转为 EPUB/Markdown，保留章节、图片、公式等结构。
 */
'use strict';

const { spawnSync } = require('child_process');
const fs = require('fs');
const path = require('path');
const logger = require('./logger');

function nowIso() {
  return new Date().toISOString();
}

/**
 * 调用 PDF Craft CLI 将 PDF 转为 EPUB。
 * @param {object} options
 * @param {string} options.root - 项目根目录
 * @param {string} options.inputPath - PDF 文件绝对路径
 * @param {string} options.outputDir - 输出目录
 * @param {object} [options.config] - 配置（providers.example.json 中的 pdf_craft 段）
 * @returns {{ epubPath: string, durationMs: number }} | throws
 */
function preprocessPdf({ root, inputPath, outputDir, config = {} }) {
  const bookId = path.basename(inputPath, '.pdf');
  const command = config.command || 'npx';
  const pkg = config.package || '@oomol-lab/pdf-craft';
  const timeout = config.timeout_ms || 300000;
  const outputPath = path.join(outputDir, `${bookId}.epub`);

  if (!fs.existsSync(inputPath)) {
    throw new Error(`PDF 文件不存在: ${inputPath}`);
  }

  const start = Date.now();
  const result = spawnSync(command, [pkg, '--input', inputPath, '--output', outputPath], {
    cwd: root,
    encoding: 'utf8',
    timeout
  });
  const durationMs = Date.now() - start;

  if (result.error || result.status !== 0 || !fs.existsSync(outputPath)) {
    const errorDetail = String(result.stderr || result.error || '').slice(0, 2000);
    // 写入 stderr 到 errors 目录方便排查
    const errorDir = path.join(root, 'runtime', 'book-digest', 'errors');
    fs.mkdirSync(errorDir, { recursive: true });
    const errorPath = path.join(errorDir, `${bookId}_pdfcraft_stderr.txt`);
    fs.writeFileSync(errorPath, errorDetail, 'utf8');

    logger.log({
      root,
      op: 'preprocess',
      bookId,
      status: 'error',
      extra: { from: 'pdf', to: 'epub', durationMs, error: errorDetail.slice(0, 500), stderr_path: path.relative(root, errorPath) }
    });

    throw new Error(`PDF Craft 预处理失败: ${errorDetail.slice(0, 300)}`);
  }

  logger.log({
    root,
    op: 'preprocess',
    bookId,
    status: 'ok',
    extra: { from: 'pdf', to: 'epub', durationMs, output_path: path.relative(root, outputPath) }
  });

  return { epubPath: outputPath, durationMs };
}

/**
 * 检测 PDF Craft 是否可用。
 */
function isAvailable(config = {}) {
  const command = config.command || 'npx';
  const result = spawnSync(command, ['--version'], { encoding: 'utf8', timeout: 10000 });
  return result.status === 0;
}

module.exports = { preprocessPdf, isAvailable };
