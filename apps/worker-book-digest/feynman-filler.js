/**
 * 从 chunks/summaries 填充费曼知识卡模板。
 * 每个核心概念生成一张知识卡，写入 knowledge/daily-reading/feynman/。
 */
'use strict';

const fs = require('fs');
const path = require('path');
const logger = require('./logger');

/**
 * 转义 YAML 值中的特殊字符。
 */
function yamlString(value) {
  const s = String(value || '').replace(/"/g, '\\"');
  return `"${s}"`;
}

/**
 * 从 chunks 和 summaries 填充费曼知识卡。
 * @param {object} options
 * @param {string} options.root
 * @param {string} options.bookId
 * @param {string} options.title
 * @param {object[]} options.chunks
 * @param {object[]} options.summaries
 * @returns {{ cards: object[], count: number }}
 */
function fillFeynmanCards({ root, bookId, title, chunks = [], summaries = [] }) {
  const feynmanDir = path.join(root, 'knowledge', 'daily-reading', 'feynman');
  fs.mkdirSync(feynmanDir, { recursive: true });

  const cards = [];

  for (let i = 0; i < chunks.length; i++) {
    const chunk = chunks[i];
    const chunkTitle = chunk.title || chunk.name || `知识单元 ${i + 1}`;
    const summary = summaries[i] || summaries[0] || {};

    const cardId = `feynman_${bookId}_${i}`;
    const date = new Date().toISOString().slice(0, 10);

    // 从 summary 中提取对抗式总结内容
    const coreSummary = summary.summary || summary.adversarial_summary || '';
    const blindSpots = summary.blind_spots || summary.blindSpots || [];
    const analogies = summary.analogies || summary.life_analogy || [];
    const questions = summary.practice_questions || summary.questions || [];

    const frontmatter = [
      '---',
      `title: ${yamlString(chunkTitle)}`,
      `type: "knowledge_snake_card"`,
      `book_id: ${yamlString(bookId)}`,
      `snake_id: ${yamlString(cardId)}`,
      `status: "draft"`,
      `publish: false`,
      `created: ${yamlString(date)}`,
      '---'
    ].join('\n');

    const body = [
      `# 知识链：${chunkTitle}`,
      '',
      '## 核心概念',
      '',
      coreSummary || '待补充：对抗式总结未产出核心概念摘要。',
      '',
      '## 费曼复述',
      '',
      coreSummary
        ? `用最简单的话说：${coreSummary}`
        : '待补充：需要手动补充费曼复述。',
      '',
      '## 生活类比',
      '',
      Array.isArray(analogies) && analogies.length
        ? analogies.map((a) => `- ${a}`).join('\n')
        : '- 待补充：需要手动补充生活类比。',
      '',
      '## 盲点检查',
      '',
      Array.isArray(blindSpots) && blindSpots.length
        ? blindSpots.map((b) => `- ${b}`).join('\n')
        : '- 待补充：需要手动检查盲点。',
      '',
      '## 练习题',
      '',
      Array.isArray(questions) && questions.length
        ? questions.map((q) => `- ${q}`).join('\n')
        : '- 待补充：需要手动设计练习题。',
      ''
    ].join('\n');

    const cardPath = path.join(feynmanDir, `${date}-${bookId}-unit-${i + 1}.md`);
    fs.writeFileSync(cardPath, frontmatter + '\n' + body, 'utf8');

    cards.push({
      id: cardId,
      title: chunkTitle,
      path: path.relative(root, cardPath)
    });
  }

  logger.log({
    root,
    op: 'feynman.fill',
    bookId,
    status: 'ok',
    extra: { cards_count: cards.length }
  });

  return { cards, count: cards.length };
}

module.exports = { fillFeynmanCards };
