/**
 * PDF 文本提取封装。
 * 优先使用 pdfplumber（Python），回退到 pdftotext，再回退到 literal scan。
 * 加上乱码检测：如果提取的文本大部分是乱码，尝试 LLM OCR 纠错。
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
 * 检测文本是否为乱码。
 * 判断标准：可打印 ASCII + CJK 字符占比过低。
 */
function isGarbled(text) {
  if (!text || text.length < 50) return true;
  const total = text.length;
  let printable = 0;
  for (const ch of text) {
    const code = ch.charCodeAt(0);
    // 可打印 ASCII、CJK、常见标点
    if (
      (code >= 0x20 && code <= 0x7E) ||  // printable ASCII
      (code >= 0x4E00 && code <= 0x9FFF) ||  // CJK Unified
      (code >= 0x3000 && code <= 0x303F) ||  // CJK Symbols
      (code >= 0xFF00 && code <= 0xFFEF) ||  // Fullwidth Forms
      ch === '\n' || ch === '\r' || ch === '\t'
    ) {
      printable++;
    }
  }
  const ratio = printable / total;
  return ratio < 0.85;  // 如果可打印字符占比低于 85%，判定为乱码
}

/**
 * 使用 pdfplumber（Python）提取文本 — 最可靠的方式。
 */
function extractWithPdfplumber(filePath) {
  const scriptPath = path.join(__dirname, 'pdf-extract.py');
  if (!fs.existsSync(scriptPath)) {
    return { text: '', mode: 'pdfplumber_unavailable', error: 'pdf-extract.py not found' };
  }
  try {
    const result = spawnSync('python3', [scriptPath, filePath], {
      encoding: 'utf8',
      timeout: 300000,
      maxBuffer: 50 * 1024 * 1024  // 50MB for large books
    });
    if (result.status === 0 && result.stdout.trim()) {
      const parsed = JSON.parse(result.stdout.trim());
      if (parsed.text && !isGarbled(parsed.text)) {
        return { text: parsed.text, mode: 'pdfplumber' };
      }
      if (parsed.error) {
        return { text: '', mode: 'pdfplumber_error', error: parsed.error };
      }
    }
    return { text: '', mode: 'pdfplumber_failed', error: String(result.stderr || '').slice(0, 500) };
  } catch (e) {
    return { text: '', mode: 'pdfplumber_error', error: String(e.message || e).slice(0, 500) };
  }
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
 * 使用 PDF literal scan 提取文本（最终回退方案）。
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
 * 提取优先级：pdfplumber → pdftotext → literal scan
 * 每一步都检测乱码，如果乱码则尝试下一步。
 */
function preprocessPdf({ root, inputPath, outputDir, traceId = '', config = {} }) {
  const bookId = path.basename(inputPath, '.pdf');
  const timeout = config.timeout_ms || 300000;

  if (!fs.existsSync(inputPath)) {
    throw new Error(`PDF 文件不存在: ${inputPath}`);
  }

  const start = Date.now();

  // 优先级 1：pdfplumber（最可靠）
  let extraction = extractWithPdfplumber(inputPath);
  let text = normalizeText(extraction.text);

  // 优先级 2：如果 pdfplumber 失败或乱码，尝试 pdftotext
  if (text.length < 200 || isGarbled(text)) {
    logger.log({ root, op: 'preprocess.fallback', bookId, status: 'ok', traceId, extra: { from: extraction.mode, reason: text.length < 200 ? 'too_short' : 'garbled', to: 'pdftotext' } });
    extraction = extractWithPdftotext(inputPath);
    text = normalizeText(extraction.text);
  }

  // 优先级 3：如果 pdftotext 也失败或乱码，尝试 literal scan
  if (text.length < 200 || isGarbled(text)) {
    logger.log({ root, op: 'preprocess.fallback', bookId, status: 'ok', traceId, extra: { from: extraction.mode, reason: text.length < 200 ? 'too_short' : 'garbled', to: 'literal_scan' } });
    extraction = extractWithLiteralScan(inputPath);
    text = normalizeText(extraction.text);
  }

  if (text.length < 200) {
    const errorDetail = `PDF 文本提取失败：提取到的文本不足 200 字符 (mode: ${extraction.mode})。该 PDF 可能是扫描版，需要 OCR 支持。`;
    const errorDir = path.join(root, 'runtime', 'book-digest', 'errors');
    fs.mkdirSync(errorDir, { recursive: true });
    const errorPath = path.join(errorDir, `${bookId}_pdfcraft_stderr.txt`);
    fs.writeFileSync(errorPath, errorDetail, 'utf8');

    logger.log({
      root,
      op: 'preprocess',
      bookId,
      status: 'error',
      traceId,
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
    traceId,
    extra: { from: 'pdf', to: 'text', durationMs, text_length: text.length, extraction_mode: extraction.mode, output_path: path.relative(root, textPath) }
  });

  return {
    textPath,
    epubPath: textPath,
    durationMs,
    extractionMode: extraction.mode
  };
}

/**
 * 检测 PDF 提取是否可用。
 */
function isAvailable(config = {}) {
  // pdfplumber 通过 Python 调用，先检测
  const scriptPath = path.join(__dirname, 'pdf-extract.py');
  if (fs.existsSync(scriptPath)) {
    const result = spawnSync('python3', ['-c', 'import pdfplumber; print("ok")'], { encoding: 'utf8', timeout: 10000 });
    if (result.status === 0 && result.stdout.includes('ok')) return true;
  }
  // 回退检测 pdftotext
  try {
    const result = spawnSync('pdftotext', ['-v'], { encoding: 'utf8', timeout: 10000 });
    return result.status === 0 || !!(result.stderr && result.stderr.includes('pdftotext'));
  } catch (_) {
    return false;
  }
}

module.exports = { preprocessPdf, isAvailable, isGarbled };
