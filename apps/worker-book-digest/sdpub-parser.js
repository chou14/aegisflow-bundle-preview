/**
 * .sdpub 归档解析器。
 * .sdpub 是 ZIP 归档，内含 JSON + Markdown。
 * 提取 chunks（知识单元）、snakes（知识链）、summaries（对抗式总结）。
 */
'use strict';

const fs = require('fs');
const path = require('path');
const AdmZip = require('adm-zip');
const logger = require('./logger');

/**
 * 解析 .sdpub 归档，提取结构化内容。
 * @param {object} options
 * @param {string} options.root - 项目根目录
 * @param {string} options.sdpubPath - .sdpub 文件绝对路径
 * @param {string} [options.traceId] - 本次拆解链路标识
 * @returns {{ chunks: object[], snakes: object[], summaries: object[], meta: object }}
 */
function parseSdpub({ root, sdpubPath, traceId = '' }) {
  const bookId = path.basename(sdpubPath, '.sdpub');

  if (!fs.existsSync(sdpubPath)) {
    throw new Error(`.sdpub 文件不存在: ${sdpubPath}`);
  }

  const zip = new AdmZip(sdpubPath);
  const entries = zip.getEntries();

  const chunks = [];
  const snakes = [];
  const summaries = [];
  let meta = {};

  for (const entry of entries) {
    const name = entry.entryName;
    const content = entry.getData().toString('utf8');

    try {
      if (name.includes('chunk') && name.endsWith('.json')) {
        chunks.push(JSON.parse(content));
      } else if (name.includes('snake') && name.endsWith('.json')) {
        snakes.push(JSON.parse(content));
      } else if (name.includes('summary') && name.endsWith('.json')) {
        summaries.push(JSON.parse(content));
      } else if (name.includes('meta') && name.endsWith('.json')) {
        meta = JSON.parse(content);
      } else if (name.endsWith('.md')) {
        // Markdown 内容：尝试按文件名分类
        if (name.includes('chunk')) {
          chunks.push({ type: 'markdown', path: name, content });
        } else if (name.includes('snake')) {
          snakes.push({ type: 'markdown', path: name, content });
        } else if (name.includes('summary')) {
          summaries.push({ type: 'markdown', path: name, content });
        }
      }
    } catch (parseErr) {
      logger.log({
        root,
        op: 'sdpub.parse.entry',
        bookId,
        status: 'warn',
        traceId,
        extra: { entry: name, error: String(parseErr.message || parseErr).slice(0, 200) }
      });
    }
  }

  logger.log({
    root,
    op: 'sdpub.parse',
    bookId,
    status: 'ok',
    traceId,
    extra: { chunks_count: chunks.length, snakes_count: snakes.length, summaries_count: summaries.length }
  });

  return { chunks, snakes, summaries, meta };
}

module.exports = { parseSdpub };
