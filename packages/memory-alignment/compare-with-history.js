const fs = require('fs');
const path = require('path');

/**
 * 执行纵向对比
 * 基于 Evidence Pack 和历史知识，生成对比结果
 */
function compareWithHistory(evidencePack, options = {}) {
  const { source, historical } = evidencePack;
  const results = {
    existingKnowledge: [],
    newKnowledge: [],
    duplicates: [],
    conflicts: [],
    gaps: [],
    improvements: [],
    archiveSuggestions: [],
    componentUpdates: [],
    mocBacklinks: [],
    followUpActions: []
  };

  if (!historical || historical.length === 0) {
    results.newKnowledge.push({
      type: 'entirely_new',
      description: '无相关历史知识，此卡片全部为新知识',
      sourceTitle: source.title
    });
    results.archiveSuggestions.push({
      target: 'knowledge/daily-reading/repo-cards',
      action: 'initial_ingest',
      reason: '首张相关领域卡片'
    });
    return results;
  }

  // 分析历史知识
  for (const hCard of historical) {
    results.existingKnowledge.push({
      path: hCard.path,
      title: hCard.title,
      relevanceScore: hCard.relevanceScore,
      category: hCard.category
    });
  }

  // 判断重复
  const highRelevance = historical.filter(h => h.relevanceScore >= 6);
  if (highRelevance.length > 0) {
    results.duplicates.push({
      type: 'high_relevance_warning',
      relatedCards: highRelevance.map(h => h.path),
      note: '存在高相关性历史卡片，需要人工判断是否重复'
    });
  }

  // 识别缺口
  const dimensions = evidencePack.comparisonDimensions || [];
  for (const dim of dimensions) {
    const covered = historical.some(h => (h.tags || []).some(t => t.includes(dim)));
    if (!covered) {
      results.gaps.push({
        dimension: dim,
        description: `历史知识在 ${dim} 维度覆盖不足`,
        impact: 'medium'
      });
    }
  }

  // 生成归档建议
  results.archiveSuggestions = generateArchiveSuggestions(source, historical);

  // 生成组件更新建议
  results.componentUpdates = generateComponentUpdates(source, historical);

  // 生成后续行动
  results.followUpActions = generateFollowUpActions(source, evidencePack, results);

  return results;
}

function generateArchiveSuggestions(source, historical) {
  const suggestions = [];
  const title = (source.title || '').toLowerCase();
  const summary = (source.summary || '').toLowerCase();

  const categoryMap = [
    { pattern: /(redis|mysql|postgres|sqlite|meilisearch|qdrant|openviking)/, target: 'knowledge/engineering-components/memory' },
    { pattern: /(search|retrieval|index|embedding|vector)/, target: 'knowledge/engineering-components/retrieval' },
    { pattern: /(scheduler|cron|timer|job)/, target: 'knowledge/engineering-components/scheduler' },
    { pattern: /(sandbox|executor|runner|isolate)/, target: 'knowledge/engineering-components/sandbox' },
    { pattern: /(feishu|飞书|bot|webhook|message)/, target: 'knowledge/engineering-components/feishu' },
    { pattern: /(visualization|mermaid|kroki|render)/, target: 'knowledge/engineering-components/visualization' },
    { pattern: /(agent|context|memory|conversation)/, target: 'knowledge/concepts/agent-memory' },
    { pattern: /(control|loop|feedback|闭环|控制)/, target: 'knowledge/concepts/control-loop' },
    { pattern: /(plugin|extension|adapter|connector)/, target: 'knowledge/concepts/plugin-architecture' }
  ];

  for (const { pattern, target } of categoryMap) {
    if (pattern.test(title) || pattern.test(summary)) {
      suggestions.push({ target, action: 'append', reason: `关键词匹配分类 ${target}` });
    }
  }

  if (suggestions.length === 0) {
    suggestions.push({
      target: 'knowledge/daily-reading/repo-cards',
      action: 'keep',
      reason: '未匹配特定分类，保留在原目录'
    });
  }

  return suggestions;
}

function generateComponentUpdates(source, historical) {
  const updates = [];
  const title = (source.title || '').toLowerCase();

  if (/(memory|context|retrieval|search|index)/.test(title)) {
    updates.push({
      file: 'knowledge/engineering-components/memory/related-repos.md',
      updateType: 'append',
      reason: '与 memory 组件相关'
    });
  }

  if (/(scheduler|cron|job)/.test(title)) {
    updates.push({
      file: 'knowledge/engineering-components/scheduler/related-repos.md',
      updateType: 'append',
      reason: '与 scheduler 组件相关'
    });
  }

  return updates;
}

function generateFollowUpActions(source, evidencePack, results) {
  const actions = [];

  if ((results.newKnowledge || []).length > 0) {
    actions.push({
      type: 'codex_deep_read',
      description: `深读 ${source.title} 的源码和文档`,
      priority: 'P1'
    });
  }

  if ((results.conflicts || []).length > 0) {
    actions.push({
      type: 'sandbox_experiment',
      description: '实验验证冲突结论',
      priority: 'P0'
    });
  }

  if ((results.gaps || []).length > 0) {
    actions.push({
      type: 'knowledge_fill',
      description: `补全缺失维度的知识: ${results.gaps.map(g => g.dimension).join(', ')}`,
      priority: 'P2'
    });
  }

  return actions;
}

module.exports = { compareWithHistory };
