/**
 * Book Digest Worker — INTJ 式结构化日志。
 * 每条日志包含 module、op、唯一标识、关键状态量。
 * 写入 JSONL，按天归档，方便 grep。
 */
'use strict';

const fs = require('fs');
const path = require('path');

function nowIso() {
  return new Date().toISOString();
}

function logDir(root) {
  return path.join(root, 'runtime', 'logs', 'personal-os');
}

function logPath(root, date) {
  const d = (date || new Date()).toISOString().slice(0, 10);
  return path.join(logDir(root), `book-digest-${d}.jsonl`);
}

/**
 * 写入一条结构化日志。
 * @param {object} options
 * @param {string} options.root - 项目根目录
 * @param {string} options.op - 操作名（如 preprocess、spine.digest）
 * @param {string} options.bookId - 书籍唯一标识
 * @param {string} options.status - ok | error | warn
 * @param {string} [options.traceId] - 本次拆解链路标识
 * @param {object} [options.extra] - 额外关键字段
 */
function log({ root, op, bookId, status, traceId = '', extra = {} }) {
  const entry = {
    at: nowIso(),
    module: 'book-digest',
    op,
    book_id: bookId,
    status,
    ...(traceId ? { traceId } : {}),
    ...extra
  };
  const filePath = logPath(root);
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  fs.appendFileSync(filePath, JSON.stringify(entry) + '\n', 'utf8');
  return entry;
}

module.exports = { log, logPath, logDir };
