/**
 * 本地 SpineDigest 实现。
 * 从文本文件生成 .sdpub 归档（ZIP 格式），内含 chunks、snakes、summaries、meta。
 * 替代不可用的 @oomol-lab/spinedigest npm 包。
 */
'use strict';

const fs = require('fs');
const path = require('path');
const AdmZip = require('adm-zip');
const logger = require('./logger');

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

  // 提取关键词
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
  // 尝试匹配章节标题
  const chapterMatch = text.match(/^(第[一二三四五六七八九十百千\d]+[章节章回部篇]|Chapter\s+\d+|Part\s+\d+|Section\s+\d+)/im);
  if (chapterMatch) return chapterMatch[1];
  // 按每 5 个 chunk 分一组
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

  // 按章节分组构建知识链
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

  // 概念链：基于高频术语构建跨章节连接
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

/**
 * 从 chunks 生成对抗式总结。
 */
function buildSummaries(chunks, terms) {
  const summaries = [];
  const topTerms = terms.slice(0, 10).map((t) => t.term);

  for (let i = 0; i < chunks.length; i++) {
    const chunk = chunks[i];
    const chunkTerms = chunk.concepts || [];

    summaries.push({
      id: `summary_${i}`,
      chunk_id: chunk.id,
      summary: generateSummary(chunk.content, chunkTerms),
      adversarial_summary: generateAdversarialSummary(chunk.content, chunkTerms),
      blind_spots: generateBlindSpots(chunk.content, chunkTerms),
      analogies: generateAnalogies(chunkTerms),
      practice_questions: generateQuestions(chunk.content, chunkTerms),
      life_analogy: generateAnalogies(chunkTerms)
    });
  }

  return summaries;
}

/**
 * 生成核心总结。
 */
function generateSummary(content, concepts) {
  const sentences = content.split(/[。！？.!?\n]/).filter((s) => s.trim().length > 10);
  const keySentences = sentences.slice(0, 3).map((s) => s.trim());
  if (keySentences.length === 0) return '待补充：文本内容不足以生成自动总结。';
  return keySentences.join('；') + '。';
}

/**
 * 生成对抗式总结。
 */
function generateAdversarialSummary(content, concepts) {
  const conceptStr = concepts.slice(0, 3).join('、');
  if (!conceptStr) return '待补充：未提取到核心概念。';
  return `本节围绕 ${conceptStr} 等概念展开。核心论点需要进一步验证：这些概念之间的因果关系是否成立？是否存在反例？实际应用中可能遇到哪些限制？`;
}

/**
 * 生成盲点检查。
 */
function generateBlindSpots(content, concepts) {
  const spots = [];
  if (concepts.length > 0) {
    spots.push(`${concepts[0]} 的定义边界是否清晰？是否存在模糊地带？`);
  }
  if (concepts.length > 1) {
    spots.push(`${concepts[0]} 和 ${concepts[1]} 之间的因果关系是否被过度简化？`);
  }
  spots.push('作者是否忽略了反面证据或替代解释？');
  spots.push('这些结论在不同情境下是否仍然成立？');
  return spots;
}

/**
 * 生成生活类比。
 */
function generateAnalogies(concepts) {
  if (concepts.length === 0) return ['待补充：需要手动补充生活类比。'];
  const analogies = [];
  for (const concept of concepts.slice(0, 3)) {
    analogies.push(`${concept} 就像日常生活中的___（请补充具体类比）`);
  }
  return analogies;
}

/**
 * 生成练习题。
 */
function generateQuestions(content, concepts) {
  const questions = [];
  if (concepts.length > 0) {
    questions.push(`用自己的话解释 ${concepts[0]}，像教给 12 岁的孩子一样。`);
  }
  if (concepts.length > 1) {
    questions.push(`${concepts[0]} 和 ${concepts[1]} 有什么区别和联系？`);
  }
  questions.push('如果要把本节内容应用到自己的项目中，第一步应该做什么？');
  questions.push('本节哪些观点你不同意？为什么？');
  return questions;
}

/**
 * 本地 SpineDigest：从文本生成 .sdpub 归档。
 * @param {object} options
 * @param {string} options.root - 项目根目录
 * @param {string} options.inputPath - 文本/EPUB/MD/TXT 文件绝对路径
 * @param {string} options.outputDir - .sdpub 输出目录
 * @param {string} [options.prompt] - 费曼学习 prompt（兼容接口）
 * @param {object} [options.config] - 配置（兼容接口）
 * @returns {{ sdpubPath: string, durationMs: number, chunks_count: number, snakes_count: number }} | throws
 */
function runSpineDigest({ root, inputPath, outputDir, prompt, config = {} }) {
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
    // 简单 EPUB 处理：尝试读取为 ZIP 提取文本
    try {
      const zip = new AdmZip(inputPath);
      const entries = zip.getEntries();
      for (const entry of entries) {
        if (entry.entryName.endsWith('.html') || entry.entryName.endsWith('.xhtml') || entry.entryName.endsWith('.txt')) {
          const content = entry.getData().toString('utf8');
          // 简单去除 HTML 标签
          text += content.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ') + '\n\n';
        }
      }
    } catch (zipErr) {
      // 回退：直接读取为文本
      text = fs.readFileSync(inputPath, 'utf8');
    }
  } else {
    text = fs.readFileSync(inputPath, 'utf8');
  }

  text = normalizeText(text);
  if (text.length < 100) {
    throw new Error(`文本内容不足：仅 ${text.length} 字符，无法进行拆解。`);
  }

  // 构建 chunks、snakes、summaries
  const paragraphs = splitParagraphs(text);
  const chunks = buildChunks(paragraphs, 3000, 80);
  const terms = topTerms(text, 30);
  const snakes = buildSnakes(chunks, terms);
  const summaries = buildSummaries(chunks, terms);

  // 构建元数据
  const meta = {
    book_id: baseName,
    title: baseName,
    total_chars: text.length,
    total_paragraphs: paragraphs.length,
    extraction_mode: 'local_spinedigest',
    generated_at: new Date().toISOString(),
    prompt: prompt || '',
    top_terms: terms.slice(0, 20)
  };

  // 创建 .sdpub ZIP 归档
  const zip = new AdmZip();

  // 写入 chunks
  for (let i = 0; i < chunks.length; i++) {
    zip.addFile(`chunks/chunk_${i}.json`, Buffer.from(JSON.stringify(chunks[i], null, 2), 'utf8'));
    zip.addFile(`chunks/chunk_${i}.md`, Buffer.from(`# ${chunks[i].title}\n\n${chunks[i].content}`, 'utf8'));
  }

  // 写入 snakes
  for (let i = 0; i < snakes.length; i++) {
    zip.addFile(`snakes/snake_${i}.json`, Buffer.from(JSON.stringify(snakes[i], null, 2), 'utf8'));
  }

  // 写入 summaries
  for (let i = 0; i < summaries.length; i++) {
    zip.addFile(`summaries/summary_${i}.json`, Buffer.from(JSON.stringify(summaries[i], null, 2), 'utf8'));
  }

  // 写入 meta
  zip.addFile('meta.json', Buffer.from(JSON.stringify(meta, null, 2), 'utf8'));

  // 保存 .sdpub
  fs.mkdirSync(outputDir, { recursive: true });
  zip.writeZip(sdpubPath);

  const durationMs = Date.now() - start;

  logger.log({
    root,
    op: 'spine.digest',
    bookId: baseName,
    status: 'ok',
    extra: {
      durationMs,
      chunks_count: chunks.length,
      snakes_count: snakes.length,
      summaries_count: summaries.length,
      sdpub_path: path.relative(root, sdpubPath),
      prompt_length: (prompt || '').length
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
