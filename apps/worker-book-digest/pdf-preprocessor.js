/**
 * PDF 文本提取封装。
 * 使用 pdftotext CLI + PDF literal scan 回退，替代不可用的 @oomol-lab/pdf-craft。
 * 输出结构化文本文件供下游 SpineDigest 使用。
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
 * 解码 PDF literal 字符串中的转义序列。
 */
function decodePdfLiteral(value) {
  return String(value || '')
    .replace(/\\([nrtbf()\\])/g, (_, c) => ({ n: '\n', r: '\r', t: '\t', b: '', f: '', '(': '(', ')': ')', '\\': '\\' }[c] || c))
    .replace(/\\([0-7]{1,3})/g, (_, oct) => String.fromCharCode(parseInt(oct, 8)));
}

/**
 * 使用 pdftotext 提取文本。
 */
function extractWithPdftotext(filePath) {
  const result = spawnSync('pdftotext', ['-layout', filePath, '-'], { encoding: 'utf8', timeout: 120000 });
  if (result.status === 0 && result.stdout.trim().length > 0) {
    return { text: result.stdout, mode: 'pdftotext' };
  }
  return { text: '', mode: 'pdftotext_unavailable', error: String(result.stderr || result.error || '').slice(0, 500) };
}

/**
 * 使用 PDF literal scan 提取文本（回退方案）。
 */
function extractWithLiteralScan(filePath) {
  const raw = fs.readFileSync(filePath).toString('latin1');
  const chunks = [];
  for (const match of raw.matchAll(/\(((?:\\.|[^\\)]){3,})\)\s*Tj/g)) chunks.push(decodePdfLiteral(match[1]));
  for (const match of raw.matchAll(/\[((?:\s*\((?:\\.|[^\\)]){3,}\)\s*)+)\]\s*TJ/g)) {
    for (const part of match[1].matchAll(/\(((?:\\.|[^\\)]){3,})\)/g)) chunks.push(decodePdfLiteral(part[1]));
  }
  return { text: chunks.join('\n'), mode: 'literal_scan' };
}

/**
 * 规范化文本。
 */
function normalizeText(text) {
  return String(text || '')
    .replace(/\r/g, '\n')
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{4,}/g, '\n\n\n')
    .trim();
}

/**
 * 从 PDF 提取文本并保存为结构化文件。
 * @param {object} options
 * @param {string} options.root - 项目根目录
 * @param {string} options.inputPath - PDF 文件绝对路径
 * @param {string} options.outputDir - 输出目录
 * @param {object} [options.config] - 配置（兼容旧接口）
 * @returns {{ textPath: string, epubPath: string, durationMs: number, extractionMode: string }} | throws
 */
function preprocessPdf({ root, inputPath, outputDir, config = {} }) {
  const bookId = path.basename(inputPath, '.pdf');
  const timeout = config.timeout_ms || 300000;

  if (!fs.existsSync(inputPath)) {
    throw new Error(`PDF 文件不存在: ${inputPath}`);
  }

  const start = Date.now();

  // 尝试 pdftotext，回退到 literal scan
  let extraction = extractWithPdftotext(inputPath);
  if (normalizeText(extraction.text).length < 200) {
    extraction = extractWithLiteralScan(inputPath);
  }

  const text = normalizeText(extraction.text);
  if (text.length < 200) {
    const errorDetail = `PDF 文本提取失败：提取到的文本不足 200 字符 (mode: ${extraction.mode})`;
    const errorDir = path.join(root, 'runtime', 'book-digest', 'errors');
    fs.mkdirSync(errorDir, { recursive: true });
    const errorPath = path.join(errorDir, `${bookId}_pdfcraft_stderr.txt`);
    fs.writeFileSync(errorPath, errorDetail, 'utf8');

    logger.log({
      root,
      op: 'preprocess',
      bookId,
      status: 'error',
      extra: { from: 'pdf', to: 'text', durationMs: Date.now() - start, error: errorDetail.slice(0, 500) }
    });

    throw new Error(errorDetail);
  }

  // 写入提取的文本
  fs.mkdirSync(outputDir, { recursive: true });
  const textPath = path.join(outputDir, `${bookId}.txt`);
  fs.writeFileSync(textPath, text, 'utf8');

  const durationMs = Date.now() - start;

  logger.log({
    root,
    op: 'preprocess',
    bookId,
    status: 'ok',
    extra: { from: 'pdf', to: 'text', durationMs, text_length: text.length, extraction_mode: extraction.mode, output_path: path.relative(root, textPath) }
  });

  return {
    textPath,
    // 兼容旧接口：epubPath 指向文本文件
    epubPath: textPath,
    durationMs,
    extractionMode: extraction.mode
  };
}

/**
 * 检测 pdftotext 是否可用（本地管道始终可用，因为有 literal scan 回退）。
 */
function isAvailable(config = {}) {
  try {
    const result = spawnSync('pdftotext', ['-v'], { encoding: 'utf8', timeout: 10000 });
    return result.status === 0 || !!(result.stderr && result.stderr.includes('pdftotext'));
  } catch (_) {
    return false;
  }
}

module.exports = { preprocessPdf, isAvailable };
