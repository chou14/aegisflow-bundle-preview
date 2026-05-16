#!/usr/bin/env node
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { spawnSync } = require('child_process');

const ROOT = path.resolve(__dirname, '../..');

function arg(name, fallback = '') {
  const index = process.argv.indexOf(`--${name}`);
  return index >= 0 ? String(process.argv[index + 1] || fallback) : fallback;
}

function nowIso() {
  return new Date().toISOString();
}

function slug(value) {
  return String(value || 'book')
    .toLowerCase()
    .replace(/\.pdf$/i, '')
    .replace(/[^a-z0-9\u4e00-\u9fa5]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 80) || 'book';
}

function ensureDir(dir) {
  fs.mkdirSync(dir, { recursive: true });
}

function decodePdfLiteral(value) {
  return String(value || '')
    .replace(/\\([nrtbf()\\])/g, (_, c) => ({ n: '\n', r: '\r', t: '\t', b: '', f: '', '(': '(', ')': ')', '\\': '\\' }[c] || c))
    .replace(/\\([0-7]{1,3})/g, (_, oct) => String.fromCharCode(parseInt(oct, 8)));
}

function extractWithPdftotext(filePath) {
  const result = spawnSync('pdftotext', ['-layout', filePath, '-'], { encoding: 'utf8', timeout: 120000 });
  if (result.status === 0 && result.stdout.trim().length > 0) {
    return { text: result.stdout, mode: 'pdftotext' };
  }
  return { text: '', mode: 'pdftotext_unavailable', error: String(result.stderr || result.error || '').slice(0, 500) };
}

function extractWithLiteralScan(filePath) {
  const raw = fs.readFileSync(filePath).toString('latin1');
  const chunks = [];
  for (const match of raw.matchAll(/\(((?:\\.|[^\\)]){3,})\)\s*Tj/g)) chunks.push(decodePdfLiteral(match[1]));
  for (const match of raw.matchAll(/\[((?:\s*\((?:\\.|[^\\)]){3,}\)\s*)+)\]\s*TJ/g)) {
    for (const part of match[1].matchAll(/\(((?:\\.|[^\\)]){3,})\)/g)) chunks.push(decodePdfLiteral(part[1]));
  }
  return { text: chunks.join('\n'), mode: 'literal_scan' };
}

function normalizeText(text) {
  return String(text || '')
    .replace(/\r/g, '\n')
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{4,}/g, '\n\n\n')
    .trim();
}

function textChunks(text) {
  const paragraphs = normalizeText(text).split(/\n{2,}/).map((p) => p.replace(/\s+/g, ' ').trim()).filter((p) => p.length > 30);
  const chunks = [];
  let current = '';
  for (const paragraph of paragraphs) {
    if ((current + '\n\n' + paragraph).length > 1800 && current) {
      chunks.push(current);
      current = paragraph;
    } else {
      current = current ? `${current}\n\n${paragraph}` : paragraph;
    }
    if (chunks.length >= 10) break;
  }
  if (current) chunks.push(current);
  return chunks.slice(0, 10);
}

function topTerms(text) {
  const stop = new Set('the,and,for,with,that,this,from,into,about,你,我,的,了,和,是,在, to, of, in, a'.split(','));
  const counts = new Map();
  for (const token of String(text || '').toLowerCase().match(/[a-z][a-z0-9-]{3,}|[\u4e00-\u9fa5]{2,6}/g) || []) {
    if (stop.has(token)) continue;
    counts.set(token, (counts.get(token) || 0) + 1);
  }
  return Array.from(counts.entries()).sort((a, b) => b[1] - a[1]).slice(0, 8).map(([term]) => term);
}

function main() {
  const filePath = path.resolve(ROOT, arg('file'));
  const title = arg('title', path.basename(filePath, '.pdf'));
  const uploadId = arg('upload-id', '');
  const traceId = arg('trace-id', `book-${crypto.randomUUID()}`);
  if (!fs.existsSync(filePath)) throw new Error(`file not found: ${filePath}`);

  let extraction = extractWithPdftotext(filePath);
  if (normalizeText(extraction.text).length < 200) extraction = extractWithLiteralScan(filePath);
  const text = normalizeText(extraction.text);
  if (text.length < 200) {
    console.log(JSON.stringify({ ok: false, code: 'TEXT_EXTRACTION_FAILED', error: 'PDF text extraction produced too little text', extractionMode: extraction.mode, traceId }));
    process.exit(2);
  }

  const date = nowIso().slice(0, 10);
  const bookDir = path.join(ROOT, 'knowledge', 'daily-reading', 'books');
  const runtimeDir = path.join(ROOT, 'runtime', 'book-digest', 'texts');
  ensureDir(bookDir);
  ensureDir(runtimeDir);
  const cleanSlug = slug(title);
  const textPath = path.join(runtimeDir, `${date}-${cleanSlug}.txt`);
  fs.writeFileSync(textPath, text, 'utf8');

  const chunks = textChunks(text);
  const terms = topTerms(text);
  const cardPath = path.join(bookDir, `${date}-${cleanSlug}.md`);
  const mermaidNodes = terms.slice(0, 6).map((term, index) => `  C${index + 1}[${term.replace(/[\[\]]/g, '')}]`).join('\n');
  const mermaidEdges = terms.slice(1, 6).map((_, index) => `  C1 --> C${index + 2}`).join('\n');
  const card = `---\ntitle: \"${title.replace(/"/g, '\\"')}\"\npage_type: \"book_digest\"\nsource_type: \"pdf\"\nsource_name: \"${path.basename(filePath).replace(/"/g, '\\"')}\"\nsource_url: \"\"\ndate: \"${date}\"\nstatus: \"draft\"\npublish: false\nanalysis_mode: \"book_digest_extraction_first\"\nanalysis_quality: \"${extraction.mode}\"\ntrace_id: \"${traceId}\"\nupload_id: \"${uploadId}\"\n---\n\n# ${title}\n\n## 一句话判断\n\n这本书已完成第一版结构化拆解：先抽文本证据，再按 SpineDigest 式“章节切片 → 概念图谱 → 费曼复述 → 反问清单”组织，当前抽取方式为 ${extraction.mode}。\n\n## 章节 / 语义切片\n\n${chunks.map((chunk, index) => `### Slice ${index + 1}\n\n${chunk.slice(0, 900)}`).join('\n\n')}\n\n## 费曼复述\n\n- 用一句普通人的话解释：这份材料围绕 ${terms.slice(0, 3).join(' / ') || '核心概念'} 展开，需要把术语翻译成可操作的判断。\n- 如果讲给新手：先讲它解决什么问题，再讲关键概念如何互相约束，最后讲可迁移到自己系统的动作。\n- 下一轮精读要补：每个概念的原文证据、反例、和可执行练习。\n\n## 反问清单\n\n- 作者真正要解决的问题是什么？\n- 哪些概念只是名词，哪些概念会改变行动？\n- 哪一章最能迁移到 Personal OS / 工程系统？\n- 如果我要讲给 12 岁的人，哪些段落还讲不清？\n\n## 概念图\n\n\`\`\`mermaid\nflowchart TD\n  B[${title.replace(/[\[\]]/g, '')}]\n${mermaidNodes}\n${terms.length ? '  B --> C1' : ''}\n${mermaidEdges}\n\`\`\`\n\n## 不确定点\n\n- 第一版不做扫描 PDF OCR；若文本抽取不足，会返回明确失败。\n- 当前未调用外部 X/Twitter 官方 API；后续 source watcher 可扩展 official API adapter。\n\n## 原始文本\n\n${path.relative(ROOT, textPath).replace(/\\\\/g, '/')}\n`;
  fs.writeFileSync(cardPath, card, 'utf8');
  console.log(JSON.stringify({
    ok: true,
    cardPath: path.relative(ROOT, cardPath).replace(/\\/g, '/'),
    textPath: path.relative(ROOT, textPath).replace(/\\/g, '/'),
    extractionMode: extraction.mode,
    chunks: chunks.length,
    terms,
    traceId
  }));
}

try {
  main();
} catch (error) {
  console.log(JSON.stringify({ ok: false, code: 'BOOK_DIGEST_FAILED', error: String(error.message || error) }));
  process.exit(1);
}
