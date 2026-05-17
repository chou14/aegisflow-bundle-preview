/**
 * 从 chunks/summaries 填充费曼知识卡模板。
 * 每个核心概念生成一张知识卡，写入 knowledge/daily-reading/feynman/。
 * 改进：利用 LLM 深度拆解结果，生成真正有深度的费曼卡片。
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

    // 从 LLM 深度拆解结果中提取内容
    const coreConcepts = summary.core_concepts || [];
    const feynmanRetelling = summary.feynman_retelling || '';
    const coreSummary = summary.summary || summary.adversarial_summary || '';
    const blindSpots = summary.blind_spots || summary.blindSpots || [];
    const analogies = summary.analogies || summary.life_analogy || [];
    const questions = summary.practice_questions || summary.questions || [];
    const knowledgeConnections = summary.knowledge_connections || [];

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

    // 构建核心概念部分
    let coreConceptsSection = '';
    if (coreConcepts.length > 0 && coreConcepts[0]?.name) {
      coreConceptsSection = coreConcepts.map(c => `**${c.name}**：${c.explanation || '详见原文'}`).join('\n\n');
    } else {
      coreConceptsSection = coreSummary || '待补充：对抗式总结未产出核心概念摘要。';
    }

    // 构建费曼复述部分
    let feynmanSection = '';
    if (feynmanRetelling) {
      feynmanSection = feynmanRetelling;
    } else if (coreSummary) {
      feynmanSection = `用最简单的话说：${coreSummary}`;
    } else {
      feynmanSection = '待补充：需要手动补充费曼复述。';
    }

    // 构建生活类比部分
    let analogiesSection = '';
    if (Array.isArray(analogies) && analogies.length > 0) {
      analogiesSection = analogies.map(a => `- ${a}`).join('\n');
    } else {
      analogiesSection = '- 待补充：需要手动补充生活类比。';
    }

    // 构建盲点检查部分
    let blindSpotsSection = '';
    if (Array.isArray(blindSpots) && blindSpots.length > 0) {
      blindSpotsSection = blindSpots.map(b => `- ${b}`).join('\n');
    } else {
      blindSpotsSection = '- 待补充：需要手动检查盲点。';
    }

    // 构建练习题部分
    let questionsSection = '';
    if (Array.isArray(questions) && questions.length > 0) {
      questionsSection = questions.map(q => `- ${q}`).join('\n');
    } else {
      questionsSection = '- 待补充：需要手动设计练习题。';
    }

    // 构建知识关联部分
    let connectionsSection = '';
    if (Array.isArray(knowledgeConnections) && knowledgeConnections.length > 0) {
      connectionsSection = knowledgeConnections.map(c => `- ${c}`).join('\n');
    }

    const body = [
      `# 知识链：${chunkTitle}`,
      '',
      '## 核心概念',
      '',
      coreConceptsSection,
      '',
      '## 费曼复述',
      '',
      feynmanSection,
      '',
      '## 生活类比',
      '',
      analogiesSection,
      '',
      '## 盲点检查',
      '',
      blindSpotsSection,
      '',
      '## 练习题',
      '',
      questionsSection,
      ...(connectionsSection ? ['', '## 知识关联', '', connectionsSection] : []),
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
