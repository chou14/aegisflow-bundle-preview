const fs = require('fs');
const path = require('path');

/**
 * 构建 Evidence Pack
 * 将新拆解卡和检索到的历史相关卡片组合成可对比的证据包
 */
function buildEvidencePack(options) {
  const { sourceCard, sourceCardPath, historicalCards = [], root } = options;

  const pack = {
    id: 'evidence-' + Date.now(),
    createdAt: new Date().toISOString(),
    source: {
      path: sourceCardPath,
      frontmatter: sourceCard.frontmatter || {},
      title: sourceCard.title || path.basename(sourceCardPath || '', '.md'),
      summary: extractSummary(sourceCard.content || ''),
      keywords: extractKeywords(sourceCard)
    },
    historical: historicalCards.map(card => ({
      path: card.path,
      title: card.title || '',
      relevanceScore: card.relevanceScore || 0,
      category: card.category || '',
      tags: card.tags || [],
      summary: extractSummary(card.content || card.description || '')
    })),
    comparisonDimensions: [
      'concept',        // 概念维度
      'component',      // 组件维度
      'engineering',    // 工程思想维度
      'project',        // 项目可迁移维度
      'learning',       // 学习维度
      'product',        // 产品维度
      'risk',           // 风险维度
      'practice'        // 实践维度
    ]
  };

  return pack;
}

function extractSummary(content, maxLen = 500) {
  if (!content) return '';
  const cleaned = content
    .replace(/^---[\s\S]*?---/, '')
    .replace(/^#.*$/gm, '')
    .trim();
  if (cleaned.length <= maxLen) return cleaned;
  return cleaned.substring(0, maxLen) + '...';
}

function extractKeywords(sourceCard) {
  const keywords = [];
  const content = sourceCard.content || '';
  const fm = sourceCard.frontmatter || {};

  if (fm.tags && Array.isArray(fm.tags)) keywords.push(...fm.tags);

  // 从内容中提取技术关键词
  const techPatterns = [
    /\b(Redis|MySQL|PostgreSQL|MongoDB|SQLite|Meilisearch|Qdrant|OpenViking)\b/gi,
    /\b(Docker|Kubernetes|systemd|Caddy|Nginx)\b/gi,
    /\b(Python|Go|Java|Rust|TypeScript|JavaScript)\b/gi,
    /\b(LLM|agent|RAG|embedding|vector)\b/gi,
    /\b(OAuth2|JWT|RBAC|GDPR|PIPL)\b/gi,
    /\b(stream|pipeline|event|queue|pubsub)\b/gi,
    /\b(memory|context|retrieval|index|search)\b/gi
  ];

  for (const pattern of techPatterns) {
    const matches = content.match(pattern);
    if (matches) {
      keywords.push(...matches.map(m => m.toLowerCase()));
    }
  }

  return [...new Set(keywords)].slice(0, 20);
}

module.exports = { buildEvidencePack };
