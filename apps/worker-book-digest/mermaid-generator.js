/**
 * 从 snakes/chunks 生成 Mermaid 知识图谱 + mindmap。
 * 输出：章节拓扑 flowchart、概念 mindmap、知识链 snake flow。
 */
'use strict';

const logger = require('./logger');

/**
 * 转义 Mermaid 节点文本中的特殊字符。
 */
function escapeMermaid(text) {
  return String(text || '')
    .replace(/\[/g, '(')
    .replace(/\]/g, ')')
    .replace(/\{/g, '(')
    .replace(/\}/g, ')')
    .replace(/"/g, "'")
    .replace(/\n/g, ' ')
    .slice(0, 60);
}

/**
 * 生成章节拓扑 flowchart。
 * @param {object[]} snakes - 知识链列表
 * @param {object[]} chunks - 知识单元列表
 * @returns {string} Mermaid flowchart 源码
 */
function generateChapterTopo(snakes = [], chunks = []) {
  const lines = ['flowchart TD'];

  // 从 chunks 中提取章节信息
  const chapters = new Map();
  for (const chunk of chunks) {
    const chapter = chunk.chapter || chunk.section || chunk.group || 'default';
    if (!chapters.has(chapter)) {
      chapters.set(chapter, []);
    }
    chapters.get(chapter).push(chunk);
  }

  if (chapters.size === 0 && snakes.length > 0) {
    // 没有 chunks 章节，用 snakes 作为拓扑
    for (let i = 0; i < snakes.length; i++) {
      const snake = snakes[i];
      const label = escapeMermaid(snake.title || snake.name || `snake_${i + 1}`);
      lines.push(`  S${i + 1}[${label}]`);
      if (i > 0) {
        lines.push(`  S${i} --> S${i + 1}`);
      }
    }
  } else {
    const chapterNames = Array.from(chapters.keys());
    for (let i = 0; i < chapterNames.length; i++) {
      const label = escapeMermaid(chapterNames[i]);
      lines.push(`  Ch${i + 1}[${label}]`);
      if (i > 0) {
        lines.push(`  Ch${i} --> Ch${i + 1}`);
      }
    }
    // 从 snakes 添加跨章节连接
    for (let i = 0; i < snakes.length; i++) {
      const snake = snakes[i];
      if (snake.chapters && snake.chapters.length >= 2) {
        const fromIdx = chapterNames.indexOf(snake.chapters[0]);
        const toIdx = chapterNames.indexOf(snake.chapters[snake.chapters.length - 1]);
        if (fromIdx >= 0 && toIdx >= 0 && fromIdx !== toIdx) {
          lines.push(`  Ch${fromIdx + 1} -.->|${escapeMermaid(snake.title || `snake_${i + 1}`)}| Ch${toIdx + 1}`);
        }
      }
    }
  }

  return lines.join('\n');
}

/**
 * 生成概念 Mindmap。
 * @param {object[]} chunks - 知识单元列表
 * @param {string} rootTitle - 根节点标题
 * @returns {string} Mermaid mindmap 源码
 */
function generateMindmap(chunks = [], rootTitle = '知识图谱') {
  const lines = ['mindmap'];
  const rootLabel = escapeMermaid(rootTitle);
  lines.push(`  root((${rootLabel}))`);

  // 从 chunks 提取核心概念分组
  const groups = new Map();
  for (const chunk of chunks) {
    const group = chunk.chapter || chunk.section || chunk.group || '核心概念';
    if (!groups.has(group)) {
      groups.set(group, []);
    }
    const concepts = chunk.concepts || chunk.keywords || chunk.key_points || [];
    const title = chunk.title || chunk.name || '';
    if (title) {
      groups.get(group).push(title);
    }
    if (Array.isArray(concepts)) {
      groups.get(group).push(...concepts.slice(0, 5));
    }
  }

  for (const [group, concepts] of groups) {
    const groupLabel = escapeMermaid(group);
    lines.push(`    ${groupLabel}`);
    for (const concept of concepts.slice(0, 8)) {
      lines.push(`      ${escapeMermaid(concept)}`);
    }
  }

  return lines.join('\n');
}

/**
 * 生成知识链 Snake Flow。
 * @param {object[]} snakes - 知识链列表
 * @returns {string} Mermaid flowchart LR 源码
 */
function generateSnakeFlow(snakes = []) {
  if (!snakes.length) {
    return 'flowchart LR\n  Empty[暂无知识链]';
  }

  const lines = ['flowchart LR'];
  for (let i = 0; i < snakes.length; i++) {
    const snake = snakes[i];
    const label = escapeMermaid(snake.title || snake.name || `snake_${i + 1}`);
    lines.push(`  S${i + 1}[${label}]`);
    if (i > 0) {
      lines.push(`  S${i} --> S${i + 1}`);
    }
  }

  return lines.join('\n');
}

/**
 * 批量生成所有 Mermaid 图。
 * @param {object} options
 * @param {string} options.root - 项目根目录
 * @param {string} options.bookId - 书籍标识
 * @param {object[]} options.chunks
 * @param {object[]} options.snakes
 * @param {string} options.title - 书籍标题
 * @param {string} [options.traceId] - 本次拆解链路标识
 * @returns {{ chapterTopo: string, mindmap: string, snakeFlow: string }}
 */
function generateAll({ root, bookId, chunks, snakes, title, traceId = '' }) {
  const chapterTopo = generateChapterTopo(snakes, chunks);
  const mindmap = generateMindmap(chunks, title);
  const snakeFlow = generateSnakeFlow(snakes);

  logger.log({
    root,
    op: 'mermaid.generate',
    bookId,
    status: 'ok',
    traceId,
    extra: {
      chapter_topo_lines: chapterTopo.split('\n').length,
      mindmap_lines: mindmap.split('\n').length,
      snake_flow_lines: snakeFlow.split('\n').length
    }
  });

  return { chapterTopo, mindmap, snakeFlow };
}

module.exports = { generateAll, generateChapterTopo, generateMindmap, generateSnakeFlow };
