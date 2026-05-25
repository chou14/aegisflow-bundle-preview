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
 * @param {string} [options.traceId] - 本次拆解链路标识
 * @returns {{ cards: object[], count: number }}
 */
function fillFeynmanCards({ root, bookId, title, chunks = [], summaries = [], traceId = '' }) {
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

    // 结构类比学习法四维数据
    const anchors = summary.anchors || summary.anchor_points || [];
    const isomorphisms = summary.isomorphisms || summary.problem_isomorphisms || [];
    const evolutionChains = summary.evolution_chains || summary.evolution || [];
    const boundaryCorrections = summary.boundary_corrections || summary.boundary_correction || [];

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

    // 构建锚定部分（结构类比学习法维度一）
    let anchorSection = '';
    if (Array.isArray(anchors) && anchors.length > 0) {
      anchorSection = anchors.map(a => {
        if (typeof a === 'string') return `- ${a}`;
        const parts = [a.concept ? `**${a.concept}**` : '', a.anchor ? `锚点：${a.anchor}` : '', a.common_structure ? `共同结构：${a.common_structure}` : '', a.valid_range ? `有效范围：${a.valid_range}` : ''].filter(Boolean);
        return parts.length > 1 ? `- ${parts.join('；')}` : `- ${a.concept || a.anchor || String(a)}`;
      }).join('\n');
    } else if (analogiesSection && analogiesSection !== '- 待补充：需要手动补充生活类比。') {
      // 降级：将原有生活类比作为锚定内容
      anchorSection = analogiesSection;
    } else {
      anchorSection = '- 待补充：需要手动补充锚定分析。';
    }

    // 构建问题同构部分（结构类比学习法维度二）
    let isomorphismSection = '';
    if (Array.isArray(isomorphisms) && isomorphisms.length > 0) {
      isomorphismSection = isomorphisms.map(iso => {
        if (typeof iso === 'string') return `- ${iso}`;
        const parts = [iso.pattern ? `模式：${iso.pattern}` : '', iso.instances ? `实例：${Array.isArray(iso.instances) ? iso.instances.join('、') : iso.instances}` : '', iso.mapping ? `映射：${typeof iso.mapping === 'string' ? iso.mapping : JSON.stringify(iso.mapping)}` : ''].filter(Boolean);
        return parts.length > 0 ? `- ${parts.join('；')}` : `- ${iso.pattern || iso.description || String(iso)}`;
      }).join('\n');
    } else {
      isomorphismSection = '- 待补充：需要手动补充问题同构分析。';
    }

    // 构建发展链路部分（结构类比学习法维度三）
    let evolutionSection = '';
    if (Array.isArray(evolutionChains) && evolutionChains.length > 0) {
      evolutionSection = evolutionChains.map(evo => {
        if (typeof evo === 'string') return `- ${evo}`;
        const parts = [evo.predecessor ? `前身：${evo.predecessor}` : '', evo.current_solves ? `当前解决：${evo.current_solves}` : '', evo.limitation ? `局限：${evo.limitation}` : '', evo.direction ? `发展方向：${evo.direction}` : ''].filter(Boolean);
        return parts.length > 0 ? `- ${parts.join(' → ')}` : `- ${evo.predecessor || evo.concept || String(evo)}`;
      }).join('\n');
    } else {
      evolutionSection = '- 待补充：需要手动补充发展链路分析。';
    }

    // 构建边界纠偏部分（结构类比学习法维度四）
    let boundarySection = '';
    if (Array.isArray(boundaryCorrections) && boundaryCorrections.length > 0) {
      boundarySection = boundaryCorrections.map(bc => {
        if (typeof bc === 'string') return `- ${bc}`;
        const parts = [bc.misconception ? `误解：${bc.misconception}` : '', bc.error_reason ? `原因：${bc.error_reason}` : '', bc.prerequisite ? `前提：${bc.prerequisite}` : '', bc.failure_mode ? `失效模式：${bc.failure_mode}` : ''].filter(Boolean);
        return parts.length > 0 ? `- ${parts.join('；')}` : `- ${bc.misconception || bc.concept || String(bc)}`;
      }).join('\n');
    } else if (blindSpotsSection && blindSpotsSection !== '- 待补充：需要手动检查盲点。') {
      // 降级：将原有盲点检查作为边界纠偏内容
      boundarySection = blindSpotsSection;
    } else {
      boundarySection = '- 待补充：需要手动补充边界纠偏分析。';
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
      '## 锚定',
      '',
      anchorSection,
      '',
      '## 问题同构',
      '',
      isomorphismSection,
      '',
      '## 发展链路',
      '',
      evolutionSection,
      '',
      '## 边界纠偏',
      '',
      boundarySection,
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
    traceId,
    extra: { cards_count: cards.length }
  });

  return { cards, count: cards.length };
}

module.exports = { fillFeynmanCards };
