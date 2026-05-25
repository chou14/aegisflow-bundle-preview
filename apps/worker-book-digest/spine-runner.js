/**
 * 本地 SpineDigest 实现 — 带 LLM 深度拆解。
 * 从文本文件生成 .sdpub 归档（ZIP 格式），内含 chunks、snakes、summaries、meta。
 * 关键改进：调用 LLM API 做深度费曼拆解，替代浅层正则模板。
 */
'use strict';

const fs = require('fs');
const path = require('path');
const https = require('https');
const http = require('http');
const AdmZip = require('adm-zip');
const logger = require('./logger');

function nowIso() {
  return new Date().toISOString();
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
 * 提取高频术语。
 */
function topTerms(text, limit = 30) {
  const stop = new Set('the,and,for,with,that,this,from,into,about,not,are,but,was,have,has,had,they,their,which,will,can,all,been,more,than,its,also,when,other,你,我,的,了,和,是,在,有,不,这,他,她,它,们,个,也,就,都,而,及,与,或,to,of,in,a,is,it,on,by,an,be,as,at,so,we,no,if,do,or,up,my,me,us,am,he,she,our,any,how,who,why,what,when,where,which,than,then,them,these,those,such,each,own,same,very,just,should,now,over,only,most,being,during,before,after,above,below,between,through,during,before,after,above,below,to,from,up,down,in,out,on,off,over,under,again,further,then,once'.split(','));
  const counts = new Map();
  for (const token of String(text || '').toLowerCase().match(/[a-z][a-z0-9-]{3,}|[\u4e00-\u9fa5]{2,6}/g) || []) {
    if (stop.has(token)) continue;
    counts.set(token, (counts.get(token) || 0) + 1);
  }
  return Array.from(counts.entries()).sort((a, b) => b[1] - a[1]).slice(0, limit).map(([term, count]) => ({ term, count }));
}

/**
 * 将文本拆分为段落。
 */
function splitParagraphs(text) {
  return normalizeText(text)
    .split(/\n{2,}/)
    .map((p) => p.replace(/\s+/g, ' ').trim())
    .filter((p) => p.length > 30);
}

/**
 * 将段落组装为 chunks（知识单元），每个 chunk 不超过 maxChars。
 */
function buildChunks(paragraphs, maxChars = 3000, maxChunks = 80) {
  const chunks = [];
  let current = '';
  let chunkIndex = 0;

  for (const paragraph of paragraphs) {
    if ((current + '\n\n' + paragraph).length > maxChars && current) {
      chunks.push(buildChunkObject(current, chunkIndex));
      chunkIndex++;
      current = paragraph;
    } else {
      current = current ? `${current}\n\n${paragraph}` : paragraph;
    }
    if (chunks.length >= maxChunks) break;
  }
  if (current && chunks.length < maxChunks) {
    chunks.push(buildChunkObject(current, chunkIndex));
  }

  return chunks;
}

/**
 * 构建单个 chunk 对象。
 */
function buildChunkObject(text, index) {
  const lines = text.split('\n').filter((l) => l.trim());
  const title = lines[0]?.slice(0, 80) || `知识单元 ${index + 1}`;

  const terms = topTerms(text, 8);
  const concepts = terms.map((t) => t.term);

  return {
    id: `chunk_${index}`,
    type: 'knowledge_unit',
    title,
    chapter: inferChapter(text, index),
    section: `Section ${index + 1}`,
    concepts,
    keywords: concepts,
    key_points: extractKeyPoints(text),
    content: text,
    order: index
  };
}

/**
 * 推断章节归属。
 */
function inferChapter(text, index) {
  const chapterMatch = text.match(/^(第[一二三四五六七八九十百千\d]+[章节章回部篇]|Chapter\s+\d+|Part\s+\d+|Section\s+\d+)/im);
  if (chapterMatch) return chapterMatch[1];
  const group = Math.floor(index / 5) + 1;
  return `Chapter ${group}`;
}

/**
 * 从文本中提取关键要点。
 */
function extractKeyPoints(text) {
  const sentences = text.split(/[。！？.!?\n]/).filter((s) => s.trim().length > 15);
  return sentences.slice(0, 5).map((s) => s.trim());
}

/**
 * 从 chunks 构建知识链（snakes）。
 */
function buildSnakes(chunks, terms) {
  const snakes = [];
  const chapterGroups = new Map();
  for (const chunk of chunks) {
    const chapter = chunk.chapter || 'default';
    if (!chapterGroups.has(chapter)) chapterGroups.set(chapter, []);
    chapterGroups.get(chapter).push(chunk.id);
  }

  let snakeIndex = 0;
  for (const [chapter, chunkIds] of chapterGroups) {
    snakes.push({
      id: `snake_${snakeIndex}`,
      type: 'knowledge_snake',
      title: `${chapter} 知识链`,
      name: `${chapter}_snake`,
      chapter,
      chapters: [chapter],
      chunk_ids: chunkIds,
      order: snakeIndex
    });
    snakeIndex++;
  }

  const topConcepts = terms.slice(0, 6);
  for (const { term } of topConcepts) {
    const relatedChunks = chunks.filter((c) => c.concepts.includes(term)).map((c) => c.id);
    if (relatedChunks.length >= 2) {
      snakes.push({
        id: `snake_${snakeIndex}`,
        type: 'concept_snake',
        title: `概念链：${term}`,
        name: `concept_${term}`,
        concept: term,
        chunk_ids: relatedChunks,
        order: snakeIndex
      });
      snakeIndex++;
    }
  }

  return snakes;
}

// ============================================================
// LLM 深度拆解 — 调用 OpenAI-compatible API
// ============================================================

/**
 * 加载 LLM 配置（从 providers.local.json）。
 */
function loadLLMConfig(root) {
  if (process.env.BOOK_DIGEST_DISABLE_LLM === '1' || process.env.BOOK_DIGEST_DISABLE_LLM === 'true') return null;
  const configPath = path.join(root, 'config', 'providers.local.json');
  if (!fs.existsSync(configPath)) return null;
  try {
    const config = JSON.parse(fs.readFileSync(configPath, 'utf8'));
    // 优先使用 scopeBreaker（DeepSeek），它有深度思考能力
    const profile = config.agentProfiles?.scopeBreaker || config.agentProfiles?.lead;
    if (!profile) return null;
    return {
      baseUrl: profile.baseUrl,
      model: profile.model,
      apiKey: profile.apiKey,
      enableThinking: profile.enableThinking || false,
      reasoningEffort: profile.reasoningEffort || 'medium'
    };
  } catch (_) {
    return null;
  }
}

/**
 * 调用 OpenAI-compatible LLM API（同步，使用 spawnSync + curl）。
 * 使用 Node.js https 模块实现，无需额外依赖。
 */
function callLLM({ baseUrl, apiKey, model, systemPrompt, userPrompt, timeout = 300000 }) {
  const url = new URL(`${baseUrl}/chat/completions`);
  const payload = JSON.stringify({
    model,
    messages: [
      { role: 'system', content: systemPrompt },
      { role: 'user', content: userPrompt }
    ],
    temperature: 0.3,
    max_tokens: 4096
  });

  const isHttps = url.protocol === 'https:';
  const client = isHttps ? https : http;

  return new Promise((resolve, reject) => {
    const options = {
      hostname: url.hostname,
      port: url.port || (isHttps ? 443 : 80),
      path: url.pathname + url.search,
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${apiKey}`,
        'Content-Length': Buffer.byteLength(payload)
      },
      timeout
    };

    const req = client.request(options, (res) => {
      let data = '';
      res.on('data', (chunk) => { data += chunk; });
      res.on('end', () => {
        try {
          const parsed = JSON.parse(data);
          const content = parsed.choices?.[0]?.message?.content || '';
          resolve(content);
        } catch (e) {
          reject(new Error(`LLM response parse error: ${e.message}\nData: ${data.slice(0, 500)}`));
        }
      });
    });

    req.on('error', (e) => reject(e));
    req.on('timeout', () => { req.destroy(); reject(new Error('LLM request timeout')); });
    req.write(payload);
    req.end();
  });
}

/**
 * 费曼深度拆解 prompt。
 */
const FEYNMAN_SYSTEM_PROMPT = `你是一位顶级知识拆解专家，精通费曼学习法。你的任务是对给定的书籍段落进行深度拆解。

要求：
1. 核心概念：提取 3-5 个最关键的概念，每个概念用 2-3 句话深入解释，不是简单复述原文
2. 费曼复述：用最简单的大白话解释这段内容的精髓，像教给一个聪明的 12 岁孩子
3. 生活类比：为每个核心概念提供 1 个具体、生动、贴切的生活类比（不要用"___"占位符，必须写出完整的类比）
4. 盲点检查：找出 3-4 个作者可能忽略的盲点、反面证据或替代解释，要具体
5. 练习题：设计 3-4 道有深度的练习题，包括：概念辨析题、应用题、批判性思考题
6. 知识关联：指出本节内容与其他章节/领域的关联

输出格式（严格 JSON）：
{
  "core_concepts": [
    {"name": "概念名", "explanation": "深入解释"},
    ...
  ],
  "feynman_retelling": "费曼复述全文",
  "analogies": [
    {"concept": "概念名", "analogy": "完整的生活类比"},
    ...
  ],
  "blind_spots": ["盲点1", "盲点2", ...],
  "practice_questions": ["题目1", "题目2", ...],
  "knowledge_connections": ["关联1", "关联2", ...]
}`;

/**
 * 对单个 chunk 调用 LLM 做深度拆解。
 */
async function digestChunkWithLLM(chunk, llmConfig, bookTitle, root = '', traceId = '') {
  const userPrompt = `## 书籍：${bookTitle || '未知'}
## 章节：${chunk.chapter} — ${chunk.title}

### 原文内容：
${chunk.content.slice(0, 6000)}

请对以上内容进行深度费曼拆解。`;

  try {
    const response = await callLLM({
      baseUrl: llmConfig.baseUrl,
      apiKey: llmConfig.apiKey,
      model: llmConfig.model,
      systemPrompt: FEYNMAN_SYSTEM_PROMPT,
      userPrompt,
      timeout: 120000
    });

    // 尝试解析 JSON
    let parsed;
    try {
      // 提取 JSON 块（可能被 markdown code fence 包裹）
      const jsonMatch = response.match(/\{[\s\S]*\}/);
      if (jsonMatch) {
        parsed = JSON.parse(jsonMatch[0]);
      }
    } catch (_) { /* 解析失败，用原始文本 */ }

    if (parsed) {
      return {
        summary: (parsed.core_concepts || []).map(c => `${c.name}：${c.explanation}`).join('；'),
        adversarial_summary: (parsed.blind_spots || []).join('；'),
        blind_spots: parsed.blind_spots || [],
        analogies: (parsed.analogies || []).map(a => `${a.concept}就像${a.analogy}`),
        practice_questions: parsed.practice_questions || [],
        feynman_retelling: parsed.feynman_retelling || '',
        core_concepts: parsed.core_concepts || [],
        knowledge_connections: parsed.knowledge_connections || []
      };
    }

    // JSON 解析失败，返回原始文本作为 summary
    return {
      summary: response.slice(0, 2000),
      adversarial_summary: '',
      blind_spots: [],
      analogies: [],
      practice_questions: [],
      feynman_retelling: response.slice(0, 1000),
      core_concepts: [],
      knowledge_connections: []
    };
  } catch (e) {
    logger.log({ root, op: 'llm.digest_chunk', bookId: chunk.id, status: 'error', traceId, extra: { error: String(e.message || e).slice(0, 300) } });
    // LLM 失败时回退到浅层模板
    return generateShallowSummary(chunk);
  }
}

/**
 * 浅层模板回退（LLM 不可用时）。
 */
function generateShallowSummary(chunk) {
  const concepts = chunk.concepts || [];
  const content = chunk.content || '';
  const sentences = content.split(/[。！？.!?\n]/).filter((s) => s.trim().length > 10);
  const keySentences = sentences.slice(0, 3).map((s) => s.trim());

  return {
    summary: keySentences.length > 0 ? keySentences.join('；') + '。' : '待补充：文本内容不足以生成自动总结。',
    adversarial_summary: concepts.length > 0
      ? `本节围绕 ${concepts.slice(0, 3).join('、')} 等概念展开。核心论点需要进一步验证。`
      : '待补充：未提取到核心概念。',
    blind_spots: concepts.length > 0
      ? [`${concepts[0]} 的定义边界是否清晰？`, '作者是否忽略了反面证据？', '这些结论在不同情境下是否仍然成立？']
      : ['待补充：需要手动检查盲点。'],
    analogies: concepts.length > 0
      ? concepts.slice(0, 3).map(c => `${c}就像日常生活中的___（请补充具体类比）`)
      : ['待补充：需要手动补充生活类比。'],
    practice_questions: concepts.length > 0
      ? [`用自己的话解释 ${concepts[0]}。`, `${concepts[0]} 和 ${concepts[1] || '其他概念'} 有什么区别和联系？`]
      : ['待补充：需要手动设计练习题。'],
    feynman_retelling: keySentences.join('。'),
    core_concepts: concepts.map(c => ({ name: c, explanation: '' })),
    knowledge_connections: []
  };
}

/**
 * 带并发控制的并行任务处理器。
 * 同时最多运行 `concurrency` 个任务，每个任务完成后立即启动下一个。
 */
async function processWithConcurrency(items, concurrency, processor) {
  const results = new Array(items.length);
  let nextIndex = 0;
  let completedCount = 0;

  return new Promise((resolve, reject) => {
    let failed = false;

    async function worker() {
      while (nextIndex < items.length && !failed) {
        const index = nextIndex++;
        try {
          results[index] = await processor(items[index], index);
          completedCount++;
        } catch (e) {
          failed = true;
          reject(e);
          return;
        }
      }
    }

    // 启动 worker 协程
    const workerCount = Math.min(concurrency, items.length);
    const workers = [];
    for (let w = 0; w < workerCount; w++) {
      workers.push(worker());
    }

    // 所有 worker 完成后 resolve
    Promise.all(workers).then(() => {
      if (!failed) resolve(results);
    }).catch(reject);
  });
}

/**
 * 从 chunks 生成 summaries（带 LLM 深度拆解 + 多路并行）。
 * 并发数默认为 6，可在 config 中通过 llm_concurrency 覆盖。
 */
async function buildSummariesWithLLM(chunks, terms, llmConfig, bookTitle, root, concurrency = 6, onProgress = null, traceId = '') {
  if (!llmConfig) {
    // 无 LLM 配置时，用浅层模板（可并行）
    const shallowResults = chunks.map((chunk, i) => ({
      id: `summary_${i}`,
      chunk_id: chunk.id,
      ...generateShallowSummary(chunk)
    }));
    if (onProgress) onProgress(chunks.length, chunks.length);
    return shallowResults;
  }

  const total = chunks.length;
  logger.log({ root, op: 'llm.digest.start', bookId: bookTitle, status: 'ok', traceId, extra: { chunks_count: total, concurrency } });

  let doneCount = 0;
  const startTime = Date.now();

  const summaries = await processWithConcurrency(chunks, concurrency, async (chunk, i) => {
    logger.log({ root, op: 'llm.digest_chunk.start', bookId: chunk.id, status: 'ok', traceId, extra: { chunk_index: i, total } });

    // 重试最多 3 次（处理临时网络波动）
    let summary;
    for (let attempt = 1; attempt <= 3; attempt++) {
      try {
        summary = await digestChunkWithLLM(chunk, llmConfig, bookTitle, root, traceId);
        break;
      } catch (e) {
        if (attempt < 3) {
          logger.log({ root, op: 'llm.digest_chunk.retry', bookId: chunk.id, status: 'warn', traceId, extra: { chunk_index: i, attempt, error: String(e.message || e).slice(0, 200) } });
          await new Promise(resolve => setTimeout(resolve, 3000 * attempt)); // 递增退避
        } else {
          logger.log({ root, op: 'llm.digest_chunk.failed', bookId: chunk.id, status: 'error', traceId, extra: { chunk_index: i, error: String(e.message || e).slice(0, 300) } });
          summary = generateShallowSummary(chunk);
        }
      }
    }

    doneCount++;
    const elapsed = ((Date.now() - startTime) / 1000).toFixed(0);
    const eta = doneCount > 0 ? ((elapsed / doneCount) * (total - doneCount)).toFixed(0) : '?';
    logger.log({ root, op: 'llm.digest_chunk.done', bookId: chunk.id, status: 'ok', traceId, extra: { chunk_index: i, progress: `${doneCount}/${total}`, elapsed_sec: elapsed, eta_sec: eta } });

    // 回调进度（供 server.js digestJobs 更新）
    if (onProgress) onProgress(doneCount, total);

    // 单并发时加限速间隔，多并发时依赖 API 网关限速
    if (concurrency === 1 && i < total - 1) {
      await new Promise(resolve => setTimeout(resolve, 1500));
    }

    return {
      id: `summary_${i}`,
      chunk_id: chunk.id,
      ...summary
    };
  });

  logger.log({ root, op: 'llm.digest.complete', bookId: bookTitle, status: 'ok', traceId, extra: { chunks_count: total, duration_sec: ((Date.now() - startTime) / 1000).toFixed(0) } });

  return summaries;
}

/**
 * 本地 SpineDigest：从文本生成 .sdpub 归档（带 LLM 深度拆解）。
 */
async function runSpineDigest({ root, inputPath, outputDir, prompt, config = {}, onProgress = null, traceId = '' }) {
  const ext = path.extname(inputPath).toLowerCase();
  const baseName = path.basename(inputPath, ext);
  const timeout = config.timeout_ms || 600000;
  const sdpubPath = path.join(outputDir, `${baseName}.sdpub`);

  if (!fs.existsSync(inputPath)) {
    throw new Error(`输入文件不存在: ${inputPath}`);
  }

  const start = Date.now();

  // 读取文本内容
  let text = '';
  if (ext === '.txt' || ext === '.md') {
    text = fs.readFileSync(inputPath, 'utf8');
  } else if (ext === '.epub') {
    try {
      const zip = new AdmZip(inputPath);
      const entries = zip.getEntries();
      for (const entry of entries) {
        if (entry.entryName.endsWith('.html') || entry.entryName.endsWith('.xhtml') || entry.entryName.endsWith('.txt')) {
          const content = entry.getData().toString('utf8');
          text += content.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ') + '\n\n';
        }
      }
    } catch (zipErr) {
      text = fs.readFileSync(inputPath, 'utf8');
    }
  } else {
    text = fs.readFileSync(inputPath, 'utf8');
  }

  text = normalizeText(text);
  if (text.length < 100) {
    throw new Error(`文本内容不足：仅 ${text.length} 字符，无法进行拆解。`);
  }

  // 构建 chunks、snakes
  const paragraphs = splitParagraphs(text);
  const chunks = buildChunks(paragraphs, 3000, 80);
  const terms = topTerms(text, 30);
  const snakes = buildSnakes(chunks, terms);

  // 加载 LLM 配置
  const llmConfig = loadLLMConfig(root);
  if (llmConfig) {
    logger.log({ root, op: 'spine.digest.llm', bookId: baseName, status: 'ok', traceId, extra: { model: llmConfig.model, baseUrl: llmConfig.baseUrl } });
  } else {
    logger.log({ root, op: 'spine.digest.no_llm', bookId: baseName, status: 'warn', traceId, extra: { message: 'No LLM config found, using shallow templates' } });
  }

  // 用 LLM 做深度拆解（多路并行，并发数从 config 或默认 6）
  const llmConcurrency = config.llm_concurrency || config.concurrency || 6;
  const summaries = await buildSummariesWithLLM(chunks, terms, llmConfig, baseName, root, llmConcurrency, onProgress, traceId);

  // 构建元数据
  const meta = {
    book_id: baseName,
    title: baseName,
    total_chars: text.length,
    total_paragraphs: paragraphs.length,
    extraction_mode: 'local_spinedigest',
    llm_mode: llmConfig ? llmConfig.model : 'shallow_template',
    trace_id: traceId || '',
    generated_at: new Date().toISOString(),
    prompt: prompt || '',
    top_terms: terms.slice(0, 20)
  };

  // 创建 .sdpub ZIP 归档
  const zip = new AdmZip();

  for (let i = 0; i < chunks.length; i++) {
    zip.addFile(`chunks/chunk_${i}.json`, Buffer.from(JSON.stringify(chunks[i], null, 2), 'utf8'));
    zip.addFile(`chunks/chunk_${i}.md`, Buffer.from(`# ${chunks[i].title}\n\n${chunks[i].content}`, 'utf8'));
  }

  for (let i = 0; i < snakes.length; i++) {
    zip.addFile(`snakes/snake_${i}.json`, Buffer.from(JSON.stringify(snakes[i], null, 2), 'utf8'));
  }

  for (let i = 0; i < summaries.length; i++) {
    zip.addFile(`summaries/summary_${i}.json`, Buffer.from(JSON.stringify(summaries[i], null, 2), 'utf8'));
  }

  zip.addFile('meta.json', Buffer.from(JSON.stringify(meta, null, 2), 'utf8'));

  fs.mkdirSync(outputDir, { recursive: true });
  zip.writeZip(sdpubPath);

  const durationMs = Date.now() - start;

  logger.log({
    root,
    op: 'spine.digest',
    bookId: baseName,
    status: 'ok',
    traceId,
    extra: {
      durationMs,
      chunks_count: chunks.length,
      snakes_count: snakes.length,
      summaries_count: summaries.length,
      sdpub_path: path.relative(root, sdpubPath),
      llm_mode: llmConfig ? llmConfig.model : 'shallow_template'
    }
  });

  return { sdpubPath, durationMs, chunks_count: chunks.length, snakes_count: snakes.length };
}

/**
 * 检测本地 SpineDigest 是否可用（始终可用）。
 */
function isAvailable(config = {}) {
  return true;
}

module.exports = { runSpineDigest, isAvailable };
